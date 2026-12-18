import extras from "@/lib/viral/extra-profiles.json";
import { useState } from "react";
import { directory, type Business } from "@/lib/viral/market";
import { ExternalLink, Star } from "lucide-react";
import s from "./Panel.module.css";

type Props = {
  changes?: Business[];
  accounts: string[];
  version: string;
  run: (action: string, fields: Record<string, unknown>) => void;
  viewWeek: (v: string) => void;
};
const fields = {
  name: "Business",
  city: "City and state",
  miles: "Miles from Greenwood",
  services: "Services",
  price: "Price and package",
  url: "Source URL",
  social: "Social profile URL",
  phone: "Business phone",
  notes: "Notes",
};
function Editor({
  row,
  save,
  cancel,
}: {
  row?: Business;
  save: (b: Business) => void;
  cancel: () => void;
}) {
  return (
    <form
      className={s.card}
      onSubmit={(e) => {
        e.preventDefault();
        const values = Object.fromEntries(new FormData(e.currentTarget));
        save({
          ...row,
          ...values,
          id: row?.id ?? crypto.randomUUID(),
          miles: Number(values.miles),
        } as Business);
      }}
    >
      <h3>{row ? "Edit competitor" : "Add competitor"}</h3>
      <div className={s.grid}>
        {Object.entries(fields).map(([k, label]) => (
          <label key={k}>
            {label}
            {k === "notes" ? (
              <textarea name={k} defaultValue={row?.notes} maxLength={800} />
            ) : (
              <input
                name={k}
                required={["name", "city", "miles"].includes(k)}
                defaultValue={String(row?.[k as keyof Business] ?? "")}
                type={
                  k === "miles"
                    ? "number"
                    : ["url", "social"].includes(k)
                      ? "url"
                      : "text"
                }
                min={0}
                max={100}
                maxLength={
                  k === "phone"
                    ? 30
                    : k === "url"
                      ? 500
                      : k === "services"
                        ? 250
                        : 150
                }
                placeholder={
                  k === "social" ? "https://instagram.com/handle" : undefined
                }
              />
            )}
          </label>
        ))}
      </div>
      <div className={s.line}>
        <button type="button" onClick={cancel}>
          Cancel
        </button>
        <button className={s.primary}>Save competitor</button>
      </div>
    </form>
  );
}
export default function Tracker({
  changes,
  accounts,
  version,
  run,
  viewWeek,
}: Props) {
  const [search, setSearch] = useState("");
  const [radius, setRadius] = useState(100);
  const [view, setView] = useState("All");
  const [edit, setEdit] = useState<{ id: string; version: string }>();
  const rows = directory(changes);
  const active = rows.filter((b) => !b.hidden);
  const results = rows
    .filter(
      (b) =>
        !!b.hidden === (view === "Archived") &&
        b.miles <= radius &&
        [b.name, b.city, b.services, b.price, b.notes]
          .join(" ")
          .toLowerCase()
          .includes(search.trim().toLowerCase()) &&
        (view !== "Starred" || b.pinned) &&
        (view !== "Priced" || b.price.includes("$")) &&
        (view !== "Social" ||
          b.social ||
          (extras as Record<string, string[]>)[b.id]?.length) &&
        (view !== "Daily" || accounts.slice(0, 5).includes(b.social)),
    )
    .sort(
      (a, b) => Number(!!b.pinned) - Number(!!a.pinned) || a.miles - b.miles,
    );
  const save = (business: Business) => run("business", { version, business });
  const update = (accounts: string[]) => run("accounts", { version, accounts });

  const editing = edit?.version === version ? edit.id : "";
  const clear = () => {
    setRadius(100);
    setSearch("");
    setView("All");
  };
  return (
    <>
      <section className={s.card}>
        <div className={s.line}>
          <h3>Competitor tracker</h3>
          <button
            onClick={() => {
              clear();
              setEdit({ id: "new", version });
            }}
          >
            + Add
          </button>
        </div>
        <div className={s.stats}>
          {[
            [active.length, "Active"],
            [active.filter((b) => b.miles <= 25).length, "Within 25 mi"],
            [active.filter((b) => b.price.includes("$")).length, "Priced"],
          ].map(([n, t]) => (
            <div key={t}>
              <strong>{n}</strong>
              <small>{t}</small>
            </div>
          ))}
        </div>
        <input
          type="search"
          aria-label="Search competitors"
          placeholder="Search name, city, service or notes"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <div className={s.pair}>
          <select
            aria-label="Distance"
            value={radius}
            onChange={(e) => setRadius(+e.target.value)}
          >
            {[10, 25, 50, 75, 100].map((r) => (
              <option key={r} value={r}>
                ≤ {r} mi
              </option>
            ))}
          </select>
          <select
            aria-label="List"
            value={view}
            onChange={(e) => setView(e.target.value)}
          >
            {["All", "Starred", "Priced", "Social", "Daily", "Archived"].map(
              (v) => (
                <option key={v}>{v}</option>
              ),
            )}
          </select>
        </div>
        <small>
          Approximate straight-line miles from Greenwood, SC to advertised
          service cities. Public examples checked Dec 18, 2026. Confirm
          delivery, fees and availability.
        </small>
        <details>
          <summary>
            Daily scans · {Math.min(5, accounts.length)}/5 accounts
          </summary>
          <p>
            Only the first five run daily. Scans depend on platform permissions.
            Open a social link to check posts directly.
          </p>
          <form
            key={version}
            onSubmit={(e) => {
              e.preventDefault();
              update(
                String(new FormData(e.currentTarget).get("profiles"))
                  .split(/\n/)
                  .map((x) => x.trim())
                  .filter(Boolean),
              );
            }}
          >
            <label>
              Profile links or YouTube handles · one per line
              <textarea
                name="profiles"
                rows={4}
                defaultValue={accounts.join("\n")}
              />
            </label>
            <button>Save accounts</button>
          </form>
          {accounts.map((c) => (
            <button key={c} onClick={() => viewWeek(c)}>
              Last 7 days · {c}
            </button>
          ))}
        </details>
      </section>
      {editing === "new" && (
        <Editor save={save} cancel={() => setEdit(undefined)} />
      )}
      <div className={s.line}>
        <strong aria-live="polite">{results.length} businesses</strong>
        <small>Starred first · nearest next</small>
        {(search || view !== "All" || radius !== 100) && (
          <button onClick={clear}>Clear filters</button>
        )}
      </div>
      {!results.length && <p>No businesses match these filters.</p>}
      <div className={s.cards}>
        {results.map((b) => {
          const daily = accounts.slice(0, 5).includes(b.social);
          const source =
            b.social || (extras as Record<string, string[]>)[b.id]?.[0];
          return editing === b.id ? (
            <Editor
              key={b.id}
              row={b}
              save={save}
              cancel={() => setEdit(undefined)}
            />
          ) : (
            <article key={b.id} className={s.card}>
              <div className={s.line}>
                <div>
                  <small>
                    {b.city} · {b.miles ? "~" + b.miles + " mi" : "Local"}
                  </small>
                  <h3>{b.name}</h3>
                </div>
                <button
                  aria-label={"Star " + b.name}
                  aria-pressed={!!b.pinned}
                  onClick={() => save({ ...b, pinned: !b.pinned })}
                >
                  <Star size={18} fill={b.pinned ? "currentColor" : "none"} />
                </button>
              </div>
              <div>
                <p>{b.services}</p>
                <strong className={s.quote}>
                  {b.price || "Price unconfirmed"}
                </strong>
              </div>
              {b.notes && <p>{b.notes}</p>}
              <div className={s.line}>
                {b.url && (
                  <a href={b.url} target="_blank" rel="noreferrer">
                    Source <ExternalLink size={14} />
                  </a>
                )}
                {b.phone && (
                  <a href={"tel:" + b.phone.replace(/[^+\d]/g, "")}>
                    {b.phone}
                  </a>
                )}
                {b.social && (
                  <a href={b.social} target="_blank" rel="noreferrer">
                    {
                      new URL(b.social).hostname
                        .replace("www.", "")
                        .split(".")[0]
                    }{" "}
                    ↗
                  </a>
                )}
              </div>
              {!b.social && source && !b.hidden && (
                <button onClick={() => viewWeek(source)}>View posts</button>
              )}
              {b.social && !b.hidden && (
                <div className={s.pair}>
                  <button onClick={() => viewWeek(b.social)}>View posts</button>
                  <button
                    aria-pressed={daily}
                    disabled={!daily && accounts.length >= 5}
                    onClick={() =>
                      update(
                        daily
                          ? accounts.filter((c) => c !== b.social)
                          : [...accounts, b.social],
                      )
                    }
                  >
                    {daily
                      ? "Daily ✓"
                      : accounts.length >= 5
                        ? "Daily full"
                        : "+ Daily"}
                  </button>
                </div>
              )}
              <div className={s.line}>
                <button onClick={() => setEdit({ id: b.id, version })}>
                  Edit & notes
                </button>
                <button onClick={() => save({ ...b, hidden: !b.hidden })}>
                  {b.hidden ? "Restore" : "Archive"}
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </>
  );
}
