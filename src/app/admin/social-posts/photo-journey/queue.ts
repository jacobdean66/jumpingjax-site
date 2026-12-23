// Submit only explicitly approved scenes. Drain in-flight work on failure
// before unlocking the editor, without starting another paid request.
export async function renderBatch(
  indices: number[],
  signal: AbortSignal,
  render: (index: number) => Promise<void>,
) {
  let cursor = 0;
  let stopped = false;
  async function next() {
    while (!stopped && cursor < indices.length) {
      signal.throwIfAborted();
      const index = indices[cursor++];
      try {
        await render(index);
      } catch (error) {
        stopped = true;
        throw error;
      }
    }
  }
  const results = await Promise.allSettled([next(), next()]);
  signal.throwIfAborted();
  for (const result of results)
    if (result.status === "rejected") throw result.reason;
}
