export const CHAT_REPORT_REASONS = ['spam', 'harassment', 'inappropriate', 'other'] as const;
export type ChatReportReason = (typeof CHAT_REPORT_REASONS)[number];

export const MUTED_CHAT_AUTHORS_STORAGE_KEY = 'wordrush_chat_muted_v1';
export const MAX_MUTED_AUTHORS = 100;
export const MAX_REPORT_DETAILS_LENGTH = 200;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface MutedChatAuthor {
  key: string;
  username: string;
}

export interface ChatAuthorIdentifiable {
  user_id?: string | null;
  guest_id?: string | null;
  username: string;
}

export function getChatAuthorKey(message: ChatAuthorIdentifiable): string {
  if (message.user_id) {
    return `user:${message.user_id}`;
  }
  if (message.guest_id) {
    return `guest:${message.guest_id}`;
  }
  return `name:${message.username.trim().toLowerCase()}`;
}

export function parseMutedChatAuthors(raw: string | null): MutedChatAuthor[] {
  if (!raw) {
    return [];
  }
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    const seen = new Set<string>();
    const result: MutedChatAuthor[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') {
        continue;
      }
      const key = typeof item.key === 'string' ? item.key.trim() : '';
      const username = typeof item.username === 'string' ? item.username.trim() : '';
      if (!key || !username || seen.has(key)) {
        continue;
      }
      seen.add(key);
      result.push({ key: key.slice(0, 128), username: username.slice(0, 64) });
      if (result.length >= MAX_MUTED_AUTHORS) {
        break;
      }
    }
    return result;
  } catch {
    return [];
  }
}

export function muteChatAuthor(
  list: readonly MutedChatAuthor[],
  entry: MutedChatAuthor
): MutedChatAuthor[] {
  if (!entry.key.trim() || list.some((item) => item.key === entry.key)) {
    return [...list];
  }
  return [...list, { key: entry.key.slice(0, 128), username: entry.username.slice(0, 64) }].slice(
    -MAX_MUTED_AUTHORS
  );
}

export function unmuteChatAuthor(list: readonly MutedChatAuthor[], key: string): MutedChatAuthor[] {
  return list.filter((item) => item.key !== key);
}

export function filterMutedChatMessages<T extends ChatAuthorIdentifiable>(
  messages: readonly T[],
  mutedAuthors: readonly MutedChatAuthor[]
): T[] {
  if (mutedAuthors.length === 0) {
    return [...messages];
  }
  const blocked = new Set(mutedAuthors.map((entry) => entry.key));
  return messages.filter((msg) => !blocked.has(getChatAuthorKey(msg)));
}

export function validateChatReportPayload(
  input: unknown
):
  | { valid: true; messageId: string; reason: ChatReportReason; details: string | null }
  | { valid: false; error: string } {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { valid: false, error: 'Invalid report payload' };
  }
  const raw = input as Record<string, unknown>;
  const messageId = typeof raw.messageId === 'string' ? raw.messageId.trim() : '';
  if (!UUID_REGEX.test(messageId)) {
    return { valid: false, error: 'Invalid message ID' };
  }

  const reason = raw.reason;
  if (!CHAT_REPORT_REASONS.includes(reason as ChatReportReason)) {
    return { valid: false, error: 'Invalid report reason' };
  }

  let details: string | null = null;
  if (raw.details !== undefined && raw.details !== null) {
    if (typeof raw.details !== 'string') {
      return { valid: false, error: 'Report details must be text' };
    }
    const trimmed = raw.details.trim();
    if (trimmed.length > MAX_REPORT_DETAILS_LENGTH) {
      return {
        valid: false,
        error: `Report details must be ${MAX_REPORT_DETAILS_LENGTH} characters or fewer`,
      };
    }
    details = trimmed.length > 0 ? trimmed : null;
  }

  return {
    valid: true,
    messageId,
    reason: reason as ChatReportReason,
    details,
  };
}
