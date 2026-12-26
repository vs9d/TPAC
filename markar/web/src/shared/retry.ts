const WAITS = [1000, 2000, 4000, 8000, 15000, 30000];
const LIMIT = 15000; // a request that hangs on a weak network counts as failed

/** Loads something the app can't work without: keeps trying until it arrives (a server restart or a weak network must not
 *  leave the screens empty until the app is closed). Tries at once when the network or the app comes back. Returns a stop function. */
export function loadUntil<T>(get: () => Promise<T>, done: (v: T) => void, onFail?: () => void) {
  let n = 0, turn = 0, over = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => { over = true; clearTimeout(timer); window.removeEventListener("online", now); document.removeEventListener("visibilitychange", now); };
  const failed = (mine: number) => {
    if (over || mine !== turn) return;
    turn++; // a late answer still counts (see below), a late failure doesn't
    onFail?.();
    timer = setTimeout(run, WAITS[Math.min(n++, WAITS.length - 1)]);
  };
  function run() {
    const mine = ++turn;
    clearTimeout(timer);
    timer = setTimeout(() => failed(mine), LIMIT);
    get().then((v) => { if (over) return; stop(); done(v); }, () => { if (mine === turn) clearTimeout(timer); failed(mine); });
  }
  function now() { if (!over && document.visibilityState !== "hidden") run(); }
  window.addEventListener("online", now);
  document.addEventListener("visibilitychange", now);
  run();
  return stop;
}
