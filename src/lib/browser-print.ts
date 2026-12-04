// Keep printing inside the original click gesture. Browsers may ignore print().
export function requestBrowserPrint(
  onUnavailable: () => void,
  target: Pick<Window, "print" | "addEventListener" | "removeEventListener" | "setTimeout"> = window,
): void {
  let started = false;
  const markStarted = () => { started = true; };
  const cleanup = () => target.removeEventListener("beforeprint", markStarted);
  target.addEventListener("beforeprint", markStarted, { once: true });
  try {
    target.print();
  } catch {
    cleanup();
    onUnavailable();
    return;
  }
  target.setTimeout(() => {
    cleanup();
    if (!started) onUnavailable();
  }, 1000);
}
