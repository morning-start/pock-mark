#!/usr/bin/env node
/**
 * Tiny WebDAV server for manual testing (NOT shipped in the extension).
 *
 *   node scripts/dev-webdav-server.mjs [port]
 *
 * Serves an in-memory `/dav/` tree with PROPFIND, MKCOL, PUT, GET and DELETE.
 * Point the settings page at http://127.0.0.1:<port>/dav/ to try sync without
 * handing credentials to a real service.
 */
import { createServer } from 'node:http';

const port = Number(process.argv[2] ?? 8765);
const files = new Map();
const dirs = new Set(['/']);

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const path = decodeURIComponent(url.pathname).replace(/^\/dav/, '') || '/';
  const parent = path.replace(/\/[^/]+$/, '') || '/';

  const readBody = async () => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    return Buffer.concat(chunks).toString('utf8');
  };

  switch (req.method) {
    case 'PROPFIND':
      res.statusCode = 207;
      res.end('<?xml version="1.0"?><D:multistatus xmlns:D="DAV:"/>');
      return;
    case 'MKCOL':
      if (dirs.has(path)) { res.statusCode = 405; res.end(); return; }
      if (!dirs.has(parent)) { res.statusCode = 409; res.end(); return; }
      dirs.add(path); res.statusCode = 201; res.end();
      console.log('MKCOL', path);
      return;
    case 'PUT': {
      if (!dirs.has(parent)) { res.statusCode = 409; res.end(); return; }
      const body = await readBody();
      files.set(path, body);
      res.statusCode = 201; res.end();
      console.log('PUT', path, body.length, 'bytes');
      return;
    }
    case 'GET': {
      const body = files.get(path);
      if (body === undefined) { res.statusCode = 404; res.end(); return; }
      res.statusCode = 200;
      res.end(body);
      console.log('GET', path);
      return;
    }
    case 'DELETE':
      if (files.delete(path) || dirs.delete(path)) { res.statusCode = 204; res.end(); return; }
      res.statusCode = 404; res.end();
      return;
    default:
      res.statusCode = 405; res.end();
  }
});

server.listen(port, '127.0.0.1', () => console.log(`dev-webdav-server listening on http://127.0.0.1:${port}/dav/`));
