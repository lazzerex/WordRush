import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { ApiError, createRateLimitApiError, withApiHandler } from '@/lib/apiHandler';
import { checkRateLimit, generalLimiter, getRateLimitIdentifier } from '@/lib/ratelimit';
import { isValidMatchId } from '@/lib/multiplayerValidation';
import { logger } from '@/lib/logger';

interface AbandonParams {
  matchId: string;
}

/**
 * @swagger
 * /api/multiplayer/matches/{matchId}/abandon:
 *   post:
 *     summary: Abandon an in-progress ranked match
 *     description: Marks the match completed so it stops being resurfaced as an active assignment. No-op if already completed.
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
 *         description: Match marked abandoned
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   enum: [abandoned]
 *       400:
 *         description: Missing matchId
 *       401:
 *         description: Not authenticated
 *       403:
 *         description: Caller is not a participant in this match
 *       500:
 *         description: Internal server error
 */
export const POST = withApiHandler<AbandonParams>(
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
    const [{ data: match, error: matchError }, { data: playerRow, error: playerError }] =
      await Promise.all([
        adminClient.from('multiplayer_matches').select('id, state').eq('id', matchId).maybeSingle(),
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

    if (playerError || !playerRow) {
      throw new ApiError('FORBIDDEN', 'Not a participant in this match');
    }

    if (match.state === 'completed') {
      return NextResponse.json({ status: 'already_completed' });
    }

    const settleForfeit = async () => {
      const { data: forfeitResults, error: forfeitError } = await adminClient.rpc(
        'forfeit_ranked_match',
        {
          p_match_id: matchId,
          p_forfeiting_user_id: user.id,
        }
      );

      if (forfeitError) {
        logger.error('Failed to settle forfeit on abandon', forfeitError);
        throw new ApiError('INTERNAL_ERROR', 'Could not forfeit match');
      }

      return NextResponse.json({ status: 'forfeited', results: forfeitResults ?? [] });
    };

    if (match.state === 'in-progress') {
      return settleForfeit();
    }

    const { data: updatedRows, error: updateError } = await adminClient
      .from('multiplayer_matches')
      .update({ state: 'completed', completed_at: new Date().toISOString() })
      .eq('id', matchId)
      .in('state', ['waiting', 'pending', 'countdown'])
      .select('id');

    if (updateError) {
      logger.error('Failed to abandon match', updateError);
      throw new ApiError('INTERNAL_ERROR', 'Could not abandon match');
    }

    if (!updatedRows || updatedRows.length === 0) {
      const { data: latestMatch } = await adminClient
        .from('multiplayer_matches')
        .select('state')
        .eq('id', matchId)
        .maybeSingle();

      if (latestMatch?.state === 'in-progress') {
        return settleForfeit();
      }

      return NextResponse.json({ status: 'already_completed' });
    }

    return NextResponse.json({ status: 'abandoned' });
  },
  { noStore: true, checkOrigin: true }
);
