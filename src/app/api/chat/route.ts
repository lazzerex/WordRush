import { NextRequest, NextResponse } from 'next/server';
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
import { verifyOrigin } from '@/lib/apiHandler';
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
export async function POST(request: NextRequest) {
  try {
    if (!verifyOrigin(request)) {
      return NextResponse.json({ error: 'Origin check failed' }, { status: 403 });
    }

    let body: Record<string, unknown>;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }
    const { message, guestId, username, turnstileToken } = body ?? {};
    const isGuest = Boolean(body?.isGuest);

    if (typeof message !== 'string') {
      return NextResponse.json({ error: 'Message is required' }, { status: 400 });
    }

    const validation = validateMessage(message);
    if (!validation.valid) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    let validatedGuestId: string | null = null;
    let validatedGuestUsername: string | null = null;

    if (isGuest) {
      if (!isValidUuid(guestId)) {
        return NextResponse.json({ error: 'Valid guest ID is required' }, { status: 400 });
      }
      if (!isValidGuestUsername(username)) {
        return NextResponse.json(
          { error: 'Guest username must start with guest_ and use 4-24 safe characters' },
          { status: 400 }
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
      return NextResponse.json(
        { error: 'Authentication required for non-guest messages' },
        { status: 401 }
      );
    }

    const rateLimitKey = isGuest
      ? getRateLimitIdentifier(request)
      : getRateLimitIdentifier(request, user!.id);

    const rateLimitResult = await checkRateLimit(chatLimiter, rateLimitKey, 5);

    if (!rateLimitResult.success) {
      const retryAfter = rateLimitResult.reset
        ? Math.max(1, Math.ceil((rateLimitResult.reset - Date.now()) / 1000))
        : 60;

      return NextResponse.json(
        {
          error: rateLimitResult.error || 'Rate limit exceeded',
          retryAfter,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(retryAfter) },
        }
      );
    }

    if (isGuest) {
      const remoteIp = rateLimitKey.startsWith('ip:') ? rateLimitKey.slice(3) : undefined;
      const turnstileResult = await verifyTurnstileToken(turnstileToken, remoteIp);
      if (!turnstileResult.success) {
        return NextResponse.json({ error: turnstileResult.error }, { status: 400 });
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
      return NextResponse.json({ error: 'Failed to send message' }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      message: newMessage,
    });
  } catch (error: unknown) {
    logger.error('Chat API error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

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
export async function GET(request: NextRequest) {
  try {
    const rateLimitResult = await checkRateLimit(
      generalLimiter,
      getRateLimitIdentifier(request),
      60
    );
    if (!rateLimitResult.success) {
      return NextResponse.json(
        { error: rateLimitResult.error || 'Rate limit exceeded' },
        { status: 429 }
      );
    }

    const searchParams = request.nextUrl.searchParams;
    const limit = parsePositiveInt(searchParams.get('limit'), 50, 100);
    const before = searchParams.get('before');
    if (before && Number.isNaN(Date.parse(before))) {
      return NextResponse.json({ error: 'Invalid before timestamp' }, { status: 400 });
    }

    // Create supabase client (works for both auth and anon)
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
      .limit(Math.min(limit, 100)); // Cap at 100

    // Pagination support
    if (before) {
      query = query.lt('created_at', before);
    }

    const { data: messages, error } = await query;

    if (error) {
      logger.error('Error fetching chat messages:', error);
      return NextResponse.json({ error: 'Failed to fetch messages' }, { status: 500 });
    }

    // Reverse to show oldest first
    const orderedMessages = messages?.reverse() || [];

    return NextResponse.json({
      success: true,
      messages: orderedMessages,
      count: orderedMessages.length,
    });
  } catch (error: any) {
    logger.error('Chat GET error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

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
export async function DELETE(request: NextRequest) {
  try {
    if (!verifyOrigin(request)) {
      return NextResponse.json({ error: 'Origin check failed' }, { status: 403 });
    }

    const searchParams = request.nextUrl.searchParams;
    const messageId = searchParams.get('messageId');

    if (!isValidUuid(messageId)) {
      return NextResponse.json({ error: 'Valid message ID is required' }, { status: 400 });
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const rateLimitResult = await checkRateLimit(
      generalLimiter,
      getRateLimitIdentifier(request, user.id),
      60
    );
    if (!rateLimitResult.success) {
      return NextResponse.json(
        { error: rateLimitResult.error || 'Rate limit exceeded' },
        { status: 429 }
      );
    }

    // Delete message (RLS ensures user can only delete their own)
    const { error } = await supabase
      .from('chat_messages')
      .delete()
      .eq('id', messageId)
      .eq('user_id', user.id);

    if (error) {
      logger.error('Error deleting chat message:', error);
      return NextResponse.json({ error: 'Failed to delete message' }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      message: 'Message deleted successfully',
    });
  } catch (error: any) {
    logger.error('Chat DELETE error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
