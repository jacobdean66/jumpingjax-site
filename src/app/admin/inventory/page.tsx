import { InventoryWorkspace, Categories } from "./InventoryWorkspace";
import "./inventory.css";
import Link from "next/link";
import {
  CATEGORY_COPY,
  CATEGORY_IDS,
  type RentalCategoryId,
} from "@/data/rentals";
import { verifyAdminOwnerAccess } from "@/lib/admin/session";
import {
  loadAdminInventoryItems,
  type AdminInventoryItem,
} from "@/lib/admin/inventory";
import { loadInventoryRentalCounts } from "@/lib/admin/inventory-counts";
import { AdminAuthError, AdminNav, AdminShell } from "../_components";
import {
  catalogDraftSchema,
  parseReviewDraft,
} from "@/lib/agent-manager/action-drafts";
import { InventoryItemForm } from "./InventoryItemForm";
import { InventoryList } from "./InventoryList";

export const dynamic = "force-dynamic";

type VisibilityFilter = "all" | "review" | "public";

type Props = {
  searchParams?: Promise<{
    token?: string;
    item?: string;
    draft?: string;
    category?: string;
    visibility?: string;
    message?: string;
    error?: string;
  }>;
};

function selectedItem(
  items: AdminInventoryItem[],
  itemId: string | undefined,
): AdminInventoryItem | undefined {
  if (!itemId) return undefined;
  return items.find((item) => item.id === itemId || item.slug === itemId);
}

function isCategoryId(value: string | undefined): value is RentalCategoryId {
  return Boolean(value && (CATEGORY_IDS as readonly string[]).includes(value));
}

function parseVisibilityFilter(value: string | undefined): VisibilityFilter {
  if (value === "review" || value === "public") return value;
  return "all";
}

function inventoryHref(
  token: string,
  options?: {
    categoryId?: RentalCategoryId;
    visibility?: VisibilityFilter;
  },
) {
  const params = new URLSearchParams({ token });
  if (options?.categoryId) params.set("category", options.categoryId);
  if (options?.visibility && options.visibility !== "all") {
    params.set("visibility", options.visibility);
  }
  return `/admin/inventory?${params.toString()}`;
}

