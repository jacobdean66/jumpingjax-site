"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  type Profile,
  type Memory,
  type Call,
} from "@/lib/receptionist/desk/model";
type Seed = Pick<Call, "name" | "phone" | "email">;
async function post(body: unknown) {
  const response = await fetch("/api/admin/customers", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return response.json();
}
export function ProfileEditor({ card, seed }: { card?: Profile; seed?: Seed }) {
  const router = useRouter();
  const [open, toggle] = useState(false),
    [busy, lock] = useState(false),
    [error, fail] = useState(""),
    [matches, show] = useState<Memory["cards"]>([]);
  if (!open)
    return (
      <button className="primary" onClick={() => toggle(true)}>
        {card ? "Edit customer" : "New customer card"}
      </button>
    );
  return (
    <form
      className="customer-editor"
      onChange={(e) => {
        if (
          ["name", "phone", "email"].includes(
            e.target.getAttribute("name") || "",
          )
        )
          show([]);
      }}
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        lock(true);
        fail("");
        const form = new FormData(e.currentTarget);
        const distinct = form.has("distinct");
        form.delete("distinct");
        try {
          const result = await post({
            type: "save",
            profile: Object.fromEntries(form),
            id: card?.id,
            revision: card?.revision,
            distinct,
          });
          if (!result.id) {
            fail(result.error || "Unable to save.");
            show(result.matches || []);
            return;
          }
          toggle(false);
          show([]);
          router.push("/admin/customers/" + result.id);
          router.refresh();
        } catch {
          fail(
            "Could not verify the save. Check the directory before retrying.",
          );
        } finally {
          lock(false);
        }
      }}
    >
      <h3>{card ? "Edit customer" : "Create a customer card"}</h3>
      <label>
        Full name
        <input
          required
          name="name"
          maxLength={100}
          defaultValue={card?.name || seed?.name || ""}
        />
      </label>
      <div className="pair">
        <label>
          Phone
          <input
            name="phone"
            type="tel"
            defaultValue={card?.phone || seed?.phone || ""}
          />
        </label>
        <label>
          Email
          <input
            name="email"
            type="email"
            defaultValue={card?.email || seed?.email || ""}
          />
        </label>
      </div>
      <label>
        Preferred contact
        <select name="preference" defaultValue={card?.preference}>
          {["Ask first", "Phone", "Text", "Email"].map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </label>
      <p>
        Verify the phone or email with the customer. A preference does not
        authorize outreach.
      </p>
      <label>
        Customer address
        <input name="address" maxLength={240} defaultValue={card?.address} />
      </label>
      <label>
        Staff notes
        <textarea
          name="notes"
          maxLength={800}
          defaultValue={card?.notes}
          placeholder="Preferences, access or setup. Never enter payment details."
        />
      </label>
      {error && (
        <div className="warn" role="alert">
          {error}
        </div>
      )}
      {matches.map((m) => (
        <Link key={m.id} href={m.href}>
          {m.name} · Open existing card ↗
        </Link>
      ))}
      {!!matches.length && (
        <label>
          <input type="checkbox" name="distinct" required /> I verified this is
          a separate customer sharing contact information.
        </label>
      )}
      <div className="line">
        <button
          type="button"
          onClick={() => {
            toggle(false);
            show([]);
            fail("");
          }}
        >
          Cancel
        </button>
        <button disabled={busy} className="primary">
          Save customer
        </button>
      </div>
    </form>
  );
}
export type Summary = Pick<
  Profile,
  "id" | "name" | "phone" | "email" | "preference" | "updated_at"
>;
export function Directory({ initial }: { initial: Summary[] }) {
  const [rows, set] = useState(initial),
    [error, fail] = useState(""),
    [busy, lock] = useState(false);
  return (
    <section className="panel">
      <div className="line">
        <h2>Customer directory</h2>
        <ProfileEditor />
      </div>
      <form
        className="find"
        onSubmit={async (e) => {
          e.preventDefault();
          lock(true);
          fail("");
          try {
            const r = await post({
              type: "search",
              query: new FormData(e.currentTarget).get("query"),
            });
            if (r.rows) set(r.rows);
            else fail(r.error || "Search unavailable.");
          } catch {
            fail("Search unavailable.");
          } finally {
            lock(false);
          }
        }}
      >
        <input
          type="search"
          aria-label="Find customer"
          name="query"
          placeholder="Name, full phone or email"
        />
        <button disabled={busy}>Search</button>
      </form>
      {error && <p role="alert">{error}</p>}
      <p>
        {rows.length
          ? "Showing up to 50 recently updated matches."
          : "No customer cards found."}
      </p>
      {rows.map((r) => (
        <article key={r.id} className="line">
          <div>
            <Link href={"/admin/customers/" + r.id}>{r.name} ↗</Link>
            <p>{[r.phone, r.email].filter(Boolean).join(" · ")}</p>
          </div>
          <span className="badge">{r.preference}</span>
        </article>
      ))}
    </section>
  );
}
