"use client";
import { useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Send,
  MessagesSquare,
  PackageSearch,
  Activity,
} from "lucide-react";
import { listed, type Item, type Reply } from "@/lib/receptionist/desk/sol";

async function post(body: unknown) {
  const r = await fetch("/api/admin/receptionist/sol", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const value = await r.json();
  if (!r.ok) throw Error(value.error || "Request failed.");
  return value;
}
function Rental({ item }: { item: Item }) {
  const [row, set] = useState(item),
    [price, edit] = useState(String(item.starting_price ?? "")),
    [message, tell] = useState(""),
    [busy, lock] = useState(false);
  const active = row.is_active && row.source !== "admin-deleted";
  async function save(
    change: { starting_price: number } | { public_visible: boolean },
    label: string,
  ) {
    if (
      busy ||
      !confirm(label + " — " + row.title + "? This changes the live catalog.")
    )
      return;
    lock(true);
    tell("");
    try {
      const r = await post({
        action: "change",
        change,
        id: row.id,
        revision: row.updated_at,
      });
      set(r.item);
      tell(
        "Saved and checked in inventory. Recheck the public page for website visibility.",
      );
    } catch (e) {
      tell((e as Error).message);
    } finally {
      lock(false);
    }
  }
  return (
    <div className="sol-item">
      <strong>{row.title}</strong> ·{" "}
      {row.source === "admin-deleted"
        ? "Deleted"
        : !active
          ? "Inactive"
          : listed(row)
            ? "Approved"
            : "Hidden"}{" "}
      · {row.starting_price == null ? "Price unset" : "$" + row.starting_price}
      <div className="line">
        <Link href={"/admin/inventory?item=" + encodeURIComponent(row.id)}>
          Inventory <ArrowUpRight size={16} />
        </Link>
        {listed(row) && (
          <Link
            href={"/rentals/" + row.category_id + "/" + row.slug}
            target="_blank"
          >
            Public page <ArrowUpRight size={16} />
          </Link>
        )}
      </div>
      {active && row.updated_at && (
        <>
          <button
            disabled={busy}
            onClick={() =>
              save(
                { public_visible: !row.public_visible },
                listed(row) ? "Hide from website" : "Approve for website",
              )
            }
          >
            {listed(row) ? "Hide from website" : "Approve for website"}
          </button>
          <form
            className="line"
            onSubmit={(e) => {
              e.preventDefault();
              void save(
                { starting_price: Number(price) },
                "Set starting price to $" + price,
              );
            }}
          >
            <label>
              Starting price ($)
              <input
                type="number"
                step=".01"
                min=".01"
                max="99999"
                required
                value={price}
                onChange={(e) => edit(e.target.value)}
              />
            </label>
            <button
              disabled={busy || !price || Number(price) === row.starting_price}
            >
              Save price
            </button>
          </form>
        </>
      )}
      <span role="status">{message}</span>
    </div>
  );
}
export function Sol({
  owner,
  go,
}: {
  owner: boolean;
  go: (tab: string) => void;
}) {
  const [q, type] = useState(""),
    [busy, lock] = useState(false),
    [error, tell] = useState(""),
    [turns, set] = useState<(Reply & { q: string })[]>([]);
  async function ask(question: string) {
    if (!question.trim() || busy) return;
    lock(true);
    tell("");
    try {
      const result = await post({
        action: "ask",
        question,
        history: turns
          .slice(-3)
          .map((t) => ({ q: t.q, a: t.answer.slice(0, 600) })),
      });
      set((old) => [...old, { ...result, q: question }]);
      type("");
    } catch (e) {
      tell((e as Error).message);
    } finally {
      lock(false);
    }
  }
  return (
    <div className="sol-grid">
      <section className="panel">
        <div className="line">
          <h2>Ask Sol</h2>
          <button
            disabled={busy || (!turns.length && !q)}
            onClick={() => {
              set([]);
              type("");
              tell("");
            }}
          >
            New conversation
          </button>
        </div>
        <p>
          Ask about the desk{owner ? ", inventory or website" : ""}. Leave out
          names, contact details and payment information.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void ask(q);
          }}
        >
          <textarea
            aria-label="Ask Sol"
            rows={3}
            maxLength={1800}
            placeholder={
              owner
                ? "Why is this rental still showing? Paste its URL or name."
                : "How do I schedule a callback?"
            }
            value={q}
            disabled={busy}
            onChange={(e) => type(e.target.value)}
          />
          <div className="line">
            <small>Chat stays in this page until you leave.</small>
            <button className="primary" disabled={busy || !q.trim()}>
              <Send size={16} />
              {busy ? "Checking…" : "Send"}
            </button>
          </div>
        </form>
        {error && <p role="alert">{error}</p>}
        <div aria-live="polite">
          {turns
            .map(({ q, answer, model, evidence: e }, i) => (
              <article className="sol-turn" key={i}>
                <strong>{q}</strong>
                <p style={{ whiteSpace: "pre-wrap" }}>{answer}</p>
                <small>
                  {model || "Direct checks"} ·{" "}
                  {e.calls
                    ? e.calls.live +
                      " live · " +
                      e.calls.open +
                      " follow-ups" +
                      (e.calls.limited ? " (latest 500)" : "")
                    : "Call counts unavailable"}
                </small>
                {owner && (
                  <small>
                    {e.inventory
                      ? e.inventory.approved +
                        " approved · " +
                        e.inventory.total +
                        " inventory records"
                      : "Inventory unavailable"}
                  </small>
                )}
                {e.publicRentals?.map((r) => (
                  <p key={r.slug}>
                    {r.title} ·{" "}
                    {r.price == null ? "Price unavailable" : "$" + r.price}
                  </p>
                ))}
                {e.source && (
                  <details>
                    <summary>GitHub · {e.source.path} (excerpt)</summary>
                    <pre style={{ whiteSpace: "pre-wrap" }}>
                      {e.source.excerpt}
                    </pre>
                  </details>
                )}
                {e.handbook?.map((row, index) => (
                  <details key={index}>
                    <summary>Handbook · {row.topic}</summary>
                    <p>{row.body}</p>
                  </details>
                ))}
                {e.weekend && (
                  <details>
                    <summary>
                      Slide holds · {e.weekend.saturday} – {e.weekend.sunday}
                    </summary>
                    {e.weekend.status !== "observed" ? (
                      <p>Booking holds unavailable.</p>
                    ) : (
                      <>
                        <p>
                          Check availability before confirming a rental. These
                          are existing booking holds only.
                        </p>
                        {e.weekend.items?.map((item, i) => (
                          <p key={i}>
                            {item.title} · Sat{" "}
                            {item.blockedSaturday ? "held" : "no hold"} · Sun{" "}
                            {item.blockedSunday ? "held" : "no hold"}
                          </p>
                        ))}
                      </>
                    )}
                  </details>
                )}
                {e.page && <small>{e.page}</small>}
                {e.vercel && (
                  <div className="sol-item">
                    <strong>Website checks</strong>
                    <p>GitHub · {e.github || "Unavailable"}</p>
                    <p>Vercel · {e.vercel}</p>
                    <p>
                      Supabase ·{" "}
                      {Object.entries(e.supabase ?? {})
                        .map(
                          ([k, v]) =>
                            k.replaceAll("_", " ") + " " + (v ?? "unavailable"),
                        )
                        .join(" · ")}
                    </p>
                  </div>
                )}
                {i === turns.length - 1 &&
                  e.inventory?.matches.map((item) => (
                    <Rental key={item.id} item={item} />
                  ))}
              </article>
            ))
            .reverse()}
        </div>
      </section>
      <aside className="panel">
        <h2>Quick checks</h2>
        <button
          disabled={busy}
          onClick={() =>
            ask("How many calls are live and how many follow-ups are open?")
          }
        >
          <MessagesSquare size={18} />
          Check call queue
        </button>
        {owner && (
          <>
            <button
              disabled={busy}
              onClick={() =>
                ask(
                  "Check GitHub, Vercel and Supabase. Compare main with the deployed revision.",
                )
              }
            >
              <Activity size={18} />
              Check website
            </button>
            <Link href="/admin/inventory">
              <PackageSearch size={18} />
              Inventory
            </Link>
            <button onClick={() => go("Knowledge")}>
              Receptionist knowledge
            </button>
            <Link href="/admin/agents#supervisor">
              Projects &amp; saved chats <ArrowUpRight size={16} />
            </Link>
            <Link href="/admin/agents#agent-controls">
              Specialists &amp; reviews <ArrowUpRight size={16} />
            </Link>
          </>
        )}
        <button onClick={() => go("Follow-ups")}>Review follow-ups</button>
        <button onClick={() => go("Performance")}>Call performance</button>
      </aside>
    </div>
  );
}
