import { describe, expect, it } from 'vitest';
import { SyncError } from '../src/lib/sync/error-codes';
import { WebDavClient, normalizeBaseUrl } from '../src/lib/sync/webdav';

interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: string;
}

function recorder(responses: Array<Response | (() => Promise<Response>)>) {
  const calls: Call[] = [];
  let index = 0;
  const fetchImpl = async (url: string, init?: RequestInit) => {
    calls.push({
      url,
      method: String(init?.method),
      headers: { ...(init?.headers as Record<string, string>) },
      body: init?.body as string | undefined,
    });
    const next = responses[index++];
    if (!next) throw new Error('unexpected request');
    return typeof next === 'function' ? next() : next;
  };
  return { calls, fetchImpl };
}

const ok = (status = 200) => new Response(status === 204 ? null : 'ok', { status });

describe('normalizeBaseUrl', () => {
  it('adds the trailing slash and keeps the path', () => {
    expect(normalizeBaseUrl('https://dav.example.com/dav/pockmark')).toBe(
      'https://dav.example.com/dav/pockmark/',
    );
  });

  it('accepts http for a local server', () => {
    expect(normalizeBaseUrl('http://127.0.0.1:5005/dav/')).toBe('http://127.0.0.1:5005/dav/');
  });

  it('drops query and hash', () => {
    expect(normalizeBaseUrl('https://h.example/x?y=1#z')).toBe('https://h.example/x/');
  });

  it('rejects a non-http scheme', () => {
    expect(() => normalizeBaseUrl('ftp://h.example/x')).toThrow(SyncError);
    const error = (() => {
      try {
        normalizeBaseUrl('ftp://h.example/x');
      } catch (cause) {
        return cause as SyncError;
      }
      return null;
    })();
    expect(error?.code).toBe('INVALID_URL');
  });

  it('rejects garbage', () => {
    expect(() => normalizeBaseUrl('not a url')).toThrow(SyncError);
  });
});

describe('WebDavClient', () => {
  const config = { url: 'https://dav.example.com/dav/pockmark/', username: 'me', password: 'secret' };

  it('sends PROPFIND with Depth 0 and basic auth', async () => {
    const { calls, fetchImpl } = recorder([ok(207)]);
    await new WebDavClient(config, { fetchImpl }).ping();
    expect(calls[0]).toMatchObject({ method: 'PROPFIND', url: 'https://dav.example.com/dav/pockmark/' });
    expect(calls[0]?.headers.Depth).toBe('0');
    expect(calls[0]?.headers.Authorization).toBe(`Basic ${btoa('me:secret')}`);
  });

  it('reports 401 as AUTH_FAILED', async () => {
    const { fetchImpl } = recorder([ok(401)]);
    await expect(new WebDavClient(config, { fetchImpl }).ping()).rejects.toMatchObject({
      code: 'AUTH_FAILED',
      status: 401,
    });
  });

  it('reports 405 as NOT_WEBDAV', async () => {
    const { fetchImpl } = recorder([ok(405)]);
    await expect(new WebDavClient(config, { fetchImpl }).ping()).rejects.toMatchObject({
      code: 'NOT_WEBDAV',
    });
  });

  it('treats 404 on ping as reachable', async () => {
    const { fetchImpl } = recorder([ok(404)]);
    await expect(new WebDavClient(config, { fetchImpl }).ping()).resolves.toBeUndefined();
  });

  it('treats an existing directory as success', async () => {
    const { fetchImpl } = recorder([ok(405)]);
    await expect(new WebDavClient(config, { fetchImpl }).ensureDir('')).resolves.toBeUndefined();
  });

  it('reports 409 as PARENT_MISSING', async () => {
    const { fetchImpl } = recorder([ok(409)]);
    await expect(new WebDavClient(config, { fetchImpl }).ensureDir('a/b')).rejects.toMatchObject({
      code: 'PARENT_MISSING',
    });
  });

  it('uploads JSON with the right content type', async () => {
    const { calls, fetchImpl } = recorder([ok(201)]);
    await new WebDavClient(config, { fetchImpl }).put('snapshot.json', '{"a":1}');
    expect(calls[0]).toMatchObject({ method: 'PUT', body: '{"a":1}' });
    expect(calls[0]?.headers['Content-Type']).toContain('application/json');
  });

  it('reports 507 as QUOTA', async () => {
    const { fetchImpl } = recorder([ok(507)]);
    await expect(new WebDavClient(config, { fetchImpl }).put('x.json', '{}')).rejects.toMatchObject({
      code: 'QUOTA',
    });
  });

  it('returns null for a missing file', async () => {
    const { fetchImpl } = recorder([ok(404)]);
    await expect(new WebDavClient(config, { fetchImpl }).get('snapshot.json')).resolves.toBeNull();
  });

  it('returns the body for an existing file', async () => {
    const { fetchImpl } = recorder([new Response('{"ok":true}', { status: 200 })]);
    await expect(new WebDavClient(config, { fetchImpl }).get('snapshot.json')).resolves.toBe('{"ok":true}');
  });

  it('encodes each path segment but keeps the slashes', async () => {
    const { calls, fetchImpl } = recorder([ok(201)]);
    await new WebDavClient(config, { fetchImpl }).put('sub dir/a.json', '{}');
    expect(calls[0]?.url).toBe('https://dav.example.com/dav/pockmark/sub%20dir/a.json');
  });

  it('turns an abort into TIMEOUT', async () => {
    const fetchImpl = async () => {
      const error = new Error('aborted');
      error.name = 'AbortError';
      throw error;
    };
    await expect(new WebDavClient(config, { fetchImpl }).ping()).rejects.toMatchObject({ code: 'TIMEOUT' });
  });

  it('turns a network failure into UNREACHABLE', async () => {
    const fetchImpl = async () => {
      throw new TypeError('fetch failed');
    };
    await expect(new WebDavClient(config, { fetchImpl }).ping()).rejects.toMatchObject({
      code: 'UNREACHABLE',
    });
  });

  it('omits the auth header when no credentials are set', async () => {
    const { calls, fetchImpl } = recorder([ok(207)]);
    await new WebDavClient({ url: 'http://127.0.0.1:9/dav/' }, { fetchImpl }).ping();
    expect(calls[0]?.headers.Authorization).toBeUndefined();
  });
});
