import { SyncError, codeFromStatus, toSyncError } from './error-codes';

/**
 * Minimal WebDAV client: just the four verbs sync needs.
 *
 * The extension talks to whatever server the person owns (Nutstore,
 * Nextcloud, Synology, AList), so everything that can differ between servers —
 * trailing slashes, 405 on MKCOL, 404 on a missing file — is normalised here
 * and nowhere else. Failures always leave as `SyncError` with a code from the
 * catalogue, never as a raw `TypeError: Failed to fetch`.
 */

export interface WebDavConfig {
  /** Directory URL, e.g. https://dav.example.com/dav/pockmark/ */
  url: string;
  username?: string;
  password?: string;
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface WebDavOptions {
  timeoutMs?: number;
  fetchImpl?: FetchLike;
}

export const DEFAULT_TIMEOUT_MS = 15_000;

/** PROPFIND with an empty body is enough to prove the endpoint answers. */
const PROP_DEPTH_ZERO = '<?xml version="1.0" encoding="utf-8"?><propfind xmlns="DAV:"><prop><resourcetype/></prop></propfind>';

export function normalizeBaseUrl(raw: string): string {
  const trimmed = raw.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new SyncError('INVALID_URL', { detail: trimmed });
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new SyncError('INVALID_URL', { detail: `${parsed.protocol} is not http(s)` });
  }
  const path = parsed.pathname.endsWith('/') ? parsed.pathname : `${parsed.pathname}/`;
  return `${parsed.origin}${path}`;
}

export class WebDavClient {
  readonly base: string;
  private readonly credentials: WebDavConfig;
  private readonly fetchImpl: FetchLike;
  private readonly timeoutMs: number;

  constructor(config: WebDavConfig, options: WebDavOptions = {}) {
    this.base = normalizeBaseUrl(config.url);
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.credentials = config;
  }

  /** Absolute URL for a relative path, with each segment encoded. */
  resolve(relativePath = ''): string {
    const segments = relativePath.split('/').filter(Boolean).map((segment) => encodeURIComponent(segment));
    return this.base + segments.join('/');
  }

  /** Throws `SyncError` unless the endpoint answers as a WebDAV directory. */
  async ping(): Promise<void> {
    const response = await this.send('PROPFIND', '', {
      headers: { Depth: '0', 'Content-Type': 'application/xml; charset=utf-8' },
      body: PROP_DEPTH_ZERO,
    });
    if (response.status === 404) return; // reachable, folder just does not exist yet
    this.assertOk(response);
  }

  /** Creates the directory; an existing one is success. */
  async ensureDir(relativePath = ''): Promise<void> {
    const response = await this.send('MKCOL', relativePath);
    if (response.status === 405) return; // already there — the common case
    this.assertOk(response);
  }

  async put(relativePath: string, body: string): Promise<void> {
    const response = await this.send('PUT', relativePath, {
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body,
    });
    this.assertOk(response);
  }

  /** Returns null for a missing file; that is not an error during sync. */
  async get(relativePath: string): Promise<string | null> {
    const response = await this.send('GET', relativePath);
    if (response.status === 404) return null;
    this.assertOk(response);
    return response.text();
  }

  async remove(relativePath: string): Promise<void> {
    const response = await this.send('DELETE', relativePath);
    if (response.status === 404) return;
    this.assertOk(response);
  }

  private authHeaders(): Record<string, string> {
    const { username, password } = this.credentials;
    if (!username && !password) return {};
    const token = btoa(`${username ?? ''}:${password ?? ''}`);
    return { Authorization: `Basic ${token}` };
  }

  private async send(
    method: string,
    relativePath: string,
    init: { body?: string; headers?: Record<string, string> } = {},
  ): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      return await this.fetchImpl(this.resolve(relativePath), {
        method,
        signal: controller.signal,
        headers: { ...this.authHeaders(), ...(init.headers ?? {}) },
        ...(init.body === undefined ? {} : { body: init.body }),
      });
    } catch (cause) {
      throw toSyncError(cause);
    } finally {
      clearTimeout(timer);
    }
  }

  private assertOk(response: Response): void {
    if (response.status >= 200 && response.status < 300) return;
    throw new SyncError(codeFromStatus(response.status), {
      status: response.status,
      detail: `${response.status} ${response.statusText || ''}`.trim(),
    });
  }
}