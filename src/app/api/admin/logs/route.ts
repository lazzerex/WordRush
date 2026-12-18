import { NextResponse } from 'next/server';
import { ApiError, createRateLimitApiError, withApiHandler } from '@/lib/apiHandler';
import { requireAdmin, sanitizeAuditDetails } from '@/lib/admin';
import { createAdminClient } from '@/lib/supabase/admin';
import { checkRateLimit, getRateLimitIdentifier, adminLimiter } from '@/lib/ratelimit';
import { parsePositiveInt } from '@/lib/queryParams';

/**
 * @swagger
 * /api/admin/logs:
 *   get:
 *     summary: List admin audit log entries
 *     tags: [Admin]
 *     security:
 *       - supabaseSession: []
 *     parameters:
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *           default: 1
 *       - in: query
 *         name: pageSize
 *         schema:
 *           type: integer
 *           default: 50
 *     responses:
 *       200:
 *         description: Audit log page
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
 *                     logs:
 *                       type: array
 *                       items:
 *                         type: object
 *                     total:
 *                       type: integer
 *                     page:
 *                       type: integer
 *                     pageSize:
 *                       type: integer
 *                     totalPages:
 *                       type: integer
 *       403:
 *         description: Not an admin
 *       429:
 *         description: Rate limit exceeded
 *       500:
 *         description: Internal server error
 */
export const GET = withApiHandler(
  async (request) => {
    let admin: { userId: string; email: string };
    try {
      admin = await requireAdmin();
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('Unauthorized') || message.includes('Forbidden')) {
        throw new ApiError('FORBIDDEN', message);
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

    const searchParams = request.nextUrl.searchParams;
    const page = parsePositiveInt(searchParams.get('page'), 1, 10000);
    const pageSize = parsePositiveInt(searchParams.get('pageSize'), 50, 100);

    const adminClient = createAdminClient();

    const query = adminClient
      .from('admin_logs')
      .select(
        `
        id,
        action,
        target_type,
        target_id,
        details,
        created_at,
        profiles!admin_id (username, email)
      `,
        { count: 'exact' }
      )
      .order('created_at', { ascending: false });

    const offset = (page - 1) * pageSize;
    const { data: logs, error, count } = await query.range(offset, offset + pageSize - 1);

    if (error) throw error;

    const sanitizedLogs = (logs || []).map((entry) => ({
      ...entry,
      details: sanitizeAuditDetails(entry.details as Record<string, unknown> | null | undefined),
    }));

    return NextResponse.json({
      success: true,
      data: {
        logs: sanitizedLogs,
        total: count || 0,
        page,
        pageSize,
        totalPages: Math.ceil((count || 0) / pageSize),
      },
    });
  },
  { noStore: true }
);
