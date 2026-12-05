/**
 * Failures the agent path can produce. Kept separate from the sync catalogue:
 * a bookmark-sync problem and a model problem should not share a vocabulary,
 * and `scripts/wiring.mjs` cross-checks both tables.
 */

export interface AgentErrorInfo {
  message: string;
  retryable: boolean;
}

export const AGENT_ERROR_CODES = {
  NOT_CONFIGURED: { message: '还没有配置 AI 服务地址与密钥', retryable: false },
  INVALID_KEY: { message: '密钥被拒绝（401/403）', retryable: true },
  RATE_LIMITED: { message: '请求太频繁（429），稍后再试', retryable: true },
  TIMEOUT: { message: '模型响应超时', retryable: true },
  UNREACHABLE: { message: '连不上 AI 服务', retryable: true },
  SERVER_ERROR: { message: 'AI 服务返回了 5xx 错误', retryable: true },
  INVALID_RESPONSE: { message: '模型返回的内容不是可用结构，已丢弃', retryable: true },
  EMPTY_INPUT: { message: '没有可整理的书签', retryable: false },
} as const satisfies Record<string, AgentErrorInfo>;

export type AgentErrorCode = keyof typeof AGENT_ERROR_CODES;

export function describeAgentError(code: AgentErrorCode): AgentErrorInfo {
  return AGENT_ERROR_CODES[code];
}

export class AgentError extends Error {
  readonly code: AgentErrorCode;
  readonly status: number | undefined;
  readonly retryable: boolean;
  override readonly cause: unknown;

  constructor(code: AgentErrorCode, options: { status?: number; cause?: unknown; detail?: string } = {}) {
    super(options.detail ? `${code}: ${options.detail}` : code);
    this.name = 'AgentError';
    this.code = code;
    this.status = options.status;
    this.retryable = AGENT_ERROR_CODES[code].retryable;
    this.cause = options.cause;
  }
}

export function isAgentError(value: unknown): value is AgentError {
  return value instanceof AgentError;
}

export function agentCodeFromStatus(status: number): AgentErrorCode {
  if (status === 401 || status === 403) return 'INVALID_KEY';
  if (status === 429) return 'RATE_LIMITED';
  return 'SERVER_ERROR';
}

export function toAgentError(value: unknown): AgentError {
  if (value instanceof AgentError) return value;
  if (value instanceof Error && value.name === 'AbortError') return new AgentError('TIMEOUT', { cause: value });
  return new AgentError('UNREACHABLE', { cause: value, detail: value instanceof Error ? value.message : String(value) });
}
