"use client";
import dynamic from "next/dynamic";
import { useAdminMotion } from "./AdminExperience";
import { Component, useEffect, useState, type ReactNode } from "react";
import { DashboardSculptureFallback } from "./DashboardSculptureFallback";
const CommandScene = dynamic(() => import("./DashboardCommandScene"), {
  ssr: false,
  loading: () => <DashboardSculptureFallback />,
});
class SceneBoundary extends Component<{children:ReactNode}, {failed:boolean}> {
  state = {failed:false};
  static getDerivedStateFromError() { return {failed:true}; }
  render() { return this.state.failed ? <DashboardSculptureFallback /> : this.props.children; }
}
export function DashboardSculpture() {
  const {enabled} = useAdminMotion();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!enabled || ready) return;
    if (typeof window.requestIdleCallback === "function") {
      const idle = window.requestIdleCallback(() => setReady(true), {timeout: 2000});
      return () => window.cancelIdleCallback(idle);
    }
    const timer = window.setTimeout(() => setReady(true), 500);
    return () => window.clearTimeout(timer);
  }, [enabled, ready]);
  if (!ready) return <DashboardSculptureFallback />;
  return <SceneBoundary><CommandScene /></SceneBoundary>;
}
