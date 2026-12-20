import { describe, expect, it } from 'vitest';
import {
  MAX_REPORT_DETAILS_LENGTH,
  filterMutedChatMessages,
  getChatAuthorKey,
  muteChatAuthor,
  parseMutedChatAuthors,
  unmuteChatAuthor,
  validateChatReportPayload,
} from './chatModeration';

const VALID_UUID = '550e8400-e29b-41d4-a716-446655440000';

describe('chatModeration', () => {
  it('derives stable author keys and mutes/unmutes/filters messages cleanly', () => {
    const authMsg = { user_id: 'u-1', guest_id: null, username: 'alice' };
    const guestMsg = { user_id: null, guest_id: 'g-1', username: 'guest_1234' };
    const nameMsg = { user_id: null, guest_id: null, username: 'Bob' };

    expect(getChatAuthorKey(authMsg)).toBe('user:u-1');
    expect(getChatAuthorKey(guestMsg)).toBe('guest:g-1');
    expect(getChatAuthorKey(nameMsg)).toBe('name:bob');

    const muted = muteChatAuthor([], { key: 'user:u-1', username: 'alice' });
    expect(muteChatAuthor(muted, { key: 'user:u-1', username: 'alice' })).toHaveLength(1);

    expect(filterMutedChatMessages([authMsg, guestMsg], muted)).toEqual([guestMsg]);
    expect(filterMutedChatMessages([authMsg, guestMsg], [])).toEqual([authMsg, guestMsg]);
    expect(unmuteChatAuthor(muted, 'user:u-1')).toEqual([]);
  });

  it('parses stored muted author JSON safely and deduplicates entries', () => {
    expect(parseMutedChatAuthors(null)).toEqual([]);
    expect(parseMutedChatAuthors('{bad')).toEqual([]);
    expect(parseMutedChatAuthors('"not-array"')).toEqual([]);
    expect(
      parseMutedChatAuthors(
        JSON.stringify([
          { key: 'user:u-1', username: 'alice' },
          { key: 'user:u-1', username: 'alice' },
          { key: '', username: 'empty' },
          null,
        ])
      )
    ).toEqual([{ key: 'user:u-1', username: 'alice' }]);
  });

  it('validates chat report payloads including UUID, reason enum, and details length', () => {
    expect(validateChatReportPayload(null)).toEqual({
      valid: false,
      error: 'Invalid report payload',
    });
    expect(validateChatReportPayload({ messageId: 'bad', reason: 'spam' })).toEqual({
      valid: false,
      error: 'Invalid message ID',
    });
    expect(validateChatReportPayload({ messageId: VALID_UUID, reason: 'nope' })).toEqual({
      valid: false,
      error: 'Invalid report reason',
    });
    expect(
      validateChatReportPayload({ messageId: VALID_UUID, reason: 'spam', details: 123 })
    ).toEqual({
      valid: false,
      error: 'Report details must be text',
    });
    expect(
      validateChatReportPayload({
        messageId: VALID_UUID,
        reason: 'spam',
        details: 'x'.repeat(MAX_REPORT_DETAILS_LENGTH + 1),
      })
    ).toEqual({
      valid: false,
      error: `Report details must be ${MAX_REPORT_DETAILS_LENGTH} characters or fewer`,
    });
    expect(
      validateChatReportPayload({
        messageId: VALID_UUID,
        reason: 'harassment',
        details: '  abusive text  ',
      })
    ).toEqual({
      valid: true,
      messageId: VALID_UUID,
      reason: 'harassment',
      details: 'abusive text',
    });
  });
});
