const hidden = () => typeof document !== "undefined" && document.hidden;
const offline = () =>
  typeof navigator !== "undefined" && navigator.onLine === false;
// Only reconnect to an existing signed job. Never replay a generation request.
function waitForPage(ms: number, signal: AbortSignal) {
  signal.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const finish = () => {
      clearTimeout(timer);
      globalThis.document?.removeEventListener("visibilitychange", wake);
      globalThis.window?.removeEventListener("pageshow", wake);
      globalThis.window?.removeEventListener("online", wake);
      signal.removeEventListener("abort", finish);
      if (signal.aborted) reject(signal.reason);
      else resolve();
    };
    const wake = () => {
      if (!hidden() && !offline()) finish();
    };
    const timer = setTimeout(wake, ms);
    globalThis.document?.addEventListener("visibilitychange", wake);
    globalThis.window?.addEventListener("pageshow", wake);
    globalThis.window?.addEventListener("online", wake);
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
  const lookup = job.startsWith("journey-");
  for (let checks = 0; checks < 300;) {
    if (offline()) onStatus("Waiting for connection");
    await waitForPage(Math.min(16000, 4000 * 2 ** failures), signal);
    signal.throwIfAborted();
    if (hidden()) continue;
    onStatus(
      (lookup ? "Checking submitted request · " : "Rendering · ") +
        Math.round((Date.now() - started) / 1000) +
        "s elapsed",
    );
    const task = new AbortController();
    const pause = () => {
      if (hidden()) task.abort();
    };
    const cancel = () => task.abort();
    const timer = setTimeout(cancel, 65000);
    globalThis.document?.addEventListener("visibilitychange", pause);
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
        if (response.status >= 500 || [408, 425, 429].includes(response.status))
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
      if (!hidden() && !offline() && ++failures >= 5)
        throw Error(
          lookup
            ? "Couldn’t confirm the original request. No new render was started during recovery."
            : "Connection interrupted while checking the existing render.",
        );
      onStatus("Reconnecting to existing render…");
    } finally {
      clearTimeout(timer);
      globalThis.document?.removeEventListener("visibilitychange", pause);
      signal.removeEventListener("abort", cancel);
    }
  }
  throw Error("The existing render is still pending.");
}
