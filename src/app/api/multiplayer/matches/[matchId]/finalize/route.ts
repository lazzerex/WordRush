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
export async function POST(request: Request, { params }: { params: Promise<FinalizeParams> }) {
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
    return NextResponse.json({ error: 'Match not found' }, { status: 404 });
  }

  if (playersError || !players || !players.some((p) => p.user_id === user.id)) {
    return NextResponse.json({ error: 'Not a participant in this match' }, { status: 403 });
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
    return NextResponse.json({ error: readiness.error }, { status: readiness.status });
  }

  const { data, error } = await adminClient.rpc('finalize_ranked_match', {
    p_match_id: matchId,
  });

  if (error) {
    logger.error('Failed to finalize match', error);
    return NextResponse.json({ error: 'Could not finalize match' }, { status: 500 });
  }

  return NextResponse.json(data ?? { status: 'unknown' });
}
