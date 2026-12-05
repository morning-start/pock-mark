import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WebDavClient } from '../src/lib/sync/webdav';
import { startWebDavServer, type DevWebDavServer } from './helpers/webdav-server';

/**
 * The client against a real socket: real status codes, real headers, real
 * encoding. A mocked fetch would pass even if the client never sent a body.
 */
describe('WebDavClient over real HTTP', () => {
  let server: DevWebDavServer;

  beforeAll(async () => {
    server = await startWebDavServer({ username: 'me', password: 'p@ss word' });
  });

  afterAll(async () => {
    await server.close();
  });

  const client = () => new WebDavClient({ url: server.url, username: 'me', password: 'p@ss word' });

  it('reaches the endpoint', async () => {
    await expect(client().ping()).resolves.toBeUndefined();
  });

  it('creates the folder, then tolerates it already existing', async () => {
    await client().ensureDir('');
    await expect(client().ensureDir('')).resolves.toBeUndefined();
    expect(server.dirs.has('/')).toBe(true);
  });

  it('round-trips a snapshot', async () => {
    const payload = JSON.stringify({ takenAt: 1, roots: [{ id: 'a', title: 'A', url: 'https://a.test' }] });
    await client().put('snapshot.json', payload);
    await expect(client().get('snapshot.json')).resolves.toBe(payload);
  });

  it('creates a nested folder and uploads into it', async () => {
    await client().ensureDir('nested');
    await client().put('nested/state.json', '{"ok":1}');
    await expect(client().get('nested/state.json')).resolves.toBe('{"ok":1}');
  });

  it('returns null for a file that is not there', async () => {
    await expect(client().get('missing.json')).resolves.toBeNull();
  });

  it('deletes and then reports the file missing', async () => {
    await client().put('temp.json', '{}');
    await client().remove('temp.json');
    await expect(client().get('temp.json')).resolves.toBeNull();
  });

  it('maps a real 401 to AUTH_FAILED', async () => {
    const wrong = new WebDavClient({ url: server.url, username: 'me', password: 'nope' });
    await expect(wrong.ping()).rejects.toMatchObject({ code: 'AUTH_FAILED', status: 401 });
  });

  it('maps a real 507 to QUOTA', async () => {
    const quota = await startWebDavServer({ forceStatus: 507 });
    try {
      const blocked = new WebDavClient({ url: quota.url });
      await expect(blocked.put('x.json', '{}')).rejects.toMatchObject({ code: 'QUOTA' });
    } finally {
      await quota.close();
    }
  });

  it('maps a refused connection to UNREACHABLE', async () => {
    const dead = new WebDavClient({ url: 'http://127.0.0.1:1/dav/' }, { timeoutMs: 2000 });
    await expect(dead.ping()).rejects.toMatchObject({ code: 'UNREACHABLE' });
  });
});
