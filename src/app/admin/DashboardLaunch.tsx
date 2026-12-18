"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import { useRouter } from "next/navigation";

function installed() {
  return (
    (navigator as Navigator & { standalone?: boolean }).standalone === true ||
    matchMedia(
      "(display-mode: standalone), (display-mode: window-controls-overlay)",
    ).matches
  );
}

// A mobile home-screen tap can simply unhide the current document. Present the
// same dashboard above it so that returning doesn't destroy an unfinished task.
export function DashboardLaunch({ home }: { home: ReactNode }) {
  const router = useRouter();
  const [shown, show] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const started = useRef(false);

  useLayoutEffect(() => {
    if (shown) dialog.current?.showModal();
  }, [shown]);

  useEffect(() => {
    if (!installed()) return;
    // Some iOS home-screen icons remember the original install URL even
    // after the manifest changes. Preserve internal navigation and task links.
    if (!started.current) {
      started.current = true;
      const navigation = performance.getEntriesByType("navigation")[0] as
        PerformanceNavigationTiming | undefined;
      if (
        navigation?.type === "navigate" &&
        !document.referrer &&
        location.pathname !== "/admin" &&
        !location.search &&
        !location.hash
      ) {
        router.replace("/admin");
      }
    }
    let away = document.hidden;
    function resume() {
      if (!away || document.hidden) return;
      away = false;
      if (dialog.current?.open) {
        dialog.current
          .querySelectorAll("details[open]")
          .forEach((el) => el.removeAttribute("open"));
        return;
      }
      if (location.pathname === "/admin" || location.pathname === "/admin/") {
        document
          .querySelectorAll(".jax-dashboard details[open]")
          .forEach((el) => el.removeAttribute("open"));
        window.scrollTo(0, 0);
        return;
      }
      if (home) show(true);
      else router.replace("/admin");
    }
    function visibility() {
      if (!document.hidden) {
        resume();
        return;
      }
      away = true;
      // Prepare the OS app-switcher snapshot before the browser suspends JS.
      if (home && !dialog.current?.open && !/^\/admin\/?$/.test(location.pathname)) {
        flushSync(() => show(true));
      }
    }
    function restore(event: PageTransitionEvent) {
      if (event.persisted) resume();
    }
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pageshow", restore);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pageshow", restore);
    };
  }, [home, router]);

  if (!shown || !home) return null;
  return (
    <dialog
      ref={dialog}
      className="dashboard-reopen"
      aria-label="Front Desk"
      onClose={() => show(false)}
      onClickCapture={(event) => {
        if (event.target instanceof Element && event.target.closest("a[href]"))
          dialog.current?.close();
      }}
    >
      {home}
      <button
        className="dashboard-resume"
        onClick={() => dialog.current?.close()}
      >
        Return to previous screen
      </button>
    </dialog>
  );
}
