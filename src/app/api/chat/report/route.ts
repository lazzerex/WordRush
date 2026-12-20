import { NextResponse } from 'next/server';
import { ApiError, createRateLimitApiError, withApiHandler } from '@/lib/apiHandler';
import { validateChatReportPayload } from '@/lib/chatModeration';
import { logger } from '@/lib/logger';
import { chatLimiter, checkRateLimit, getRateLimitIdentifier } from '@/lib/ratelimit';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

function isMissingChatReportsTableError(
  error: { code?: string; message?: string } | null
): boolean {
  if (!error) {
    return false;
  }
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    Boolean(error.message?.includes('chat_reports'))
  );
}

/**
 * @swagger
 * /api/chat/report:
 *   post:
 *     summary: Report a live chat message for moderation review
 *     tags: [Chat]
 *     security:
 *       - supabaseSession: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [messageId, reason]
 *             properties:
 *               messageId:
 *                 type: string
 *                 format: uuid
 *               reason:
 *                 type: string
 *                 enum: [spam, harassment, inappropriate, other]
 *               details:
 *                 type: string
 *                 maxLength: 200
 *     responses:
 *       200:
 *         description: Report recorded
 *       400:
 *         description: Invalid payload or self-report attempt
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: Origin check failed
 *       404:
 *         description: Chat message not found
 *       429:
 *         description: Rate limit exceeded
 */
export const POST = withApiHandler(
  async (request) => {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      throw new ApiError('UNAUTHORIZED', 'Sign in to report chat messages');
    }

    const rateLimitResult = await checkRateLimit(
      chatLimiter,
      getRateLimitIdentifier(request, user.id),
      5
    );
    if (!rateLimitResult.success) {
      throw createRateLimitApiError(rateLimitResult);
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new ApiError('BAD_REQUEST', 'Invalid JSON body');
    }

    const parsed = validateChatReportPayload(body);
    if (!parsed.valid) {
      throw new ApiError('VALIDATION_FAILED', parsed.error);
    }

    const adminClient = createAdminClient();
    const { data: targetMessage, error: lookupError } = await adminClient
      .from('chat_messages')
      .select('id, user_id, username')
      .eq('id', parsed.messageId)
      .maybeSingle();

    if (lookupError) {
      logger.error('Failed to look up reported chat message:', lookupError);
      throw new ApiError('INTERNAL_ERROR', 'Unable to submit report');
    }

    if (!targetMessage) {
      throw new ApiError('NOT_FOUND', 'Message not found');
    }

    if (targetMessage.user_id && targetMessage.user_id === user.id) {
      throw new ApiError('BAD_REQUEST', 'You cannot report your own message');
    }

    const { error: insertError } = await adminClient.from('chat_reports').insert({
      message_id: targetMessage.id,
      reporter_user_id: user.id,
      reported_username: targetMessage.username || 'Unknown',
      reason: parsed.reason,
      details: parsed.details,
    });

    if (insertError) {
      if (insertError.code === '23505') {
        return NextResponse.json({
          success: true,
          data: { reported: true, alreadyReported: true, persisted: true },
        });
      }
      if (isMissingChatReportsTableError(insertError)) {
        logger.warn('chat_reports table not yet migrated; logging report', {
          messageId: targetMessage.id,
          reporterId: user.id,
          reason: parsed.reason,
        });
        return NextResponse.json({
          success: true,
          data: { reported: true, alreadyReported: false, persisted: false },
        });
      }
      logger.error('Failed to save chat report:', insertError);
      throw new ApiError('INTERNAL_ERROR', 'Unable to submit report');
    }

    return NextResponse.json({
      success: true,
      data: { reported: true, alreadyReported: false, persisted: true },
    });
  },
  { noStore: true, checkOrigin: true }
);
