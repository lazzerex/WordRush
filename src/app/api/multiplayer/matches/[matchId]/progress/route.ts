import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { ApiError, createRateLimitApiError, withApiHandler } from '@/lib/apiHandler';
import {
  checkRateLimit,
  getRateLimitIdentifier,
  multiplayerProgressLimiter,
} from '@/lib/ratelimit';
import {
  findStaleMatchPlayer,
  isValidMatchId,
  scoreMultiplayerProgress,
} from '@/lib/multiplayerValidation';
import { logger } from '@/lib/logger';

interface ProgressParams {
  matchId: string;
}

interface MatchPlayerProgressRow {
  match_id: string;
  user_id: string;
  is_ready: boolean;
  is_finished: boolean;
  wpm: number | null;
  accuracy: number | null;
  progress: number | null;
  result: string | null;
  updated_at?: string | null;
  last_seen_at?: string | null;
}

function isMissingSchemaObjectError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const code = 'code' in error && typeof error.code === 'string' ? error.code : '';
  return code === '42703' || code === '42883' || code === 'PGRST204' || code === 'PGRST202';
}

/**
 * @swagger
 * /api/multiplayer/matches/{matchId}/progress:
 *   post:
 *     summary: Update ready state, send heartbeat, or submit server-scored typing progress for a ranked match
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
 *               heartbeat:
 *                 type: boolean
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
 *         description: Heartbeat recorded, ready state or scored progress updated, or stale opponent swept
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
    const [{ data: match, error: matchError }, playersInitial] = await Promise.all([
      adminClient
        .from('multiplayer_matches')
        .select('id, state, duration, word_sequence, started_at')
        .eq('id', matchId)
        .maybeSingle(),
      adminClient
        .from('multiplayer_match_players')
        .select(
          'match_id, user_id, is_ready, is_finished, wpm, accuracy, progress, result, updated_at, last_seen_at'
        )
        .eq('match_id', matchId),
    ]);

    if (matchError || !match) {
      throw new ApiError('NOT_FOUND', 'Match not found');
    }

    let hasLastSeenColumn = true;
    let playersData = playersInitial.data as MatchPlayerProgressRow[] | null;
    let playersError = playersInitial.error;

    if (playersError && isMissingSchemaObjectError(playersError)) {
      hasLastSeenColumn = false;
      const fallbackResult = await adminClient
        .from('multiplayer_match_players')
        .select(
          'match_id, user_id, is_ready, is_finished, wpm, accuracy, progress, result, updated_at'
        )
        .eq('match_id', matchId);
      playersData = fallbackResult.data as MatchPlayerProgressRow[] | null;
      playersError = fallbackResult.error;
    }

    const players = Array.isArray(playersData) ? playersData : [];
    const playerRow = players.find((p) => p.user_id === user.id) ?? null;

    if (playersError || !playerRow) {
      throw new ApiError('FORBIDDEN', 'Not a participant in this match');
    }

    const nowIso = new Date().toISOString();

    const updateCallerRow = async (
      fields: Record<string, unknown>,
      requireUnfinished: boolean
    ): Promise<unknown> => {
      const runUpdate = async (payload: Record<string, unknown>) => {
        const query = adminClient
          .from('multiplayer_match_players')
          .update(payload)
          .eq('match_id', matchId)
          .eq('user_id', user.id);
        return requireUnfinished ? query.eq('is_finished', false) : query;
      };

      const withHeartbeat = hasLastSeenColumn ? { ...fields, last_seen_at: nowIso } : fields;
      if (Object.keys(withHeartbeat).length === 0) {
        return null;
      }

      const { error } = await runUpdate(withHeartbeat);
      if (error && hasLastSeenColumn && isMissingSchemaObjectError(error)) {
        hasLastSeenColumn = false;
        if (Object.keys(fields).length === 0) {
          return null;
        }
        const retry = await runUpdate(fields);
        return retry.error;
      }
      return error;
    };

    const maybeSweepStaleOpponent = async (): Promise<{
      status: 'opponent_forfeited' | 'aborted';
      results: unknown[];
    } | null> => {
      const staleCheck = findStaleMatchPlayer({
        state: match.state,
        players,
        callerUserId: user.id,
      });

      if (!staleCheck.stale) {
        return null;
      }

      const { data: sweepData, error: sweepError } = await adminClient.rpc(
        'sweep_stale_multiplayer_match',
        {
          p_match_id: matchId,
          p_stale_seconds: staleCheck.thresholdSeconds,
        }
      );

      if (sweepError) {
        if (!isMissingSchemaObjectError(sweepError)) {
          logger.warn('Failed to sweep stale multiplayer match', sweepError);
        }
        return null;
      }

      if (staleCheck.mode === 'forfeit' && Array.isArray(sweepData) && sweepData.length > 0) {
        return {
          status: 'opponent_forfeited',
          results: sweepData,
        };
      }

      if (staleCheck.mode === 'abort') {
        const { data: latestMatch } = await adminClient
          .from('multiplayer_matches')
          .select('state')
          .eq('id', matchId)
          .maybeSingle();

        if (latestMatch?.state === 'completed') {
          return {
            status: 'aborted',
            results: [],
          };
        }
      }

      return null;
    };

    if (
      body.heartbeat === true &&
      body.wordsTyped === undefined &&
      body.is_ready === undefined &&
      body.is_finished === undefined
    ) {
      if (match.state === 'completed') {
        return NextResponse.json({ status: 'already_completed', results: players });
      }

      const heartbeatError = await updateCallerRow({}, false);
      if (heartbeatError) {
        logger.warn('Failed to record multiplayer heartbeat', heartbeatError);
      }

      const swept = await maybeSweepStaleOpponent();
      if (swept) {
        return NextResponse.json(swept);
      }

      return NextResponse.json({ status: 'alive' });
    }

    if (
      typeof body.is_ready === 'boolean' &&
      body.wordsTyped === undefined &&
      body.is_finished === undefined
    ) {
      if (!['waiting', 'pending'].includes(match.state) || playerRow.is_finished) {
        throw new ApiError('CONFLICT', 'Ready state can only be changed before match start');
      }

      const readyError = await updateCallerRow({ is_ready: body.is_ready }, false);

      if (readyError) {
        logger.error('Failed to update ready state', readyError);
        throw new ApiError('INTERNAL_ERROR', 'Could not update ready state');
      }

      const swept = await maybeSweepStaleOpponent();
      if (swept) {
        return NextResponse.json(swept);
      }

      return NextResponse.json({ status: 'updated', is_ready: body.is_ready });
    }

    if (!Array.isArray(body.wordsTyped)) {
      throw new ApiError('VALIDATION_FAILED', 'Missing typed words payload');
    }

    if (match.state === 'completed') {
      return NextResponse.json({ status: 'already_completed', results: players });
    }

    if (playerRow.is_finished) {
      const touchError = await updateCallerRow({}, false);
      if (touchError) {
        logger.warn('Failed to record finished-player heartbeat', touchError);
      }

      const swept = await maybeSweepStaleOpponent();
      if (swept) {
        return NextResponse.json({
          ...swept,
          wpm: playerRow.wpm ?? 0,
          accuracy: playerRow.accuracy ?? 100,
          progress: playerRow.progress ?? 0,
        });
      }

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

    const updateError = await updateCallerRow(updatePayload, true);

    if (updateError) {
      logger.error('Failed to update multiplayer progress', updateError);
      throw new ApiError('INTERNAL_ERROR', 'Could not update match progress');
    }

    const swept = await maybeSweepStaleOpponent();
    if (swept) {
      return NextResponse.json({
        ...swept,
        wpm: scored.wpm,
        accuracy: scored.accuracy,
        progress: scored.progress,
      });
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
