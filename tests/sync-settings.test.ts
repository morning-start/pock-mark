import { describe, expect, it } from 'vitest';
import { SyncError } from '../src/lib/sync/error-codes';
import {
  ALLOWED_INTERVALS,
  DEFAULT_SETTINGS,
  redactSettings,
  validateSettings,
} from '../src/lib/sync/settings';

describe('validateSettings', () => {
  it('normalises the url and trims credentials', () => {
    const result = validateSettings({ url: ' https://dav.example.com/dav/pockmark ', username: ' me ' });
    expect(result.ok).toBe(true);
    expect(result.settings).toEqual({
      url: 'https://dav.example.com/dav/pockmark/',
      username: 'me',
      password: '',
      intervalMinutes: 0,
    });
  });

  it('rejects an empty url', () => {
    const result = validateSettings({ url: '   ' });
    expect(result.ok).toBe(false);
    expect(result.error).toBeInstanceOf(SyncError);
    expect(result.error?.code).toBe('INVALID_URL');
  });

  it('rejects a non-http scheme', () => {
    expect(validateSettings({ url: 'ftp://h/x' }).ok).toBe(false);
  });

  it('rejects an interval outside the whitelist', () => {
    for (const bad of [1, 7, 1000]) {
      const result = validateSettings({ url: 'https://h.example/', intervalMinutes: bad });
      expect(result.ok, String(bad)).toBe(false);
    }
  });

  it('accepts every whitelisted interval', () => {
    for (const good of ALLOWED_INTERVALS) {
      expect(validateSettings({ url: 'https://h.example/', intervalMinutes: good }).ok).toBe(true);
    }
  });

  it('treats missing fields as defaults, not errors', () => {
    const result = validateSettings({ url: 'https://h.example/' });
    expect(result.settings?.username).toBe(DEFAULT_SETTINGS.username);
    expect(result.settings?.intervalMinutes).toBe(0);
  });
});

describe('redactSettings', () => {
  it('masks a saved password', () => {
    expect(redactSettings({ ...DEFAULT_SETTINGS, password: 'secret' }).password).toBe('***');
  });

  it('leaves an empty password empty', () => {
    expect(redactSettings(DEFAULT_SETTINGS).password).toBe('');
  });
});
