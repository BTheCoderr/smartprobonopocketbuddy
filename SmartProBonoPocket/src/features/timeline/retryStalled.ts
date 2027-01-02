/**
 * Runs work that can stall without ever finishing, and starts it once more if it does.
 * A result that arrives after its attempt was given up goes to `discard`.
 */
export async function retryStalled<T>(work: () => Promise<T>, discard: (late: T) => void, limitMs = 15000): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let abandoned = false;
    const running = work();
    running.then(result => { if (abandoned) discard(result); }, () => undefined);
    const stalled = new Promise<null>(resolve => { timer = setTimeout(() => { abandoned = true; resolve(null); }, limitMs); });
    try {
      const finished = await Promise.race([running.then(result => ({ result })), stalled]);
      if (finished) return finished.result;
    } finally { clearTimeout(timer); }
    if (attempt === 2) throw new Error('Stalled twice.');
  }
}
