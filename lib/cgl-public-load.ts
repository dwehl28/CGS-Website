// Only for a single public resource with no request-specific inputs. The DB
// lease still coordinates SGT writers across different server instances.
export function sharePublicLoad<T>(load: () => Promise<T>, ttlMs: number, retryMs = 10_000) {
  let pending: Promise<T> | undefined;
  let last: { value: T; until: number } | undefined;
  let failure: { error: unknown; until: number } | undefined;
  return async (): Promise<T> => {
    const now = Date.now();
    if (last && now < last.until) return last.value;
    if (failure && now < failure.until) throw failure.error;
    if (pending) return pending;
    pending = Promise.resolve().then(load);
    try {
      const value = await pending;
      if (ttlMs > 0) last = { value, until: Date.now() + ttlMs };
      failure = undefined;
      return value;
    } catch (error) {
      failure = { error, until: Date.now() + retryMs };
      throw error;
    } finally {
      pending = undefined;
    }
  };
}
