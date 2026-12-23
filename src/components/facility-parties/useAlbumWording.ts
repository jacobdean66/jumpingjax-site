"use client";
import { useEffect, useState } from "react";
export type AlbumSetting = { id: string; enabled: boolean };
export function useAlbumWording(setting?: AlbumSetting) {
  const [change, setChange] = useState<AlbumSetting>();
  useEffect(() => {
    function sync(event: Event) {
      const current = (event as CustomEvent<AlbumSetting>).detail;
      if (current.id === setting?.id) setChange(current);
    }
    window.addEventListener("party-memories-setting", sync);
    return () => window.removeEventListener("party-memories-setting", sync);
  }, [setting?.id]);
  return change && change.id === setting?.id
    ? change.enabled
    : !!setting?.enabled;
}
