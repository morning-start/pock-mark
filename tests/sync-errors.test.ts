import { describe, expect, it } from 'vitest';
import {
  SYNC_ERROR_CODES,
  SyncError,
  codeFromStatus,
  describe as describeCode,
  isSyncError,
  toSyncError,
} from '../src/lib/sync/error-codes';

describe('the catalogue', () => {
  it('gives every code a message and a retry verdict', () => {
    for (const [code, info] of Object.entries(SYNC_ERROR_CODES)) {
      expect(info.message, code).toBeTruthy();
      expect(typeof info.retryable, code).toBe('boolean');
    }
  });

  it('marks the transient failures retryable and the permanent ones not', () => {
    expect(describeCode('TIMEOUT').retryable).toBe(true);
    expect(describeCode('UNREACHABLE').retryable).toBe(true);
    expect(describeCode('AUTH_FAILED').retryable).toBe(true);
    expect(describeCode('INVALID_URL').retryable).toBe(false);
    expect(describeCode('QUOTA').retryable).toBe(false);
  });
});

describe('codeFromStatus', () => {
  it('maps the statuses the design names', () => {
    expect(codeFromStatus(401)).toBe('AUTH_FAILED');
    expect(codeFromStatus(403)).toBe('AUTH_FAILED');
    expect(codeFromStatus(404)).toBe('NOT_FOUND');
    expect(codeFromStatus(405)).toBe('NOT_WEBDAV');
    expect(codeFromStatus(409)).toBe('PARENT_MISSING');
    expect(codeFromStatus(507)).toBe('QUOTA');
    expect(codeFromStatus(500)).toBe('SERVER_ERROR');
    expect(codeFromStatus(503)).toBe('SERVER_ERROR');
  });

  it('does not blow up on unusual statuses', () => {
    expect(codeFromStatus(418)).toBe('SERVER_ERROR');
  });
});

describe('SyncError', () => {
  it('carries code, status and retryability', () => {
    const error = new SyncError('AUTH_FAILED', { status: 401 });
    expect(error.code).toBe('AUTH_FAILED');
    expect(error.status).toBe(401);
    expect(error.retryable).toBe(true);
    expect(error.message).toBe('AUTH_FAILED');
  });

  it('keeps the detail in the message', () => {
    expect(new SyncError('QUOTA', { detail: 'need 2 MB' }).message).toBe('QUOTA: need 2 MB');
  });

  it('is recognised by isSyncError', () => {
    expect(isSyncError(new SyncError('TIMEOUT'))).toBe(true);
    expect(isSyncError(new Error('nope'))).toBe(false);
  });
});

describe('toSyncError', () => {
  it('passes a SyncError through', () => {
    const original = new SyncError('NOT_FOUND');
    expect(toSyncError(original)).toBe(original);
  });

  it('turns an abort into TIMEOUT', () => {
    const abort = new Error('aborted');
    abort.name = 'AbortError';
    expect(toSyncError(abort).code).toBe('TIMEOUT');
  });

  it('turns anything else into UNREACHABLE and keeps the message', () => {
    const error = toSyncError(new Error('getaddrinfo ENOTFOUND'));
    expect(error.code).toBe('UNREACHABLE');
    expect(error.message).toContain('ENOTFOUND');
  });
});
