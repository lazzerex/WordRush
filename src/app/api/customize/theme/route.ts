import { NextResponse } from 'next/server';
import { ApiError, withApiHandler } from '@/lib/apiHandler';
import { logger } from '@/lib/logger';
import { checkRateLimit, generalLimiter, getRateLimitIdentifier } from '@/lib/ratelimit';
import { canActivateTheme, parseThemeIdPayload } from '@/lib/shopValidation';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

export const POST = withApiHandler(
  async (request) => {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      throw new ApiError('UNAUTHORIZED', 'Authentication required');
    }

    const rateLimitResult = await checkRateLimit(
      generalLimiter,
      getRateLimitIdentifier(request, user.id),
      60
    );
    if (!rateLimitResult.success) {
      const retryAfter = rateLimitResult.reset
        ? Math.max(1, Math.ceil((rateLimitResult.reset - Date.now()) / 1000))
        : 60;
      throw new ApiError('RATE_LIMITED', rateLimitResult.error, { retryAfter });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new ApiError('BAD_REQUEST', 'Invalid JSON body');
    }

    const parsed = parseThemeIdPayload(body);
    if (!parsed.valid) {
      throw new ApiError('VALIDATION_FAILED', parsed.error);
    }

    const adminClient = createAdminClient();
    const { data: theme, error: themeError } = await adminClient
      .from('themes')
      .select('id, is_default')
      .eq('id', parsed.themeId)
      .maybeSingle();

    if (themeError) {
      logger.error('Failed to look up theme for activation', themeError);
      throw new ApiError('INTERNAL_ERROR', 'Failed to activate theme');
    }

    if (!theme) {
      throw new ApiError('NOT_FOUND', 'Theme not found');
    }

    let ownsTheme = Boolean(theme.is_default);
    if (!ownsTheme) {
      const { data: userTheme, error: ownershipError } = await adminClient
        .from('user_themes')
        .select('theme_id')
        .eq('user_id', user.id)
        .eq('theme_id', theme.id)
        .maybeSingle();

      if (ownershipError) {
        logger.error('Failed to verify theme ownership', ownershipError);
        throw new ApiError('INTERNAL_ERROR', 'Failed to activate theme');
      }

      ownsTheme = canActivateTheme(theme, Boolean(userTheme));
    }

    if (!ownsTheme) {
      throw new ApiError('FORBIDDEN', 'You need to purchase this theme first');
    }

    const { error: upsertError } = await adminClient.from('user_settings').upsert(
      {
        user_id: user.id,
        active_theme_id: theme.id,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    );

    if (upsertError) {
      logger.error('Failed to update active theme setting', upsertError);
      throw new ApiError('INTERNAL_ERROR', 'Failed to activate theme');
    }

    return NextResponse.json({
      success: true,
      data: {
        activeThemeId: theme.id,
      },
    });
  },
  { noStore: true, checkOrigin: true }
);
