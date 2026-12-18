"use client";
import { useSyncExternalStore, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ListFilter, Plus, SlidersHorizontal, Pencil } from "lucide-react";

function subscribe(update: () => void) {
  window.addEventListener("hashchange", update);
  window.addEventListener("popstate", update);
  return () => {
    window.removeEventListener("hashchange", update);
    window.removeEventListener("popstate", update);
  };
}
export function InventoryWorkspace({
  editing,
  draft,
  addHref,
  children,
  form,
  tools,
}: {
  editing: boolean;
  draft: boolean;
  addHref: string;
  children: ReactNode;
  form: ReactNode;
  tools: ReactNode;
}) {
  const hash = useSyncExternalStore(
    subscribe,
    () => location.hash,
    () => "",
  );
  const mode =
    hash === "#catalog-tools"
      ? "tools"
      : hash === "#inventory-list"
        ? "list"
        : editing || draft || hash === "#inventory-editor"
          ? "editor"
          : "list";
  return (
    <div className="stock">
      <nav aria-label="Inventory sections" className="stock-tabs">
        <a
          aria-current={mode === "list" ? "page" : undefined}
          href="#inventory-list"
        >
          <ListFilter />
          Inventory
        </a>
        {editing && (
          <a
            aria-current={mode === "editor" ? "page" : undefined}
            href="#inventory-editor"
          >
            <Pencil />
            Edit item
          </a>
        )}
        <a
          aria-current={!editing && mode === "editor" ? "page" : undefined}
          href={editing || draft ? addHref : "#inventory-editor"}
        >
          <Plus />
          Add New Item
        </a>
        <a
          aria-current={mode === "tools" ? "page" : undefined}
          href="#catalog-tools"
        >
          <SlidersHorizontal />
          Catalog tools
        </a>
      </nav>
      <section
        id="inventory-list"
        className="stock-card"
        hidden={mode !== "list"}
      >
        {children}
      </section>
      <div hidden={mode !== "editor"}>{form}</div>
      <section
        id="catalog-tools"
        className="stock-card"
        hidden={mode !== "tools"}
      >
        {tools}
      </section>
    </div>
  );
}
export function Categories({
  current,
  options,
}: {
  current: string;
  options: { label: string; href: string }[];
}) {
  const router = useRouter();
  return (
    <select
      aria-label="Filter by category"
      value={current}
      onChange={(e) => router.push(e.target.value)}
    >
      {options.map((o) => (
        <option key={o.href} value={o.href}>
          {o.label}
        </option>
      ))}
    </select>
  );
}
