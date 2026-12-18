import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { NextRequest, NextResponse } from 'next/server';
import { LRUCache } from 'lru-cache';
import { addToLeaderboardCache } from '@/services/leaderboardCacheService';
import { checkRateLimit, getRateLimitIdentifier, testSubmissionLimiter } from '@/lib/ratelimit';
import {
  deleteTypingSession,
  getTypingSession,
  parseRedisJson,
  updateUserStreak,
} from '@/lib/session';
import { isRedisConfigured, redis } from '@/lib/redis';
import {
  computeSubmissionFingerprint,
  evaluateIdempotencyState,
  normalizeTypingText,
  scoreTypingSubmission,
  validateServerSessionSubmission,
  validateSubmitResultPayload,
  type IdempotencyRecord,
  type SubmitResultKeystroke,
} from '@/lib/submitResultValidation';
import { verifyOrigin } from '@/lib/apiHandler';
import { logger } from '@/lib/logger';

interface SubmitResultRequest {
  sessionId?: string;
  testId?: string;
  keystrokes: SubmitResultKeystroke[];
  wordsTyped: string[];
  expectedWords?: string[];
  duration: number;
  startTime: number;
  theme?: string;
  language?: string;
}

const IDEMPOTENCY_TTL_SECONDS = 86400;
const memoryIdempotency = new LRUCache<string, IdempotencyRecord>({
  max: 10000,
  ttl: IDEMPOTENCY_TTL_SECONDS * 1000,
});

async function getIdempotencyRecord(key: string): Promise<IdempotencyRecord | null> {
  if (!isRedisConfigured()) {
    return memoryIdempotency.get(key) ?? null;
  }

  try {
    const raw = await redis.get<IdempotencyRecord | string>(key);
    if (raw == null) {
      return null;
    }
    if (raw === '1') {
      return { status: 'completed', fingerprint: '' };
    }
    return parseRedisJson<IdempotencyRecord>(raw);
  } catch (error) {
    logger.error('[Idempotency] Failed to read record:', error);
    return null;
  }
}

async function claimIdempotencyKey(key: string, fingerprint: string): Promise<boolean> {
  const pending: IdempotencyRecord = { status: 'pending', fingerprint };
  if (!isRedisConfigured()) {
    if (memoryIdempotency.has(key)) {
      return false;
    }
    memoryIdempotency.set(key, pending);
    return true;
  }

  try {
    const wasSet = await redis.set(key, JSON.stringify(pending), {
      ex: IDEMPOTENCY_TTL_SECONDS,
      nx: true,
    });
    return Boolean(wasSet);
  } catch (error) {
    logger.error('[Idempotency] Failed to claim key:', error);
    return true;
  }
}

async function completeIdempotencyKey(
  key: string,
  fingerprint: string,
  response: Record<string, unknown>
): Promise<void> {
  const completed: IdempotencyRecord = { status: 'completed', fingerprint, response };
  if (!isRedisConfigured()) {
    memoryIdempotency.set(key, completed);
    return;
  }

  try {
    await redis.set(key, JSON.stringify(completed), { ex: IDEMPOTENCY_TTL_SECONDS });
  } catch (error) {
    logger.error('[Idempotency] Failed to persist completed record:', error);
  }
}

