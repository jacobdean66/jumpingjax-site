// Only reconnect to an existing signed job. Never replay a generation request.
function waitForPage(ms: number, signal: AbortSignal) {
  signal.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const finish = () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("pageshow", wake);
      window.removeEventListener("online", wake);
      signal.removeEventListener("abort", finish);
      if (signal.aborted) reject(signal.reason);
      else resolve();
    };
    const wake = () => {
      if (!document.hidden && navigator.onLine !== false) finish();
    };
    const timer = setTimeout(wake, ms);
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("pageshow", wake);
    window.addEventListener("online", wake);
    signal.addEventListener("abort", finish, { once: true });
  });
}

export async function pollJob(
  job: string,
  scene: string,
  onStatus: (message: string) => void,
  signal: AbortSignal,
) {
  if (!job) throw Error("Missing render reference.");
  const expected = scene === "still" ? "image/jpeg" : "video/mp4";
  let failures = 0;
  const started = Date.now();
  for (let checks = 0; checks < 300;) {
    if (navigator.onLine === false) onStatus("Waiting for connection");
    await waitForPage(Math.min(16000, 4000 * 2 ** failures), signal);
    signal.throwIfAborted();
    if (document.hidden) continue;
    onStatus(
      "Rendering · " + Math.round((Date.now() - started) / 1000) + "s elapsed",
    );
    const task = new AbortController();
    const pause = () => {
      if (document.hidden) task.abort();
    };
    const cancel = () => task.abort();
    const timer = setTimeout(cancel, 65000);
    document.addEventListener("visibilitychange", pause);
    signal.addEventListener("abort", cancel, { once: true });
    let terminal = false;
    try {
      const response = await fetch(
        "/api/social-posts/photo-journey/transition",
        {
          method: "POST",
          headers: { "x-journey-scene": scene, "x-journey-job": job },
          signal: task.signal,
        },
      );
      if (!response.ok) {
        if (response.status >= 500 || [408, 429].includes(response.status))
          throw Error();
        terminal = true;
        const body = await response.json().catch(() => null);
        throw Error(body?.error || "Could not check the existing render.");
      }
      if (response.headers.get("content-type")?.startsWith(expected)) {
        onStatus("Downloading " + (scene === "still" ? "image" : "clip"));
        const blob = await response.blob();
        if (!blob.size) throw Error();
        return blob;
      }
      if (!(await response.json()).pending) throw Error();
      failures = 0;
      checks++;
    } catch (error) {
      signal.throwIfAborted();
      if (terminal) throw error;
      if (!document.hidden && navigator.onLine !== false && ++failures >= 5)
        throw Error(
          "Connection interrupted while checking the existing render.",
        );
      onStatus("Reconnecting to existing render…");
    } finally {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", pause);
      signal.removeEventListener("abort", cancel);
    }
  }
  throw Error("The existing render is still pending.");
}
