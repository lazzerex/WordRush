import { NextResponse } from 'next/server';
import type { DurationOption } from '@/components/TypingTest/types';
import { DURATION_OPTIONS } from '@/constants/testConfig';
import { ApiError, createRateLimitApiError, withApiHandler } from '@/lib/apiHandler';
import { checkRateLimit, generalLimiter, getRateLimitIdentifier } from '@/lib/ratelimit';
import { createClient } from '@/lib/supabase/server';
import { issueTypingSession } from '@/lib/typingSession';

const LANGUAGE_REGEX = /^[a-z]{2,8}$/i;

/**
 * @swagger
 * /api/typing-session:
 *   post:
 *     summary: Issue a server-generated typing test session and word list
 *     tags: [Results]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [duration]
 *             properties:
 *               duration:
 *                 type: integer
 *                 enum: [15, 30, 60, 120]
 *               language:
 *                 type: string
 *                 default: en
 *               theme:
 *                 type: string
 *     responses:
 *       200:
 *         description: Session initialized
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 sessionId:
 *                   type: string
 *                   format: uuid
 *                 wordList:
 *                   type: array
 *                   items:
 *                     type: string
 *                 duration:
 *                   type: integer
 *                 language:
 *                   type: string
 *                 serverStartTime:
 *                   type: number
 *       400:
 *         description: Invalid duration, language, or request body
 *       403:
 *         description: Origin check failed
 *       429:
 *         description: Rate limit exceeded
 *       503:
 *         description: Word pool empty or session store unavailable
 */
export const POST = withApiHandler(
  async (request) => {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    const identifier = getRateLimitIdentifier(request, user?.id);
    const rateLimitResult = await checkRateLimit(generalLimiter, identifier, 60);
    if (!rateLimitResult.success) {
      throw createRateLimitApiError(rateLimitResult);
    }

    let body: Record<string, unknown> = {};
    try {
      const parsed = await request.json();
      if (parsed && typeof parsed === 'object') {
        body = parsed as Record<string, unknown>;
      }
    } catch {
      throw new ApiError('BAD_REQUEST', 'Invalid request body');
    }

    const duration = body.duration;
    if (
      typeof duration !== 'number' ||
      !DURATION_OPTIONS.includes(duration as (typeof DURATION_OPTIONS)[number])
    ) {
      throw new ApiError('VALIDATION_FAILED', 'Invalid duration. Must be 15, 30, 60, or 120');
    }

    const rawLanguage = typeof body.language === 'string' ? body.language.trim() : 'en';
    const language = rawLanguage || 'en';
    if (!LANGUAGE_REGEX.test(language)) {
      throw new ApiError('VALIDATION_FAILED', 'Invalid language');
    }

    const rawTheme = typeof body.theme === 'string' ? body.theme.trim() : '';
    const theme = rawTheme.length > 0 && rawTheme.length <= 64 ? rawTheme : 'monkeytype-inspired';

    const result = await issueTypingSession({
      supabase,
      userId: user?.id ?? null,
      duration: duration as DurationOption,
      language,
      theme,
    });

    if (!result.ok) {
      throw new ApiError(
        result.status === 503 ? 'SERVICE_UNAVAILABLE' : 'INTERNAL_ERROR',
        result.error
      );
    }

    return NextResponse.json(result.session);
  },
  { noStore: true, checkOrigin: true }
);
