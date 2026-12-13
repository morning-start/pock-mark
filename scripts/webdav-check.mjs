#!/usr/bin/env node
/**
 * Real WebDAV smoke for Batch 10 (docs/design/07). Credentials come from the
 * environment and are never printed; everything happens under the configured
 * collection (the caller passes .../test/).
 */
import { WebDavClient } from '../src/lib/sync/webdav.ts';

const url = process.env.WEBDAV_URL ?? '';
const username = process.env.WEBDAV_USER ?? '';
const secret = process.env.WEBDAV_PASS ?? '';
if (!url || !username || !secret) {
  console.error('webdav-check: WEBDAV_URL / WEBDAV_USER / WEBDAV_PASS are required');
  process.exit(2);
}
if (!url.startsWith('https://')) {
  console.error('webdav-check: refusing a non-https url (AGENTS.md §5)');
  process.exit(2);
}

const client = new WebDavClient({ url, username, password: secret, intervalMinutes: 0 });

const name = process.env.WEBDAV_NAME ?? 'snapshot-check.json';
const inspectOnly = process.env.WEBDAV_INSPECT === '1';
const body = JSON.stringify({ takenAt: Date.now(), roots: [{ id: '1', title: '书签栏', children: [] }] });
const started = Date.now();
try {
  if (inspectOnly) {
    const snapshot = await client.get(name);
    if (snapshot === null) {
      console.error('inspect: file not found', name);
      process.exit(1);
    }
    const parsed = JSON.parse(snapshot);
    const count = (nodes) => nodes.reduce((sum, node) => sum + (node.url ? 1 : count(node.children ?? [])), 0);
    console.log('inspect ok:', name, snapshot.length, 'bytes, bookmarks=' + count(parsed.roots ?? []));
    process.exit(0);
  }
  await client.ensureDir();
  console.log('ensureDir ok');
  await client.put(name, body);
  console.log('put ok', body.length, 'bytes');
  const back = await client.get(name);
  console.log('get ok', back.length, 'bytes, identical=' + (back === body));
  await client.remove(name);
  console.log('delete ok (collection left clean)');
  console.log('elapsed', Date.now() - started, 'ms');
  process.exit(back === body ? 0 : 1);
} catch (cause) {
  console.error('webdav-check FAILED:', cause instanceof Error ? cause.message : String(cause));
  process.exit(1);
}