export default async function AdminInventoryPage({ searchParams }: Props) {
  const resolved = await searchParams;
  const token = resolved?.token ?? "";
  const auth = await verifyAdminOwnerAccess();

  if (!auth.ok) {
    return <AdminAuthError reason={auth.reason} />;
  }

  let items: AdminInventoryItem[] = [];
  let loadError: string | null = null;
  let rentalCounts = new Map<
    string,
    { slug: string; pastRentals: number; futureBookings: number }
  >();
  try {
    const [catalog, counts] = await Promise.allSettled([
      loadAdminInventoryItems(),
      loadInventoryRentalCounts(),
    ]);
    if (catalog.status === "rejected") throw catalog.reason;
    items = catalog.value;
    if (counts.status === "rejected") throw counts.reason;
    rentalCounts = counts.value;
  } catch (error) {
    loadError =
      error instanceof Error ? error.message : "Inventory could not load";
  }

  const item = selectedItem(items, resolved?.item);
  const draft = !resolved?.item
    ? parseReviewDraft(resolved?.draft, catalogDraftSchema)
    : undefined;
  const activeCategory = isCategoryId(resolved?.category)
    ? resolved.category
    : undefined;
  const visibilityFilter = parseVisibilityFilter(resolved?.visibility);
  const needsReview = (row: AdminInventoryItem) =>
    row.isActive && !row.publicVisible;
  const categoryScopedItems = activeCategory
    ? items.filter((row) => row.categoryId === activeCategory)
    : items;
  const filteredItems =
    visibilityFilter === "review"
      ? categoryScopedItems.filter(needsReview)
      : visibilityFilter === "public"
        ? categoryScopedItems.filter((row) => row.publicVisible)
        : categoryScopedItems;
  const reviewItems = categoryScopedItems.filter(needsReview);
  const categoryCounts = CATEGORY_IDS.reduce<Record<string, number>>(
    (counts, categoryId) => ({
      ...counts,
      [categoryId]: items.filter((row) => row.categoryId === categoryId).length,
    }),
    {},
  );
  const activeCount = items.filter((row) => row.isActive).length;
  const publicCount = items.filter((row) => row.publicVisible).length;
  const reviewCount = reviewItems.length;
  const listedCount = categoryScopedItems.filter(
    (row) => row.publicVisible,
  ).length;
  const filterHref = (categoryId?: RentalCategoryId) =>
    inventoryHref(token, { categoryId, visibility: visibilityFilter }) +
    "#inventory-list";
  const rentalCountsBySlug = Object.fromEntries(
    [...rentalCounts.entries()].map(([slug, counts]) => [
      slug,
      {
        pastRentals: counts.pastRentals,
        futureBookings: counts.futureBookings,
      },
    ]),
  );
  const listItems = filteredItems.map((row) => ({
    id: row.id,
    slug: row.slug,
    categoryLabel: row.categoryLabel,
    title: row.title,
    startingPrice: row.startingPrice,
    routeKind: row.routeKind,
    isActive: row.isActive,
    publicVisible: row.publicVisible,
  }));

  return (
    <AdminShell>
      <div className="stock-heading">
        <Link href="/admin">← Front Desk</Link>
        <details>
          <summary>Admin menu</summary>
          <AdminNav token={token} role={auth.role} active="inventory" />
        </details>
      </div>
      <div className="stock-title">
        <h1>Rental Inventory</h1>
        <span>
          {items.length} items · {activeCount} active for staff · {publicCount}{" "}
          on website
        </span>
      </div>

      {resolved?.message ? (
        <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-bold text-emerald-950">
          {resolved.message}
        </div>
      ) : null}
      {resolved?.error || loadError ? (
        <div className="mt-5 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-bold text-rose-950">
          {resolved?.error ?? loadError}
        </div>
      ) : null}

      <InventoryWorkspace
        editing={!!item}
        draft={!!draft}
        addHref={inventoryHref(token) + "#inventory-editor"}
        form={
          <InventoryItemForm
            key={item?.id ?? (draft ? JSON.stringify(draft) : "new-item")}
            token={token}
            item={item}
            draft={draft}
            cancelHref={
              inventoryHref(token, {
                categoryId: activeCategory,
                visibility: visibilityFilter,
              }) + "#inventory-list"
            }
          />
        }
        tools={
          <>
            <h2>Sync website catalog</h2>
            <p>
              Import existing website rentals into inventory. Use Needs review
              in Inventory to approve new listings.
            </p>
            <form action="/api/admin/inventory/sync" method="post">
              <input type="hidden" name="token" value={token} />
              <button className="rounded-full bg-amber-300 px-4 py-2 text-sm font-black text-amber-950 hover:bg-amber-200">
                Sync Current Website Catalog
              </button>
            </form>

            <h2>Website approvals</h2>
            <p>
              {reviewCount} pending in{" "}
              {activeCategory
                ? CATEGORY_COPY[activeCategory].title
                : "all categories"}
              . Bulk approval includes every pending item in this category
              selection, across all pages.
            </p>
            <Link
              className="underline"
              href={
                inventoryHref(token, {
                  categoryId: activeCategory,
                  visibility: "review",
                }) + "#inventory-list"
              }
            >
              Review items individually
            </Link>
            {reviewItems.length > 0 ? (
              <form action="/api/admin/inventory/approve-review" method="post">
                <input type="hidden" name="token" value={token} />
                {activeCategory ? (
                  <input type="hidden" name="category" value={activeCategory} />
                ) : null}
                {visibilityFilter !== "all" ? (
                  <input
                    type="hidden"
                    name="visibility"
                    value={visibilityFilter}
                  />
                ) : null}
                {reviewItems.map((row) => (
                  <input key={row.id} type="hidden" name="ids" value={row.id} />
                ))}
                <button className="rounded-full bg-cyan-500 px-4 py-2 text-sm font-black text-white hover:bg-cyan-600">
                  Approve all for website ({reviewItems.length})
                </button>
              </form>
            ) : null}
          </>
        }
      >
        <nav className="stock-filter" aria-label="Website visibility">
          <Link
            aria-current={visibilityFilter === "all" ? "page" : undefined}
            href={
              inventoryHref(token, { categoryId: activeCategory }) +
              "#inventory-list"
            }
          >
            All <b>{categoryScopedItems.length}</b>
          </Link>
          <Link
            aria-label="Needs review"
            aria-current={visibilityFilter === "review" ? "page" : undefined}
            href={
              inventoryHref(token, {
                categoryId: activeCategory,
                visibility: "review",
              }) + "#inventory-list"
            }
          >
            Needs review <b>{reviewCount}</b>
          </Link>
          <Link
            aria-current={visibilityFilter === "public" ? "page" : undefined}
            href={
              inventoryHref(token, {
                categoryId: activeCategory,
                visibility: "public",
              }) + "#inventory-list"
            }
          >
            On website <b>{listedCount}</b>
          </Link>
        </nav>
        <Categories
          current={filterHref(activeCategory)}
          options={[
            { label: "All categories", href: filterHref() },
            ...CATEGORY_IDS.map((id) => ({
              label:
                CATEGORY_COPY[id].title +
                " (" +
                (categoryCounts[id] ?? 0) +
                ")",
              href: filterHref(id),
            })),
          ]}
        />
        <InventoryList
          items={listItems}
          totalItemCount={items.length}
          key={filterHref(activeCategory)}
          token={token}
          activeCategory={activeCategory}
          visibilityFilter={visibilityFilter}
          rentalCounts={rentalCountsBySlug}
        />
      </InventoryWorkspace>
    </AdminShell>
  );
}
