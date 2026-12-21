'use client';

import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { useSupabase } from '@/components/SupabaseProvider';
import {
  countUnreadChatMessages,
  getOrCreateGuestId,
  formatRelativeTime,
  markOptimisticChatMessageFailed,
  mergeRealtimeChatMessage,
  reconcileOptimisticChatMessage,
  sanitizeMessage,
  validateMessage,
  type ChatMessage,
  type GuestData,
} from '@/lib/chat';
import {
  MUTED_CHAT_AUTHORS_STORAGE_KEY,
  filterMutedChatMessages,
  getChatAuthorKey,
  muteChatAuthor,
  parseMutedChatAuthors,
  unmuteChatAuthor,
  type MutedChatAuthor,
} from '@/lib/chatModeration';
import { generateRuntimeUuid } from '@/lib/uuid';
import { logger } from '@/lib/logger';
import TurnstileWidget from '@/components/TurnstileWidget';
import {
  MessageCircle,
  Send,
  Users,
  Info,
  X,
  Clock,
  Shield,
  AlertCircle,
  Trash2,
  RotateCcw,
  VolumeX,
  Flag,
} from 'lucide-react';

const UNREAD_STORAGE_KEY = 'wordrush_chat_last_read';
const AUTH_CALL_TIMEOUT_MS = 5000;
const SEND_TIMEOUT_MS = 10000;

// Auth calls (getSession/getUser) share a browser-wide lock across tabs and
// can hang indefinitely if another tab stalls while holding it. Never let
// that block the UI - fall back to null after a timeout.
function withAuthTimeout<T>(promise: Promise<T>): Promise<T | null> {
  return Promise.race([
    promise,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), AUTH_CALL_TIMEOUT_MS)),
  ]);
}

