// Runs `worker` over `items` with at most `concurrency` running at once (a tiny
// promise pool: each runner pulls the next item when it finishes). Used to keep
// the LLM busy without flooding it. When `signal` is aborted no new item is
// started (work already running finishes or is aborted by its own caller).
export async function pool<T>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<void>,
  signal?: AbortSignal
) {
  let next = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (next < items.length && !signal?.aborted) {
      const i = next++;
      await worker(items[i], i);
    }
  });
  await Promise.all(runners);
}
