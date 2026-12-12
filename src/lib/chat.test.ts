import { describe, expect, it } from 'vitest';
import {
  clearGuestData,
  filterProfanity,
  formatRelativeTime,
  getExpiryWarning,
  getOrCreateGuestId,
  isValidGuestUsername,
  isValidUuid,
  resolveAuthenticatedChatUsername,
  sanitizeMessage,
  validateMessage,
} from './chat';

describe('isValidUuid', () => {
  it('accepts valid RFC 4122 UUIDs', () => {
    expect(isValidUuid('550e8400-e29b-41d4-a716-446655440000')).toBe(true);
    expect(isValidUuid('F47AC10B-58CC-4372-A567-0E02B2C3D479')).toBe(true);
  });

  it('rejects non-strings, empty strings, and malformed values', () => {
    expect(isValidUuid(null)).toBe(false);
    expect(isValidUuid(undefined)).toBe(false);
    expect(isValidUuid(123)).toBe(false);
    expect(isValidUuid('')).toBe(false);
    expect(isValidUuid('guest-123')).toBe(false);
    expect(isValidUuid('550e8400-e29b-01d4-a716-446655440000')).toBe(false);
  });
});

describe('isValidGuestUsername', () => {
  it('accepts generated guest_ display names', () => {
    expect(isValidGuestUsername('guest_123456')).toBe(true);
    expect(isValidGuestUsername('guest_ab12-cd_34')).toBe(true);
  });

  it('rejects spoofed usernames, invalid chars, and out-of-range lengths', () => {
    expect(isValidGuestUsername('Admin')).toBe(false);
    expect(isValidGuestUsername('guest_')).toBe(false);
    expect(isValidGuestUsername('guest_123')).toBe(false);
    expect(isValidGuestUsername(`guest_${'a'.repeat(25)}`)).toBe(false);
    expect(isValidGuestUsername('guest_12 345')).toBe(false);
    expect(isValidGuestUsername('guest_<script>')).toBe(false);
    expect(isValidGuestUsername(null)).toBe(false);
  });
});

describe('resolveAuthenticatedChatUsername', () => {
  it('prefers profile username over metadata and fallback', () => {
    expect(
      resolveAuthenticatedChatUsername(
        'alice',
        'meta_alice',
        '12345678-aaaa-4bbb-8ccc-1234567890ab'
      )
    ).toBe('alice');
  });

  it('falls back to metadata username then user ID prefix', () => {
    expect(
      resolveAuthenticatedChatUsername('  ', 'meta_bob', '12345678-aaaa-4bbb-8ccc-1234567890ab')
    ).toBe('meta_bob');
    expect(resolveAuthenticatedChatUsername(null, '', '12345678-aaaa-4bbb-8ccc-1234567890ab')).toBe(
      'User 12345678'
    );
  });
});

describe('validateMessage and sanitizeMessage', () => {
  it('rejects empty, oversized, profane, and non-string messages', () => {
    expect(validateMessage('').valid).toBe(false);
    expect(validateMessage('   ').valid).toBe(false);
    expect(validateMessage('a'.repeat(501)).valid).toBe(false);
    expect(validateMessage('this is shit').valid).toBe(false);
    expect(validateMessage(null as unknown as string).valid).toBe(false);
  });

  it('accepts normal messages, blocks spam caps/repeats, and collapses whitespace', () => {
    expect(validateMessage('Hello everyone!').valid).toBe(true);
    expect(validateMessage('THIS IS ALL CAPS SPAM MESSAGE').valid).toBe(false);
    expect(validateMessage('aaaaaaaaaaaa').valid).toBe(false);
    expect(sanitizeMessage('  hello   world  ')).toBe('hello world');
    expect(filterProfanity('that was damn cool')).toBe('that was **** cool');
  });

  it('formats relative times, expiry warnings, and SSR guest fallback safely', () => {
    const now = Date.now();
    expect(formatRelativeTime(new Date(now - 3_000))).toBe('just now');
    expect(formatRelativeTime(new Date(now - 30_000))).toBe('30s ago');
    expect(formatRelativeTime(new Date(now - 5 * 60_000))).toBe('5m ago');
    expect(formatRelativeTime(new Date(now - 3 * 3600_000))).toBe('3h ago');
    expect(typeof formatRelativeTime(new Date(now - 48 * 3600_000).toISOString())).toBe('string');

    expect(getExpiryWarning(new Date(now - 56.5 * 60_000), true)).toEqual({
      expiring: true,
      minutesRemaining: 3,
    });
    expect(getExpiryWarning(new Date(now - 10 * 60_000), false)).toBeNull();

    const guest = getOrCreateGuestId();
    expect(guest.displayName.startsWith('guest_')).toBe(true);
    expect(() => clearGuestData()).not.toThrow();
  });
});
