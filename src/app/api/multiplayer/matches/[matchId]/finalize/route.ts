import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { ApiError, createRateLimitApiError, withApiHandler } from '@/lib/apiHandler';
import { checkRateLimit, generalLimiter, getRateLimitIdentifier } from '@/lib/ratelimit';
import { canFinalizeMatch, isValidMatchId } from '@/lib/multiplayerValidation';
import { logger } from '@/lib/logger';

interface FinalizeParams {
  matchId: string;
}

/**
 * @swagger
 * /api/multiplayer/matches/{matchId}/finalize:
 *   post:
 *     summary: Finalize a completed ranked match and settle ELO
 *     description: Delegates all scoring/ELO logic to the finalize_ranked_match Postgres RPC; response shape is whatever that RPC returns.
 *     tags: [Multiplayer]
 *     security:
 *       - supabaseSession: []
 *     parameters:
 *       - in: path
 *         name: matchId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: RPC result (shape defined by finalize_ranked_match)
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *       400:
 *         description: Missing matchId
 *       401:
 *         description: Not authenticated
 *       500:
 *         description: RPC call failed
 */
export const POST = withApiHandler<FinalizeParams>(
  async (request, { params }) => {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      throw new ApiError('UNAUTHORIZED', 'Unauthorized');
    }

    const rateLimitResult = await checkRateLimit(
      generalLimiter,
      getRateLimitIdentifier(request, user.id),
      60
    );
    if (!rateLimitResult.success) {
      throw createRateLimitApiError(rateLimitResult);
    }

    const { matchId } = await params;

    if (!isValidMatchId(matchId)) {
      throw new ApiError('VALIDATION_FAILED', 'Invalid match id');
    }

    const adminClient = createAdminClient();
    const [{ data: match, error: matchError }, { data: players, error: playersError }] =
      await Promise.all([
        adminClient
          .from('multiplayer_matches')
          .select('id, state, duration, started_at')
          .eq('id', matchId)
          .maybeSingle(),
        adminClient
          .from('multiplayer_match_players')
          .select('user_id, is_finished, result')
          .eq('match_id', matchId),
      ]);

    if (matchError || !match) {
      throw new ApiError('NOT_FOUND', 'Match not found');
    }

    if (playersError || !players || !players.some((p) => p.user_id === user.id)) {
      throw new ApiError('FORBIDDEN', 'Not a participant in this match');
    }

    if (match.state === 'completed') {
      return NextResponse.json({ status: 'already_completed', results: players });
    }

    const readiness = canFinalizeMatch({
      state: match.state,
      startedAt: match.started_at,
      duration: match.duration ?? 30,
      players,
    });

    if (!readiness.allowed) {
      throw new ApiError(readiness.status === 409 ? 'CONFLICT' : 'BAD_REQUEST', readiness.error);
    }

    const { data, error } = await adminClient.rpc('finalize_ranked_match', {
      p_match_id: matchId,
    });

    if (error) {
      logger.error('Failed to finalize match', error);
      throw new ApiError('INTERNAL_ERROR', 'Could not finalize match');
    }

    return NextResponse.json(data ?? { status: 'unknown' });
  },
  { noStore: true, checkOrigin: true }
);
