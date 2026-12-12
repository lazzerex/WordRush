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
export async function POST(request: Request, { params }: { params: Promise<StartGameParams> }) {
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
    return NextResponse.json({ error: 'Match not found' }, { status: 404 });
  }

  if (participantError || !participant) {
    return NextResponse.json({ error: 'Not a participant in this match' }, { status: 403 });
  }

  if (match.state === 'in-progress') {
    return NextResponse.json({ status: 'game_started' });
  }

  if (match.state !== 'countdown') {
    return NextResponse.json({ error: 'Match is not in countdown state' }, { status: 409 });
  }

  if (!isCountdownElapsed(match.countdown_started_at)) {
    return NextResponse.json({ error: 'Countdown has not finished yet' }, { status: 400 });
  }

  // Update match state to in-progress
  const { error: updateError } = await adminClient
    .from('multiplayer_matches')
    .update({
      state: 'in-progress',
      started_at: new Date().toISOString(),
    })
    .eq('id', matchId)
    .eq('state', 'countdown'); // Only update if in countdown

  if (updateError) {
    logger.error('Failed to start game', updateError);
    return NextResponse.json({ error: 'Could not start game' }, { status: 500 });
  }

  return NextResponse.json({ status: 'game_started' });
}
