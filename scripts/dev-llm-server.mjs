#!/usr/bin/env node
/**
 * Fake OpenAI-compatible endpoint for manual testing (NOT shipped).
 *
 *   node scripts/dev-llm-server.mjs [port]
 *
 * Answers every /v1/chat/completions with a fixed suggestion payload built from
 * the bookmarks it received, so the agent path can be exercised end to end
 * without spending tokens or holding an API key.
 */
import { createServer } from 'node:http';

const port = Number(process.argv[2] ?? 8790);

const server = createServer(async (req, res) => {
  if (!req.url?.endsWith('/chat/completions')) {
    res.statusCode = 404;
    res.end();
    return;
  }

  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  const user = JSON.parse(body.messages?.[1]?.content ?? '{"bookmarks":[]}');

  const suggestions = (user.bookmarks ?? []).map((bookmark, index) => ({
    id: bookmark.id,
    folder: index % 2 === 0 ? 'Dev' : 'Reading',
    confidence: 0.8,
    reason: 'fake model',
  }));

  const content = JSON.stringify({ suggestions });
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify({ choices: [{ message: { content } }] }));
  console.log('POST /chat/completions ->', suggestions.length, 'suggestions');
});

server.listen(port, '127.0.0.1', () => console.log(`dev-llm-server on http://127.0.0.1:${port}/v1`));
