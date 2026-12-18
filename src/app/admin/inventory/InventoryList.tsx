"use client";

import Link from "next/link";
import { useState } from "react";
import {
  ROUTE_KIND_LABELS,
  type AdminInventoryItem,
  type RouteKind,
} from "@/lib/admin/inventory";

type InventoryListItem = Pick<
  AdminInventoryItem,
  | "id"
  | "slug"
  | "categoryLabel"
  | "title"
  | "startingPrice"
  | "routeKind"
  | "isActive"
  | "publicVisible"
>;

type VisibilityFilter = "all" | "review" | "public";

type RentalCount = {
  pastRentals: number;
  futureBookings: number;
};

type Props = {
  items: InventoryListItem[];
  totalItemCount: number;
  token: string;
  activeCategory?: string;
  visibilityFilter: VisibilityFilter;
  rentalCounts: Record<string, RentalCount>;
};

function money(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

function itemMatchesSearch(item: InventoryListItem, query: string): boolean {
  if (!query) return true;
  const haystack = [
    item.title,
    item.categoryLabel,
    item.slug,
    ROUTE_KIND_LABELS[item.routeKind as RouteKind] ?? item.routeKind,
  ]
    .join(" ")
    .toLowerCase();
  return haystack.includes(query);
}

export function InventoryList({
  items,
  totalItemCount,
  token,
  activeCategory,
  visibilityFilter,
  rentalCounts,
}: Props) {
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();
  const visibleItems = query
    ? items.filter((row) => itemMatchesSearch(row, query))
    : items;

  const [offset, setOffset] = useState(0);
  const size = 5;
  const pages = Math.max(1, Math.ceil(visibleItems.length / size));
  const page = Math.min(offset, pages - 1);
  const baseQuery = `token=${encodeURIComponent(token)}`;

  return (
    <>
      <label className="mt-4 block">
        <span className="sr-only">Search inventory</span>
        <input
          type="search"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setOffset(0);
          }}
          placeholder="Search inventory by name…"
          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-semibold text-slate-900 outline-none ring-sky-300 placeholder:text-slate-400 focus:border-sky-400 focus:bg-white focus:ring-2"
        />
      </label>
      <div className="stock-pages">
        <span aria-live="polite">
          {visibleItems.length ? page * size + 1 : 0}–
          {Math.min((page + 1) * size, visibleItems.length)} of{" "}
          {visibleItems.length}
        </span>
        {pages > 1 && (
          <>
            <button
              type="button"
              disabled={!page}
              onClick={() => setOffset(page - 1)}
            >
              Previous
            </button>
            <select
              aria-label="Inventory page"
              value={page}
              onChange={(e) => setOffset(Number(e.target.value))}
            >
              {Array.from({ length: pages }, (_, i) => (
                <option value={i} key={i}>
                  {i + 1} / {pages}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={page + 1 === pages}
              onClick={() => setOffset(page + 1)}
            >
              Next
            </button>
          </>
        )}
      </div>
      <div>
        {totalItemCount === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 text-sm font-semibold text-slate-600">
            Sync the current website catalog to fill this list.
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 text-sm font-semibold text-slate-600">
            {visibilityFilter === "review"
              ? "Nothing needs website review right now."
              : visibilityFilter === "public"
                ? "No items are on the website in this view yet."
                : "No items are in this category yet."}
          </div>
        ) : visibleItems.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 text-sm font-semibold text-slate-600">
            No items match “{search.trim()}”.
          </div>
        ) : (
          visibleItems.slice(page * size, (page + 1) * size).map((row) => {
            const counts = rentalCounts[row.slug] ?? {
              pastRentals: 0,
              futureBookings: 0,
            };
            const itemQuery = `${baseQuery}${
              activeCategory
                ? `&category=${encodeURIComponent(activeCategory)}`
                : ""
            }${
              visibilityFilter !== "all"
                ? `&visibility=${encodeURIComponent(visibilityFilter)}`
                : ""
            }&item=${encodeURIComponent(row.id)}`;
            const itemHref = `/admin/inventory?${itemQuery}#inventory-editor`;
            return (
              <article className="stock-row" key={row.id}>
                <div>
                  <a className="stock-name" href={itemHref}>
                    {row.title}
                  </a>
                  <p>
                    {row.categoryLabel} · {money(row.startingPrice)}
                  </p>
                  <span
                    className={
                      row.publicVisible ? "stock-live" : "stock-review"
                    }
                  >
                    {row.publicVisible
                      ? "On website"
                      : row.isActive
                        ? "Needs review"
                        : "Hidden"}
                  </span>
                  {!row.isActive && <span> · Inactive</span>}
                </div>
                <a
                  className="stock-edit"
                  href={itemHref}
                  aria-label={"View info and edit " + row.title}
                >
                  <span>View info</span>
                  <span aria-hidden="true">Edit</span>
                </a>
                <details>
                  <summary>Website &amp; bookings</summary>
                  <div className="flex flex-wrap gap-2 items-center">
                    <span>{ROUTE_KIND_LABELS[row.routeKind]}</span>
                    <form
                      action="/api/admin/inventory/visibility"
                      method="post"
                      className="inline"
                    >
                      <input type="hidden" name="token" value={token} />
                      <input type="hidden" name="id" value={row.id} />
                      {activeCategory ? (
                        <input
                          type="hidden"
                          name="category"
                          value={activeCategory}
                        />
                      ) : null}
                      {visibilityFilter !== "all" ? (
                        <input
                          type="hidden"
                          name="visibility"
                          value={visibilityFilter}
                        />
                      ) : null}
                      <input
                        type="hidden"
                        name="publicVisible"
                        value={row.publicVisible ? "false" : "true"}
                      />
                      <button
                        className={`rounded-full px-3 py-1.5 text-[11px] font-black ${
                          row.publicVisible
                            ? "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                            : "bg-cyan-500 text-white hover:bg-cyan-600"
                        }`}
                      >
                        {row.publicVisible
                          ? "Remove from website"
                          : "Approve for website"}
                      </button>
                    </form>
                    <Link
                      href={`/admin/rentals?from=2020-01-01&to=${new Date().toISOString().slice(0, 10)}`}
                      className="rounded-full border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-black text-slate-700 hover:bg-slate-100"
                    >
                      Past rentals: {counts.pastRentals}
                    </Link>
                    <Link
                      href={`/admin/rentals?from=${new Date().toISOString().slice(0, 10)}&to=2099-12-31`}
                      className="rounded-full border border-sky-200 bg-sky-50 px-2 py-1 text-[11px] font-black text-sky-900 hover:bg-sky-100"
                    >
                      Future bookings: {counts.futureBookings}
                    </Link>
                  </div>
                </details>
              </article>
            );
          })
        )}
      </div>
    </>
  );
}
