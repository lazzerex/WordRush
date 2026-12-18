import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { ApiError, createRateLimitApiError, withApiHandler } from '@/lib/apiHandler';
import {
  checkRateLimit,
  getRateLimitIdentifier,
  multiplayerProgressLimiter,
} from '@/lib/ratelimit';
import { isValidMatchId, scoreMultiplayerProgress } from '@/lib/multiplayerValidation';
import { logger } from '@/lib/logger';

interface ProgressParams {
  matchId: string;
}

/**
 * @swagger
 * /api/multiplayer/matches/{matchId}/progress:
 *   post:
 *     summary: Update ready state or submit server-scored typing progress for a ranked match
 *     tags: [Multiplayer]
 *     security:
 *       - supabaseSession: []
 *     parameters:
 *       - in: path
 *         name: matchId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               is_ready:
 *                 type: boolean
 *               wordsTyped:
 *                 type: array
 *                 items:
 *                   type: string
 *               is_finished:
 *                 type: boolean
 *     responses:
 *       200:
 *         description: Ready state or scored progress updated
 *       400:
 *         description: Invalid match ID or progress payload
 *       401:
 *         description: Not authenticated
 *       403:
 *         description: Origin check failed or caller is not a match participant
 *       404:
 *         description: Match not found
 *       409:
 *         description: Invalid match state for requested update
 *       429:
 *         description: Rate limit exceeded
 *       500:
 *         description: Internal server error
 */
export const POST = withApiHandler<ProgressParams>(
  async (request, { params }) => {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      throw new ApiError('UNAUTHORIZED', 'Unauthorized');
    }

    const rateLimitResult = await checkRateLimit(
      multiplayerProgressLimiter,
      getRateLimitIdentifier(request, user.id),
      120
    );
    if (!rateLimitResult.success) {
      throw createRateLimitApiError(rateLimitResult);
    }

    const { matchId } = await params;
    if (!isValidMatchId(matchId)) {
      throw new ApiError('VALIDATION_FAILED', 'Invalid match id');
    }

    let body: Record<string, unknown>;
    try {
      const parsed = await request.json();
      if (!parsed || typeof parsed !== 'object') {
        throw new ApiError('BAD_REQUEST', 'Invalid request body');
      }
      body = parsed as Record<string, unknown>;
    } catch (parseErr) {
      if (parseErr instanceof ApiError) {
        throw parseErr;
      }
      throw new ApiError('BAD_REQUEST', 'Invalid request body');
    }

    const adminClient = createAdminClient();
    const [{ data: match, error: matchError }, { data: playerRow, error: playerError }] =
      await Promise.all([
        adminClient
          .from('multiplayer_matches')
          .select('id, state, duration, word_sequence, started_at')
          .eq('id', matchId)
          .maybeSingle(),
        adminClient
          .from('multiplayer_match_players')
          .select('match_id, user_id, is_ready, is_finished, wpm, accuracy, progress')
          .eq('match_id', matchId)
          .eq('user_id', user.id)
          .maybeSingle(),
      ]);

    if (matchError || !match) {
      throw new ApiError('NOT_FOUND', 'Match not found');
    }

    if (playerError || !playerRow) {
      throw new ApiError('FORBIDDEN', 'Not a participant in this match');
    }

    if (
      typeof body.is_ready === 'boolean' &&
      body.wordsTyped === undefined &&
      body.is_finished === undefined
    ) {
      if (!['waiting', 'pending'].includes(match.state) || playerRow.is_finished) {
        throw new ApiError('CONFLICT', 'Ready state can only be changed before match start');
      }

      const { error: readyError } = await adminClient
        .from('multiplayer_match_players')
        .update({ is_ready: body.is_ready })
        .eq('match_id', matchId)
        .eq('user_id', user.id);

      if (readyError) {
        logger.error('Failed to update ready state', readyError);
        throw new ApiError('INTERNAL_ERROR', 'Could not update ready state');
      }

      return NextResponse.json({ status: 'updated', is_ready: body.is_ready });
    }

    if (!Array.isArray(body.wordsTyped)) {
      throw new ApiError('VALIDATION_FAILED', 'Missing typed words payload');
    }

    if (playerRow.is_finished) {
      return NextResponse.json({
        status: 'already_finished',
        wpm: playerRow.wpm ?? 0,
        accuracy: playerRow.accuracy ?? 100,
        progress: playerRow.progress ?? 0,
      });
    }

    if (match.state !== 'in-progress') {
      throw new ApiError('CONFLICT', 'Match is not in progress');
    }

    const isFinished = Boolean(body.is_finished);
    const scored = scoreMultiplayerProgress({
      wordsTyped: body.wordsTyped as string[],
      wordSequence: Array.isArray(match.word_sequence) ? match.word_sequence : [],
      duration: match.duration ?? 30,
      startedAt: match.started_at,
      isFinished,
    });

    if (!scored.valid) {
      throw new ApiError('VALIDATION_FAILED', scored.error);
    }

    const updatePayload: Record<string, unknown> = {
      wpm: scored.wpm,
      accuracy: scored.accuracy,
      progress: scored.progress,
    };

    if (isFinished) {
      updatePayload.is_finished = true;
      updatePayload.is_ready = false;
    }

    const { error: updateError } = await adminClient
      .from('multiplayer_match_players')
      .update(updatePayload)
      .eq('match_id', matchId)
      .eq('user_id', user.id)
      .eq('is_finished', false);

    if (updateError) {
      logger.error('Failed to update multiplayer progress', updateError);
      throw new ApiError('INTERNAL_ERROR', 'Could not update match progress');
    }

    return NextResponse.json({
      status: isFinished ? 'finished' : 'updated',
      wpm: scored.wpm,
      accuracy: scored.accuracy,
      progress: scored.progress,
    });
  },
  { noStore: true, checkOrigin: true }
);