/**
 * @swagger
 * /api/submit-result:
 *   post:
 *     summary: Submit a completed typing test for server-side validation and scoring
 *     description: >
 *       Recomputes WPM/accuracy server-side from raw keystrokes rather than trusting client-reported
 *       values, and runs anti-cheat checks (timing bounds, keystroke rate, backspace ratio, replay
 *       protection via Redis SET NX on testId). Awards WRCoins and updates the daily streak and
 *       leaderboard cache on success.
 *     tags: [Results]
 *     security:
 *       - supabaseSession: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [sessionId, keystrokes, wordsTyped, duration, startTime]
 *             properties:
 *               sessionId:
 *                 type: string
 *                 format: uuid
 *                 description: Server-issued UUID v4 from /api/typing-session used for session lookup and idempotency.
 *               testId:
 *                 type: string
 *                 format: uuid
 *                 description: Legacy alias for sessionId.
 *               keystrokes:
 *                 type: array
 *                 items:
 *                   type: object
 *                   properties:
 *                     timestamp:
 *                       type: number
 *                     key:
 *                       type: string
 *                     wordIndex:
 *                       type: integer
 *                     isCorrect:
 *                       type: boolean
 *               wordsTyped:
 *                 type: array
 *                 items:
 *                   type: string
 *               expectedWords:
 *                 type: array
 *                 items:
 *                   type: string
 *               duration:
 *                 type: integer
 *                 description: Test duration in seconds
 *               startTime:
 *                 type: number
 *                 description: Client epoch ms when the test started
 *               theme:
 *                 type: string
 *               language:
 *                 type: string
 *                 default: en
 *     responses:
 *       200:
 *         description: Result accepted and scored
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 data:
 *                   type: object
 *                   properties:
 *                     id:
 *                       type: string
 *                     testId:
 *                       type: string
 *                     wpm:
 *                       type: integer
 *                     accuracy:
 *                       type: integer
 *                     coinsEarned:
 *                       type: integer
 *                     totalCoins:
 *                       type: integer
 *                       nullable: true
 *                     streak:
 *                       type: object
 *                       nullable: true
 *                       properties:
 *                         currentStreak:
 *                           type: integer
 *                         longestStreak:
 *                           type: integer
 *       400:
 *         description: Missing/invalid fields, expired session, or failed anti-cheat validation (implausible timing/WPM/keystroke pattern)
 *       401:
 *         description: Not authenticated
 *       409:
 *         description: Idempotency conflict - sessionId reused with a different payload
 *       429:
 *         description: Too many submissions (20/min per user)
 *       500:
 *         description: Internal server error
 */