export default function ChatBox() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputMessage, setInputMessage] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [deletingIds, setDeletingIds] = useState<Record<string, boolean>>({});
  const [reportingIds, setReportingIds] = useState<Record<string, boolean>>({});
  const [reportedIds, setReportedIds] = useState<Record<string, boolean>>({});
  const [mutedAuthors, setMutedAuthors] = useState<MutedChatAuthor[]>([]);
  const [showMutedList, setShowMutedList] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [user, setUser] = useState<any>(null);
  const [username, setUsername] = useState<string>('');
  const [guestData, setGuestData] = useState<GuestData | null>(null);
  const [userCount, setUserCount] = useState(0);
  const [authLoading, setAuthLoading] = useState(true);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [turnstileVisible, setTurnstileVisible] = useState(false);
  const turnstileEnabled = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim());
  const [lastReadAt, setLastReadAt] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      return localStorage.getItem(UNREAD_STORAGE_KEY);
    } catch {
      return null;
    }
  });

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const { supabase, isInitialized } = useSupabase();

  useEffect(() => {
    try {
      setMutedAuthors(parseMutedChatAuthors(localStorage.getItem(MUTED_CHAT_AUTHORS_STORAGE_KEY)));
    } catch {
      setMutedAuthors([]);
    }
  }, []);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  const loadMessages = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/chat?limit=50');
      const data = await response.json();

      if (data.success && Array.isArray(data.messages)) {
        setMessages((prev) => {
          const serverMessages = data.messages as ChatMessage[];
          const serverIds = new Set(serverMessages.map((m) => m.id));
          const pendingOrFailed = prev.filter(
            (m) => (m.status === 'sending' || m.status === 'failed') && !serverIds.has(m.id)
          );
          return [...serverMessages, ...pendingOrFailed];
        });
      }
    } catch (err) {
      logger.error('Error loading messages:', err);
      setError('Failed to load messages');
    } finally {
      setLoading(false);
    }
  }, []);

  // Get user info and load username
  useEffect(() => {
    if (!supabase || !isInitialized) return;

    const loadUserData = async () => {
      setAuthLoading(true);
      try {
        // Try session first (fast, local), then fall back to getUser (network) to avoid stale guest state.
        const sessionResult = await withAuthTimeout(supabase.auth.getSession());
        let currentUser = sessionResult?.data.session?.user ?? null;

        if (!currentUser) {
          const userResult = await withAuthTimeout(supabase.auth.getUser());
          currentUser = userResult?.data.user ?? null;
        }

        setUser(currentUser);

        if (currentUser) {
          // Load username from profiles table
          const { data: profile } = await supabase
            .from('profiles')
            .select('username')
            .eq('id', currentUser.id)
            .single();

          const loadedUsername =
            profile?.username ||
            currentUser.user_metadata?.username ||
            currentUser.email?.split('@')[0] ||
            'User';
          setUsername(loadedUsername);
          setGuestData(null);
        } else {
          // Initialize guest data
          const guest = getOrCreateGuestId();
          setGuestData(guest);
          setUsername(guest.displayName);
        }
      } finally {
        setAuthLoading(false);
      }
    };

    void loadUserData();

    // Listen for auth state changes
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      setAuthLoading(true);
      if (event === 'SIGNED_IN' && session?.user) {
        setUser(session.user);

        // Load username from profiles
        const { data: profile } = await supabase
          .from('profiles')
          .select('username')
          .eq('id', session.user.id)
          .single();

        setUsername(
          profile?.username ||
            session.user.user_metadata?.username ||
            session.user.email?.split('@')[0] ||
            'User'
        );
        setGuestData(null);
      } else if (event === 'SIGNED_OUT') {
        setUser(null);
        const guest = getOrCreateGuestId();
        setGuestData(guest);
        setUsername(guest.displayName);
      }
      setAuthLoading(false);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [supabase, isInitialized]);

  // Load message history once on mount (not gated on open) so unread count
  // can be computed even before the chat is first opened
  useEffect(() => {
    void loadMessages();
  }, [loadMessages]);

  // Message stream: stays subscribed regardless of open state so unread
  // messages are tracked while the widget is closed
  useEffect(() => {
    if (!supabase || !isInitialized) return;

    let cancelled = false;
    let channel: RealtimeChannel | null = null;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      channel = supabase
        .channel('chat_messages_stream')
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'chat_messages',
          },
          (payload) => {
            const newMessage = payload.new as ChatMessage;
            setMessages((prev) => mergeRealtimeChatMessage(prev, newMessage));
            scrollToBottom();
          }
        )
        .on(
          'postgres_changes',
          {
            event: 'DELETE',
            schema: 'public',
            table: 'chat_messages',
          },
          (payload) => {
            setMessages((prev) => prev.filter((m) => m.id !== payload.old.id));
          }
        )
        .subscribe();
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (channel) {
        void supabase.removeChannel(channel);
      }
    };
  }, [isInitialized, supabase, scrollToBottom]);

  // Presence: only tracked while the widget is actually open
  useEffect(() => {
    if (!isOpen || !supabase || !isInitialized) return;

    let cancelled = false;
    let channel: RealtimeChannel | null = null;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      const presenceChannel = supabase
        .channel('chat_presence')
        .on('presence', { event: 'sync' }, () => {
          const state = presenceChannel.presenceState();
          setUserCount(Object.keys(state).length);
        })
        .on('presence', { event: 'join' }, () => {
          // Handle user join
        })
        .on('presence', { event: 'leave' }, () => {
          // Handle user leave
        })
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            const guest = !user ? getOrCreateGuestId() : null;
            const presenceData = {
              user_id: user?.id || null,
              guest_id: guest?.id || null,
              username: username || user?.user_metadata?.username || guest?.displayName || 'Guest',
              online_at: new Date().toISOString(),
            };
            void presenceChannel.track(presenceData);
          }
        });

      channel = presenceChannel;
      channelRef.current = presenceChannel;
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (channel) {
        void supabase.removeChannel(channel);
        if (channelRef.current === channel) {
          channelRef.current = null;
        }
      }
    };
  }, [isOpen, user, supabase, isInitialized, username]);

  // Mark messages as read when the widget closes (or unmounts while open)
  useEffect(() => {
    if (!isOpen) return;
    const markRead = () => {
      const now = new Date().toISOString();
      setLastReadAt(now);
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem(UNREAD_STORAGE_KEY, now);
        } catch {
          return;
        }
      }
    };
    markRead();
    return () => {
      markRead();
    };
  }, [isOpen]);

  useEffect(() => {
    scrollToBottom();
  }, [messages, scrollToBottom]);

  // Determine if a message belongs to the current viewer (auth or guest)
  const isMyMessage = useCallback(
    (msg: ChatMessage) => {
      // For authenticated users, match by user_id
      if (user?.id && msg.user_id) {
        return msg.user_id === user.id;
      }

      // For guests, match by guest_id
      if (!user && msg.is_guest && msg.guest_id && guestData?.id) {
        return msg.guest_id === guestData.id;
      }

      // Fallback: match username case-insensitively
      const viewerName = (
        username ||
        user?.user_metadata?.username ||
        user?.email?.split('@')[0] ||
        guestData?.displayName ||
        ''
      ).toLowerCase();
      if (viewerName && msg.username) {
        const isMatch = msg.username.toLowerCase() === viewerName;
        return isMatch;
      }

      return false;
    },
    [user, guestData, username]
  );

  const visibleMessages = useMemo(
    () => filterMutedChatMessages(messages, mutedAuthors),
    [messages, mutedAuthors]
  );

  const unreadCount = useMemo(
    () =>
      countUnreadChatMessages(visibleMessages, {
        isOpen,
        lastReadAt,
        isOwnMessage: isMyMessage,
      }),
    [visibleMessages, lastReadAt, isOpen, isMyMessage]
  );

  const persistMutedAuthors = useCallback((next: MutedChatAuthor[]) => {
    try {
      localStorage.setItem(MUTED_CHAT_AUTHORS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      return;
    }
  }, []);

  const handleMuteAuthor = useCallback(
    (msg: ChatMessage) => {
      const key = getChatAuthorKey(msg);
      setMutedAuthors((prev) => {
        const next = muteChatAuthor(prev, { key, username: msg.username });
        persistMutedAuthors(next);
        return next;
      });
      setNotice(`Muted ${msg.username}.`);
      setTimeout(() => setNotice(null), 3000);
    },
    [persistMutedAuthors]
  );

  const handleUnmuteAuthor = useCallback(
    (key: string) => {
      setMutedAuthors((prev) => {
        const next = unmuteChatAuthor(prev, key);
        persistMutedAuthors(next);
        if (next.length === 0) {
          setShowMutedList(false);
        }
        return next;
      });
    },
    [persistMutedAuthors]
  );

  const handleReportMessage = useCallback(
    async (msg: ChatMessage) => {
      if (!user || reportingIds[msg.id] || reportedIds[msg.id]) {
        return;
      }

      setReportingIds((prev) => ({ ...prev, [msg.id]: true }));
      try {
        const response = await fetch('/api/chat/report', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ messageId: msg.id, reason: 'inappropriate' }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          const message =
            typeof data?.error === 'string'
              ? data.error
              : data?.error?.message || 'Failed to report message';
          throw new Error(message);
        }
        setReportedIds((prev) => ({ ...prev, [msg.id]: true }));
        setNotice('Message reported for review.');
        setTimeout(() => setNotice(null), 3000);
      } catch (err: unknown) {
        logger.error('Error reporting chat message:', err);
        setError(err instanceof Error ? err.message : 'Failed to report message');
        setTimeout(() => setError(null), 3000);
      } finally {
        setReportingIds((prev) => {
          const next = { ...prev };
          delete next[msg.id];
          return next;
        });
      }
    },
    [user, reportingIds, reportedIds]
  );

  const submitChatRequest = useCallback(
    async (params: {
      tempId: string;
      rawMessage: string;
      derivedUsername: string;
      isGuest: boolean;
      guest: GuestData | null;
      currentUser: any;
      token: string | null;
    }) => {
      const { tempId, rawMessage, derivedUsername, isGuest, guest, currentUser, token } = params;
      const attemptedGuestTurnstile = isGuest && turnstileEnabled;
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), SEND_TIMEOUT_MS);

      try {
        const response = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            message: rawMessage,
            username: derivedUsername,
            isGuest,
            guestId: guest?.id,
            ...(isGuest && token ? { turnstileToken: token } : {}),
          }),
        });

        const data = await response.json().catch(() => ({}));

        if (!response.ok || !data?.message) {
          const message =
            typeof data?.error === 'string'
              ? data.error
              : data?.error?.message || 'Failed to send message';
          throw new Error(message);
        }

        const patched: ChatMessage = {
          ...data.message,
          user_id: data.message.user_id ?? currentUser?.id ?? null,
          guest_id: data.message.guest_id ?? guest?.id ?? null,
          username: data.message.username || derivedUsername,
          is_guest: data.message.is_guest ?? isGuest,
          status: 'sent',
        };

        setMessages((prev) => reconcileOptimisticChatMessage(prev, tempId, patched));
        scrollToBottom();
      } catch (err: any) {
        const isTimeout = err?.name === 'AbortError';
        const errorText = isTimeout
          ? 'Request timed out (10s)'
          : err?.message || 'Failed to send message';
        logger.error('Error sending message:', err);
        setMessages((prev) => markOptimisticChatMessageFailed(prev, tempId, errorText));
      } finally {
        window.clearTimeout(timeoutId);
        if (attemptedGuestTurnstile) {
          setTurnstileToken(null);
          setTurnstileResetKey((prev) => prev + 1);
        }
      }
    },
    [scrollToBottom, turnstileEnabled]
  );

  const sendMessage = async () => {
    const rawMessage = inputMessage;
    if (!rawMessage.trim()) return;

    const validation = validateMessage(rawMessage);
    if (!validation.valid) {
      setError(validation.error || 'Invalid message');
      setTimeout(() => setError(null), 3000);
      return;
    }

    setError(null);

    const currentUser = user;
    const isGuest = !currentUser;
    const guest = isGuest ? guestData || getOrCreateGuestId() : null;

    if (isGuest && turnstileEnabled && !turnstileToken) {
      setTurnstileVisible(true);
      setError('Please complete the verification challenge before sending.');
      setTimeout(() => setError(null), 3000);
      return;
    }

    const derivedUsername =
      username ||
      currentUser?.user_metadata?.username ||
      currentUser?.email?.split('@')[0] ||
      guest?.displayName ||
      'User';

    if (!derivedUsername) {
      setError('Username not available. Please refresh the page.');
      setTimeout(() => setError(null), 3000);
      return;
    }

    const tempId = `temp-${generateRuntimeUuid()}`;
    const optimisticMessage: ChatMessage = {
      id: tempId,
      clientTempId: tempId,
      user_id: currentUser?.id ?? null,
      guest_id: guest?.id ?? null,
      username: derivedUsername,
      message: sanitizeMessage(rawMessage),
      is_guest: isGuest,
      created_at: new Date().toISOString(),
      status: 'sending',
    };

    const capturedToken = turnstileToken;
    setInputMessage('');
    setMessages((prev) => [...prev, optimisticMessage]);
    scrollToBottom();

    await submitChatRequest({
      tempId,
      rawMessage,
      derivedUsername,
      isGuest,
      guest,
      currentUser,
      token: capturedToken,
    });
  };

  const retryMessage = async (failedMessage: ChatMessage) => {
    const tempId = failedMessage.clientTempId ?? failedMessage.id;
    const currentUser = user;
    const isGuest = !currentUser;
    const guest = isGuest ? guestData || getOrCreateGuestId() : null;

    if (isGuest && turnstileEnabled && !turnstileToken) {
      setTurnstileVisible(true);
      setError('Please complete the verification challenge before retrying.');
      setTimeout(() => setError(null), 3000);
      return;
    }

    const derivedUsername =
      username ||
      currentUser?.user_metadata?.username ||
      currentUser?.email?.split('@')[0] ||
      guest?.displayName ||
      failedMessage.username ||
      'User';

    const capturedToken = turnstileToken;
    setMessages((prev) =>
      prev.map((m) =>
        m.id === tempId || m.clientTempId === tempId
          ? { ...m, status: 'sending', sendError: undefined }
          : m
      )
    );

    await submitChatRequest({
      tempId,
      rawMessage: failedMessage.message,
      derivedUsername,
      isGuest,
      guest,
      currentUser,
      token: capturedToken,
    });
  };

  const dismissFailedMessage = (failedMessage: ChatMessage) => {
    const tempId = failedMessage.clientTempId ?? failedMessage.id;
    setMessages((prev) => prev.filter((m) => m.id !== tempId && m.clientTempId !== tempId));
  };

  const canDeleteMessage = useCallback(
    (msg: ChatMessage) =>
      Boolean(
        !msg.is_guest &&
          user?.id &&
          msg.user_id === user.id &&
          msg.status !== 'sending' &&
          msg.status !== 'failed'
      ),
    [user]
  );

  const deleteMessage = async (msg: ChatMessage) => {
    if (!canDeleteMessage(msg) || deletingIds[msg.id]) {
      return;
    }

    setDeletingIds((prev) => ({ ...prev, [msg.id]: true }));
    setMessages((prev) => prev.filter((m) => m.id !== msg.id));

    try {
      const response = await fetch(`/api/chat?messageId=${encodeURIComponent(msg.id)}`, {
        method: 'DELETE',
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        const message =
          typeof data?.error === 'string'
            ? data.error
            : data?.error?.message || 'Failed to delete message';
        throw new Error(message);
      }
    } catch (err: any) {
      logger.error('Error deleting chat message:', err);
      setMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) {
          return prev;
        }
        return [...prev, msg].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
      });
      setError(err?.message || 'Failed to delete message');
      setTimeout(() => setError(null), 3000);
    } finally {
      setDeletingIds((prev) => {
        const next = { ...prev };
        delete next[msg.id];
        return next;
      });
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', handleEscape);
    return () => {
      window.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen]);

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      setIsOpen(false);
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage();
    }
  };

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="wr-focus-dim fixed bottom-4 right-4 z-20 p-3.5 bg-yellow-500 hover:bg-yellow-400 rounded-full shadow-lg transition-colors duration-150"
        title="Open chat"
        aria-label={unreadCount > 0 ? `Open live chat (${unreadCount} unread)` : 'Open live chat'}
      >
        <MessageCircle className="w-6 h-6 text-zinc-950" aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 bg-red-600 text-white text-xs font-semibold rounded-full flex items-center justify-center tabular-nums">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>
    );
  }

  return (
    <section
      aria-label="Live chat"
      className="fixed bottom-4 right-4 z-20 w-[calc(100vw-2rem)] sm:w-96 h-[min(560px,75vh)] max-h-[75vh] bg-zinc-900 border border-zinc-700 rounded-xl shadow-lg flex flex-col overflow-hidden"
    >
      <div className="flex items-center justify-between p-4 border-b border-zinc-700 bg-zinc-800/60">
        <div className="flex items-center gap-3">
          <MessageCircle className="w-5 h-5 text-yellow-500" aria-hidden="true" />
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">Live Chat</h2>
            <p className="text-xs text-zinc-400 flex items-center gap-1 tabular-nums">
              <Users className="w-3 h-3" aria-hidden="true" />
              {userCount} online
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {mutedAuthors.length > 0 && (
            <button
              type="button"
              onClick={() => setShowMutedList((prev) => !prev)}
              aria-expanded={showMutedList}
              className="rounded-lg border border-zinc-700 bg-zinc-900/70 px-2 py-1 text-xs font-medium text-zinc-300 transition-colors hover:border-zinc-500 hover:text-zinc-100"
            >
              {mutedAuthors.length} muted
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            aria-label="Close live chat"
            className="p-2 hover:bg-zinc-700 rounded-lg transition-colors duration-150 text-zinc-400 hover:text-zinc-100"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {showMutedList && mutedAuthors.length > 0 && (
        <div className="border-b border-zinc-700 bg-zinc-950/70 px-4 py-2.5">
          <div className="mb-1.5 flex items-center justify-between text-xs text-zinc-400">
            <span className="font-medium text-zinc-200">Muted users</span>
            <button
              type="button"
              onClick={() => setShowMutedList(false)}
              className="text-zinc-400 hover:text-zinc-200"
            >
              Hide
            </button>
          </div>
          <ul className="max-h-28 space-y-1.5 overflow-y-auto">
            {mutedAuthors.map((entry) => (
              <li
                key={entry.key}
                className="flex items-center justify-between gap-2 text-xs text-zinc-300"
              >
                <span className="truncate">{entry.username}</span>
                <button
                  type="button"
                  onClick={() => handleUnmuteAuthor(entry.key)}
                  aria-label={`Unmute ${entry.username}`}
                  className="shrink-0 rounded border border-zinc-700 px-2 py-0.5 text-zinc-200 hover:border-yellow-400/60 hover:text-yellow-300"
                >
                  Unmute
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {!authLoading && !user && (
        <div className="p-3 bg-yellow-500/10 border-b border-yellow-500/20 text-xs text-yellow-300 flex items-start gap-2">
          <Info className="w-4 h-4 flex-shrink-0 mt-0.5" aria-hidden="true" />
          <p>
            <strong>Sign up</strong> to keep your messages for 24 hours! Guest messages expire in 1
            hour.
          </p>
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-4 space-y-3 scrollbar-thin">
        {loading ? (
          <div className="flex items-center justify-center h-full">
            <div className="text-center">
              <div className="w-8 h-8 border-2 border-zinc-700 border-t-yellow-500 rounded-full animate-spin mx-auto mb-2" />
              <p className="text-sm text-zinc-400">Loading messages...</p>
            </div>
          </div>
        ) : visibleMessages.length === 0 ? (
          <div className="flex items-center justify-center h-full text-center text-zinc-400">
            <div>
              <MessageCircle className="w-10 h-10 mx-auto mb-2 opacity-50" aria-hidden="true" />
              <p className="text-sm">
                {messages.length > 0 ? 'All messages are from muted users' : 'No messages yet'}
              </p>
              <p className="text-xs mt-1 text-zinc-500">
                {messages.length > 0
                  ? 'Manage muted users from the header.'
                  : 'Be the first to say hello!'}
              </p>
            </div>
          </div>
        ) : (
          visibleMessages.map((msg) => (
            <div
              key={msg.clientTempId ?? msg.id}
              className={`group flex flex-col gap-1 ${isMyMessage(msg) ? 'items-end' : 'items-start'}`}
            >
              <div className="flex items-center gap-2 text-xs">
                <span
                  className={`font-medium ${msg.is_guest ? 'text-zinc-400' : 'text-yellow-400'}`}
                >
                  {msg.is_guest && <Shield className="w-3 h-3 inline mr-1" aria-hidden="true" />}
                  {msg.username}
                </span>
                <span className="text-zinc-400" title={new Date(msg.created_at).toLocaleString()}>
                  <Clock className="w-3 h-3 inline mr-0.5" aria-hidden="true" />
                  {msg.status === 'sending' ? 'sending…' : formatRelativeTime(msg.created_at)}
                </span>
                {!isMyMessage(msg) && msg.status !== 'sending' && msg.status !== 'failed' && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleMuteAuthor(msg)}
                      aria-label={`Mute ${msg.username}`}
                      title={`Mute ${msg.username}`}
                      className="p-0.5 rounded text-zinc-500 hover:text-zinc-200 hover:bg-zinc-800 transition-colors duration-150"
                    >
                      <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    {user && (
                      <button
                        type="button"
                        onClick={() => {
                          void handleReportMessage(msg);
                        }}
                        disabled={Boolean(reportingIds[msg.id] || reportedIds[msg.id])}
                        aria-label={
                          reportedIds[msg.id]
                            ? 'Message reported'
                            : `Report message from ${msg.username}`
                        }
                        title={reportedIds[msg.id] ? 'Reported' : 'Report message'}
                        className={`p-0.5 rounded transition-colors duration-150 disabled:opacity-50 ${
                          reportedIds[msg.id]
                            ? 'text-amber-400'
                            : 'text-zinc-500 hover:text-amber-300 hover:bg-zinc-800'
                        }`}
                      >
                        <Flag className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </>
                )}
                {canDeleteMessage(msg) && (
                  <button
                    type="button"
                    onClick={() => {
                      void deleteMessage(msg);
                    }}
                    disabled={Boolean(deletingIds[msg.id])}
                    aria-label="Delete message"
                    title="Delete message"
                    className="p-0.5 rounded text-zinc-500 hover:text-red-400 hover:bg-zinc-800 transition-colors duration-150 disabled:opacity-40"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
              <div
                className={`max-w-[85%] px-3 py-2 rounded-xl transition-opacity duration-150 ${
                  msg.status === 'failed'
                    ? 'bg-red-500/15 border border-red-500/40 text-zinc-100'
                    : isMyMessage(msg)
                      ? 'bg-yellow-500/20 border border-yellow-500/30 text-zinc-100'
                      : msg.is_guest
                        ? 'bg-zinc-800 border border-zinc-700 text-zinc-200'
                        : 'bg-zinc-800 border border-zinc-600 text-zinc-100'
                } ${msg.status === 'sending' ? 'opacity-70' : 'opacity-100'}`}
              >
                <p className="text-sm break-words whitespace-pre-wrap">{msg.message}</p>
              </div>
              {msg.status === 'failed' && (
                <div className="flex items-center gap-2 text-xs text-red-300">
                  <span>{msg.sendError || 'Failed to send'}</span>
                  <button
                    type="button"
                    onClick={() => {
                      void retryMessage(msg);
                    }}
                    className="inline-flex items-center gap-1 rounded border border-red-400/40 px-1.5 py-0.5 font-semibold text-red-200 hover:bg-red-500/20 transition-colors duration-150"
                  >
                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                    Retry
                  </button>
                  <button
                    type="button"
                    onClick={() => dismissFailedMessage(msg)}
                    aria-label="Dismiss failed message"
                    className="p-0.5 rounded text-zinc-400 hover:text-zinc-200 transition-colors duration-150"
                  >
                    <X className="w-3 h-3" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
          ))
        )}
        <div ref={messagesEndRef} />
      </div>

      {notice && (
        <div
          role="status"
          className="px-4 py-2 bg-emerald-500/10 border-t border-emerald-500/20 text-emerald-300 text-xs"
        >
          {notice}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="px-4 py-2 bg-red-500/10 border-t border-red-500/20 text-red-300 text-xs flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <div className="p-3 sm:p-4 border-t border-zinc-700 bg-zinc-800/60">
        {!authLoading &&
          !user &&
          turnstileEnabled &&
          (turnstileVisible || inputMessage.length > 0) && (
            <div className="mb-2.5 flex justify-center">
              <TurnstileWidget
                size="compact"
                resetKey={turnstileResetKey}
                onVerify={(token) => setTurnstileToken(token)}
                onExpire={() => setTurnstileToken(null)}
                onError={() => {
                  setTurnstileToken(null);
                  setError('Verification challenge failed to load. Please retry.');
                }}
              />
            </div>
          )}
        <div className="flex gap-2">
          <input
            type="text"
            aria-label="Chat message"
            value={inputMessage}
            onFocus={() => {
              if (!user && turnstileEnabled) {
                setTurnstileVisible(true);
              }
            }}
            onChange={(e) => {
              setInputMessage(e.target.value);
              if (!user && turnstileEnabled && e.target.value.length > 0) {
                setTurnstileVisible(true);
              }
            }}
            onKeyDown={handleInputKeyDown}
            onKeyUp={(e) => e.stopPropagation()}
            placeholder="Type a message..."
            maxLength={500}
            className="flex-1 min-w-0 px-3 py-2 bg-zinc-900 border border-zinc-700 rounded-lg text-zinc-100 text-sm placeholder-zinc-400 focus:border-yellow-500/60"
          />
          <button
            type="button"
            onClick={() => {
              void sendMessage();
            }}
            disabled={!inputMessage.trim()}
            aria-label="Send message"
            className="px-3.5 py-2 bg-yellow-500 hover:bg-yellow-400 disabled:bg-zinc-700 disabled:text-zinc-400 disabled:cursor-not-allowed text-zinc-950 rounded-lg transition-colors duration-150 font-medium flex items-center justify-center shrink-0"
          >
            <Send className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
        <p className="text-xs text-zinc-400 mt-1.5 tabular-nums">
          {inputMessage.length}/500 characters
        </p>
      </div>
    </section>
  );
}
