import { NextResponse } from 'next/server';
import { ApiError, createRateLimitApiError, withApiHandler } from '@/lib/apiHandler';
import { requireAdmin } from '@/lib/admin';
import { checkRateLimit, getRateLimitIdentifier, adminLimiter } from '@/lib/ratelimit';
import { getApiDocs } from '@/lib/openapi';

export const GET = withApiHandler(
  async (request) => {
    let admin: { userId: string; email: string };
    try {
      admin = await requireAdmin();
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('Unauthorized') || message.includes('Forbidden')) {
        throw new ApiError('FORBIDDEN', 'Forbidden');
      }
      throw error;
    }

    const rateLimitResult = await checkRateLimit(
      adminLimiter,
      getRateLimitIdentifier(request, admin.userId)
    );
    if (!rateLimitResult.success) {
      throw createRateLimitApiError(rateLimitResult);
    }

    return NextResponse.json(getApiDocs());
  },
  { noStore: true }
);
