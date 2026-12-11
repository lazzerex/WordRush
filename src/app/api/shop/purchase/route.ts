import { NextResponse } from 'next/server';
import { ApiError, withApiHandler } from '@/lib/apiHandler';
import { logger } from '@/lib/logger';
import { checkRateLimit, getRateLimitIdentifier, purchaseLimiter } from '@/lib/ratelimit';
import { mapPurchaseThemeError, parseThemeIdPayload } from '@/lib/shopValidation';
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
      purchaseLimiter,
      getRateLimitIdentifier(request, user.id),
      10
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
    const { data, error } = await adminClient.rpc('purchase_theme', {
      p_user_id: user.id,
      p_theme_id: parsed.themeId,
    });

    if (error) {
      const mapped = mapPurchaseThemeError(error.message);
      if (mapped.code === 'INTERNAL_ERROR') {
        logger.error('Failed to execute purchase_theme RPC', error);
      }
      throw new ApiError(mapped.code, mapped.message);
    }

    return NextResponse.json({
      success: true,
      data,
    });
  },
  { noStore: true, checkOrigin: true }
);
