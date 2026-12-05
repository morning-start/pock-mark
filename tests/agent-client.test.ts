import { describe, expect, it } from 'vitest';
import { AgentError } from '../src/lib/agent/errors';
import { DEFAULT_MODEL, normalizeBaseUrl, requestAnswer } from '../src/lib/agent/client';

const config = { baseUrl: 'https://api.example.com/v1/', apiKey: 'sk-test', model: DEFAULT_MODEL };
const prompts = { system: 'sys', user: '{"bookmarks":[]}' };

function fakeFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fetchImpl = async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return handler(url, init);
  };
  return { fetchImpl, calls };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('normalizeBaseUrl', () => {
  it('strips trailing slashes', () => {
    expect(normalizeBaseUrl('https://api.example.com/v1//')).toBe('https://api.example.com/v1');
  });

  it('rejects garbage and non-http schemes', () => {
    expect(() => normalizeBaseUrl('not a url')).toThrow(AgentError);
    expect(() => normalizeBaseUrl('ftp://h/v1')).toThrow(AgentError);
  });
});

describe('requestAnswer', () => {
  it('posts to /chat/completions with the bearer token', async () => {
    const { fetchImpl, calls } = fakeFetch(() => json({ choices: [{ message: { content: '{"suggestions":[]}' } }] }));
    const content = await requestAnswer(config, prompts, { fetchImpl });
    expect(content).toBe('{"suggestions":[]}');
    expect(calls[0]?.url).toBe('https://api.example.com/v1/chat/completions');
    expect(calls[0]?.init?.method).toBe('POST');
    const headers = calls[0]?.init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer sk-test');
    expect(JSON.parse(String(calls[0]?.init?.body))).toMatchObject({ model: DEFAULT_MODEL, temperature: 0 });
  });

  it('maps 401 to INVALID_KEY', async () => {
    const { fetchImpl } = fakeFetch(() => new Response('nope', { status: 401 }));
    await expect(requestAnswer(config, prompts, { fetchImpl })).rejects.toMatchObject({ code: 'INVALID_KEY' });
  });

  it('maps 429 to RATE_LIMITED', async () => {
    const { fetchImpl } = fakeFetch(() => new Response('slow down', { status: 429 }));
    await expect(requestAnswer(config, prompts, { fetchImpl })).rejects.toMatchObject({ code: 'RATE_LIMITED' });
  });

  it('maps 500 to SERVER_ERROR', async () => {
    const { fetchImpl } = fakeFetch(() => new Response('boom', { status: 500 }));
    await expect(requestAnswer(config, prompts, { fetchImpl })).rejects.toMatchObject({ code: 'SERVER_ERROR' });
  });

  it('rejects an empty completion', async () => {
    const { fetchImpl } = fakeFetch(() => json({ choices: [{ message: { content: '   ' } }] }));
    await expect(requestAnswer(config, prompts, { fetchImpl })).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  });

  it('refuses to send without an api key', async () => {
    const { fetchImpl, calls } = fakeFetch(() => json({}));
    await expect(requestAnswer({ ...config, apiKey: '' }, prompts, { fetchImpl })).rejects.toMatchObject({
      code: 'NOT_CONFIGURED',
    });
    expect(calls).toHaveLength(0);
  });

  it('turns an abort into TIMEOUT', async () => {
    const { fetchImpl } = fakeFetch(() => {
      const error = new Error('aborted');
      error.name = 'AbortError';
      throw error;
    });
    await expect(requestAnswer(config, prompts, { fetchImpl })).rejects.toMatchObject({ code: 'TIMEOUT' });
  });

  it('turns a network failure into UNREACHABLE', async () => {
    const { fetchImpl } = fakeFetch(() => {
      throw new TypeError('fetch failed');
    });
    await expect(requestAnswer(config, prompts, { fetchImpl })).rejects.toMatchObject({ code: 'UNREACHABLE' });
  });
});
