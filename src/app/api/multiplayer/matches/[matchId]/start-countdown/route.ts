import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { ApiError, createRateLimitApiError, withApiHandler } from '@/lib/apiHandler';
import { checkRateLimit, generalLimiter, getRateLimitIdentifier } from '@/lib/ratelimit';
import { isValidMatchId } from '@/lib/multiplayerValidation';
import { logger } from '@/lib/logger';

interface StartCountdownParams {
  matchId: string;
}

/**
 * @swagger
 * /api/multiplayer/matches/{matchId}/start-countdown:
 *   post:
 *     summary: Transition a match from waiting/pending to countdown
 *     description: Requires both players to be marked is_ready; only updates the row if it's still in a pre-game state.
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
 *         description: Countdown started
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   enum: [countdown_started]
 *       400:
 *         description: Missing matchId, match doesn't have exactly 2 players, or not all players ready
 *       401:
 *         description: Not authenticated
 *       500:
 *         description: Internal server error
 */
export const POST = withApiHandler<StartCountdownParams>(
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

    const { data: players, error: playersError } = await adminClient
      .from('multiplayer_match_players')
      .select('user_id, is_ready')
      .eq('match_id', matchId);

    if (playersError || !players || players.length !== 2) {
      throw new ApiError('BAD_REQUEST', 'Invalid match state');
    }

    if (!players.some((p) => p.user_id === user.id)) {
      throw new ApiError('FORBIDDEN', 'Not a participant in this match');
    }

    const allReady = players.every((p) => p.is_ready);

    if (!allReady) {
      throw new ApiError('BAD_REQUEST', 'Not all players are ready');
    }

    const { error: updateError } = await adminClient
      .from('multiplayer_matches')
      .update({
        state: 'countdown',
        countdown_started_at: new Date().toISOString(),
      })
      .eq('id', matchId)
      .in('state', ['waiting', 'pending']);

    if (updateError) {
      logger.error('Failed to start countdown', updateError);
      throw new ApiError('INTERNAL_ERROR', 'Could not start countdown');
    }

    return NextResponse.json({ status: 'countdown_started' });
  },
  { noStore: true, checkOrigin: true }
);
