import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

/**
 * A deliberately small WebDAV server for tests: PROPFIND, MKCOL, PUT, GET,
 * DELETE over real HTTP. It exists so the client can be proved against sockets
 * and status codes rather than against a mocked `fetch` — the parts most likely
 * to be wrong are the ones a mock cannot show.
 */

export interface DevWebDavServer {
  url: string;
  files: Map<string, string>;
  dirs: Set<string>;
  close(): Promise<void>;
  server: Server;
}

export interface ServerOptions {
  username?: string;
  password?: string;
  /** Force every request to fail with this status (for mapping tests). */
  forceStatus?: number;
}

export async function startWebDavServer(options: ServerOptions = {}): Promise<DevWebDavServer> {
  const files = new Map<string, string>();
  const dirs = new Set<string>(['/']);
  const expectedAuth =
    options.username === undefined
      ? null
      : `Basic ${Buffer.from(`${options.username}:${options.password ?? ''}`).toString('base64')}`;

  const server = createServer(async (req, res) => {
    if (options.forceStatus) {
      res.statusCode = options.forceStatus;
      res.end();
      return;
    }
    if (expectedAuth && req.headers.authorization !== expectedAuth) {
      res.statusCode = 401;
      res.end('unauthorized');
      return;
    }

    const url = new URL(req.url ?? '/', 'http://localhost');
    const path = decodeURIComponent(url.pathname).replace(/^\/dav/, '') || '/';

    const readBody = async (): Promise<string> => {
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(chunk as Buffer);
      return Buffer.concat(chunks).toString('utf8');
    };

    const parentOf = (p: string) => p.replace(/\/[^/]+$/, '') || '/';

    switch (req.method) {
      case 'PROPFIND':
        res.statusCode = 207;
        res.setHeader('Content-Type', 'application/xml; charset=utf-8');
        res.end('<?xml version="1.0"?><D:multistatus xmlns:D="DAV:"/>');
        return;

      case 'MKCOL': {
        if (dirs.has(path)) {
          res.statusCode = 405;
          res.end();
          return;
        }
        if (!dirs.has(parentOf(path))) {
          res.statusCode = 409;
          res.end();
          return;
        }
        dirs.add(path);
        res.statusCode = 201;
        res.end();
        return;
      }

      case 'PUT': {
        if (!dirs.has(parentOf(path))) {
          res.statusCode = 409;
          res.end();
          return;
        }
        files.set(path, await readBody());
        res.statusCode = files.has(path) ? 201 : 201;
        res.end();
        return;
      }

      case 'GET': {
        const body = files.get(path);
        if (body === undefined) {
          res.statusCode = 404;
          res.end();
          return;
        }
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json');
        res.end(body);
        return;
      }

      case 'DELETE': {
        if (files.delete(path) || dirs.delete(path)) {
          res.statusCode = 204;
          res.end();
          return;
        }
        res.statusCode = 404;
        res.end();
        return;
      }

      default:
        res.statusCode = 405;
        res.end('method not allowed');
    }
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;

  return {
    url: `http://127.0.0.1:${port}/dav/`,
    files,
    dirs,
    server,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
