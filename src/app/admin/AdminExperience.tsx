"use client";

import { useSyncExternalStore } from "react";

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

export function AdminExperience({ children }: { children: React.ReactNode }) {
  const enabled = useSyncExternalStore(subscribeMotion, motionSnapshot, () => false);
  return <div className="admin-experience" data-motion={enabled ? "on" : "off"}>{children}</div>;
}
