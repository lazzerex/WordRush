import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { verifyOrigin } from '@/lib/apiHandler';
import {
  checkRateLimit,
  createRateLimitResponse,
  generalLimiter,
  getRateLimitIdentifier,
} from '@/lib/ratelimit';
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
export async function POST(request: Request, { params }: { params: Promise<AbandonParams> }) {
  if (!verifyOrigin(request)) {
    return NextResponse.json({ error: 'Origin check failed' }, { status: 403 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const rateLimitResult = await checkRateLimit(
    generalLimiter,
    getRateLimitIdentifier(request, user.id),
    60
  );
  if (!rateLimitResult.success) {
    return createRateLimitResponse(rateLimitResult);
  }

  const { matchId } = await params;

  if (!isValidMatchId(matchId)) {
    return NextResponse.json({ error: 'Invalid match id' }, { status: 400 });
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
    return NextResponse.json({ error: 'Match not found' }, { status: 404 });
  }

  if (playerError || !playerRow) {
    return NextResponse.json({ error: 'Not a participant in this match' }, { status: 403 });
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
      return NextResponse.json({ error: 'Could not forfeit match' }, { status: 500 });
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
    return NextResponse.json({ error: 'Could not abandon match' }, { status: 500 });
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
}
