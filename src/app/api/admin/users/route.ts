import { NextResponse } from 'next/server';
import { requireAdmin, logAdminAction } from '@/lib/admin';
import { ApiError, createRateLimitApiError, withApiHandler } from '@/lib/apiHandler';
import { createAdminClient } from '@/lib/supabase/admin';
import { checkRateLimit, getRateLimitIdentifier, adminLimiter } from '@/lib/ratelimit';
import { parsePositiveInt, sanitizeSearchFilter } from '@/lib/queryParams';
import { isValidUuid } from '@/lib/chat';

async function requireAdminOrThrow() {
  try {
    return await requireAdmin();
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : '';
    if (message.includes('Unauthorized') || message.includes('Forbidden')) {
      throw new ApiError('FORBIDDEN', message);
    }
    throw error;
  }
}

/**
 * @swagger
 * /api/admin/users:
 *   get:
 *     summary: List/search user profiles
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
 *           default: 20
 *       - in: query
 *         name: search
 *         schema:
 *           type: string
 *         description: Matched against username and email (ILIKE)
 *     responses:
 *       200:
 *         description: User page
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
 *                     users:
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
    const admin = await requireAdminOrThrow();

    const rateLimitResult = await checkRateLimit(
      adminLimiter,
      getRateLimitIdentifier(request, admin.userId)
    );
    if (!rateLimitResult.success) {
      throw createRateLimitApiError(rateLimitResult);
    }

    const searchParams = request.nextUrl.searchParams;
    const page = parsePositiveInt(searchParams.get('page'), 1, 10000);
    const pageSize = parsePositiveInt(searchParams.get('pageSize'), 20, 100);
    const search = sanitizeSearchFilter(searchParams.get('search') || '');

    const adminClient = createAdminClient();

    let query = adminClient
      .from('profiles')
      .select(
        'id, username, email, created_at, coins, elo_rating, wins, losses, matches_played, is_admin',
        { count: 'exact' }
      )
      .order('created_at', { ascending: false });

    if (search) {
      query = query.or(`username.ilike.%${search}%,email.ilike.%${search}%`);
    }

    const offset = (page - 1) * pageSize;
    query = query.range(offset, offset + pageSize - 1);

    const { data: users, error, count } = await query;

    if (error) throw error;

    await logAdminAction(admin.userId, 'view_users', 'users', undefined, { search, page });

    return NextResponse.json({
      success: true,
      data: {
        users,
        total: count || 0,
        page,
        pageSize,
        totalPages: Math.ceil((count || 0) / pageSize),
      },
    });
  },
  { noStore: true }
);

/**
 * @swagger
 * /api/admin/users:
 *   patch:
 *     summary: Update allowed fields on a user profile
 *     description: Only is_admin and coins can be modified through this endpoint; other fields in the updates object are silently ignored.
 *     tags: [Admin]
 *     security:
 *       - supabaseSession: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [userId, updates]
 *             properties:
 *               userId:
 *                 type: string
 *               updates:
 *                 type: object
 *                 properties:
 *                   is_admin:
 *                     type: boolean
 *                   coins:
 *                     type: integer
 *     responses:
 *       200:
 *         description: Updated profile
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 data:
 *                   type: object
 *       400:
 *         description: Missing userId
 *       403:
 *         description: Not an admin
 *       429:
 *         description: Rate limit exceeded
 *       500:
 *         description: Internal server error
 */
export const PATCH = withApiHandler(
  async (request) => {
    const admin = await requireAdminOrThrow();

    const rateLimitResult = await checkRateLimit(
      adminLimiter,
      getRateLimitIdentifier(request, admin.userId)
    );
    if (!rateLimitResult.success) {
      throw createRateLimitApiError(rateLimitResult);
    }

    let body: Record<string, unknown>;
    try {
      const parsed = await request.json();
      if (!parsed || typeof parsed !== 'object') {
        throw new ApiError('BAD_REQUEST', 'Invalid JSON body');
      }
      body = parsed as Record<string, unknown>;
    } catch (parseErr) {
      if (parseErr instanceof ApiError) {
        throw parseErr;
      }
      throw new ApiError('BAD_REQUEST', 'Invalid JSON body');
    }
    const { userId, updates } = body as {
      userId?: unknown;
      updates?: { is_admin?: unknown; coins?: unknown };
    };

    if (!isValidUuid(userId)) {
      throw new ApiError('VALIDATION_FAILED', 'Valid user ID is required');
    }

    if (!updates || typeof updates !== 'object') {
      throw new ApiError('VALIDATION_FAILED', 'Updates object is required');
    }

    const adminClient = createAdminClient();

    const allowedUpdates: { is_admin?: boolean; coins?: number } = {};
    if (updates.is_admin !== undefined) {
      if (typeof updates.is_admin !== 'boolean') {
        throw new ApiError('VALIDATION_FAILED', 'is_admin must be a boolean');
      }
      if (userId === admin.userId && updates.is_admin === false) {
        throw new ApiError('VALIDATION_FAILED', 'Cannot remove your own admin role');
      }
      allowedUpdates.is_admin = updates.is_admin;
    }
    if (updates.coins !== undefined) {
      if (
        typeof updates.coins !== 'number' ||
        !Number.isInteger(updates.coins) ||
        updates.coins < 0
      ) {
        throw new ApiError('VALIDATION_FAILED', 'coins must be a non-negative integer');
      }
      allowedUpdates.coins = updates.coins;
    }

    if (Object.keys(allowedUpdates).length === 0) {
      throw new ApiError('VALIDATION_FAILED', 'No valid updates provided');
    }

    const { data, error } = await adminClient
      .from('profiles')
      .update(allowedUpdates)
      .eq('id', userId)
      .select()
      .single();

    if (error) throw error;

    await logAdminAction(admin.userId, 'update_user', 'user', userId, allowedUpdates);

    return NextResponse.json({
      success: true,
      data,
    });
  },
  { noStore: true, checkOrigin: true }
);

/**
 * @swagger
 * /api/admin/users:
 *   delete:
 *     summary: Delete a user account
 *     description: Cascades to related records via the Supabase auth admin API. An admin cannot delete their own account.
 *     tags: [Admin]
 *     security:
 *       - supabaseSession: []
 *     parameters:
 *       - in: query
 *         name: userId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: User deleted
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 message:
 *                   type: string
 *       400:
 *         description: Missing userId, or caller tried to delete their own account
 *       403:
 *         description: Not an admin
 *       429:
 *         description: Rate limit exceeded
 *       500:
 *         description: Internal server error
 */
export const DELETE = withApiHandler(
  async (request) => {
    const admin = await requireAdminOrThrow();

    const rateLimitResult = await checkRateLimit(
      adminLimiter,
      getRateLimitIdentifier(request, admin.userId)
    );
    if (!rateLimitResult.success) {
      throw createRateLimitApiError(rateLimitResult);
    }

    const searchParams = request.nextUrl.searchParams;
    const userId = searchParams.get('userId');

    if (!isValidUuid(userId)) {
      throw new ApiError('VALIDATION_FAILED', 'Valid user ID is required');
    }

    if (userId === admin.userId) {
      throw new ApiError('VALIDATION_FAILED', 'Cannot delete your own account');
    }

    const adminClient = createAdminClient();
    const { error } = await adminClient.auth.admin.deleteUser(userId);

    if (error) throw error;

    await logAdminAction(admin.userId, 'delete_user', 'user', userId);

    return NextResponse.json({
      success: true,
      message: 'User deleted successfully',
    });
  },
  { noStore: true, checkOrigin: true }
);
