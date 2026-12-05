/**
 * The one catalogue of sync failures (design doc, Batch 4).
 *
 * Every failure the sync layer can produce has a code here, with what it means
 * and whether retrying can help. `scripts/wiring.mjs` cross-checks that no
 * source file invents a code outside this table — a code that is used but not
 * registered fails the gate before it fails a user.
 */

export interface SyncErrorInfo {
  /** Shown to the person; says what happened and what to try. */
  message: string;
  /** Whether another attempt without a fix could plausibly work. */
  retryable: boolean;
}

export const SYNC_ERROR_CODES = {
  INVALID_URL: { message: '地址必须是 http(s):// 开头的 WebDAV 目录', retryable: false },
  UNREACHABLE: { message: '服务器无响应，检查网络或地址是否可达', retryable: true },
  TIMEOUT: { message: '请求超时，服务器太慢或网络不稳定', retryable: true },
  AUTH_FAILED: { message: '凭据被拒绝（401/403），检查账号与应用密码', retryable: true },
  NOT_FOUND: { message: '远端不存在这个文件', retryable: false },
  NOT_WEBDAV: { message: '这个地址不像 WebDAV 目录（PROPFIND 被拒绝）', retryable: false },
  QUOTA: { message: '远端空间不足（507）', retryable: false },
  PARENT_MISSING: { message: '远端父目录不存在，先建目录再上传', retryable: false },
  PARSE_FAILED: { message: '远端快照无法解析，可能被其他工具改坏', retryable: false },
  CONFLICT: { message: '本地与远端都改过，已放入冲突箱等待选择', retryable: false },
  SERVER_ERROR: { message: '服务器返回了 5xx 错误', retryable: true },
} as const satisfies Record<string, SyncErrorInfo>;

export type SyncErrorCode = keyof typeof SYNC_ERROR_CODES;

export function describe(code: SyncErrorCode): SyncErrorInfo {
  return SYNC_ERROR_CODES[code];
}

export function isSyncError(value: unknown): value is SyncError {
  return value instanceof SyncError;
}

/** HTTP status → code. Statuses we do not model fall back to SERVER_ERROR. */
export function codeFromStatus(status: number): SyncErrorCode {
  if (status === 401 || status === 403) return 'AUTH_FAILED';
  if (status === 404) return 'NOT_FOUND';
  if (status === 405) return 'NOT_WEBDAV';
  if (status === 409) return 'PARENT_MISSING';
  if (status === 507) return 'QUOTA';
  return 'SERVER_ERROR';
}

export class SyncError extends Error {
  readonly code: SyncErrorCode;
  readonly status: number | undefined;
  readonly retryable: boolean;
  override readonly cause: unknown;

  constructor(code: SyncErrorCode, options: { status?: number; cause?: unknown; detail?: string } = {}) {
    const info = SYNC_ERROR_CODES[code];
    super(options.detail ? `${code}: ${options.detail}` : code);
    this.name = 'SyncError';
    this.code = code;
    this.status = options.status;
    this.retryable = info.retryable;
    this.cause = options.cause;
  }
}

/** Any thrown value → a `SyncError`, so callers never branch on raw errors. */
export function toSyncError(value: unknown): SyncError {
  if (value instanceof SyncError) return value;
  if (value instanceof Error && value.name === 'AbortError') return new SyncError('TIMEOUT', { cause: value });
  const detail = value instanceof Error ? value.message : String(value);
  return new SyncError('UNREACHABLE', { cause: value, detail });
}
