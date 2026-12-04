import assert from "node:assert/strict";
import test from "node:test";
import { requestBrowserPrint } from "./browser-print.ts";

function fakeBrowser(mode: "normal" | "blocked" | "throws") {
  const events = new EventTarget();
  const timers: (() => void)[] = [];
  let calls = 0;
  const target = {
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
    print() {
      calls++;
      if (mode === "throws") throw new Error("Print blocked");
      if (mode === "normal") events.dispatchEvent(new Event("beforeprint"));
    },
    setTimeout(callback: () => void) { timers.push(callback); return timers.length; },
  } as unknown as Parameters<typeof requestBrowserPrint>[1];
  return { target, calls: () => calls, finish: () => timers.splice(0).forEach(fn => fn()) };
}

for (const mode of ["normal", "blocked", "throws"] as const) {
  test("print request: " + mode, () => {
    const browser = fakeBrowser(mode);
    let fallbacks = 0;
    requestBrowserPrint(() => fallbacks++, browser.target);
    assert.equal(browser.calls(), 1);
    if (mode === "throws") assert.equal(fallbacks, 1);
    browser.finish();
    assert.equal(fallbacks, mode === "normal" ? 0 : 1);
  });
}
