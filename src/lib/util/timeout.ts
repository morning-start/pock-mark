/**
 * A message to the service worker can stall for ever when MV3 recycled it
 * mid-call: the promise neither resolves nor rejects, and every button guarded
 * by `busy` stays disabled — the page looks frozen. Racing a timer turns that
 * into a visible error and re-enables the UI.
 */
export class TimeoutError extends Error {
  constructor(ms: number) {
    super(`BACKGROUND_TIMEOUT: no reply within ${ms}ms`);
    this.name = 'TimeoutError';
  }
}

export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  if (ms <= 0) return promise;
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new TimeoutError(ms)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (cause) => {
        clearTimeout(timer);
        reject(cause);
      },
    );
  });
}
