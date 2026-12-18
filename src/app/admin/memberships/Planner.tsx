"use client";
import { useState } from "react";
import {
  BadgePercent,
  CakeSlice,
  ChartColumn,
  ChevronDown,
  Gift,
  Monitor,
  PanelsTopLeft,
  Pencil,
  Rocket,
  Ticket,
} from "lucide-react";
import {
  cards,
  sections,
  valid,
  type Month,
  type Saved,
  type Fields,
} from "./model";
import { saveCard } from "./actions";
const icons = [
  Ticket,
  Gift,
  BadgePercent,
  CakeSlice,
  ChartColumn,
  Monitor,
  Rocket,
];
const money = (n: number) =>
  n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
  });
const action =
  "inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-bold disabled:opacity-50";
function Traffic({ months }: { months: Month[] | null }) {
  if (!months)
    return <p role="alert">Attendance unavailable. Refresh to retry.</p>;
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5">
      <h3 className="text-lg font-black">Child check-ins by month</h3>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-right text-sm tabular-nums">
          <thead>
            <tr>
              {[
                "Period",
                "Visits",
                "Child records",
                "Repeat kids",
                "Weekday visits",
              ].map((t) => (
                <th key={t} className="p-2 first:text-left">
                  {t}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {months.map((m, i) => (
              <tr className="border-t border-slate-100" key={m.month_start}>
                <th className="py-3 text-left">
                  {new Date(m.month_start + "T12:00Z").toLocaleString("en-US", {
                    month: "short",
                    year: "numeric",
                    timeZone: "UTC",
                  })}
                  {i === 0 ? " • MTD" : ""}
                </th>
                {[m.visits, m.kids, m.returning_kids, m.weekdays].map(
                  (n, j) => (
                    <td key={j} className="p-2">
                      {n}
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-sm text-slate-600">
        Front desk records through today, Eastern time. Excludes deleted entries
        and linked facility parties. Repeat kids checked in on multiple days
        that month. Records may include unpaid visits or unlinked parties.
        {months.some((m) => m.visits && !m.linked_parties)
          ? " Some months have no linked party visits. Compare with care."
          : ""}
      </p>
    </section>
  );
}
function Numbers({ id, f, door }: { id: string; f: Fields; door: Fields }) {
  const panel =
    "mt-4 rounded-xl bg-teal-50 p-4 text-sm font-semibold text-teal-950";
  if (id === "bank") {
    const total = +f["Monthly deposit ($)"] * +f["Saving months"];
    return (
      <div className={panel}>
        {money(total)} saved ·{" "}
        {money(total + Number(f["Completion bonus ($)"]))} available with bonus
      </div>
    );
  }
  if (id === "forecast")
    return (
      <div className={panel}>
        <table className="w-full text-right tabular-nums">
          <thead>
            <tr>
              <th className="text-left">Members</th>
              <th>Monthly</th>
              <th>Annualized</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(f)
              .filter(([k]) => k.endsWith(" members"))
              .map(([k, n]) => {
                const gross = Number(n) * Number(f["Average monthly fee ($)"]);
                return (
                  <tr key={k}>
                    <td className="py-2 text-left">{n}</td>
                    <td>{money(gross)}</td>
                    <td>{money(gross * 12)}</td>
                  </tr>
                );
              })}
          </tbody>
        </table>
        <p>
          Gross fees before expenses, discounts and displaced admission sales.
          Excludes birthday deposits.
        </p>
      </div>
    );
  if (f["Monthly price ($)"] !== undefined) {
    const count = +f.Children;
    const factor =
      1 + (count - 1) * (1 - Number(door["Sibling discount (%)"]) / 100);
    const cost = (key: string) => money(2 * factor * Number(door[key]));
    return (
      <div className={panel}>
        Two visits for {count} {count === 1 ? "child" : "children"} at the door
        · {cost("Age 2 and under ($)")} if all are 2 or younger ·{" "}
        {cost("Age 3 and up ($)")} if all are 3 or older
      </div>
    );
  }
  return null;
}
export default function Planner({
  saved,
  months,
}: {
  saved: Saved;
  months: Month[] | null;
}) {
  const [data, setData] = useState(saved),
    [tab, setTab] = useState(0),
    [expanded, setExpanded] = useState<string[]>([]),
    [editing, setEditing] = useState(""),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const fields = (id: string) =>
    data[id]?.fields ?? cards.find((c) => c.id === id)!.fields;
  const Icon = icons[tab];
  return (
    <div className="mt-6 space-y-5">
      <header className="rounded-3xl bg-indigo-950 p-6 text-white sm:p-8">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-teal-200">
          <PanelsTopLeft size={17} />
          Owner draft · The Jax Club
        </div>
        <h2 className="my-2 text-3xl font-black text-white">
          Membership planner
        </h2>
        <p className="max-w-2xl text-sm text-indigo-100">
          Plan recurring income, quieter weekdays, more bookings and repeat
          visits. Edits stay here. Saving won’t change admission, enroll
          families or publish offers.
        </p>
      </header>
      <nav aria-label="Membership sections" className="flex flex-wrap gap-2">
        {sections.map(([name], i) => {
          const I = icons[i];
          return (
            <button
              key={name}
              disabled={!!editing}
              aria-pressed={tab === i}
              onClick={() => {
                setTab(i);
                setMessage("");
              }}
              className={
                action +
                (tab === i
                  ? " bg-indigo-700 text-white"
                  : " bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-indigo-50")
              }
            >
              <I size={17} />
              {name}
            </button>
          );
        })}
      </nav>
      <div className="flex items-center gap-3">
        <span className="rounded-xl bg-indigo-100 p-3 text-indigo-800">
          <Icon />
        </span>
        <div>
          <h2 className="text-xl font-black">{sections[tab][0]}</h2>
          <p className="text-sm text-slate-600">{sections[tab][1]}</p>
        </div>
      </div>
      {tab === 4 && <Traffic months={months} />}
      {tab === 0 && (
        <p className="text-sm font-bold text-indigo-900">
          Regular admission · Ages 2 and under{" "}
          {money(+fields("door")["Age 2 and under ($)"])} · Ages 3+{" "}
          {money(+fields("door")["Age 3 and up ($)"])} ·{" "}
          {fields("door")["Sibling discount (%)"] || "No"}
          {fields("door")["Sibling discount (%)"] ? "%" : ""} sibling discount
        </p>
      )}
      <div className="space-y-3">
        {cards
          .filter((c) => c.tab === tab)
          .map(({ id, fields: template }, index) => {
            const f = { ...template, ...data[id]?.fields },
              open = expanded.includes(id),
              edit = editing === id;
            const price = f["Monthly price ($)"] ?? f["Price ($)"];
            return (
              <section
                key={id}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
              >
                <div className="flex items-center gap-1 pr-2 sm:pr-4">
                  <button
                    className="flex min-w-0 flex-1 items-center gap-3 p-4 text-left hover:bg-indigo-50 sm:p-5"
                    aria-expanded={open}
                    disabled={edit}
                    onClick={() =>
                      setExpanded(
                        open
                          ? expanded.filter((v) => v !== id)
                          : [...expanded, id],
                      )
                    }
                  >
                    <span className="hidden text-sm font-black text-indigo-500 sm:block">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <span className="flex-1 break-words font-extrabold [overflow-wrap:anywhere]">
                      {f.Name}
                      {price !== undefined && (
                        <span className="block text-sm font-bold text-teal-700">
                          {money(+price)} / {f.Term ?? "month"}
                        </span>
                      )}
                    </span>
                    <ChevronDown
                      size={18}
                      className={open ? "rotate-180" : ""}
                    />
                  </button>
                  {!edit && (
                    <button
                      aria-label={"Edit " + f.Name}
                      disabled={!!editing}
                      className={
                        action +
                        " bg-indigo-50 text-indigo-800 hover:bg-indigo-100"
                      }
                      onClick={() => {
                        setEditing(id);
                        setMessage("");
                        if (!open) setExpanded([...expanded, id]);
                      }}
                    >
                      <Pencil size={15} />
                      Edit
                    </button>
                  )}
                </div>
                {open && (
                  <form
                    className="border-t border-slate-100 p-4 sm:p-6"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!edit || busy) return;
                      const form = new FormData(e.currentTarget);
                      const next = Object.fromEntries(
                        Object.entries(template).map(([k, v]) => [
                          k,
                          typeof v === "number"
                            ? Number(form.get(k))
                            : String(form.get(k)).trim(),
                        ]),
                      );
                      if (!valid(id, next)) {
                        setMessage(
                          "Check the values. Use whole numbers except for prices and fill every field.",
                        );
                        return;
                      }
                      setBusy(true);
                      try {
                        const revision = await saveCard(
                          id,
                          next,
                          data[id]?.revision ?? 0,
                        );
                        if (typeof revision === "string") {
                          setMessage(revision);
                          return;
                        }
                        setData({ ...data, [id]: { fields: next, revision } });
                        setEditing("");
                        setMessage(id);
                      } catch {
                        setMessage(
                          "Save could not be confirmed. Refresh to check your draft.",
                        );
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      {Object.entries(f)
                        .filter(([k]) => edit || k !== "Name")
                        .map(([k, v]) => {
                          const long =
                            typeof v === "string" &&
                            k !== "Name" &&
                            k !== "Term";
                          const style =
                            "mt-1 block w-full rounded-lg border border-slate-300 bg-white p-3 text-base font-medium text-slate-950";
                          return (
                            <label
                              key={k}
                              className={
                                long ? "sm:col-span-2 lg:col-span-3" : ""
                              }
                            >
                              <span className="block text-sm font-semibold text-slate-500">
                                {k}
                              </span>
                              {!edit ? (
                                <span className="whitespace-pre-wrap font-semibold [overflow-wrap:anywhere]">
                                  {v}
                                </span>
                              ) : long ? (
                                <textarea
                                  disabled={busy}
                                  className={style}
                                  name={k}
                                  required
                                  maxLength={1500}
                                  defaultValue={v}
                                  rows={3}
                                />
                              ) : (
                                <input
                                  disabled={busy}
                                  className={style}
                                  name={k}
                                  required
                                  defaultValue={v}
                                  type={
                                    typeof v === "number" ? "number" : "text"
                                  }
                                  maxLength={k === "Name" ? 80 : 1500}
                                  min={
                                    ["Children", "Saving months"].includes(k)
                                      ? 1
                                      : 0
                                  }
                                  max={k.includes("%") ? 100 : 1000000}
                                  step={k.includes("$") ? ".01" : "1"}
                                />
                              )}
                            </label>
                          );
                        })}
                    </div>
                    {edit ? (
                      <>
                        <div className="mt-5 flex gap-2">
                          <button
                            disabled={busy}
                            className={action + " bg-indigo-700 text-white"}
                          >
                            {busy ? "Saving…" : "Save draft"}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            className={action + " bg-slate-100"}
                            onClick={() => {
                              setEditing("");
                              setMessage("");
                            }}
                          >
                            Cancel
                          </button>
                        </div>
                        <p role="alert" className="text-sm text-rose-700">
                          {message}
                        </p>
                      </>
                    ) : (
                      <>
                        <Numbers id={id} f={f} door={fields("door")} />
                        {message === id && (
                          <p
                            role="status"
                            className="mt-3 font-bold text-teal-700"
                          >
                            Draft saved
                          </p>
                        )}
                      </>
                    )}
                  </form>
                )}
              </section>
            );
          })}
      </div>
    </div>
  );
}
