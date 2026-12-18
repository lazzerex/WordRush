import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  chatLimiter,
  checkRateLimit,
  generalLimiter,
  getRateLimitIdentifier,
} from '@/lib/ratelimit';
import {
  isValidGuestUsername,
  isValidUuid,
  resolveAuthenticatedChatUsername,
  sanitizeMessage,
  validateMessage,
} from '@/lib/chat';
import { parsePositiveInt } from '@/lib/queryParams';
import { ApiError, createRateLimitApiError, withApiHandler } from '@/lib/apiHandler';
import { verifyTurnstileToken } from '@/lib/turnstile';
import { logger } from '@/lib/logger';

/**
 * @swagger
 * /api/chat:
 *   post:
 *     summary: Send a global chat message
 *     description: Guests post via guestId (no account); logged-in users are verified against the session and use their own Supabase client (RLS applies), guests are inserted via the admin client to bypass RLS.
 *     tags: [Chat]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [message, username]
 *             properties:
 *               message:
 *                 type: string
 *               username:
 *                 type: string
 *               isGuest:
 *                 type: boolean
 *               guestId:
 *                 type: string
 *                 description: Required when isGuest is true.
 *               turnstileToken:
 *                 type: string
 *                 description: Optional Cloudflare Turnstile verification token for guests when enabled.
 *     responses:
 *       200:
 *         description: Message stored
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 message:
 *                   type: object
 *       400:
 *         description: Missing fields or message failed content validation
 *       401:
 *         description: Not authenticated for a non-guest message
 *       429:
 *         description: Rate limit exceeded (5/min per user or guest)
 *       500:
 *         description: Internal server error
 */
export const POST = withApiHandler(
  async (request) => {
    let body: Record<string, unknown>;
    try {
      body = await request.json();
    } catch {
      throw new ApiError('BAD_REQUEST', 'Invalid JSON body');
    }
    const { message, guestId, username, turnstileToken } = body ?? {};
    const isGuest = Boolean(body?.isGuest);

    if (typeof message !== 'string') {
      throw new ApiError('VALIDATION_FAILED', 'Message is required');
    }

    const validation = validateMessage(message);
    if (!validation.valid) {
      throw new ApiError('VALIDATION_FAILED', validation.error);
    }

    let validatedGuestId: string | null = null;
    let validatedGuestUsername: string | null = null;

    if (isGuest) {
      if (!isValidUuid(guestId)) {
        throw new ApiError('VALIDATION_FAILED', 'Valid guest ID is required');
      }
      if (!isValidGuestUsername(username)) {
        throw new ApiError(
          'VALIDATION_FAILED',
          'Guest username must start with guest_ and use 4-24 safe characters'
        );
      }
      validatedGuestId = guestId;
      validatedGuestUsername = username;
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!isGuest && !user) {
      throw new ApiError('UNAUTHORIZED', 'Authentication required for non-guest messages');
    }

    const rateLimitKey = isGuest
      ? getRateLimitIdentifier(request)
      : getRateLimitIdentifier(request, user!.id);

    const rateLimitResult = await checkRateLimit(chatLimiter, rateLimitKey, 5);

    if (!rateLimitResult.success) {
      throw createRateLimitApiError(rateLimitResult);
    }

    if (isGuest) {
      const remoteIp = rateLimitKey.startsWith('ip:') ? rateLimitKey.slice(3) : undefined;
      const turnstileResult = await verifyTurnstileToken(turnstileToken, remoteIp);
      if (!turnstileResult.success) {
        throw new ApiError('VALIDATION_FAILED', turnstileResult.error);
      }
    }

    const sanitizedMessage = sanitizeMessage(message);

    let resolvedUsername: string;
    if (isGuest) {
      resolvedUsername = validatedGuestUsername!;
    } else {
      const { data: profile } = await supabase
        .from('profiles')
        .select('username')
        .eq('id', user!.id)
        .maybeSingle();

      resolvedUsername = resolveAuthenticatedChatUsername(
        profile?.username,
        user!.user_metadata?.username,
        user!.id
      );
    }

    const messageData: {
      username: string;
      message: string;
      is_guest: boolean;
      guest_id: string | null;
      user_id: string | null;
    } = isGuest
      ? {
          username: resolvedUsername,
          message: sanitizedMessage,
          is_guest: true,
          guest_id: validatedGuestId,
          user_id: null,
        }
      : {
          username: resolvedUsername,
          message: sanitizedMessage,
          is_guest: false,
          user_id: user!.id,
          guest_id: null,
        };

    const adminClient = createAdminClient();
    const { data: newMessage, error: insertError } = await adminClient
      .from('chat_messages')
      .insert(messageData)
      .select()
      .single();

    if (insertError) {
      logger.error('Error inserting chat message:', insertError);
      throw new ApiError('INTERNAL_ERROR', 'Failed to send message');
    }

    return NextResponse.json({
      success: true,
      message: newMessage,
    });
  },
  { noStore: true, checkOrigin: true }
);

