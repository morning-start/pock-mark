import { describe, expect, it } from 'vitest';
import { TimeoutError, withTimeout } from '../src/lib/util/timeout';

describe('withTimeout', () => {
  it('passes a fast result through', async () => {
    await expect(withTimeout(Promise.resolve(7), 1000)).resolves.toBe(7);
  });

  it('rejects a stalled promise so the caller can recover', async () => {
    const stalled = new Promise<never>(() => {});
    await expect(withTimeout(stalled, 20)).rejects.toBeInstanceOf(TimeoutError);
  });

  it('keeps the original rejection', async () => {
    await expect(withTimeout(Promise.reject(new Error('boom')), 1000)).rejects.toThrow('boom');
  });

  it('a zero budget disables the guard', async () => {
    const stalled = new Promise<string>((resolve) => setTimeout(() => resolve('late'), 10));
    await expect(withTimeout(stalled, 0)).resolves.toBe('late');
  });
});
