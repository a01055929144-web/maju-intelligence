/** Visible data views only. Alerts use their separate opt-in background poll. */
export function startOrderAutoRefresh(refresh: () => Promise<void>, onError: (error: unknown) => void) {
  let pending = false;
  let stopped = false;
  const run = async () => {
    if (stopped || pending || document.visibilityState === "hidden") return;
    pending = true;
    try { await refresh(); } catch (error) { if (!stopped) onError(error); }
    finally { pending = false; }
  };
  const timer = window.setInterval(() => void run(), 15_000);
  const resume = () => { void run(); };
  document.addEventListener("visibilitychange", resume);
  window.addEventListener("focus", resume);
  window.addEventListener("company-notifications:reload", resume);
  return () => {
    stopped = true;
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", resume);
    window.removeEventListener("focus", resume);
    window.removeEventListener("company-notifications:reload", resume);
  };
}

/** Keep unchanged row references; callers retain selection and editing state. */
export function mergeOrderRows<T extends { id: string }>(previous: readonly T[], incoming: readonly T[]) {
  const old = new Map(previous.map(row => [row.id, row]));
  return incoming.map(row => {
    const prior = old.get(row.id);
    return prior && JSON.stringify(prior) === JSON.stringify(row) ? prior : row;
  });
}
