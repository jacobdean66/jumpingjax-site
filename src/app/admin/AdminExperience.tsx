"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useSyncExternalStore } from "react";

function motionSnapshot() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  try {
    // Honor existing opt-outs from the former dashboard control.
    return localStorage.getItem("jumpingjax-admin-motion") !== "off";
  } catch {
    return true;
  }
}

function subscribeMotion(listener: () => void) {
  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}

function StationVisit() {
  const path = usePathname();
  const search = useSearchParams();
  useEffect(() => {
    if (window.frameElement?.hasAttribute("data-station"))
      window.frameElement.dispatchEvent(new Event("station-visit"));
  }, [path, search]);
  return null;
}

export function AdminExperience({ children }: { children: React.ReactNode }) {
  const enabled = useSyncExternalStore(subscribeMotion, motionSnapshot, () => false);
  return <div className="admin-experience" data-motion={enabled ? "on" : "off"}><Suspense fallback={null}><StationVisit /></Suspense>{children}</div>;
}
