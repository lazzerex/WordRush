import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { ApiError, createRateLimitApiError, withApiHandler } from '@/lib/apiHandler';
import { checkRateLimit, generalLimiter, getRateLimitIdentifier } from '@/lib/ratelimit';
import { isCountdownElapsed, isValidMatchId } from '@/lib/multiplayerValidation';
import { logger } from '@/lib/logger';

interface StartGameParams {
  matchId: string;
}

/**
 * @swagger
 * /api/multiplayer/matches/{matchId}/start-game:
 *   post:
 *     summary: Transition a match from countdown to in-progress
 *     description: Only updates the row if it's currently in the countdown state.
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
 *         description: Game started
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   enum: [game_started]
 *       400:
 *         description: Missing matchId
 *       401:
 *         description: Not authenticated
 *       500:
 *         description: Internal server error
 */
export const POST = withApiHandler<StartGameParams>(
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
    const [{ data: match, error: matchError }, { data: participant, error: participantError }] =
      await Promise.all([
        adminClient
          .from('multiplayer_matches')
          .select('id, state, countdown_started_at')
          .eq('id', matchId)
          .maybeSingle(),
        adminClient
          .from('multiplayer_match_players')
          .select('match_id')
          .eq('match_id', matchId)
          .eq('user_id', user.id)
          .maybeSingle(),
      ]);

    if (matchError || !match) {
      throw new ApiError('NOT_FOUND', 'Match not found');
    }

    if (participantError || !participant) {
      throw new ApiError('FORBIDDEN', 'Not a participant in this match');
    }

    if (match.state === 'in-progress') {
      return NextResponse.json({ status: 'game_started' });
    }

    if (match.state !== 'countdown') {
      throw new ApiError('CONFLICT', 'Match is not in countdown state');
    }

    if (!isCountdownElapsed(match.countdown_started_at)) {
      throw new ApiError('BAD_REQUEST', 'Countdown has not finished yet');
    }

    const { error: updateError } = await adminClient
      .from('multiplayer_matches')
      .update({
        state: 'in-progress',
        started_at: new Date().toISOString(),
      })
      .eq('id', matchId)
      .eq('state', 'countdown');

    if (updateError) {
      logger.error('Failed to start game', updateError);
      throw new ApiError('INTERNAL_ERROR', 'Could not start game');
    }

    return NextResponse.json({ status: 'game_started' });
  },
  { noStore: true, checkOrigin: true }
);