/**
 * @swagger
 * /api/chat:
 *   get:
 *     summary: Get recent global chat messages
 *     tags: [Chat]
 *     parameters:
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 50
 *           maximum: 100
 *       - in: query
 *         name: before
 *         schema:
 *           type: string
 *           format: date-time
 *         description: Return messages created before this timestamp (pagination cursor)
 *     responses:
 *       200:
 *         description: Messages, oldest first
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 messages:
 *                   type: array
 *                   items:
 *                     type: object
 *                 count:
 *                   type: integer
 *       500:
 *         description: Internal server error
 */
export const GET = withApiHandler(
  async (request) => {
    const rateLimitResult = await checkRateLimit(
      generalLimiter,
      getRateLimitIdentifier(request),
      60
    );
    if (!rateLimitResult.success) {
      throw createRateLimitApiError(rateLimitResult);
    }

    const searchParams = request.nextUrl.searchParams;
    const limit = parsePositiveInt(searchParams.get('limit'), 50, 100);
    const before = searchParams.get('before');
    if (before && Number.isNaN(Date.parse(before))) {
      throw new ApiError('VALIDATION_FAILED', 'Invalid before timestamp');
    }

    const supabase = await createClient();

    const now = Date.now();
    const guestCutoff = new Date(now - 60 * 60 * 1000).toISOString();
    const authCutoff = new Date(now - 24 * 60 * 60 * 1000).toISOString();

    let query = supabase
      .from('chat_messages')
      .select('id, user_id, guest_id, username, message, is_guest, created_at')
      .or(
        `and(is_guest.eq.true,created_at.gte.${guestCutoff}),and(is_guest.eq.false,created_at.gte.${authCutoff})`
      )
      .order('created_at', { ascending: false })
      .limit(Math.min(limit, 100));

    if (before) {
      query = query.lt('created_at', before);
    }

    const { data: messages, error } = await query;

    if (error) {
      logger.error('Error fetching chat messages:', error);
      throw new ApiError('INTERNAL_ERROR', 'Failed to fetch messages');
    }

    const orderedMessages = messages?.reverse() || [];

    return NextResponse.json({
      success: true,
      messages: orderedMessages,
      count: orderedMessages.length,
    });
  },
  { noStore: true }
);

/**
 * @swagger
 * /api/chat:
 *   delete:
 *     summary: Delete one of the current user's own chat messages
 *     description: RLS restricts the delete to rows owned by the caller; guests cannot delete messages.
 *     tags: [Chat]
 *     security:
 *       - supabaseSession: []
 *     parameters:
 *       - in: query
 *         name: messageId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Deleted (or a no-op if the message wasn't owned by the caller)
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 message:
 *                   type: string
 *       400:
 *         description: Missing messageId
 *       401:
 *         description: Not authenticated
 *       500:
 *         description: Internal server error
 */
export const DELETE = withApiHandler(
  async (request) => {
    const searchParams = request.nextUrl.searchParams;
    const messageId = searchParams.get('messageId');

    if (!isValidUuid(messageId)) {
      throw new ApiError('VALIDATION_FAILED', 'Valid message ID is required');
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      throw new ApiError('UNAUTHORIZED', 'Authentication required');
    }

    const rateLimitResult = await checkRateLimit(
      generalLimiter,
      getRateLimitIdentifier(request, user.id),
      60
    );
    if (!rateLimitResult.success) {
      throw createRateLimitApiError(rateLimitResult);
    }

    const { error } = await supabase
      .from('chat_messages')
      .delete()
      .eq('id', messageId)
      .eq('user_id', user.id);

    if (error) {
      logger.error('Error deleting chat message:', error);
      throw new ApiError('INTERNAL_ERROR', 'Failed to delete message');
    }

    return NextResponse.json({
      success: true,
      message: 'Message deleted successfully',
    });
  },
  { noStore: true, checkOrigin: true }
);
