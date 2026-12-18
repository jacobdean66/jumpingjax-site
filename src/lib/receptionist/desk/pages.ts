import { adminSearchEntries } from "../../admin/navigation";
import type { AdminRole } from "../../admin/delivery-auth";

export type Destination = { label: string; href: string; group: string };
export const editor = "/admin/inventory#inventory-editor";
export const list = "/admin/inventory#inventory-list";
const publicPages = [
  ["Website home", "/"],
  ["Rental catalog", "/rentals"],
  ["Book a rental", "/booking"],
  ["Book a facility party", "/facility-parties"],
  ["Invitation examples", "/facility-parties/invitation-examples"],
  ["Sign a waiver", "/waiver"],
  ["Guest check-in", "/check-in"],
  ["Party check-in", "/facility-party-check-in"],
  ["Plan a visit", "/visit"],
  ["Service area", "/service-area"],
  ["Contact us", "/contact"],
  ["Manage a booking", "/manage"],
  ["Privacy policy", "/privacy"],
  ["Party memories", "/party-memories"],
  ["Guest list", "/facility-parties/guest-list"],
  ["Reminder settings", "/facility-parties/reminder-settings"],
];
export function directory(role: AdminRole): Destination[] {
  return [
    ...adminSearchEntries(role)
      // Recovery is a token-authenticated JSON export, not a dashboard page.
      .filter(({ item }) => item.id !== "recovery")
      .map(({ item, group }) => ({
        label: item.label,
        href: item.href,
        group,
      })),
    ...(role === "owner"
      ? [
          { label: "Add New Item", href: editor, group: "Inventory" },
          { label: "Edit inventory", href: list, group: "Inventory" },
          {
            label: "Needs review",
            href: "/admin/inventory?visibility=review#inventory-list",
            group: "Inventory",
          },
          {
            label: "On website",
            href: "/admin/inventory?visibility=public#inventory-list",
            group: "Inventory",
          },
        ]
      : []),
    ...publicPages.map(([label, href]) => ({
      label,
      href,
      group: "Public website",
    })),
  ];
}
const normalize = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const aliases: Record<string, string> = {
  "/admin/front-desk/invitations": "print invites invitation printing",
  "/admin/front-desk/deposits": "deposit party payment",
  "/admin/facility": "facility party bookings",
  "/admin/invoices/inbox": "emails mail",
  "/admin/staff": "employees employee permissions",
  "/admin/site-settings": "site settings",
  "/admin/social-posts": "social media ads",
  [editor]: "add create new rental inventory",
  [list]: "change remove hide price rental inventory",
};
export function searchPages(role: AdminRole, query: string) {
  const terms = normalize(query).split(" ").filter(Boolean);
  return directory(role).filter((p) => {
    const haystack = normalize(
      [p.label, p.group, p.href, aliases[p.href]].join(" "),
    );
    return terms.every((t) => haystack.includes(t));
  });
}
export function navigation(
  role: AdminRole,
  question: string,
  previous: string[] = [],
  answer = "",
) {
  const q = normalize(question);
  const retry =
    /\b(click|tap|can t find|don t see|where is it|what button|where do i go|show me the link|nothing there|do it myself|what about editing)\b/.test(
      q,
    );
  const topic =
    retry &&
    !/\b(invoice|waiver|deposit|invitation|staff|payment|schedule)s?\b/.test(q)
      ? normalize([...previous.slice(-2), q].join(" "))
      : q;
  const stock =
    /\b(inventory|add (a |an |new )*(inflatable|rental item|bounce house)|rental editor)\b/.test(
      topic,
    );
  const owner = role === "owner";
  const directions = owner
    ? "Open Add New Item to go straight to the Inventory Editor. Enter the rental details, choose a cover photo and tap Save Item.\n\nTo edit, open Edit inventory, search for the rental and tap View info. Make your changes and tap Save Item. Use Remove from website to hide a listing without deleting it."
    : "Only an owner can add, edit or remove inventory. Ask an owner to open Operations → Inventory. They can choose Add New Item or use View info to edit an existing rental.";
  const direct =
    stock &&
    (retry ||
      /\b(where|how (do|can|to|would)|can i|am i able|take me|show me|link|which page|what page)\b/.test(
        q,
      ) ||
      /^(add|ad|edit|open|manage|inventory)\b/.test(q)) &&
    !/\b(why|error|broken|wrong|issue|failed|fails|problem|troubleshoot|diagnose|not working|how many|price|counts?|sold|available|availability|revenue|bookings|duplicate|sync|audit|compare|check|status|photos|categories)\b/.test(
      q,
    );
  const pages = directory(role);
  const matches = (s: string) =>
    pages
      .filter((p) => (" " + s + " ").includes(" " + normalize(p.label) + " "))
      .sort((a, b) => b.label.length - a.label.length);
  const keywords = q
    .split(" ")
    .filter(
      (w) =>
        w.length > 2 &&
        !/^(where|what|how|can|are|the|for|from|and|take|show|find|open|page|link|please|click|get|want|our|button|need|jax|this|that|does|with|would|able|website)$/.test(
          w,
        ),
    );
  const suggested = keywords.length
    ? searchPages(role, keywords.join(" "))
    : [];
  const links = [
    ...new Set([
      ...(owner && (stock || /\binventory\b/.test(normalize(answer)))
        ? [editor, list]
        : []),
      ...[
        ...matches(q),
        ...suggested,
        ...matches(normalize(answer)),
        ...(retry ? matches(topic) : []),
      ].map((p) => p.href),
    ]),
  ]
    .slice(0, 4)
    .map((href) => pages.find((p) => p.href === href)!);
  if (direct && owner) {
    const add = /\b(add|ad|create|new|adding)\b/.test(topic);
    const edit = /\b(edit|editing|change|update|remove|removing|hide)\b/.test(
      topic,
    );
    const [createSteps, editSteps] = directions.split("\n\n");
    const steps = add === edit ? directions : add ? createSteps : editSteps;
    const prefix = retry
      ? "Use the blue links in this reply. "
      : /^(can i|am i able)/.test(q)
        ? "Yes. "
        : "";
    return {
      links: links.filter((p) => p.href === editor || p.href === list),
      direct: prefix + steps,
      directions,
    };
  }
  return { links, direct: direct ? directions : undefined, directions };
}
