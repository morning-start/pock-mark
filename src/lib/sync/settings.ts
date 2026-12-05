import { SyncError } from './error-codes';
import { normalizeBaseUrl } from './webdav';

/**
 * What the settings page may write, and what the worker reads back.
 *
 * Validation lives here rather than in the form so the worker can trust
 * `storage.local` even if something else wrote it.
 */

export interface SyncSettings {
  url: string;
  username: string;
  password: string;
  /** Minutes between automatic syncs; 0 disables the alarm entirely. */
  intervalMinutes: number;
}

export const DEFAULT_SETTINGS: SyncSettings = {
  url: '',
  username: '',
  password: '',
  intervalMinutes: 0,
};

/** Only these intervals can be chosen; an arbitrary number would silently spam a server. */
export const ALLOWED_INTERVALS = [0, 15, 30, 60, 180] as const;

export const ALARM_NAME = 'pockmark-sync';

export interface ValidationResult {
  ok: boolean;
  /** Normalised settings, present when ok. */
  settings?: SyncSettings;
  error?: SyncError;
}

export function validateSettings(input: Partial<SyncSettings>): ValidationResult {
  const url = (input.url ?? '').trim();
  if (!url) {
    return { ok: false, error: new SyncError('INVALID_URL', { detail: 'empty' }) };
  }

  let normalized: string;
  try {
    normalized = normalizeBaseUrl(url);
  } catch (cause) {
    return { ok: false, error: cause instanceof SyncError ? cause : new SyncError('INVALID_URL') };
  }

  const intervalMinutes = input.intervalMinutes ?? 0;
  if (!(ALLOWED_INTERVALS as readonly number[]).includes(intervalMinutes)) {
    return { ok: false, error: new SyncError('INVALID_URL', { detail: `interval ${intervalMinutes}` }) };
  }

  return {
    ok: true,
    settings: {
      url: normalized,
      username: (input.username ?? '').trim(),
      password: input.password ?? '',
      intervalMinutes,
    },
  };
}

/** Secrets never leave storage.local: this is the shape used for logging and UI. */
export function redactSettings(settings: SyncSettings): Omit<SyncSettings, 'password'> & { password: string } {
  return { ...settings, password: settings.password ? '***' : '' };
}
