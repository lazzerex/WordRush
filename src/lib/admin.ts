import { createClient } from './supabase/server';
import { createAdminClient } from './supabase/admin';
import { logger, redactSensitiveData } from '@/lib/logger';

export interface AdminStats {
  totalUsers: number;
  totalTests: number;
  totalCoinsDistributed: number;
  activeUsersToday: number;
  testsToday: number;
  averageWpm: number;
  topPlayers: Array<{
    id: string;
    username: string;
    email: string;
    totalTests: number;
    bestWpm: number;
    coins: number;
  }>;
}

/**
 * Check if the current user is an admin
 */
export async function isAdmin(): Promise<boolean> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return false;
    }

    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('is_admin')
      .eq('id', user.id)
      .single();

    if (profileError || !profile) {
      return false;
    }

    return profile.is_admin === true;
  } catch (error) {
    logger.error('Error checking admin status:', error);
    return false;
  }
}

/**
 * Require admin authentication - throws if not admin
 */
export async function requireAdmin(): Promise<{ userId: string; email: string }> {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    throw new Error('Unauthorized - Please log in');
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('is_admin, email')
    .eq('id', user.id)
    .single();

  if (profileError || !profile || !profile.is_admin) {
    throw new Error('Forbidden - Admin access required');
  }

  return { userId: user.id, email: profile.email || user.email || '' };
}

export function sanitizeAuditDetails(
  details: Record<string, unknown> | null | undefined
): Record<string, unknown> | null {
  if (!details || typeof details !== 'object' || Array.isArray(details)) {
    return null;
  }
  return redactSensitiveData(details) as Record<string, unknown>;
}

export async function logAdminAction(
  adminId: string,
  action: string,
  targetType?: string,
  targetId?: string,
  details?: Record<string, unknown>
): Promise<void> {
  try {
    const adminClient = createAdminClient();
    await adminClient.rpc('log_admin_action', {
      p_admin_id: adminId,
      p_action: action,
      p_target_type: targetType || null,
      p_target_id: targetId || null,
      p_details: sanitizeAuditDetails(details),
    });
  } catch (error) {
    logger.error('[AUDIT_LOG_FAILURE] Admin action was not recorded:', {
      adminId,
      action,
      targetType,
      targetId,
      error,
    });
  }
}

export function normalizeAdminStats(raw: unknown): AdminStats {
  const data = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rawPlayers = Array.isArray(data.topPlayers) ? data.topPlayers : [];

  return {
    totalUsers: Number(data.totalUsers ?? 0),
    totalTests: Number(data.totalTests ?? 0),
    totalCoinsDistributed: Number(data.totalCoinsDistributed ?? 0),
    activeUsersToday: Number(data.activeUsersToday ?? 0),
    testsToday: Number(data.testsToday ?? 0),
    averageWpm: Math.round(Number(data.averageWpm ?? 0) * 10) / 10,
    topPlayers: rawPlayers.map((entry) => {
      const player = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
      return {
        id: String(player.id ?? ''),
        username: String(player.username ?? 'Unknown'),
        email: String(player.email ?? ''),
        totalTests: Number(player.totalTests ?? 0),
        bestWpm: Number(player.bestWpm ?? 0),
        coins: Number(player.coins ?? 0),
      };
    }),
  };
}

export async function getAdminStats(): Promise<AdminStats> {
  const adminClient = createAdminClient();
  const { data, error } = await adminClient.rpc('get_admin_dashboard_stats');

  if (error) {
    logger.error('Failed to fetch admin dashboard stats via RPC:', error);
    throw error;
  }

  return normalizeAdminStats(data);
}
