/* eslint-disable no-console */

/**
 * Single logging entry point for the extension. Everything funnels through here
 * so credentials can never leak by accident (AGENTS.md §5) — callers pass
 * structured data, not interpolated strings containing secrets.
 */

type Level = 'debug' | 'info' | 'warn' | 'error';

const PREFIX = '[pockmark]';

const SENSITIVE_KEYS = /^(password|passwd|token|apiKey|api_key|secret|authorization)$/i;

/** Recursively replace values of sensitive-looking keys with a mask. */
export function redact(value: unknown, seen = new WeakSet<object>()): unknown {
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value as object)) return '[circular]';
  seen.add(value as object);

  if (Array.isArray(value)) return value.map((item) => redact(item, seen));

  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    out[key] = SENSITIVE_KEYS.test(key) ? '***' : redact(item, seen);
  }
  return out;
}

function emit(level: Level, message: string, data?: unknown): void {
  const payload = data === undefined ? '' : redact(data);
  if (level === 'error') console.error(PREFIX, message, payload);
  else if (level === 'warn') console.warn(PREFIX, message, payload);
  else if (level === 'debug') console.debug(PREFIX, message, payload);
  else console.info(PREFIX, message, payload);
}

export const logger = {
  debug: (message: string, data?: unknown) => emit('debug', message, data),
  info: (message: string, data?: unknown) => emit('info', message, data),
  warn: (message: string, data?: unknown) => emit('warn', message, data),
  error: (message: string, data?: unknown) => emit('error', message, data),
};
