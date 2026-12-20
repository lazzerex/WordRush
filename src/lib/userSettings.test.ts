import { describe, expect, it } from 'vitest';
import {
  DEFAULT_USER_SETTINGS,
  getTypingFontSizeClass,
  parseStoredUserAppSettings,
  sanitizeUserAppSettings,
} from './userSettings';

describe('userSettings', () => {
  it('sanitizes invalid, partial, and valid user app settings', () => {
    expect(sanitizeUserAppSettings(null)).toEqual(DEFAULT_USER_SETTINGS);
    expect(sanitizeUserAppSettings('invalid')).toEqual(DEFAULT_USER_SETTINGS);
    expect(
      sanitizeUserAppSettings({
        soundEnabled: 'yes',
        caretStyle: 'beam',
        fontSize: 'xl',
        reducedMotion: 1,
        defaultLanguage: 'fr',
      })
    ).toEqual(DEFAULT_USER_SETTINGS);

    expect(
      sanitizeUserAppSettings({
        soundEnabled: true,
        caretStyle: 'block',
        fontSize: 'lg',
        reducedMotion: true,
        defaultLanguage: 'vi',
      })
    ).toEqual({
      soundEnabled: true,
      caretStyle: 'block',
      fontSize: 'lg',
      reducedMotion: true,
      defaultLanguage: 'vi',
    });
  });

  it('parses stored JSON safely and maps typing font size classes', () => {
    expect(parseStoredUserAppSettings(null)).toEqual(DEFAULT_USER_SETTINGS);
    expect(parseStoredUserAppSettings('{bad')).toEqual(DEFAULT_USER_SETTINGS);
    expect(
      parseStoredUserAppSettings(JSON.stringify({ caretStyle: 'underline', fontSize: 'sm' }))
    ).toEqual({
      ...DEFAULT_USER_SETTINGS,
      caretStyle: 'underline',
      fontSize: 'sm',
    });

    expect(getTypingFontSizeClass('sm')).toContain('text-xl');
    expect(getTypingFontSizeClass('md')).toContain('text-2xl');
    expect(getTypingFontSizeClass('lg')).toContain('text-3xl');
  });
});
