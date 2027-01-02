/** The result, or null if it takes too long or fails. Late results are ignored. */
export async function within<T>(work: Promise<T>, limitMs: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), limitMs); });
  try { return await Promise.race([work, limit]); } catch { return null; } finally { clearTimeout(timer); }
}
