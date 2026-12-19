"use client";
import { useRef, useState, useLayoutEffect, type ReactNode } from "react";
import Link from "next/link";
import { ChevronRight, X } from "lucide-react";

export function Detail({
  label,
  trigger,
  children,
}: {
  label: string;
  trigger: ReactNode;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        className="pd-trigger"
        aria-haspopup="dialog"
        aria-label={label}
        onClick={() => ref.current?.showModal()}
      >
        {trigger}
      </button>
      <dialog
        className="pd-dialog"
        ref={ref}
        aria-label={label}
        onClick={(e) => {
          if (e.target === ref.current) ref.current.close();
        }}
      >
        <div>
          <button
            className="pd-close"
            aria-label="Close"
            onClick={() => ref.current?.close()}
          >
            <X />
          </button>
          {children}
        </div>
      </dialog>
    </>
  );
}

type Row = {
  name: string;
  amount: string;
  info: string;
  details: ReactNode;
  id: string;
};
export function Records({
  rows,
  previous,
  next,
  last = false,
  offset = 0,
}: {
  rows: Row[];
  last?: boolean;
  previous?: string;
  next?: string;
  offset?: number;
}) {
  const list = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(1);
  const [first, setFirst] = useState(last ? Math.max(0, rows.length - 1) : 0);
  useLayoutEffect(() => {
    const node = list.current!;
    const observer = new ResizeObserver(() =>
      setSize(Math.max(1, Math.floor(node.clientHeight / 64))),
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const start =
    Math.floor(Math.min(first, Math.max(0, rows.length - 1)) / size) * size;
  const end = Math.min(start + size, rows.length);
  return (
    <>
      <div className="pd-list" ref={list}>
        {rows.slice(start, end).map((row) => (
          <Detail
            key={row.id}
            label={row.name + " · " + row.amount + " · " + row.info}
            trigger={
              <>
                <span>
                  <b>{row.name}</b>
                  <small>{row.info}</small>
                </span>
                <strong>{row.amount}</strong>
                <ChevronRight size={16} />
              </>
            }
          >
            {row.details}
          </Detail>
        ))}
        {!rows.length && <p>No payments on this page.</p>}
      </div>
      <nav className="pd-pager" aria-label="Payment records">
        {start === 0 && previous ? (
          <Link href={previous}>Newer</Link>
        ) : (
          <button disabled={!start} onClick={() => setFirst(start - size)}>
            Newer
          </button>
        )}
        <span aria-live="polite">
          {rows.length
            ? offset + start + 1 + " – " + (offset + end)
            : "0 records"}
        </span>
        {end === rows.length && next ? (
          <Link href={next}>Older</Link>
        ) : (
          <button disabled={end === rows.length} onClick={() => setFirst(end)}>
            Older
          </button>
        )}
      </nav>
    </>
  );
}
