import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin';
import { checkRateLimit, getRateLimitIdentifier, adminLimiter } from '@/lib/ratelimit';
import { getApiDocs } from '@/lib/openapi';
import { logger } from '@/lib/logger';

export async function GET(request: NextRequest) {
  try {
    const admin = await requireAdmin();

    const rateLimitResult = await checkRateLimit(
      adminLimiter,
      getRateLimitIdentifier(request, admin.userId)
    );
    if (!rateLimitResult.success) {
      return NextResponse.json(
        { error: rateLimitResult.error || 'Rate limit exceeded' },
        { status: 429, headers: { 'Cache-Control': 'no-store' } }
      );
    }
  } catch (error: unknown) {
    logger.error('Error authorizing OpenAPI spec request', error);
    const message = error instanceof Error ? error.message : '';
    if (message.includes('Unauthorized') || message.includes('Forbidden')) {
      return NextResponse.json(
        { error: 'Forbidden' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    return NextResponse.json(
      { error: 'Failed to load OpenAPI specification' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  return NextResponse.json(getApiDocs(), {
    headers: { 'Cache-Control': 'no-store' },
  });
}
