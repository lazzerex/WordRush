import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { ApiError, createRateLimitApiError, withApiHandler } from '@/lib/apiHandler';
import { checkRateLimit, generalLimiter, getRateLimitIdentifier } from '@/lib/ratelimit';
import { logger } from '@/lib/logger';

/**
 * @swagger
 * /api/multiplayer/queue:
 *   post:
 *     summary: Join the ranked matchmaking queue
 *     description: Matches within ±200 ELO of the caller via the enqueue_ranked_match RPC. Returns immediately with match details if a match was found, otherwise the caller stays queued.
 *     tags: [Multiplayer]
 *     security:
 *       - supabaseSession: []
 *     responses:
 *       200:
 *         description: Either matched immediately or queued
 *         content:
 *           application/json:
 *             schema:
 *               oneOf:
 *                 - type: object
 *                   properties:
 *                     status:
 *                       type: string
 *                       enum: [matched]
 *                     matchId:
 *                       type: string
 *                     duration:
 *                       type: integer
 *                     wordSequence:
 *                       type: array
 *                       items:
 *                         type: string
 *                 - type: object
 *                   properties:
 *                     status:
 *                       type: string
 *                       enum: [queued]
 *       401:
 *         description: Not authenticated
 *       500:
 *         description: Internal server error
 */
export const POST = withApiHandler(
  async (request) => {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError) {
      logger.error('Failed to fetch user during queue POST', authError);
      throw new ApiError('INTERNAL_ERROR', 'Unable to authenticate');
    }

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

    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('elo_rating')
      .eq('id', user.id)
      .single();

    if (profileError) {
      logger.warn('Profile lookup failed, falling back to default elo', profileError);
    }

    const elo = profile?.elo_rating ?? 1000;
    const ELO_RANGE = 200;
    const minElo = elo - ELO_RANGE;
    const maxElo = elo + ELO_RANGE;

    const adminClient = createAdminClient();
    const { data, error } = await adminClient.rpc('enqueue_ranked_match', {
      p_user_id: user.id,
      p_min_elo: minElo,
      p_max_elo: maxElo,
    });

    if (error) {
      logger.error('Failed to enqueue ranked match', error);
      throw new ApiError('INTERNAL_ERROR', 'Could not enqueue match');
    }

    if (data && data.length > 0 && data[0].match_id) {
      const matchId = data[0].match_id;

      const { data: match, error: matchError } = await adminClient
        .from('multiplayer_matches')
        .select('id, duration, word_sequence')
        .eq('id', matchId)
        .single();

      if (matchError || !match) {
        logger.error('Failed to fetch match after queue', matchError);
        throw new ApiError('INTERNAL_ERROR', 'Match created but could not fetch details');
      }

      return NextResponse.json({
        status: 'matched',
        matchId: match.id,
        duration: match.duration,
        wordSequence: match.word_sequence,
      });
    }

    return NextResponse.json({ status: 'queued' });
  },
  { noStore: true, checkOrigin: true }
);

/**
 * @swagger
 * /api/multiplayer/queue:
 *   delete:
 *     summary: Leave the ranked matchmaking queue
 *     tags: [Multiplayer]
 *     security:
 *       - supabaseSession: []
 *     responses:
 *       200:
 *         description: Removed from queue
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   enum: [cancelled]
 *       401:
 *         description: Not authenticated
 *       500:
 *         description: Internal server error
 */
export const DELETE = withApiHandler(
  async (request) => {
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

    const adminClient = createAdminClient();
    const { error } = await adminClient.from('multiplayer_queue').delete().eq('user_id', user.id);

    if (error) {
      logger.error('Failed to cancel queue entry', error);
      throw new ApiError('INTERNAL_ERROR', 'Could not cancel queue');
    }

    return NextResponse.json({ status: 'cancelled' });
  },
  { noStore: true, checkOrigin: true }
);
