import { AgentError, agentCodeFromStatus, toAgentError } from './errors';
import type { FetchLike } from '../sync/webdav';

/**
 * Minimal OpenAI-compatible client. No SDK: one POST, a timeout, and every
 * failure mapped onto the agent error catalogue.
 */

export interface AgentConfig {
  /** e.g. https://api.deepseek.com/v1 */
  baseUrl: string;
  apiKey: string;
  model: string;
}

export const DEFAULT_MODEL = 'deepseek-chat';
export const AGENT_TIMEOUT_MS = 30_000;

interface ChatResponse {
  choices?: { message?: { content?: string } }[];
}

export function normalizeBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new AgentError('NOT_CONFIGURED', { detail: 'invalid base url' });
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new AgentError('NOT_CONFIGURED', { detail: 'base url must be http(s)' });
  }
  return trimmed;
}

export async function requestAnswer(
  config: AgentConfig,
  prompts: { system: string; user: string },
  options: { fetchImpl?: FetchLike; timeoutMs?: number } = {},
): Promise<string> {
  if (!config.apiKey) throw new AgentError('NOT_CONFIGURED', { detail: 'missing api key' });
  const fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? AGENT_TIMEOUT_MS);

  try {
    const response = await fetchImpl(`${normalizeBaseUrl(config.baseUrl)}/chat/completions`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model || DEFAULT_MODEL,
        temperature: 0,
        messages: [
          { role: 'system', content: prompts.system },
          { role: 'user', content: prompts.user },
        ],
      }),
    });

    if (!(response.status >= 200 && response.status < 300)) {
      throw new AgentError(agentCodeFromStatus(response.status), { status: response.status });
    }

    const payload = (await response.json()) as ChatResponse;
    const content = payload.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || content.trim() === '') {
      throw new AgentError('INVALID_RESPONSE', { detail: 'empty completion' });
    }
    return content;
  } catch (cause) {
    throw toAgentError(cause);
  } finally {
    clearTimeout(timer);
  }
}