export async function POST(request: NextRequest) {
  let replayKey: string | null = null;
  let replayKeyClaimed = false;
  let resultPersisted = false;

  const releaseReplayKey = async () => {
    if (!replayKey || !replayKeyClaimed || resultPersisted) {
      return;
    }
    replayKeyClaimed = false;
    if (!isRedisConfigured()) {
      memoryIdempotency.delete(replayKey);
      return;
    }
    try {
      await redis.del(replayKey);
    } catch (delError) {
      logger.error('[ReplayProtection] Failed to release test ID:', delError);
    }
  };

  try {
    if (!verifyOrigin(request)) {
      return NextResponse.json({ error: 'Origin check failed' }, { status: 403 });
    }

    const supabase = await createClient();
    const adminClient = createAdminClient();

    // Verify user authentication
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized - Please log in' }, { status: 401 });
    }

    // Check rate limit (20 submissions per minute per user)
    const identifier = getRateLimitIdentifier(request, user.id);
    const rateLimitResult = await checkRateLimit(testSubmissionLimiter, identifier, 20);

    if (!rateLimitResult.success) {
      return NextResponse.json(
        {
          error: 'Too many test submissions. Please wait a moment before trying again.',
          limit: rateLimitResult.limit,
          reset: rateLimitResult.reset,
        },
        {
          status: 429,
          headers: {
            'X-RateLimit-Limit': String(rateLimitResult.limit || 0),
            'X-RateLimit-Remaining': String(rateLimitResult.remaining || 0),
            'X-RateLimit-Reset': String(rateLimitResult.reset || 0),
          },
        }
      );
    }

    let body: Record<string, unknown>;
    try {
      const parsed = await request.json();
      if (!parsed || typeof parsed !== 'object') {
        return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
      }
      body = parsed as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
    }

    const payloadValidation = validateSubmitResultPayload(body);
    if (!payloadValidation.valid) {
      return NextResponse.json({ error: payloadValidation.error }, { status: 400 });
    }

    const sessionId = payloadValidation.sessionId;
    const {
      keystrokes,
      wordsTyped,
      expectedWords,
      duration,
      startTime,
      theme,
      language = 'en',
    } = body as unknown as SubmitResultRequest;

    const normalizedWordsTyped = wordsTyped.map(normalizeTypingText);
    const normalizedExpectedWords = expectedWords?.map(normalizeTypingText);

    const fingerprint = computeSubmissionFingerprint(user.id, {
      sessionId,
      duration,
      language,
      wordsTyped: normalizedWordsTyped,
      keystrokes,
    });

    replayKey = `test:${user.id}:${sessionId}`;
    const existingRecord = await getIdempotencyRecord(replayKey);
    const idempotencyDecision = evaluateIdempotencyState(existingRecord, fingerprint);
    if (idempotencyDecision.action === 'replay') {
      return NextResponse.json(idempotencyDecision.response, {
        headers: { 'Cache-Control': 'no-store' },
      });
    }
    if (idempotencyDecision.action === 'conflict') {
      return NextResponse.json({ error: idempotencyDecision.error }, { status: 409 });
    }

    const now = Date.now();
    const session = await getTypingSession(sessionId);
    const sessionCheck = validateServerSessionSubmission({
      session,
      userId: user.id,
      duration,
      language,
      wordsTyped: normalizedWordsTyped,
      expectedWords: normalizedExpectedWords,
      now,
    });

    if (!sessionCheck.valid) {
      return NextResponse.json({ error: sessionCheck.error }, { status: sessionCheck.status });
    }

    const authoritativeExpectedWords = sessionCheck.expectedWords;
    const serverStartTime = session!.startTime;

    // Verify keystroke timestamps are sequential and within test duration

    if (keystrokes.length === 0) {
      logger.info('[Validation] No keystrokes recorded - skipping timing validation');
    }

    const sortedKeystrokes = [...keystrokes].sort((a, b) => a.timestamp - b.timestamp);
    const firstKeystroke = sortedKeystrokes[0]?.timestamp || serverStartTime;
    const lastKeystroke =
      sortedKeystrokes[sortedKeystrokes.length - 1]?.timestamp || serverStartTime;
    const effectiveStartTime = Math.max(serverStartTime, Math.min(startTime, firstKeystroke));

    const expectedDurationMs = duration * 1000;
    const BASE_TOLERANCE = 20000; // 20 seconds base tolerance
    const SCALE_TOLERANCE = 0.2; // 20% of test duration
    const toleranceMs = Math.max(BASE_TOLERANCE, Math.round(expectedDurationMs * SCALE_TOLERANCE));
    const actualDurationFromKeystrokes = lastKeystroke - effectiveStartTime;

    // Log timing info for debugging
    logger.info('[Timing] Start time:', new Date(effectiveStartTime).toISOString());
    logger.info('[Timing] First keystroke:', new Date(firstKeystroke).toISOString());
    logger.info('[Timing] Last keystroke:', new Date(lastKeystroke).toISOString());
    logger.info('[Timing] Expected duration:', expectedDurationMs, 'ms');
    logger.info('[Timing] Actual duration:', actualDurationFromKeystrokes, 'ms');
    logger.info('[Timing] Tolerance:', toleranceMs, 'ms');

    if (actualDurationFromKeystrokes < -2000) {
      logger.error('[Timing] Keystrokes precede start time');
      return NextResponse.json(
        { error: 'Invalid timing - keystrokes precede recorded start time' },
        { status: 400 }
      );
    }

    // Allow keystrokes to start before recorded start (5s grace period for clock sync issues)
    if (
      keystrokes.length > 0 &&
      (firstKeystroke < startTime - 5000 || firstKeystroke < serverStartTime - 5000)
    ) {
      logger.error('[Timing] First keystroke too early:', {
        firstKeystroke: new Date(firstKeystroke).toISOString(),
        startTime: new Date(effectiveStartTime).toISOString(),
        difference: effectiveStartTime - firstKeystroke,
      });
      return NextResponse.json(
        { error: 'Invalid keystroke timestamps - test started too early' },
        { status: 400 }
      );
    }

    if (keystrokes.length > 0 && lastKeystroke > now + 5000) {
      return NextResponse.json(
        { error: 'Invalid keystroke timestamps - timestamps in the future' },
        { status: 400 }
      );
    }

    if (
      keystrokes.length > 0 &&
      lastKeystroke > effectiveStartTime + expectedDurationMs + toleranceMs
    ) {
      logger.error('[Timing] Last keystroke too late:', {
        lastKeystroke: new Date(lastKeystroke).toISOString(),
        expectedEnd: new Date(effectiveStartTime + expectedDurationMs).toISOString(),
        allowedEnd: new Date(effectiveStartTime + expectedDurationMs + toleranceMs).toISOString(),
        exceeded: lastKeystroke - (effectiveStartTime + expectedDurationMs + toleranceMs),
      });
      return NextResponse.json(
        { error: 'Invalid keystroke timestamps - test took too long' },
        { status: 400 }
      );
    }

    // keystroke gap validation (anti-timing attack)
    const keystrokeGaps = [];
    let suspiciouslyLongPauses = 0;

    if (keystrokes.length >= 10) {
      for (let i = 1; i < sortedKeystrokes.length; i++) {
        const current = sortedKeystrokes[i];
        const previous = sortedKeystrokes[i - 1];
        if (!current || !previous) continue;
        const gap = current.timestamp - previous.timestamp;
        keystrokeGaps.push(gap);

        if (gap > 10000) {
          suspiciouslyLongPauses++;
        }

        if (gap > 30000) {
          logger.error('[Keystroke] Extremely long pause detected:', gap, 'ms');
          return NextResponse.json(
            { error: 'Test session expired or invalid - please try again' },
            { status: 400 }
          );
        }
      }

      if (suspiciouslyLongPauses > 3) {
        logger.error('[Keystroke] Too many long pauses:', suspiciouslyLongPauses);
        return NextResponse.json(
          { error: 'Test contains too many long pauses - please maintain consistent typing' },
          { status: 400 }
        );
      }

      if (keystrokeGaps.length > 0) {
        const avgGap = keystrokeGaps.reduce((a, b) => a + b, 0) / keystrokeGaps.length;

        if (avgGap < 3 || avgGap > 5000) {
          logger.error('[Keystroke] Invalid average gap:', avgGap, 'ms');
          return NextResponse.json(
            { error: 'Invalid typing pattern detected - please type naturally' },
            { status: 400 }
          );
        }

        // Disabled: flagged fast/skilled typists as suspicious (their timing
        // variance is naturally lower). Re-enable once the threshold scales
        // with the user's typing speed instead of being a fixed value.
        // const timingVariance = calculateTimingVariance(sortedKeystrokes);
        // logger.info('[Debug] Timing variance:', timingVariance, 'ms');

        const testDurationMs = lastKeystroke - firstKeystroke;
        const keystrokesPerSecond =
          testDurationMs > 0 ? keystrokes.length / (testDurationMs / 1000) : 0;

        if (keystrokesPerSecond > 0 && (keystrokesPerSecond < 0.1 || keystrokesPerSecond > 100)) {
          logger.error('[Keystroke] Invalid keystroke rate:', keystrokesPerSecond, '/sec');
          return NextResponse.json({ error: 'Invalid typing speed detected' }, { status: 400 });
        }

        // Disabled: low gap-variance windows are also normal for consistent
        // skilled typists, not just bots - caused false positives. Re-enable
        // once the threshold is tuned per-skill-tier rather than fixed.
        // const burstThreshold = 3;
        // if (detectTypingBursts(keystrokeGaps, burstThreshold)) {
        //   logger.error('[Keystroke] Robotic burst pattern detected');
        //   return NextResponse.json(
        //     { error: 'Automated typing pattern detected' },
        //     { status: 400 }
        //   );
        // }
      }
    } else {
      logger.info('[Validation] Too few keystrokes to validate patterns - skipping');
    }

    //just keep some logs for this one
    if (
      keystrokes.length > 0 &&
      actualDurationFromKeystrokes > expectedDurationMs + toleranceMs + 5000
    ) {
      logger.warn(
        `Timing mismatch: keystroke duration ${actualDurationFromKeystrokes}ms exceeds expected ${expectedDurationMs}ms by a lot`
      );
    }

    // Server-side recalculation of stats
    const { wpm, accuracy, correctChars, incorrectChars } = scoreTypingSubmission(
      normalizedWordsTyped,
      authoritativeExpectedWords,
      duration
    );

    //Validate results are humanly possible
    if (wpm > 300) {
      return NextResponse.json(
        { error: 'WPM exceeds human capability (max 300 WPM)' },
        { status: 400 }
      );
    }

    if (wpm < 0 || accuracy < 0 || accuracy > 100) {
      return NextResponse.json({ error: 'Invalid calculated statistics' }, { status: 400 });
    }

    // keystroke anti-cheat validation
    const expectedKeystrokes = correctChars + incorrectChars;
    const keystrokeRatio =
      keystrokes.length > 0 ? keystrokes.length / (expectedKeystrokes || 1) : 1;
    if (keystrokes.length > 0 && (keystrokeRatio < 0.3 || keystrokeRatio > 10.0)) {
      return NextResponse.json({ error: 'Invalid keystroke-to-character ratio' }, { status: 400 });
    }

    const backspaceCount = keystrokes.filter((k) => k.key === 'Backspace').length;
    const backspaceRatio = keystrokes.length > 0 ? backspaceCount / keystrokes.length : 0;
    if (keystrokes.length >= 20 && backspaceRatio > 0.8) {
      return NextResponse.json({ error: 'Suspicious typing pattern' }, { status: 400 });
    }

    const claimed = await claimIdempotencyKey(replayKey, fingerprint);
    if (!claimed) {
      const racedRecord = await getIdempotencyRecord(replayKey);
      const racedDecision = evaluateIdempotencyState(racedRecord, fingerprint);
      if (racedDecision.action === 'replay') {
        return NextResponse.json(racedDecision.response, {
          headers: { 'Cache-Control': 'no-store' },
        });
      }
      return NextResponse.json(
        {
          error:
            racedDecision.action === 'conflict'
              ? racedDecision.error
              : 'Test result already submitted',
        },
        { status: 409 }
      );
    }
    replayKeyClaimed = true;

    //Insert validated result into database
    const { data, error } = (await adminClient
      .rpc('insert_validated_typing_result', {
        p_user_id: user.id,
        p_wpm: wpm,
        p_accuracy: accuracy,
        p_correct_chars: correctChars,
        p_incorrect_chars: incorrectChars,
        p_duration: duration,
        p_theme: theme || 'monkeytype-inspired',
        p_language: language,
      })
      .single()) as {
      data: {
        id: string;
        user_id: string;
        wpm: number;
        accuracy: number;
        correct_chars: number;
        incorrect_chars: number;
        duration: number;
        theme: string;
        created_at: string;
        language: string;
      } | null;
      error: any;
    };

    if (error) {
      await releaseReplayKey();
      logger.error('Database error inserting result:', error);
      return NextResponse.json({ error: 'Failed to save result' }, { status: 500 });
    }

    if (!data) {
      await releaseReplayKey();
      logger.error('No data returned from insert_validated_typing_result');
      return NextResponse.json(
        { error: 'Failed to save result - no data returned' },
        { status: 500 }
      );
    }

    resultPersisted = true;

    logger.info('[Success] Test result saved:', {
      testId: sessionId,
      user_id: user.id,
      wpm,
      accuracy,
      duration,
    });

    //Award WRCoins proportionally to performance and duration
    const baseMultiplier = duration > 0 ? duration / 7 : 0; // Scale roughly with legacy rewards
    const coinsEarned = baseMultiplier > 0 ? Math.max(0, Math.round(wpm * baseMultiplier)) : 0;

    let totalCoins: number | null = null;
    let profileUsername: string | null = null;
    let profileFetched = false;

    logger.info(`Calculated coins to award: ${coinsEarned} (WPM: ${wpm}, Duration: ${duration}s)`);

    if (coinsEarned > 0) {
      // Try using RPC function first
      const { error: coinsError } = await adminClient.rpc('add_coins', {
        user_uuid: user.id,
        amount: coinsEarned,
      });

      if (coinsError) {
        logger.error('Failed to award coins via RPC:', coinsError);
        logger.info('Attempting atomic fallback increment...');

        const { data: newBalance, error: incrementError } = await adminClient.rpc(
          'increment_user_coins',
          {
            p_user_id: user.id,
            p_amount: coinsEarned,
          }
        );

        if (incrementError) {
          logger.error('Failed to award coins via atomic fallback:', incrementError);
        } else {
          logger.info(
            `Successfully awarded ${coinsEarned} coins via atomic fallback to user ${user.id} (new balance: ${newBalance})`
          );
          totalCoins = newBalance ?? null;
        }
      } else {
        logger.info(`Successfully awarded ${coinsEarned} coins via RPC to user ${user.id}`);
        const { data: profileData, error: profileError } = await adminClient
          .from('profiles')
          .select('coins, username')
          .eq('id', user.id)
          .single();

        if (profileError) {
          logger.error('Failed to fetch updated coin balance:', profileError);
        } else {
          totalCoins = profileData?.coins ?? null;
          profileUsername = profileData?.username ?? null;
          profileFetched = true;
          logger.info(`User ${user.id} now has ${totalCoins} total coins`);
        }
      }
    } else {
      logger.info('No coins to award (coinsEarned = 0)');
    }

    if (totalCoins === null) {
      const { data: profileData, error: profileError } = await adminClient
        .from('profiles')
        .select('coins, username')
        .eq('id', user.id)
        .single();

      if (profileError) {
        logger.error('Failed to fetch coin balance post-result:', profileError);
      } else {
        totalCoins = profileData?.coins ?? null;
        profileUsername = profileData?.username ?? null;
        profileFetched = true;
      }
    }

    //Update Redis leaderboard cache
    try {
      if (!profileFetched) {
        const { data: profileData } = await adminClient
          .from('profiles')
          .select('username')
          .eq('id', user.id)
          .single();
        profileUsername = profileData?.username ?? null;
      }

      await addToLeaderboardCache({
        id: data.id,
        user_id: user.id,
        username: profileUsername || `User ${user.id.slice(0, 8)}`,
        wpm,
        accuracy,
        created_at: data.created_at || new Date().toISOString(),
        duration,
        language,
      });
    } catch (cacheError) {
      logger.error('Error updating leaderboard cache:', cacheError);
    }

    let streak = null;
    try {
      streak = await updateUserStreak(user.id);
    } catch (streakError) {
      logger.error('Error updating user streak:', streakError);
    }

    const responsePayload = {
      success: true,
      data: {
        ...data,
        sessionId,
        testId: sessionId,
        wpm,
        accuracy,
        coinsEarned,
        totalCoins,
        streak: streak
          ? {
              currentStreak: streak.currentStreak,
              longestStreak: streak.longestStreak,
            }
          : undefined,
      },
    };

    await completeIdempotencyKey(replayKey, fingerprint, responsePayload);
    await deleteTypingSession(sessionId);

    return NextResponse.json(responsePayload, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    await releaseReplayKey();
    logger.error('Error in submit-result API:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
