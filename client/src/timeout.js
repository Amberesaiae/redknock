// timeout.js: one bounded wait, shared by boot, the rules loader and the
// chain client, so a hung network, wallet or wasm module can never leave
// the loading card up forever (defects S3-18). A timeout is a recoverable
// error: callers fall back to offline play or show a retry message.

export class TimeoutError extends Error {
  constructor(label, ms) {
    super(`${label} did not answer within ${Math.round(ms / 100) / 10} seconds.`);
    this.name = "TimeoutError";
    this.code = "timeout";
    this.label = label;
    this.ms = ms;
  }
}

/**
 * Races `work` (a promise, or a function returning one) against `ms`.
 * The underlying work is not cancelled by this alone; pass an
 * AbortSignal to fetch where the caller can.
 */
export function withTimeout(work, ms, label = "That step") {
  const promise = typeof work === "function" ? Promise.resolve().then(work) : Promise.resolve(work);
  if (!Number.isFinite(ms) || ms <= 0) return promise;
  let timer;
  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new TimeoutError(label, ms)), ms);
  });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}
