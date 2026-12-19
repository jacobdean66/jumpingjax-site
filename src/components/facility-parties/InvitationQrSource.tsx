"use client";
import {
  createContext,
  useContext,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import qr from "qrcode-generator";

// Only share within this sheet. Never cache booking URLs across server requests.
type Source = { href: string; vector: boolean; image: string };
const SheetQr = createContext<Source | null>(null);
const subscribe = () => () => {};
export function encodeInvitationQr(href: string, vector: boolean) {
  const symbol = qr(0, "M");
  symbol.addData(href);
  symbol.make();
  if (!vector) return symbol.createDataURL(7, 28);
  // One stroked segment per horizontal run replaces a rectangle per dark module.
  // Preserve the original four-module quiet zone and eight pixels per module.
  const n = symbol.getModuleCount(),
    size = (n + 8) * 8;
  let path = "";
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      if (!symbol.isDark(row, col)) continue;
      const start = col;
      while (col + 1 < n && symbol.isDark(row, col + 1)) col++;
      path +=
        "M" +
        (start + 4) * 8 +
        " " +
        (row * 8 + 36) +
        "h" +
        (col - start + 1) * 8;
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><rect width="100%" height="100%" fill="white"/><path d="${path}" stroke="black" stroke-width="8" fill="none" shape-rendering="crispEdges"/></svg>`;
  return "data:image/svg+xml;base64," + btoa(svg);
}
function useSource(href: string | undefined, vector: boolean) {
  const local = useSyncExternalStore(
    subscribe,
    () => true,
    () => vector,
  );
  const shared = useContext(SheetQr);
  return useMemo(() => {
    if (!href || (!local && !vector)) return null;
    if (shared?.href === href && shared.vector === vector) return shared;
    return { href, vector, image: encodeInvitationQr(href, vector) };
  }, [local, shared, href, vector]);
}
export function SheetQrProvider({
  href,
  vector,
  children,
}: {
  href?: string;
  vector: boolean;
  children: ReactNode;
}) {
  const value = useSource(href, vector);
  return <SheetQr.Provider value={value}>{children}</SheetQr.Provider>;
}
export function useInvitationQr(href: string | undefined, vector: boolean) {
  return useSource(href, vector)?.image;
}
