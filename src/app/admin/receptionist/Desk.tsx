"use client";
import { Transcript, PastTranscript } from "./Transcript";
import { Sol } from "./Sol";
import { modes, weekdays, guidance } from "@/lib/receptionist/desk/model";
import Link from "next/link";
import { ProfileEditor } from "../customers/Customers";
import { useEffect, useState, useRef, useCallback } from "react";
import {
  ArrowLeft,
  Headphones,
  ArrowUpRight,
  Phone,
  Clock3,
  Plus,
  ChevronRight,
  Search,
  RefreshCw,
} from "lucide-react";
import {
  day,
  live,
  metrics,
  waiting,
  type Booking,
  type Call,
  type Desk as Data,
  type Memory,
} from "@/lib/receptionist/desk/model";
const url = "/api/admin/receptionist/desk";
const money = (n: number | null) =>
  n == null
    ? "Unavailable"
    : new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
      }).format(n / 100);
const date = (s: string) =>
  new Date(s).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/New_York",
  });
const label = (c: Call) => c.name || c.phone || c.email || "Unknown caller";
async function request<T>(body?: unknown): Promise<T> {
  const res = await fetch(
    url,
    body
      ? {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        }
      : { cache: "no-store" },
  );
  const data = await res.json();
  if (!res.ok) throw Error(data.error || "Unable to load records.");
  return data;
}
function Bookings({
  items,
  expanded = false,
}: {
  items: Booking[];
  expanded?: boolean;
}) {
  return (
    <>
      {!items.length && <p>No linked bookings.</p>}
      {items.map((b) => {
        const d = b.day?.slice(0, 10),
          path = "/admin/" + (b.kind === "facility" ? "facility" : "rentals");
        const href =
          path +
          (/^\d{4}-\d\d-\d\d$/.test(d)
            ? "?from=" + d + "&to=" + d + "&status=all"
            : "") +
          (b.kind === "facility" && d && d < day(new Date().toISOString())
            ? (/^\d{4}-\d\d-\d\d$/.test(d) ? "&" : "?") + "view=past"
            : "") +
          "#booking-" +
          b.id;
        return (
          <article key={b.kind + b.id}>
            <div className="line">
              <Link className="line booking-link" href={href}>
                <strong>
                  {b.name} · {b.kind}
                </strong>
                <span>Open booking ↗</span>
              </Link>
            </div>
            <p>
              {b.day} · {b.status}{" "}
              <Link href={href}>
                Total{" "}
                {money(b.total == null ? null : Math.round(b.total * 100))} ↗
              </Link>
            </p>
            <p>{[b.phone, b.email, b.address].filter(Boolean).join(" · ")}</p>
            <details open={expanded || undefined}>
              <summary>Posted to ledger · {money(b.paid)}</summary>
              {b.entries.map((e, i) => (
                <Link key={i} href="/admin/payments">
                  {date(e.date)} · {e.purpose} · {money(e.amount)} · {e.status}{" "}
                  ↗
                </Link>
              ))}
              {!b.entries.length && (
                <p>Verify any offline payments at the desk.</p>
              )}
            </details>
          </article>
        );
      })}
    </>
  );
}
export function History({
  memory: m,
  owner = false,
}: {
  memory: Memory;
  owner?: boolean;
}) {
  return (
    <>
      {m.conflict && (
        <div className="warn">
          Multiple possible identities. Verify each record separately before
          using any details.
        </div>
      )}
      {m.truncated && <p>Showing up to 50 records per category.</p>}
      {m.cards.map((card) => (
        <article key={card.id}>
          <Link href={card.href}>{card.name} · Open customer card ↗</Link>
          <p>
            {card.address} {card.paymentLabel}
          </p>
        </article>
      ))}
      <Bookings items={m.bookings} />
      <h3>Recent conversations</h3>
      {!m.calls.length && <p>No matching conversations.</p>}
      {m.calls.map((c) => (
        <details key={c.id}>
          <summary>
            {label(c)} · {date(c.started)} · {c.phase}
          </summary>
          <p>
            {c.channel} · {c.summary || "No summary received."}
          </p>
          {c.phone && <a href={"tel:+1" + c.phone}>{c.phone}</a>}
          {c.email && <a href={"mailto:" + c.email}>{c.email}</a>}
          {owner && c.channel === "phone" && <PastTranscript id={c.id} />}
          {c.address && <p>Reported address · {c.address}</p>}
          {c.estimate != null && <p>Estimate · {money(c.estimate)}</p>}
          {c.task.state && (
            <p>
              Follow-up · {c.task.state}
              {c.task.urgent && " · Urgent"}
            </p>
          )}
          {c.task.assignee && <p>Assigned to {c.task.assignee}</p>}
          {c.task.due && <p>Due {date(c.task.due)}</p>}
          {c.task.note && <p>{c.task.note}</p>}
          {c.booking_id && (
            <Bookings
              items={m.bookings.filter(
                (b) => b.kind === c.kind && b.id === c.booking_id,
              )}
            />
          )}
        </details>
      ))}
    </>
  );
}
function Recall({ call, owner }: { call: Call; owner: boolean }) {
  const [state, set] = useState<Memory | string>("Looking up history…");
  useEffect(() => {
    let valid = true;
    request<Memory>({ type: "memory", phone: call.phone, email: call.email })
      .then((m) => {
        if (valid) set(m);
      })
      .catch(() => {
        if (valid) set("History unavailable.");
      });
    return () => {
      valid = false;
    };
  }, [call.phone, call.email]);
  return typeof state === "string" ? (
    <p>{state}</p>
  ) : (
    <History owner={owner} memory={state} />
  );
}
function fields(f: HTMLFormElement) {
  return Object.fromEntries(new FormData(f)) as Record<string, string>;
}
export default function Desk({
  owner,
  staff,
}: {
  owner: boolean;
  staff: string;
}) {
  const [data, set] = useState<Data>(),
    [tab, show] = useState("Ask Jax"),
    [query, search] = useState(""),
    [now, tick] = useState(0),
    [picked, pick] = useState(""),
    [error, fail] = useState(""),
    [message, say] = useState(""),
    [busy, lock] = useState(false),
    [history, remember] = useState<Memory>();
  const seq = useRef(0);
  const callPanel = useRef<HTMLElement>(null);
  const callList = useRef<HTMLElement>(null);
  const lastRow = useRef<HTMLButtonElement | null>(null);
  function backToList() {
    pick("");
    requestAnimationFrame(() => {
      const row = lastRow.current;
      const target = row?.isConnected ? row : callList.current;
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({
        behavior: "instant",
        block: row?.isConnected ? "center" : "start",
      });
    });
  }
  const refresh = useCallback(async () => {
    const n = ++seq.current;
    try {
      const d = await request<Data>();
      if (n === seq.current) {
        set(d);
        tick(Date.now());
        fail("");
      }
    } catch (e) {
      if (n === seq.current) {
        set(undefined);
        remember(undefined);
        fail((e as Error).message);
      }
    }
  }, []);
  useEffect(() => {
    const run = () => {
      if (!document.hidden) void refresh();
    };
    run();
    const timer = setInterval(run, 5000);
    document.addEventListener("visibilitychange", run);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", run);
    };
  }, [refresh]);
  const [detail, drill] = useState("");
  const [feedOpen, showFeed] = useState(false);
  useEffect(() => {
    const route = () => {
      const t =
        location.hash === "#live"
          ? "Live calls"
          : location.hash === "#follow-ups"
            ? "Follow-ups"
            : null;
      if (t) {
        show(t);
        pick("");
        search("");
        drill("");
      }
    };
    window.addEventListener("hashchange", route);
    const frame = requestAnimationFrame(route);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", route);
    };
  }, []);
  function go(t: string) {
    drill("");
    showFeed(false);
    if (location.hash) window.history.replaceState(null, "", location.pathname);
    window.scrollTo({ top: 0, behavior: "instant" });
    show(t);
    pick("");
    say("");
    search("");
    remember(undefined);
  }
  async function save(v: Record<string, unknown>, msg = "Saved") {
    if (busy) return;
    lock(true);
    say("");
    try {
      const r = await request<Memory & { id: string }>(v);
      if (v.type === "memory") {
        remember(r);
        return;
      }
      await refresh();
      if (v.type === "add") {
        go("Follow-ups");
        pick(r.id);
      }
      if (
        v.type === "task" &&
        tab === "Follow-ups" &&
        (v.task as { state: string }).state === "done"
      )
        backToList();
      say(msg);
    } catch (e) {
      say((e as Error).message);
    } finally {
      lock(false);
    }
  }
  const calls = data?.calls || [],
    today = calls.filter((c) => day(c.started) === day(now)),
    active = calls.filter((c) => live(c, now));
  const pending = calls
    .filter((c) => waiting(c, now))
    .sort(
      (a, b) =>
        Number(b.task.urgent || b.phase === "manager") -
          Number(a.task.urgent || a.phase === "manager") ||
        (a.task.due || "z").localeCompare(b.task.due || "z"),
    );
  const selection =
    tab === "Overview"
      ? [...new Set([...active, ...pending, ...today])].slice(0, 12)
      : tab === "Live calls"
        ? active
        : tab === "Follow-ups"
          ? pending
          : calls;
  const results = selection.filter((c) =>
    [c.name, c.phone, c.email, c.summary, c.task.assignee, c.phase, c.task.note]
      .join(" ")
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  const c = results.find((item) => item.id === picked);
  // Only move focus on explicit selection, never on a background refresh.
  useEffect(() => {
    if (!picked) return;
    callPanel.current?.focus({ preventScroll: true });
    callPanel.current?.scrollIntoView({ behavior: "instant", block: "start" });
  }, [picked, tab]);
  const period = tab === "Overview" ? today : calls;
  const m = metrics(period, data?.bookings || []);
  const linked = (data?.bookings || []).filter((b) =>
    period.some((c) => c.kind === b.kind && c.booking_id === b.id),
  );
  const confirmed = linked.filter((b) =>
    ["approved", "confirmed"].includes(b.status),
  );
  const openCall = (id: string) => {
    go("Conversations");
    pick(id);
  };
  const list = (items: Call[]) =>
    items.length ? (
      items.map((r) => (
        <button className="row" key={r.id} onClick={() => openCall(r.id)}>
          <span>
            {label(r)} · {date(r.started)} · {r.phase}
            {r.estimate != null ? " · " + money(r.estimate) : ""}
          </span>
          <ChevronRight size={16} />
        </button>
      ))
    ) : (
      <p>No conversations in this group.</p>
    );
  const flags = data?.actions.filter((a) => a.action === "flag") || [];
  const linkedList = (rows: Booking[], payments = false) =>
    rows.length ? (
      rows.map((b) => (
        <div key={b.kind + b.id}>
          <Bookings items={[b]} expanded={payments} />
          {list(
            period.filter((c) => c.kind === b.kind && c.booking_id === b.id),
          )}
        </div>
      ))
    ) : (
      <p>No matching bookings in this period.</p>
    );
  const overview = tab === "Overview",
    settings = data?.settings;
  return (
    <section className="desk">
      <header className="line">
        <div>
          <h1>
            <Headphones /> Agent &amp; Receptionist
          </h1>
        </div>
        <div className="line">
          <button
            className={data?.online ? "badge green" : "badge"}
            aria-expanded={feedOpen}
            aria-controls="feed-info"
            onClick={() => showFeed(!feedOpen)}
          >
            {!data
              ? error
                ? "Feed unavailable"
                : "Checking calls…"
              : data.online
                ? "● Connected"
                : "○ Phone feed offline"}
            <ChevronRight size={14} />
          </button>
          <button aria-label="Refresh" onClick={refresh}>
            <RefreshCw size={16} />
          </button>
          <button className="primary" onClick={() => go("New callback")}>
            <Plus size={16} />
            New callback
          </button>
        </div>
      </header>
      <div className="notice" id="feed-info" hidden={!feedOpen}>
        <strong>Phone connection</strong>
        <p>
          {!data
            ? error || "Checking…"
            : data.online
              ? "The phone service is connected."
              : "The phone service is offline. Live controls are unavailable."}
        </p>
        {data && (
          <>
            <p>Last checked {date(new Date(now).toISOString())} ET</p>
            <div className="line">
              <button onClick={() => go("Live calls")}>
                View live calls · {active.length}
              </button>
              <button onClick={() => go("Follow-ups")}>
                View follow-ups · {pending.length}
              </button>
            </div>
          </>
        )}
      </div>
      <nav>
        {[
          "Ask Jax",
          "Overview",
          "Live calls",
          "Conversations",
          "Follow-ups",
          "Customer memory",
          "Bookings",
          "Performance",
          ...(owner ? ["Knowledge", "Settings"] : []),
        ].map((t) => (
          <button key={t} aria-pressed={tab === t} onClick={() => go(t)}>
            {t}
            {t === "Follow-ups"
              ? " · " + pending.length
              : t === "Live calls"
                ? " · " + active.length
                : ""}
          </button>
        ))}
      </nav>
      <div hidden={tab !== "Ask Jax"}>
        <Sol active={tab === "Ask Jax"} owner={owner} go={go} />
      </div>
      {error && (
        <div className="warn" role="alert">
          {error} <button onClick={refresh}>Retry</button>
        </div>
      )}
      {message && (
        <div role="status" className="notice">
          {message}
        </div>
      )}
      {!data && !error && <p>Loading receptionist records…</p>}
      {data && (
        <>
          {data.limited && (
            <div className="warn">
              Counts cover the latest 500 conversations. Search Customer memory
              for older contacts.
            </div>
          )}
          {(overview || tab === "Performance") && (
            <>
              <div className="stats">
                {[
                  ["Conversations", period.length],
                  ["Confirmed bookings", m.confirmed],
                  ["Booked value", money(m.value)],
                  ["Posted payments", money(m.paid)],
                ].map(([key, v]) => (
                  <button
                    key={key}
                    aria-expanded={detail === key}
                    onClick={() => drill(detail === key ? "" : String(key))}
                  >
                    <small>{key} ↗</small>
                    <strong>{v}</strong>
                  </button>
                ))}
              </div>
              {detail && (
                <section className="panel">
                  <div className="line">
                    <h2>{detail}</h2>
                    <button onClick={() => drill("")}>Close</button>
                  </div>
                  {detail === "Conversations"
                    ? list(period)
                    : detail === "Posted payments"
                      ? linkedList(linked, true)
                      : linkedList(confirmed)}
                </section>
              )}
              <p>
                {overview ? "Today, Eastern time" : "Loaded history"} · Totals
                use unique linked bookings and their posted ledger payments.
              </p>
            </>
          )}
          {overview && owner && (
            <Link className="notice" href="/admin/answering-machine">
              Call Intake · {data.intake ?? "Unknown"} awaiting review · Open
              transcripts, voicemail and test calls <ArrowUpRight size={16} />
            </Link>
          )}
          {["Overview", "Live calls", "Conversations", "Follow-ups"].includes(
            tab,
          ) && (
            <div className="columns conversation-list" data-open={!!picked}>
              <section className="panel" ref={callList} tabIndex={-1}>
                <h2>{overview ? "At the front desk" : tab}</h2>
                <label className="find">
                  <Search size={16} />
                  <input
                    aria-label="Search conversations"
                    placeholder="Search name, phone or notes"
                    value={query}
                    onChange={(e) => {
                      search(e.target.value);
                      pick("");
                    }}
                  />
                </label>
                {!results.length && (
                  <p>
                    {query
                      ? "No matches in this view."
                      : overview
                        ? "No conversations or open tasks today."
                        : "Nothing here yet."}
                  </p>
                )}
                {results.map((r) => (
                  <button
                    key={r.id}
                    className="row"
                    aria-expanded={r.id === picked}
                    aria-controls="receptionist-call"
                    onClick={(event) => {
                      lastRow.current = event.currentTarget;
                      if (picked === r.id) {
                        backToList();
                        return;
                      }
                      pick(r.id);
                      say("");
                    }}
                  >
                    <span>
                      <b>{label(r)}</b>
                      <small>
                        {date(r.started)} · {r.channel} ·{" "}
                        {live(r, now)
                          ? "Live"
                          : r.phase === "live"
                            ? "Connection lost"
                            : r.phase}
                      </small>
                      {r.summary && <span>{r.summary}</span>}
                      {r.task.assignee && (
                        <small>Assigned to {r.task.assignee}</small>
                      )}
                      {r.task.due && <small>Due {date(r.task.due)}</small>}
                    </span>
                    <ChevronRight size={16} />
                  </button>
                ))}
              </section>
              <section
                className="panel call-detail"
                id="receptionist-call"
                ref={callPanel}
                tabIndex={-1}
                aria-label="Conversation details"
              >
                {picked && (
                  <button className="call-back" onClick={backToList}>
                    <ArrowLeft size={16} /> Back to{" "}
                    {overview ? "Overview" : tab}
                  </button>
                )}
                {c ? (
                  <div key={c.id}>
                    <div className="line">
                      <h2>{label(c)}</h2>
                      <span className="badge">
                        {waiting(c, now) ? "Needs attention" : c.phase}
                      </span>
                    </div>
                    <p className="call-date">
                      {date(c.started)} ET · {c.channel} · {c.phase}
                    </p>
                    <div className="line">
                      {c.phone && (
                        <a href={"tel:+1" + c.phone}>
                          <Phone size={15} />
                          {c.phone}
                        </a>
                      )}
                      {c.email && <a href={"mailto:" + c.email}>{c.email}</a>}
                    </div>
                    <p>{c.summary || "No summary received."}</p>
                    {c.channel === "phone" &&
                      (owner ? (
                        <Transcript key={c.id} id={c.id} />
                      ) : (
                        <p>Call transcripts are available to the owner.</p>
                      ))}
                    {c.address && <p>{c.address}</p>}
                    {c.estimate != null && (
                      <p>Estimate · {money(c.estimate)}</p>
                    )}
                    {c.booking_id && (
                      <Bookings
                        items={data.bookings.filter(
                          (b) => b.kind === c.kind && b.id === c.booking_id,
                        )}
                      />
                    )}
                    <form
                      key={JSON.stringify(c.task)}
                      onSubmit={(e) => {
                        e.preventDefault();
                        const f = fields(e.currentTarget);
                        void save({
                          type: "task",
                          id: c.id,
                          revision: Number(f.rev),
                          task: {
                            state: f.state,
                            assignee: f.assignee,
                            note: f.note,
                            due: f.due ? new Date(f.due).toISOString() : null,
                            urgent: f.urgent === "on",
                          },
                        });
                      }}
                    >
                      <h3>
                        <Clock3 size={16} /> Follow-up
                      </h3>
                      <input
                        type="hidden"
                        name="rev"
                        defaultValue={c.revision}
                      />
                      <div className="pair">
                        <label>
                          Assigned to
                          <input
                            name="assignee"
                            placeholder={staff}
                            defaultValue={c.task.assignee}
                          />
                        </label>
                        <label>
                          Due · device time
                          <input
                            type="datetime-local"
                            name="due"
                            defaultValue={
                              c.task.due
                                ? new Date(
                                    Date.parse(c.task.due) -
                                      new Date(c.task.due).getTimezoneOffset() *
                                        60000,
                                  )
                                    .toISOString()
                                    .slice(0, 16)
                                : ""
                            }
                          />
                        </label>
                      </div>
                      <label>
                        Staff note
                        <textarea
                          name="note"
                          maxLength={600}
                          defaultValue={c.task.note}
                          placeholder="Next step or preference. No card details."
                        />
                      </label>
                      <div className="line">
                        <select
                          aria-label="Task status"
                          name="state"
                          defaultValue={c.task.state || "open"}
                        >
                          <option value="open">Open</option>
                          <option value="done">Resolved</option>
                        </select>
                        <label>
                          <input
                            type="checkbox"
                            name="urgent"
                            defaultChecked={c.task.urgent}
                          />{" "}
                          Urgent
                        </label>
                        <button className="primary" disabled={busy}>
                          Save follow-up
                        </button>
                      </div>
                    </form>
                    {owner && live(c, now) && (
                      <article>
                        <h3>Live guidance</h3>
                        {!data.online ? (
                          <p>Phone feed offline. Controls unavailable.</p>
                        ) : (
                          <>
                            {data.capabilities.includes("guidance") && (
                              <form
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  void save(
                                    {
                                      type: "action",
                                      id: c.id,
                                      action: "guidance",
                                      detail: fields(e.currentTarget).detail,
                                    },
                                    "Instruction sent to the queue. Check its status below.",
                                  );
                                }}
                              >
                                <label>
                                  Next response
                                  <select name="detail">
                                    {Object.entries(guidance).map(([k, t]) => (
                                      <option key={k} value={k}>
                                        {t}
                                      </option>
                                    ))}
                                  </select>
                                </label>
                                <p>
                                  The receptionist uses the selected prompt
                                  once. Unused prompts expire after 30 seconds.
                                </p>
                                <button className="primary" disabled={busy}>
                                  Guide next response
                                </button>
                              </form>
                            )}
                            {data.capabilities.includes("transfer") && (
                              <details>
                                <summary>Transfer to staff</summary>
                                <button
                                  disabled={busy}
                                  onClick={() =>
                                    void save(
                                      {
                                        type: "action",
                                        id: c.id,
                                        action: "transfer",
                                        detail: "",
                                      },
                                      "Transfer requested. Check the connection with staff.",
                                    )
                                  }
                                >
                                  Request transfer now
                                </button>
                              </details>
                            )}
                            {!data.capabilities.length && (
                              <p>
                                No live controls reported by the phone service.
                              </p>
                            )}
                          </>
                        )}
                        {data.actions
                          .filter(
                            (a) =>
                              a.session_id === c.id &&
                              ["guidance", "transfer"].includes(a.action),
                          )
                          .slice(0, 3)
                          .map((a, i) => (
                            <small key={i}>
                              {date(a.created)} ·{" "}
                              {a.action === "guidance" ? a.detail : "Transfer"}{" "}
                              ·{" "}
                              {a.result ||
                                (now - Date.parse(a.created) > 30000
                                  ? "Unconfirmed"
                                  : "Waiting for phone service")}
                            </small>
                          ))}
                      </article>
                    )}
                    <details>
                      <summary>Flag or correct this conversation</summary>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const f = fields(e.currentTarget);
                          void save(
                            { type: "action", id: c.id, ...f },
                            "Request recorded. Check owner activity for status.",
                          );
                        }}
                      >
                        <select name="action" aria-label="Action">
                          <option value="flag">Flag for review</option>
                          <option value="correct">Correct answer</option>
                          {owner && (
                            <option value="teach">Propose correction</option>
                          )}
                        </select>
                        <textarea
                          name="detail"
                          placeholder="Review notes or instructions"
                        />
                        <button disabled={busy}>Submit</button>
                      </form>
                    </details>
                    <h3>Customer memory</h3>
                    <ProfileEditor seed={c} />
                    <p>
                      Verify identity before sharing history, payments or
                      addresses.
                    </p>
                    {c.phone || c.email ? (
                      <Recall
                        owner={owner}
                        key={
                          c.phone +
                          "|" +
                          c.email +
                          "|" +
                          c.phase +
                          "|" +
                          c.booking_id
                        }
                        call={c}
                      />
                    ) : (
                      <button onClick={() => go("Customer memory")}>
                        Look up contact
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    <h2>
                      {picked
                        ? "Conversation left this list"
                        : "Conversation details"}
                    </h2>
                    <p>
                      {picked
                        ? "Return to the list to see the latest records."
                        : "Select a conversation to see previous bookings and follow-ups."}
                    </p>
                    <button onClick={() => go("Customer memory")}>
                      Find a customer
                    </button>
                  </>
                )}
              </section>
            </div>
          )}
          {["Customer memory", "New callback"].includes(tab) && (
            <section className="panel">
              <h2>{tab}</h2>
              <p>
                Enter a US phone number or email. Verify the customer before
                discussing private details.
              </p>
              <form
                key={tab}
                onSubmit={(e) => {
                  e.preventDefault();
                  remember(undefined);
                  void save({
                    ...fields(e.currentTarget),
                    type: tab === "New callback" ? "add" : "memory",
                  });
                }}
              >
                <div className="pair">
                  <label>
                    Phone
                    <input name="phone" type="tel" />
                  </label>
                  <label>
                    Email
                    <input name="email" type="email" />
                  </label>
                </div>
                {tab === "New callback" && (
                  <>
                    <label>
                      Name
                      <input name="name" />
                    </label>
                    <label>
                      Event address
                      <input name="address" />
                    </label>
                    <label>
                      Reason
                      <textarea name="summary" required maxLength={800} />
                    </label>
                  </>
                )}
                <button disabled={busy} className="primary">
                  {tab === "New callback" ? "Create callback" : "Find records"}
                </button>
              </form>
              {tab === "Customer memory" && (
                <div className="line">
                  <Link href="/admin/customers">Customer directory ↗</Link>
                  <ProfileEditor />
                </div>
              )}
              {history && <History owner={owner} memory={history} />}
            </section>
          )}
          {tab === "Bookings" && (
            <section className="panel">
              <h2>Linked bookings</h2>
              {linkedList(data.bookings)}
            </section>
          )}
          {tab === "Performance" && (
            <section className="panel">
              <h2>Outcomes</h2>
              {[
                "live",
                "missed",
                "review",
                "callback",
                "manager",
                "pending",
                "booked",
                "resolved",
                "quote",
              ].map((k) => {
                const group = calls.filter((r) => r.phase === k);
                return (
                  <details key={k}>
                    <summary>
                      {k === "live" ? "Live or interrupted" : k} ·{" "}
                      {group.length}
                    </summary>
                    {list(group)}
                  </details>
                );
              })}
              <details>
                <summary>Open quote value · {money(m.quotes)}</summary>
                {list(
                  calls.filter(
                    (r) =>
                      r.phase === "quote" &&
                      !r.booking_id &&
                      r.task.state !== "done",
                  ),
                )}
              </details>
              <details>
                <summary>
                  Confirmed bookings per 100 conversations ·{" "}
                  {calls.length
                    ? ((m.confirmed * 100) / calls.length).toFixed(1)
                    : "—"}
                </summary>
                <p>
                  {confirmed.length} confirmed bookings divided by{" "}
                  {calls.length} conversations, multiplied by 100.
                </p>
                {linkedList(confirmed)}
                <h3>All conversations</h3>
                {list(calls)}
              </details>
              {owner && (
                <details>
                  <summary>Flagged in recent reviews · {flags.length}</summary>
                  {flags.length ? (
                    flags.map((a, i) => (
                      <article key={i}>
                        {a.actor} · {date(a.created)}
                        <p>{a.detail}</p>
                        {calls.some((r) => r.id === a.session_id) && (
                          <button onClick={() => openCall(a.session_id)}>
                            Open conversation
                          </button>
                        )}
                      </article>
                    ))
                  ) : (
                    <p>No flagged conversations.</p>
                  )}
                </details>
              )}
            </section>
          )}
          {owner && tab === "Knowledge" && (
            <section className="panel">
              <h2>Knowledge & review</h2>
              <div className="line">
                <Link href="/admin/agents/knowledge">
                  Published knowledge ↗
                </Link>
                <Link href="/admin/answering-machine">Test receptionist ↗</Link>
                <Link href="/admin/inventory">Inventory & prices ↗</Link>
              </div>
              <h3>Owner activity</h3>
              <p>Proposed corrections need review before publication.</p>
              {data.actions.map((a, i) => (
                <article key={i}>
                  <details>
                    <summary>
                      {a.action} · {a.result || "Unconfirmed"} ·{" "}
                      {date(a.created)}
                    </summary>
                    <p>{a.detail || "No additional notes."}</p>
                    {calls.some((r) => r.id === a.session_id) && (
                      <button
                        onClick={() => {
                          go("Conversations");
                          pick(a.session_id);
                        }}
                      >
                        Open conversation
                      </button>
                    )}
                    <small>
                      {a.actor} · {date(a.created)}
                    </small>
                  </details>
                </article>
              ))}
            </section>
          )}
          {settings && tab === "Settings" && (
            <section className="panel">
              <h2>Automatic routing</h2>
              <p>
                {data.online && data.applied === data.revision
                  ? "Phone service acknowledged revision " + data.revision + "."
                  : "Waiting for the phone service to acknowledge revision " +
                    data.revision +
                    "."}
              </p>
              <p>
                Changes apply to new calls. Times use Eastern time. If the phone
                service loses its settings for a minute, it switches to
                enquiries only.
              </p>
              <form
                key={data.revision}
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  if (
                    f.has("schedule") &&
                    (!f.has("days") || f.get("open") === f.get("close"))
                  ) {
                    say("Choose at least one day and two different times.");
                    return;
                  }
                  void save(
                    {
                      type: "settings",
                      revision: data.revision,
                      settings: {
                        ...Object.fromEntries(f),
                        days: f.getAll("days"),
                        schedule: f.has("schedule"),
                        onRequest: f.has("onRequest"),
                        escalate: f.has("escalate"),
                      },
                    },
                    "Routing saved. Check the phone acknowledgment above.",
                  );
                }}
              >
                <label>
                  Default mode
                  <select name="mode" defaultValue={settings.mode}>
                    {modes.map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                </label>
                <p>
                  Full service runs the existing booking workflow. Enquiries
                  only answers public questions. Human routing requests a staff
                  transfer immediately and flags an unsuccessful handoff for
                  review.
                </p>
                <label>
                  <input
                    type="checkbox"
                    name="schedule"
                    defaultChecked={settings.schedule}
                  />{" "}
                  Use a weekly schedule
                </label>
                <div className="line">
                  {weekdays.map((d) => (
                    <label key={d}>
                      <input
                        type="checkbox"
                        value={d}
                        name="days"
                        defaultChecked={settings.days.includes(d)}
                      />{" "}
                      {d}
                    </label>
                  ))}
                </div>
                <div className="pair">
                  <label>
                    Start
                    <input
                      required
                      name="open"
                      type="time"
                      defaultValue={settings.open}
                    />
                  </label>
                  <label>
                    End
                    <input
                      required
                      name="close"
                      type="time"
                      defaultValue={settings.close}
                    />
                  </label>
                </div>
                <label>
                  Outside scheduled hours
                  <select name="afterHours" defaultValue={settings.afterHours}>
                    {modes.map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                </label>
                <p>For overnight hours, select the day the shift starts.</p>
                <label>
                  <input
                    type="checkbox"
                    name="onRequest"
                    defaultChecked={settings.onRequest}
                  />{" "}
                  Transfer direct requests for a staff member during staffed
                  hours
                </label>
                <label>
                  <input
                    type="checkbox"
                    name="escalate"
                    defaultChecked={settings.escalate}
                  />{" "}
                  Transfer after two consecutive clarification attempts in full
                  service during staffed hours
                </label>
                <label>
                  Staff notes · internal only
                  <textarea
                    name="policy"
                    maxLength={1200}
                    defaultValue={settings.policy}
                  />
                </label>
                <button className="primary" disabled={busy}>
                  Save routing
                </button>
              </form>
            </section>
          )}
          <footer className="line">
            {Object.entries({
              Schedule: "admin/schedule",
              "Facility parties": "admin/facility",
              Rentals: "admin/rentals",
              Deposits: "admin/front-desk/deposits",
              Payments: "admin/payments",
              Invoices: "admin/invoices",
              "New rental": "booking",
              "New party": "facility-parties",
            }).map(([k, v]) => (
              <Link key={v} href={"/" + v}>
                {k} ↗
              </Link>
            ))}
          </footer>
        </>
      )}
    </section>
  );
}
