"use client";
import { useEffect, useRef, useState } from "react";
import { AgentBrowserControls } from "../agents/AgentBrowserControls";
import { CodeRepairClient } from "../agents/CodeRepairClient";
const pages = {
  inventory: "/admin/inventory",
  booking: "/facility-parties",
  invitations: "/admin/front-desk/invitations",
};
type Party = { id: string; label: string };
export async function post(body: unknown) {
  const r = await fetch("/api/admin/receptionist/sol", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const value = await r.json();
  if (!r.ok) throw Error(value.error || "Request failed.");
  return value;
}
export function PhoneLink({
  onWebsite,
  onCommand,
}: {
  onWebsite: () => void;
  onCommand: () => void;
}) {
  const [code, type] = useState(""),
    [device, set] = useState(""),
    [message, tell] = useState(""),
    [busy, lock] = useState(false),
    [panel, open] = useState(""),
    [parties, list] = useState<Party[]>([]),
    [party, select] = useState(""),
    [pdf, preview] = useState(""),
    [image, render] = useState("");
  const frame = useRef<HTMLIFrameElement>(null),
    area = useRef<HTMLDivElement>(null);
  const [ready, loaded] = useState(false);
  const page = Object.hasOwn(pages, panel)
    ? pages[panel as keyof typeof pages]
    : null;
  useEffect(
    () => () => {
      if (pdf) URL.revokeObjectURL(pdf);
      if (image) URL.revokeObjectURL(image);
    },
    [pdf, image],
  );
  async function pair() {
    lock(true);
    tell("");
    try {
      const id = crypto.randomUUID();
      const r = await post({ action: "desktop", op: "pair", device: id, code });
      if (r.paired) {
        set(id);
        type("");
        tell("Linked for this call, up to 15 minutes. Keep this page open.");
      } else tell("Code expired or invalid. Say connect desktop again.");
    } catch (e) {
      tell((e as Error).message);
    } finally {
      lock(false);
    }
  }
  async function print() {
    if (!pdf || !ready || !frame.current?.contentWindow) {
      tell("Select a party and load its approved PDF first.");
      return;
    }
    try {
      frame.current.contentWindow.focus();
      frame.current.contentWindow.print();
      tell(
        "Print requested. Confirm in your browser or open the PDF manually.",
      );
    } catch {
      tell("Open the PDF and choose Print in your browser.");
    }
  }
  async function show(name: string) {
    tell("");
    if (name !== "print") {
      preview("");
      render("");
      select("");
      loaded(false);
    }
    open(name);
    if (name === "website") {
      onWebsite();
      open("");
      return;
    }
    if (name === "print") {
      if (pdf) {
        await print();
        return;
      }
      try {
        const r = await post({ action: "parties" });
        list(r.parties);
        tell(
          r.parties.length
            ? "Choose a party to preview its approved invitation."
            : "No upcoming parties found.",
        );
      } catch (e) {
        tell((e as Error).message);
      }
    }
  }
  const command = useRef(show);
  useEffect(() => {
    command.current = async (name) => {
      onCommand();
      await show(name);
    };
  });
  useEffect(() => {
    if (!device) return;
    let active = true,
      timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const result = await post({ action: "desktop", device, op: "poll" });
        if (!active) return;
        if (!result.paired) {
          set("");
          tell("Phone link ended.");
          return;
        }
        if (result.command) {
          if (result.command !== "website")
            requestAnimationFrame(() =>
              area.current?.scrollIntoView({ block: "start" }),
            );
          await command.current(result.command);
        }
      } catch {
        if (active) {
          set("");
          tell("Connection lost. Pair again.");
        }
        return;
      }
      if (active) timer = setTimeout(poll, 2600);
    }
    void poll();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [device]);
  async function load() {
    lock(true);
    tell("");
    loaded(false);
    try {
      const r = await fetch(
        "/api/facility/invitations/" +
          encodeURIComponent(party) +
          "/approved?format=pdf",
        { cache: "no-store", redirect: "error" },
      );
      if (
        !r.ok ||
        !r.headers.get("content-type")?.startsWith("application/pdf")
      )
        throw Error(
          "No printable PDF available. Review the invitation before printing.",
        );
      const png = await fetch(
        "/api/facility/invitations/" +
          encodeURIComponent(party) +
          "/approved?format=png",
        { cache: "no-store", redirect: "error" },
      );
      const file = await r.blob();
      if (png.ok && png.headers.get("content-type")?.startsWith("image/png")) {
        render(URL.createObjectURL(await png.blob()));
      } else
        tell(
          "Use the approved PDF to print. The image preview is unavailable.",
        );
      preview(URL.createObjectURL(file));
    } catch (e) {
      tell((e as Error).message);
    } finally {
      lock(false);
    }
  }
  return (
    <div ref={area} className="panel jax-work">
      <h2>Phone link</h2>
      <p>
        On your test call, say “Let me talk to Jax” and “Connect desktop.” Enter
        the code within two minutes.
      </p>
      {device ? (
        <button
          onClick={() => {
            void post({ action: "desktop", device, op: "disconnect" }).catch(
              () => {},
            );
            set("");
            tell("Disconnected.");
          }}
        >
          Disconnect phone
        </button>
      ) : (
        <form
          className="line"
          onSubmit={(e) => {
            e.preventDefault();
            void pair();
          }}
        >
          <input
            aria-label="Phone code"
            placeholder="6-digit code"
            inputMode="numeric"
            autoComplete="off"
            maxLength={6}
            value={code}
            onChange={(e) => type(e.target.value.replace(/\D/g, ""))}
          />
          <button disabled={busy || code.length !== 6}>Link phone</button>
        </form>
      )}
      <div className="flex flex-wrap gap-2 my-3">
        {Object.entries({
          print: "Print invitations",
          invitations: "Invitation editor",
          booking: "Book a party",
          inventory: "Inventory",
          repairs: "Code repairs",
          browser: "Browser controls",
        }).map(([k, label]) => (
          <button
            key={k}
            aria-pressed={panel === k}
            onClick={() => void show(k)}
          >
            {label}
          </button>
        ))}
        {panel && (
          <button
            onClick={() => {
              open("");
              preview("");
              render("");
              select("");
              tell("");
            }}
          >
            Close tool
          </button>
        )}
      </div>
      <p role="status">{message}</p>
      {page && (
        <>
          <a href={page} target="_blank" rel="noopener">
            Open full page ↗
          </a>
          <iframe key={page} src={page} title={panel} />
        </>
      )}
      {panel === "browser" && <AgentBrowserControls />}
      {panel === "repairs" && <CodeRepairClient />}
      {panel === "print" && (
        <>
          <select
            aria-label="Upcoming party"
            value={party}
            disabled={busy}
            onChange={(e) => {
              select(e.target.value);
              preview("");
              render("");
              loaded(false);
              tell("");
            }}
          >
            <option value="">Choose a party</option>
            {parties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
          {!pdf ? (
            <button disabled={busy || !party} onClick={load}>
              Preview approved PDF
            </button>
          ) : (
            <>
              <p>Only this invitation can be printed from your linked phone.</p>
              <button disabled={!ready} onClick={print}>
                Print selected invitation
              </button>
              <a href={pdf} target="_blank" rel="noopener">
                Open approved PDF ↗
              </a>
              {image && (
                <iframe
                  title="Approved invitation"
                  ref={frame}
                  srcDoc={`<!doctype html><html lang="en"><title>Approved invitations</title><style>@page{size:letter portrait;margin:0.25in}body{margin:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:repeat(2,minmax(0,1fr));gap:.125in;aspect-ratio:8/10.5}img{width:100%;height:100%;object-fit:contain;min-width:0;min-height:0}@media print{body{width:8in;height:10.49in}}</style><body>${('<img alt="Invitation" src="' + image + '">').repeat(4)}</body></html>`}
                  onLoad={() => {
                    const images = frame.current?.contentDocument?.images;
                    const ok =
                      images?.length === 4 &&
                      Array.from(images).every(
                        (img) => img.complete && img.naturalWidth > 0,
                      );
                    loaded(ok);
                    if (!ok)
                      tell(
                        "Open the approved PDF to print. The preview could not load.",
                      );
                  }}
                />
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
