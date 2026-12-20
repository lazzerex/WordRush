import { NextResponse } from 'next/server';
import { ApiError, createRateLimitApiError, withApiHandler } from '@/lib/apiHandler';
import { logger } from '@/lib/logger';
import { checkRateLimit, generalLimiter, getRateLimitIdentifier } from '@/lib/ratelimit';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { DEFAULT_TEST_CUSTOMIZATION, sanitizeTestCustomization } from '@/lib/testCustomization';
import { DEFAULT_USER_SETTINGS, sanitizeUserAppSettings } from '@/lib/userSettings';

function isMissingPreferencesColumnError(
  error: { code?: string; message?: string } | null
): boolean {
  if (!error) {
    return false;
  }
  return (
    error.code === '42703' ||
    error.code === 'PGRST204' ||
    Boolean(error.message?.includes('preferences'))
  );
}

function asRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

/**
 * @swagger
 * /api/user/preferences:
 *   get:
 *     summary: Get the authenticated user's persisted typing and app preferences
 *     tags: [User]
 *     security:
 *       - supabaseSession: []
 *     responses:
 *       200:
 *         description: Sanitized user preferences
 *       401:
 *         description: Unauthorized
 *       429:
 *         description: Rate limit exceeded
 *   put:
 *     summary: Update the authenticated user's typing or app preferences
 *     tags: [User]
 *     security:
 *       - supabaseSession: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               test:
 *                 type: object
 *               settings:
 *                 type: object
 *     responses:
 *       200:
 *         description: Updated preferences saved
 *       400:
 *         description: Invalid request body
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: Origin check failed
 *       429:
 *         description: Rate limit exceeded
 */
export const GET = withApiHandler(
  async (request) => {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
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
    const { data, error } = await adminClient
      .from('user_settings')
      .select('preferences')
      .eq('user_id', user.id)
      .maybeSingle();

    if (error) {
      if (isMissingPreferencesColumnError(error)) {
        return NextResponse.json({
          success: true,
          data: {
            test: DEFAULT_TEST_CUSTOMIZATION,
            settings: DEFAULT_USER_SETTINGS,
          },
          persisted: false,
        });
      }
      logger.error('Failed to read user preferences:', error);
      throw new ApiError('INTERNAL_ERROR', 'Failed to load user preferences');
    }

    const prefs = asRecord(data?.preferences);
    return NextResponse.json({
      success: true,
      data: {
        test: sanitizeTestCustomization(prefs.test),
        settings: sanitizeUserAppSettings(prefs.settings),
      },
      persisted: true,
    });
  },
  { noStore: true }
);

export const PUT = withApiHandler(
  async (request) => {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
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

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      throw new ApiError('BAD_REQUEST', 'Invalid JSON body');
    }

    if (!isPlainObject(rawBody)) {
      throw new ApiError('VALIDATION_FAILED', 'Request body must be a JSON object');
    }

    const hasTest = rawBody.test !== undefined;
    const hasSettings = rawBody.settings !== undefined;
    if (!hasTest && !hasSettings) {
      throw new ApiError('VALIDATION_FAILED', 'Provide test or settings preferences to update');
    }
    if (hasTest && !isPlainObject(rawBody.test)) {
      throw new ApiError('VALIDATION_FAILED', 'Invalid test preferences object');
    }
    if (hasSettings && !isPlainObject(rawBody.settings)) {
      throw new ApiError('VALIDATION_FAILED', 'Invalid settings preferences object');
    }

    const sanitizedTest = hasTest ? sanitizeTestCustomization(rawBody.test) : null;
    const sanitizedSettings = hasSettings ? sanitizeUserAppSettings(rawBody.settings) : null;
    const adminClient = createAdminClient();

    const { data: existingRow, error: readError } = await adminClient
      .from('user_settings')
      .select('preferences')
      .eq('user_id', user.id)
      .maybeSingle();

    if (readError) {
      if (isMissingPreferencesColumnError(readError)) {
        return NextResponse.json({
          success: true,
          data: {
            test: sanitizedTest ?? DEFAULT_TEST_CUSTOMIZATION,
            settings: sanitizedSettings ?? DEFAULT_USER_SETTINGS,
          },
          persisted: false,
        });
      }
      logger.error('Failed to read existing user preferences:', readError);
      throw new ApiError('INTERNAL_ERROR', 'Failed to save user preferences');
    }

    const existingPrefs = asRecord(existingRow?.preferences);
    const nextTest = sanitizedTest ?? sanitizeTestCustomization(existingPrefs.test);
    const nextSettings = sanitizedSettings ?? sanitizeUserAppSettings(existingPrefs.settings);

    const mergedPreferences = {
      ...existingPrefs,
      test: nextTest,
      settings: nextSettings,
    };

    const { error: upsertError } = await adminClient.from('user_settings').upsert(
      {
        user_id: user.id,
        preferences: mergedPreferences,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    );

    if (upsertError) {
      if (isMissingPreferencesColumnError(upsertError)) {
        return NextResponse.json({
          success: true,
          data: {
            test: nextTest,
            settings: nextSettings,
          },
          persisted: false,
        });
      }
      logger.error('Failed to save user preferences:', upsertError);
      throw new ApiError('INTERNAL_ERROR', 'Failed to save user preferences');
    }

    return NextResponse.json({
      success: true,
      data: {
        test: nextTest,
        settings: nextSettings,
      },
      persisted: true,
    });
  },
  { noStore: true, checkOrigin: true }
);
