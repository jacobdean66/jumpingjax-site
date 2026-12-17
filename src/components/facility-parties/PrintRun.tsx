"use client";
import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { BackDialog, type BackPreview } from "./BackDialog";
import { InvitationSheet } from "./InvitationSheet";
import { encodeInvitationQr } from "./InvitationQrSource";

const Run = createContext<{
  count: string;
  setCount: (value: string) => void;
  duplex: boolean;
  setDuplex: (value: boolean) => void;
} | null>(null);

export function PrintRun({
  quantity,
  children,
}: {
  quantity: number;
  children: ReactNode;
}) {
  const [count, setCount] = useState(String(quantity));
  const [duplex, setDuplex] = useState(true);
  return (
    <Run.Provider value={{ count, setCount, duplex, setDuplex }}>
      {children}
    </Run.Provider>
  );
}

export function PrintControls({
  children,
  enabled = true,
  backPreview,
}: {
  children: ReactNode;
  enabled?: boolean;
  backPreview: BackPreview;
}) {
  const { count, setCount, duplex, setDuplex } = useContext(Run)!;
  if (!enabled) return children;
  const sheets = Math.ceil(Number(count) / 4);
  const valid = Number.isInteger(Number(count)) && sheets >= 1 && sheets <= 50;
  return (
    <div className="col-span-full flex flex-wrap items-center gap-3 rounded-2xl bg-sky-50 p-4 text-sm font-bold text-slate-950 print:hidden">
      <label>
        Sheets{" "}
        <input
          type="number"
          inputMode="numeric"
          min={1}
          max={50}
          value={count ? sheets : ""}
          className="w-20 rounded-lg border bg-white p-2 text-base"
          onChange={(e) =>
            setCount(e.target.value && String(Number(e.target.value) * 4))
          }
        />
      </label>
      <label>
        Invitations{" "}
        <input
          type="number"
          inputMode="numeric"
          min={1}
          max={200}
          value={count}
          className="w-20 rounded-lg border bg-white p-2 text-base"
          onChange={(e) => setCount(e.target.value)}
        />
      </label>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={duplex}
          onChange={(e) => setDuplex(e.target.checked)}
        />{" "}
        Guest-list backs
      </label>
      <div className="grid w-full grid-cols-2 items-start gap-2">
        <fieldset disabled={!valid} className="min-w-0 disabled:opacity-50">
          {children}
        </fieldset>
        <BackDialog {...backPreview} />
      </div>
      <p aria-live="polite" className="w-full">
        {valid
          ? `${sheets} sheet${sheets === 1 ? "" : "s"} · ${sheets * 4} invitations · ${sheets * (duplex ? 2 : 1)} print pages. Choose 1 copy and ${duplex ? "two-sided" : "one-sided"} printing.`
          : "Enter 1–50 whole sheets or 1–200 invitations."}
      </p>
    </div>
  );
}

export function RunSheet({
  guestUrl,
  ...props
}: ComponentProps<typeof InvitationSheet> & { guestUrl: string }) {
  const { count, duplex } = useContext(Run)!;
  const image = useMemo(() => encodeInvitationQr(guestUrl, true), [guestUrl]);
  const sheets = Math.ceil(Number(count) / 4);
  if (!Number.isInteger(Number(count)) || sheets < 1 || sheets > 50)
    return null;
  return (
    <InvitationSheet
      {...props}
      sheets={sheets}
      back={duplex ? { guestUrl, image } : undefined}
    />
  );
}
