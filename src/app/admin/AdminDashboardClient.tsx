'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Modal from '@/components/ui/Modal';
import { createSynchronousActionLock } from '@/lib/actionLock';
import { logger } from '@/lib/logger';
import {
  Users,
  FileText,
  TrendingUp,
  Activity,
  Shield,
  Clock,
  Search,
  Trash2,
  XCircle,
  X,
} from 'lucide-react';

interface AdminStats {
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

interface User {
  id: string;
  username: string;
  email: string;
  created_at: string;
  coins: number;
  elo_rating: number;
  wins: number;
  losses: number;
  matches_played: number;
  is_admin: boolean;
}

interface Result {
  id: string;
  user_id: string;
  wpm: number;
  accuracy: number;
  duration: number;
  created_at: string;
  profiles: { username: string; email: string };
}

interface AuditLog {
  id: string;
  action: string;
  target_type: string | null;
  target_id: string | null;
  details: any;
  created_at: string;
  profiles: { username: string; email: string };
}

type Tab = 'overview' | 'users' | 'results' | 'logs';

export default function AdminDashboard() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<Tab>('overview');
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [results, setResults] = useState<Result[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [tabLoading, setTabLoading] = useState(false);
  const [tabError, setTabError] = useState<string | null>(null);
  const tabRequestIdRef = useRef(0);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<
    | { kind: 'delete-user'; id: string; label: string }
    | { kind: 'delete-result'; id: string; label: string }
    | null
  >(null);
  const [mutating, setMutating] = useState(false);
  const actionLockRef = useRef(createSynchronousActionLock());

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const loadStats = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await fetch('/api/admin/stats');

      if (response.status === 403) {
        router.push('/');
        return;
      }

      const data = await response.json();
      if (data.success) {
        setStats(data.data);
      } else {
        setError(
          typeof data?.error === 'string'
            ? data.error
            : data?.error?.message || 'Failed to load statistics'
        );
      }
    } catch (err) {
      setError('Failed to connect to server');
      logger.error('Error loading stats:', err);
    } finally {
      setLoading(false);
    }
  }, [router]);

  const loadUsers = useCallback(async () => {
    const requestId = ++tabRequestIdRef.current;
    try {
      setTabLoading(true);
      setTabError(null);
      const response = await fetch(
        `/api/admin/users?page=${currentPage}&pageSize=20&search=${encodeURIComponent(debouncedSearchQuery)}`
      );
      const data = await response.json();
      if (requestId !== tabRequestIdRef.current) return;
      if (response.ok && data.success) {
        setUsers(data.data.users);
        setTotalPages(data.data.totalPages);
      } else {
        setTabError(
          typeof data?.error === 'string'
            ? data.error
            : data?.error?.message || 'Failed to load users.'
        );
      }
    } catch (err) {
      if (requestId !== tabRequestIdRef.current) return;
      logger.error('Error loading users:', err);
      setTabError('Failed to load users. Please try again.');
    } finally {
      if (requestId === tabRequestIdRef.current) {
        setTabLoading(false);
      }
    }
  }, [currentPage, debouncedSearchQuery]);

  const loadResults = useCallback(async () => {
    const requestId = ++tabRequestIdRef.current;
    try {
      setTabLoading(true);
      setTabError(null);
      const response = await fetch(`/api/admin/results?page=${currentPage}&pageSize=25`);
      const data = await response.json();
      if (requestId !== tabRequestIdRef.current) return;
      if (response.ok && data.success) {
        setResults(data.data.results);
        setTotalPages(data.data.totalPages);
      } else {
        setTabError(
          typeof data?.error === 'string'
            ? data.error
            : data?.error?.message || 'Failed to load results.'
        );
      }
    } catch (err) {
      if (requestId !== tabRequestIdRef.current) return;
      logger.error('Error loading results:', err);
      setTabError('Failed to load results. Please try again.');
    } finally {
      if (requestId === tabRequestIdRef.current) {
        setTabLoading(false);
      }
    }
  }, [currentPage]);

  const loadLogs = useCallback(async () => {
    const requestId = ++tabRequestIdRef.current;
    try {
      setTabLoading(true);
      setTabError(null);
      const response = await fetch(`/api/admin/logs?page=${currentPage}&pageSize=25`);
      const data = await response.json();
      if (requestId !== tabRequestIdRef.current) return;
      if (response.ok && data.success) {
        setLogs(data.data.logs);
        setTotalPages(data.data.totalPages);
      } else {
        setTabError(
          typeof data?.error === 'string'
            ? data.error
            : data?.error?.message || 'Failed to load audit logs.'
        );
      }
    } catch (err) {
      if (requestId !== tabRequestIdRef.current) return;
      logger.error('Error loading logs:', err);
      setTabError('Failed to load audit logs. Please try again.');
    } finally {
      if (requestId === tabRequestIdRef.current) {
        setTabLoading(false);
      }
    }
  }, [currentPage]);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  useEffect(() => {
    if (activeTab === 'users') void loadUsers();
    if (activeTab === 'results') void loadResults();
    if (activeTab === 'logs') void loadLogs();
  }, [activeTab, loadUsers, loadResults, loadLogs]);

  const executeConfirmedDelete = async () => {
    if (!confirmAction) return;
    await actionLockRef.current.run(async () => {
      setMutating(true);
      setActionError(null);
      try {
        if (confirmAction.kind === 'delete-user') {
          const response = await fetch(`/api/admin/users?userId=${confirmAction.id}`, {
            method: 'DELETE',
          });
          const data = await response.json();
          if (response.ok && data.success) {
            await loadUsers();
          } else {
            setActionError(
              typeof data?.error === 'string'
                ? data.error
                : data?.error?.message || 'Failed to delete user'
            );
          }
        } else {
          const response = await fetch(`/api/admin/results?resultId=${confirmAction.id}`, {
            method: 'DELETE',
          });
          const data = await response.json();
          if (response.ok && data.success) {
            await loadResults();
          } else {
            setActionError(
              typeof data?.error === 'string'
                ? data.error
                : data?.error?.message || 'Failed to delete result'
            );
          }
        }
      } catch {
        setActionError(
          confirmAction.kind === 'delete-user' ? 'Failed to delete user' : 'Failed to delete result'
        );
      } finally {
        setMutating(false);
        setConfirmAction(null);
      }
    });
  };

  const toggleAdminRole = async (userId: string, currentIsAdmin: boolean) => {
    await actionLockRef.current.run(async () => {
      setActionError(null);
      try {
        const response = await fetch('/api/admin/users', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId,
            updates: { is_admin: !currentIsAdmin },
          }),
        });
        const data = await response.json();
        if (response.ok && data.success) {
          await loadUsers();
        } else {
          setActionError(
            typeof data?.error === 'string'
              ? data.error
              : data?.error?.message || 'Failed to update user'
          );
        }
      } catch {
        setActionError('Failed to update user');
      }
    });
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-zinc-900 text-zinc-100">
        <div className="flex items-center justify-center h-screen">
          <div className="text-center">
            <div className="h-12 w-12 rounded-full border-2 border-zinc-700 border-t-yellow-500 animate-spin mx-auto" />
            <p className="mt-4 text-zinc-400">Loading admin dashboard...</p>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-zinc-900 text-zinc-100 wr-bg-primary wr-text-primary">
        <main className="flex items-center justify-center min-h-screen px-4">
          <div className="text-center max-w-md rounded-xl border border-zinc-700/70 bg-zinc-800/60 p-8 wr-surface">
            <XCircle className="w-12 h-12 text-red-400 mx-auto mb-4" aria-hidden="true" />
            <p role="alert" className="text-lg font-medium text-red-300">
              {error}
            </p>
            <button
              type="button"
              onClick={() => router.push('/')}
              className="mt-5 px-5 py-2 bg-zinc-800 border border-zinc-700 hover:bg-zinc-700 rounded-lg text-sm font-medium transition-colors duration-150"
            >
              Go Home
            </button>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-900 text-zinc-100 wr-bg-primary wr-text-primary">
      <main className="max-w-7xl mx-auto px-4 pt-24 pb-12">
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-1.5">
            <Shield className="w-7 h-7 text-yellow-400" aria-hidden="true" />
            <h1 className="text-2xl sm:text-3xl font-bold text-zinc-100">Admin Dashboard</h1>
          </div>
          <p className="text-sm text-zinc-400">
            Manage users, monitor activity, and view system statistics
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Admin sections"
          className="flex gap-1 mb-6 border-b border-zinc-700/60 overflow-x-auto no-scrollbar"
        >
          {[
            { id: 'overview' as Tab, label: 'Overview', icon: TrendingUp },
            { id: 'users' as Tab, label: 'Users', icon: Users },
            { id: 'results' as Tab, label: 'Results', icon: FileText },
            { id: 'logs' as Tab, label: 'Audit Logs', icon: Clock },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => {
                setActiveTab(tab.id);
                setCurrentPage(1);
                setTabError(null);
              }}
              className={`flex items-center gap-2 px-4 py-3 text-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-150 border-b-2 ${
                activeTab === tab.id
                  ? 'border-yellow-500 text-yellow-400'
                  : 'border-transparent text-zinc-400 hover:text-zinc-100'
              }`}
            >
              <tab.icon className="w-4 h-4" aria-hidden="true" />
              {tab.label}
            </button>
          ))}
        </div>

        {actionError && (
          <div
            role="alert"
            className="mb-6 flex items-center justify-between gap-3 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300"
          >
            <span>{actionError}</span>
            <button
              type="button"
              onClick={() => setActionError(null)}
              aria-label="Dismiss error"
              className="rounded-lg p-1 text-red-200 hover:bg-red-500/20 transition-colors duration-150"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {tabError && activeTab !== 'overview' && (
          <div
            role="alert"
            className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300"
          >
            <span>{tabError}</span>
            <button
              type="button"
              onClick={() => {
                if (activeTab === 'users') void loadUsers();
                if (activeTab === 'results') void loadResults();
                if (activeTab === 'logs') void loadLogs();
              }}
              className="rounded-lg border border-red-400/40 px-3 py-1 text-xs font-semibold text-red-200 hover:bg-red-500/20 transition-colors duration-150"
            >
              Retry
            </button>
          </div>
        )}

        {activeTab === 'overview' && stats && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <StatCard
                title="Total Users"
                value={stats.totalUsers.toLocaleString()}
                icon={Users}
              />
              <StatCard
                title="Total Tests"
                value={stats.totalTests.toLocaleString()}
                icon={FileText}
              />
              <StatCard
                title="Coins Distributed"
                value={stats.totalCoinsDistributed.toLocaleString()}
                icon={TrendingUp}
              />
              <StatCard
                title="Active Today"
                value={stats.activeUsersToday.toLocaleString()}
                icon={Activity}
              />
              <StatCard
                title="Tests Today"
                value={stats.testsToday.toLocaleString()}
                icon={FileText}
              />
              <StatCard title="Average WPM" value={`${stats.averageWpm} WPM`} icon={TrendingUp} />
            </div>

            <div className="bg-zinc-800/60 border border-zinc-700/60 rounded-xl p-6 wr-surface">
              <h2 className="text-lg font-semibold text-zinc-100 mb-4">Top Players</h2>
              <div
                role="region"
                aria-label="Top players table"
                tabIndex={0}
                className="overflow-x-auto"
              >
                <table className="w-full text-left">
                  <thead>
                    <tr className="border-b border-zinc-700 text-xs uppercase tracking-wider text-zinc-400">
                      <th className="py-3 px-4 font-medium">Rank</th>
                      <th className="py-3 px-4 font-medium">Username</th>
                      <th className="py-3 px-4 font-medium">Tests</th>
                      <th className="py-3 px-4 font-medium">Best WPM</th>
                      <th className="py-3 px-4 font-medium">Coins</th>
                    </tr>
                  </thead>
                  <tbody className="tabular-nums">
                    {stats.topPlayers.map((player, index) => (
                      <tr key={player.id} className="border-b border-zinc-800 hover:bg-zinc-800/40">
                        <td className="py-3 px-4 text-yellow-400 font-semibold">#{index + 1}</td>
                        <td className="py-3 px-4 font-medium text-zinc-100">{player.username}</td>
                        <td className="py-3 px-4 text-zinc-300">{player.totalTests}</td>
                        <td className="py-3 px-4 text-zinc-200">{player.bestWpm} WPM</td>
                        <td className="py-3 px-4 text-zinc-300">{player.coins.toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'users' && (
          <div className="space-y-4">
            <div className="relative">
              <Search
                className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400"
                aria-hidden="true"
              />
              <input
                type="text"
                aria-label="Search users by username or email"
                placeholder="Search users by username or email..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full pl-10 pr-4 py-2.5 bg-zinc-800/60 border border-zinc-700 rounded-lg text-sm text-zinc-100 placeholder-zinc-400 focus:border-yellow-500"
              />
            </div>

            <div className="bg-zinc-800/60 border border-zinc-700/60 rounded-xl overflow-hidden wr-surface">
              <div role="region" aria-label="Users table" tabIndex={0} className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead>
                    <tr className="border-b border-zinc-700 bg-zinc-900/40 text-xs uppercase tracking-wider text-zinc-400">
                      <th className="py-3 px-4 font-medium">Username</th>
                      <th className="py-3 px-4 font-medium">Email</th>
                      <th className="py-3 px-4 font-medium">Coins</th>
                      <th className="py-3 px-4 font-medium">ELO</th>
                      <th className="py-3 px-4 font-medium">Joined</th>
                      <th className="py-3 px-4 font-medium">Admin</th>
                      <th className="text-right py-3 px-4 font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="tabular-nums">
                    {tabLoading ? (
                      <TableSkeletonRows columns={7} />
                    ) : users.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-10 px-4 text-center text-sm text-zinc-400">
                          No users found.
                        </td>
                      </tr>
                    ) : (
                      users.map((user) => (
                        <tr key={user.id} className="border-b border-zinc-800 hover:bg-zinc-800/40">
                          <td className="py-3 px-4 font-medium text-zinc-100">
                            {user.username || 'N/A'}
                          </td>
                          <td className="py-3 px-4 text-zinc-400 text-sm">{user.email}</td>
                          <td className="py-3 px-4 text-zinc-200">{user.coins.toLocaleString()}</td>
                          <td className="py-3 px-4 text-zinc-200">{user.elo_rating}</td>
                          <td className="py-3 px-4 text-sm text-zinc-400">
                            {new Date(user.created_at).toLocaleDateString()}
                          </td>
                          <td className="py-3 px-4">
                            {user.is_admin ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-yellow-500/15 border border-yellow-500/30 rounded-full text-xs text-yellow-300 font-medium">
                                <Shield className="w-3 h-3" aria-hidden="true" />
                                Admin
                              </span>
                            ) : (
                              <span className="text-zinc-400 text-xs">User</span>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => toggleAdminRole(user.id, user.is_admin)}
                                className="p-2 hover:bg-zinc-700/60 rounded-lg transition-colors duration-150 text-zinc-300 hover:text-zinc-100"
                                title={user.is_admin ? 'Remove admin' : 'Make admin'}
                                aria-label={
                                  user.is_admin
                                    ? `Remove admin from ${user.username || user.email}`
                                    : `Make ${user.username || user.email} admin`
                                }
                              >
                                <Shield className="w-4 h-4" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmAction({
                                    kind: 'delete-user',
                                    id: user.id,
                                    label: user.username || user.email,
                                  })
                                }
                                className="p-2 hover:bg-red-500/15 text-red-400 rounded-lg transition-colors duration-150"
                                title="Delete user"
                                aria-label={`Delete user ${user.username || user.email}`}
                              >
                                <Trash2 className="w-4 h-4" aria-hidden="true" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              <Pagination
                currentPage={currentPage}
                totalPages={totalPages}
                onPageChange={setCurrentPage}
              />
            </div>
          </div>
        )}

        {activeTab === 'results' && (
          <div className="bg-zinc-800/60 border border-zinc-700/60 rounded-xl overflow-hidden wr-surface">
            <div
              role="region"
              aria-label="Test results table"
              tabIndex={0}
              className="overflow-x-auto"
            >
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-zinc-700 bg-zinc-900/40 text-xs uppercase tracking-wider text-zinc-400">
                    <th className="py-3 px-4 font-medium">User</th>
                    <th className="py-3 px-4 font-medium">WPM</th>
                    <th className="py-3 px-4 font-medium">Accuracy</th>
                    <th className="py-3 px-4 font-medium">Duration</th>
                    <th className="py-3 px-4 font-medium">Date</th>
                    <th className="text-right py-3 px-4 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {tabLoading ? (
                    <TableSkeletonRows columns={6} />
                  ) : results.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 px-4 text-center text-sm text-zinc-400">
                        No results found.
                      </td>
                    </tr>
                  ) : (
                    results.map((result) => (
                      <tr key={result.id} className="border-b border-zinc-800 hover:bg-zinc-800/40">
                        <td className="py-3 px-4">
                          <div>
                            <div className="font-medium text-zinc-100">
                              {result.profiles?.username || 'Unknown'}
                            </div>
                            <div className="text-xs text-zinc-400">
                              {result.profiles?.email || ''}
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 font-semibold text-yellow-400">{result.wpm}</td>
                        <td className="py-3 px-4 text-zinc-200">{result.accuracy}%</td>
                        <td className="py-3 px-4 text-zinc-300">{result.duration}s</td>
                        <td className="py-3 px-4 text-sm text-zinc-400">
                          {new Date(result.created_at).toLocaleString()}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex justify-end">
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmAction({
                                  kind: 'delete-result',
                                  id: result.id,
                                  label: `${result.wpm} WPM by ${result.profiles?.username || 'user'}`,
                                })
                              }
                              className="p-2 hover:bg-red-500/15 text-red-400 rounded-lg transition-colors duration-150"
                              title="Delete result"
                              aria-label={`Delete result ${result.id}`}
                            >
                              <Trash2 className="w-4 h-4" aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              onPageChange={setCurrentPage}
            />
          </div>
        )}

        {activeTab === 'logs' && (
          <div className="bg-zinc-800/60 border border-zinc-700/60 rounded-xl overflow-hidden wr-surface">
            <div
              role="region"
              aria-label="Admin audit logs table"
              tabIndex={0}
              className="overflow-x-auto"
            >
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-zinc-700 bg-zinc-900/40 text-xs uppercase tracking-wider text-zinc-400">
                    <th className="py-3 px-4 font-medium">Admin</th>
                    <th className="py-3 px-4 font-medium">Action</th>
                    <th className="py-3 px-4 font-medium">Target</th>
                    <th className="py-3 px-4 font-medium">Date</th>
                  </tr>
                </thead>
                <tbody>
                  {tabLoading ? (
                    <TableSkeletonRows columns={4} />
                  ) : logs.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-10 px-4 text-center text-sm text-zinc-400">
                        No audit logs found.
                      </td>
                    </tr>
                  ) : (
                    logs.map((log) => (
                      <tr key={log.id} className="border-b border-zinc-800 hover:bg-zinc-800/40">
                        <td className="py-3 px-4">
                          <div>
                            <div className="font-medium text-zinc-100">
                              {log.profiles?.username || 'Unknown'}
                            </div>
                            <div className="text-xs text-zinc-400">{log.profiles?.email || ''}</div>
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <span className="px-2.5 py-0.5 bg-zinc-700/60 rounded-lg text-xs font-medium text-zinc-200">
                            {log.action}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-sm text-zinc-400">
                          {log.target_type ? `${log.target_type}` : 'N/A'}
                        </td>
                        <td className="py-3 px-4 text-sm text-zinc-400 tabular-nums">
                          {new Date(log.created_at).toLocaleString()}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              onPageChange={setCurrentPage}
            />
          </div>
        )}
      </main>

      <Modal
        open={Boolean(confirmAction)}
        onClose={() => {
          if (!mutating) {
            setConfirmAction(null);
          }
        }}
        title={confirmAction?.kind === 'delete-user' ? 'Delete user' : 'Delete result'}
        description={
          confirmAction?.kind === 'delete-user'
            ? `Permanently delete ${confirmAction.label}? This action cannot be undone.`
            : `Delete result (${confirmAction?.label ?? ''})? This action cannot be undone.`
        }
        dismissible={!mutating}
      >
        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={() => setConfirmAction(null)}
            disabled={mutating}
            className="px-4 py-2 rounded-lg bg-zinc-800 border border-zinc-700 text-zinc-200 text-sm font-medium hover:bg-zinc-700 transition-colors duration-150 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void executeConfirmedDelete()}
            disabled={mutating}
            className="px-4 py-2 rounded-lg bg-red-600 text-white text-sm font-semibold hover:bg-red-500 transition-colors duration-150 disabled:opacity-50"
          >
            {mutating ? 'Deleting…' : 'Delete'}
          </button>
        </div>
      </Modal>
    </div>
  );
}

interface StatCardProps {
  title: string;
  value: string;
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
}

function StatCard({ title, value, icon: Icon }: StatCardProps) {
  return (
    <div className="bg-zinc-800/60 border border-zinc-700/60 rounded-xl p-5 wr-surface">
      <div className="flex items-center justify-between mb-3">
        <p className="text-xs font-medium text-zinc-400 uppercase tracking-wider">{title}</p>
        <div className="p-2 rounded-lg border border-zinc-700/60 bg-zinc-900/60 text-yellow-400">
          <Icon className="w-4 h-4" aria-hidden={true} />
        </div>
      </div>
      <p className="text-2xl sm:text-3xl font-bold text-zinc-100 tabular-nums">{value}</p>
    </div>
  );
}

interface PaginationProps {
  currentPage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
}

function Pagination({ currentPage, totalPages, onPageChange }: PaginationProps) {
  return (
    <div className="flex items-center justify-between px-5 py-4 border-t border-zinc-700/60 tabular-nums">
      <button
        type="button"
        onClick={() => onPageChange(currentPage - 1)}
        disabled={currentPage === 1}
        className="min-h-[44px] sm:min-h-0 px-4 py-2 bg-zinc-800 border border-zinc-700 hover:bg-zinc-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg text-sm font-medium text-zinc-200 transition-colors duration-150"
      >
        Previous
      </button>
      <span className="text-sm text-zinc-400">
        Page {currentPage} of {totalPages}
      </span>
      <button
        type="button"
        onClick={() => onPageChange(currentPage + 1)}
        disabled={currentPage >= totalPages || totalPages <= 1}
        className="min-h-[44px] sm:min-h-0 px-4 py-2 bg-zinc-800 border border-zinc-700 hover:bg-zinc-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg text-sm font-medium text-zinc-200 transition-colors duration-150"
      >
        Next
      </button>
    </div>
  );
}

function TableSkeletonRows({ columns }: { columns: number }) {
  return (
    <>
      {Array.from({ length: 6 }, (_, rowIdx) => (
        <tr key={rowIdx} className="border-b border-zinc-800 animate-pulse">
          {Array.from({ length: columns }, (_, colIdx) => (
            <td key={colIdx} className="py-3.5 px-4">
              <div className="h-4 w-full max-w-[140px] rounded bg-zinc-800/80" />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}
