"use client";
import { Computer } from "./Computer";
import {
  Screen,
  type LiveScreen,
  type Sharing,
  Notebook,
  Proposal,
} from "./Work";
import {
  chooseMode,
  repeatedCheck,
  type Tool,
  type Mode,
} from "@/lib/receptionist/desk/work";
import { useState, useRef } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Send,
  MessagesSquare,
  PackageSearch,
  Activity,
} from "lucide-react";
import { listed, type Item, type Reply } from "@/lib/receptionist/desk/sol";

import {
  editor,
  list,
  navigation,
  searchPages,
  type Destination,
} from "@/lib/receptionist/desk/pages";
import { post, PhoneLink } from "./PhoneLink";
function PageLinks({ pages }: { pages: Destination[] }) {
  if (!pages.length) return null;
  return (
    <div className="jax-pages">
      {pages.map((p) => (
        <a href={p.href} key={p.href}>
          {p.label} <ArrowUpRight size={15} aria-hidden />
        </a>
      ))}
    </div>
  );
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
        <Link
          href={
            "/admin/inventory?item=" +
            encodeURIComponent(row.id) +
            "#inventory-editor"
          }
        >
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
  active = true,
  owner,
  go,
}: {
  active?: boolean;
  owner: boolean;
  go: (tab: string) => void;
}) {
  const liveRef = useRef<LiveScreen>(null);
  const [sharing, notify] = useState<Sharing>("off");
  const live = sharing === "live";
  const [screen, attach] = useState(""),
    [mode, choose] = useState<Mode | "auto">("auto");
  const run = (tool: Tool) => void ask(tool.prompt, tool);
  const role = owner ? "owner" : "employee";
  const [filter, search] = useState("");
  const found = searchPages(role, filter);
  const [q, type] = useState(""),
    [busy, lock] = useState(false),
    [error, tell] = useState(""),
    [turns, set] = useState<(Reply & { q: string })[]>([]);
  const latest = turns.at(-1);
  const recurring =
    owner && latest && !latest.work && !latest.visual
      ? repeatedCheck(
          latest.q,
          turns
            .slice(0, -1)
            .filter((t) => !t.visual)
            .map((t) => t.q),
        )
      : undefined;
  const [thread, identify] = useState(""),
    [chats, store] = useState<{ thread: string; q: string }[]>([]),
    [loaded, restored] = useState(false);
  async function memory(op: "threads" | "history" | "forget", id = thread) {
    if (busy) return;
    if (op === "forget" && !confirm("Delete this saved chat?")) return;
    lock(true);
    tell("");
    try {
      const r = await post({ action: "memory", op, thread: id });
      if (op === "threads") {
        store(r.threads);
        tell(r.threads.length ? "Choose a saved chat." : "No saved chats yet.");
      }
      if (op === "history") {
        identify(id);
        liveRef.current?.stop();
        attach("");
        choose("auto");
        restored(true);
        type("");
        set(
          r.turns.map((t: { q: string; answer: string }) => ({
            ...t,
            model: "Saved answer",
            evidence: {},
          })),
        );
      }
      if (op === "forget") {
        identify("");
        set([]);
        store([]);
        restored(false);
        tell("Chat deleted.");
      }
    } catch (e) {
      tell((e as Error).message);
    } finally {
      lock(false);
    }
  }
  async function ask(
    question: string,
    tool?: Tool,
    compose = false,
    build = false,
  ) {
    if (!question.trim() || busy) return;
    lock(true);
    tell("");
    try {
      const id = thread || crypto.randomUUID();
      const visual = compose && (live || !!screen);
      const result = await post({
        ...(owner
          ? {
              mode: build
                ? "tool"
                : compose
                  ? mode === "auto"
                    ? chooseMode(question)
                    : mode
                  : "ask",
              screen: visual
                ? live
                  ? liveRef.current!.frame()
                  : screen
                : undefined,
              tool,
            }
          : {}),
        thread: id,
        action: "ask",
        question,
        history: turns
          .filter((t) => !t.visual)
          .slice(-3)
          .map((t) => ({ q: t.q, a: t.answer.slice(0, 600) })),
      });
      if (result.saved) {
        identify(id);
        restored(false);
      } else
        tell(
          visual
            ? "Screenshot turn excluded from saved chats."
            : "This answer was not saved.",
        );
      set((old) => [...old, { ...result, q: question, visual }]);
      if (compose && !result.failed) {
        type("");
        attach("");
        choose("auto");
      }
    } catch (e) {
      tell((e as Error).message);
    } finally {
      lock(false);
    }
  }
  return (
    <>
      {" "}
      <div className="sol-grid">
        <section className="panel">
          <div className="line">
            <h2>Ask Jax</h2>
            <button
              disabled={
                busy || (!turns.length && !q && !screen && mode === "auto")
              }
              onClick={() => {
                set([]);
                liveRef.current?.stop();
                attach("");
                choose("auto");
                identify("");
                restored(false);
                store([]);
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
          <details className="jax-directory">
            <summary>Find a page</summary>
            <input
              type="search"
              aria-label="Find a page"
              placeholder="Search pages and tasks"
              value={filter}
              onChange={(e) => search(e.target.value)}
            />
            {found.length ? (
              <PageLinks pages={found} />
            ) : (
              <p>No matching page for this login.</p>
            )}
          </details>
          {owner && (
            <>
              <Notebook run={run} busy={busy} />
              {active && (
                <>
                  <Computer />
                  <Screen
                    liveRef={liveRef}
                    notify={notify}
                    screen={screen}
                    set={attach}
                    busy={busy}
                  />
                </>
              )}
              <label className="line">
                Task
                <select
                  aria-label="Task"
                  disabled={busy}
                  value={mode}
                  onChange={(e) => choose(e.target.value as Mode | "auto")}
                >
                  <option value="auto">Choose automatically</option>
                  <option value="ask">Ask only</option>
                  <option value="catalog">Add rental</option>
                  <option value="copy">Edit website wording</option>
                  <option value="repair">Prepare code repair</option>
                  <option value="tool">Build reusable check</option>
                </select>
              </label>
            </>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void ask(q, undefined, true);
            }}
          >
            <textarea
              aria-label="Ask Jax"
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
              <small>
                {live
                  ? "Live preview · Send shares a fresh frame"
                  : sharing === "paused"
                    ? "Paused · Text only · Chat is saved"
                    : screen
                      ? "One screenshot attached · unsaved turn"
                      : "Jax saves up to 500 messages per login."}
              </small>
              <button className="primary" disabled={busy || !q.trim()}>
                <Send size={16} />
                {busy ? "Checking…" : "Send"}
              </button>
            </div>
          </form>
          <div className="line">
            <button disabled={busy} onClick={() => memory("threads")}>
              Saved chats
            </button>
            {thread && (
              <button disabled={busy} onClick={() => memory("forget")}>
                Delete chat
              </button>
            )}
          </div>
          {chats.length > 0 && (
            <select
              aria-label="Saved chat"
              disabled={busy}
              value={thread}
              onChange={(e) => {
                if (e.target.value) void memory("history", e.target.value);
              }}
            >
              <option value="">Choose a conversation</option>
              {chats.map((c) => (
                <option key={c.thread} value={c.thread}>
                  {c.q.slice(0, 80)}
                </option>
              ))}
            </select>
          )}
          {loaded && (
            <p>
              Saved replies may be out of date. Ask again for current checks.
            </p>
          )}
          {error && <p role="status">{error}</p>}
          <div aria-live="polite">
            {turns
              .map(({ q, answer, model, evidence: e, work, warning }, i) => (
                <article className="sol-turn" key={i}>
                  <strong>{q}</strong>
                  <p style={{ whiteSpace: "pre-wrap" }}>{answer}</p>
                  {recurring && i === turns.length - 1 && (
                    <button
                      disabled={busy}
                      onClick={() =>
                        void ask(
                          "Build a tool for repeated " +
                            recurring +
                            " checks based on my recent questions. Use no personal details.",
                          undefined,
                          false,
                          true,
                        )
                      }
                    >
                      Build a reusable {recurring} check
                    </button>
                  )}
                  {warning && <p role="alert">{warning}</p>}
                  {e.missing?.length ? (
                    <p role="alert">Missing checks · {e.missing.join(", ")}</p>
                  ) : null}
                  {owner && work && (
                    <Proposal work={work} run={run} busy={busy} />
                  )}
                  {!work?.repair && model !== "Navigation check" && <PageLinks
                    pages={
                      navigation(
                        role,
                        q,
                        turns.slice(Math.max(0, i - 2), i).map((t) => t.q),
                        answer,
                      ).links
                    }
                  />}
                  {model === "Site directory" && <small>Site directory</small>}
                  {model !== "Navigation check" && model !== "Site directory" && model !== "Saved answer" && (
                    <>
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
                          {r.price == null
                            ? "Price unavailable"
                            : "$" + r.price}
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
                    </>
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
                              k.replaceAll("_", " ") +
                              " " +
                              (v ?? "unavailable"),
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
              <Link href={editor}>
                <PackageSearch size={18} />
                Add New Item
              </Link>
              <Link href={list}>
                <PackageSearch size={18} />
                Edit inventory
              </Link>
              <button onClick={() => go("Knowledge")}>
                Receptionist knowledge
              </button>
              <Link href="/admin/agents#supervisor">
                Projects &amp; earlier chats <ArrowUpRight size={16} />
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
      {owner && (
        <PhoneLink
          onCommand={() => go("Ask Jax")}
          onWebsite={() => {
            go("Ask Jax");
            void ask(
              "Check GitHub, Vercel and Supabase. Compare main with the deployed revision.",
            );
          }}
        />
      )}
    </>
  );
}
