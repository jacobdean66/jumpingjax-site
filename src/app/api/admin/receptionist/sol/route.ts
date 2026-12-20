import { inspectNavigation, navigationFault } from "@/lib/agent-manager/navigation-repair";
import { createInvestigationReader } from "@/lib/agent-manager/investigation-service";
import {
  cleanText,
  copyFields,
  copySchema,
  modes,
  proposal,
  toolSchema,
  type Tool,
  type Work,
} from "@/lib/receptionist/desk/work";
import { loadSiteSettings, saveSiteSettings } from "@/lib/admin/site-settings";
import {
  loadCodeRepairs,
  loadCodeRepairWorkerStatus,
} from "@/lib/agent-manager/code-repair-service";
import { z } from "zod";
import {
  isNextWeekendSlideQuestion,
  readNextWeekendSlideEvidence,
} from "@/lib/agent-manager/slide-availability-evidence";
import { revalidatePath } from "next/cache";
import { verifyAdminAccess } from "@/lib/admin/session";
import { directory, navigation } from "@/lib/receptionist/desk/pages";
import {
  getPermanentAgentConnection,
  permanentAgentOwnerScope,
} from "@/lib/agent-manager/permanent-agent-connection";
import { privateJson, validateOwnerPost } from "@/lib/security/request-guard";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import { live, waiting, type Call } from "@/lib/receptionist/desk/model";
import {
  relevantHandbook,
  siteDeployment,
  matchItems,
  listed,
  type Item,
  type Evidence,
} from "@/lib/receptionist/desk/sol";

export const maxDuration = 45;
const question = z
  .string()
  .trim()
  .min(1)
  .max(1800)
  .refine(
    (s) =>
      !/(?:\d[ -]?){13,}|[\w.+-]+@[\w.-]+\.\w+|\b(?:bearer |sk-|ghp_|password\s*[:=])|(?:\d[ ().-]?){10}\b/i.test(
        s,
      ),
  );
const input = z.union([
  z.object({
    action: z.literal("publish"),
    copy: copySchema,
    revision: z.string().min(1).max(80),
    before: z.string().max(3000),
  }),
  z.object({ action: z.literal("library"), op: z.literal("library") }),
  z.object({
    action: z.literal("library"),
    op: z.literal("discard"),
    id: z.number().int().positive(),
  }),
  z.object({
    action: z.literal("library"),
    op: z.literal("remember"),
    kind: z.literal("note"),
    body: cleanText.max(240),
    phone: z.boolean(),
  }),
  z.object({
    action: z.literal("library"),
    op: z.literal("remember"),
    kind: z.literal("tool"),
    tool: toolSchema,
  }),
  z.object({
    action: z.literal("ask"),
    question,
    mode: modes.optional(),
    tool: toolSchema.optional(),
    screen: z
      .string()
      .max(1000000)
      .regex(/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/=]+$/)
      .optional(),
    thread: z.string().uuid().optional(),
    history: z.array(z.object({ q: question, a: z.string().max(600) })).max(3),
  }),
  z.object({ action: z.literal("memory"), op: z.literal("threads") }),
  z.object({
    action: z.literal("memory"),
    op: z.enum(["history", "forget"]),
    thread: z.string().uuid(),
  }),
  z.object({
    action: z.literal("desktop"),
    op: z.literal("pair"),
    device: z.string().uuid(),
    code: z.string().regex(/^\d{6}$/),
  }),
  z.object({
    action: z.literal("desktop"),
    op: z.enum(["poll", "disconnect"]),
    device: z.string().uuid(),
  }),
  z.object({ action: z.literal("parties") }),
  z.object({
    action: z.literal("change"),
    id: z.string().min(1).max(150),
    revision: z.string().min(1).max(64),
    change: z.union([
      z.object({ public_visible: z.boolean() }).strict(),
      z
        .object({
          starting_price: z.number().positive().max(99999).multipleOf(0.01),
        })
        .strict(),
    ]),
  }),
]);
const columns =
  "id,slug,title,category_id,is_active,public_visible,starting_price,updated_at,source";
const repo = "https://api.github.com/repos/jacobdean66/jumpingjax-site";
async function github(path: string) {
  const r = await fetch(repo + path, {
    headers: { "User-Agent": "JumpingJax-Desk" },
    next: { revalidate: 120 },
    redirect: "error",
    signal: AbortSignal.timeout(3500),
  });
  if (!r.ok) throw Error();
  return r.json();
}
async function inspect(q: string, owner: boolean) {
  const e: Evidence = {};
  const db = createServiceRoleClient();
  const calls = async () => {
    const { data } = await db
      .from("receptionist_sessions")
      .select("phase,seen,task")
      .order("started", { ascending: false })
      .limit(501)
      .throwOnError();
    const rows = data.slice(0, 500) as Call[];
    e.calls = {
      live: rows.filter((c) => live(c, Date.now())).length,
      open: rows.filter((c) => waiting(c, Date.now())).length,
      limited: data.length > 500,
    };
  };
  const inventory = async () => {
    const { data, count } = await db
      .from("rental_inventory_items")
      .select(columns, { count: "exact" })
      .order("title")
      .range(0, 999)
      .throwOnError();
    if (count !== data.length) return;
    const items = data as Item[];
    if (!owner) {
      e.publicRentals = matchItems(items.filter(listed), q).map((i) => ({
        title: i.title,
        slug: i.slug,
        price: i.starting_price,
      }));
      return;
    }
    const matches = matchItems(items, q);
    e.inventory = {
      total: items.length,
      approved: items.filter(listed).length,
      matches,
    };
    const item = matches[0];
    if (
      item &&
      /^[a-z0-9-]+$/.test(item.slug) &&
      /^[a-z0-9-]+$/.test(item.category_id)
    ) {
      const path = "/rentals/" + item.category_id + "/" + item.slug;
      const r = await fetch("https://jumpingjaxllc.com" + path, {
        cache: "no-store",
        redirect: "manual",
        signal: AbortSignal.timeout(4000),
      });
      e.page = path + " returned HTTP " + r.status;
      await r.body?.cancel();
    }
  };
  const tasks = [calls(), inventory()];
  if (isNextWeekendSlideQuestion(q)) {
    tasks.push(
      readNextWeekendSlideEvidence().then(
        ({ status, saturday, sunday, items }) => {
          e.weekend = {
            status,
            saturday,
            sunday,
            items: items?.map(({ title, blockedSaturday, blockedSunday }) => ({
              title,
              blockedSaturday,
              blockedSunday,
            })),
          };
        },
      ),
    );
  }
  if (owner) {
    if (
      /src\/|git|deploy|vercel|diagnos|website|source|code|connection|system|production|release|supabase|database/i.test(
        q,
      )
    ) {
      e.vercel = process.env.VERCEL_ENV
        ? [
            process.env.VERCEL_ENV,
            process.env.VERCEL_URL,
            process.env.VERCEL_GIT_COMMIT_SHA,
          ].join(" ")
        : "No Vercel runtime detected";
      tasks.push(
        github("/commits/main").then((r) => {
          e.github = "main " + r.sha + " " + r.commit.message.slice(0, 200);
        }),
      );
      tasks.push(
        (async () => {
          const sha = process.env.VERCEL_GIT_COMMIT_SHA;
          if (!sha || !/^\w{40}$/.test(sha)) return;
          const r = await github("/commits/" + sha + "/status");
          const check = siteDeployment(r.statuses);
          if (check)
            e.vercel +=
              " · GitHub reports " + check.context + " " + check.state;
        })(),
      );
      const path = q.match(
        /\bsrc\/(?:[a-zA-Z0-9_()[\]-]+\/)*[a-zA-Z0-9_.-]+\.(?:tsx?|css)\b/,
      )?.[0];
      if (path && path.length < 240) {
        tasks.push(
          github(
            "/contents/" +
              path.split("/").map(encodeURIComponent).join("/") +
              "?ref=main",
          ).then((file) => {
            if (
              file.type === "file" &&
              file.encoding === "base64" &&
              file.size <= 150000
            )
              e.source = {
                path,
                excerpt: Buffer.from(file.content, "base64")
                  .toString("utf8")
                  .slice(0, 3200),
              };
          }),
        );
      }
      e.supabase = {};
      for (const table of [
        "rental_inventory_items",
        "receptionist_sessions",
        "bookings",
        "booking_invoices",
        "waiver_submissions",
        "facility_bookings",
        "open_play_visits",
        "social_posts",
      ]) {
        tasks.push(
          (async () => {
            const { count } = await db
              .from(table)
              .select("*", { head: true, count: "exact" });
            e.supabase![table] = count;
          })(),
        );
      }
    }
  }
  await Promise.allSettled(tasks);
  return e;
}
async function check(tool: Tool, actor: string) {
  const e = await inspect(
    tool.prompt + (tool.checks.includes("website") ? " website" : ""),
    true,
  );
  if (tool.checks.includes("repairs")) e.repairs = await repairStatus(actor);
  const missing = tool.checks.filter((name) =>
    name === "website"
      ? !e.github ||
        !e.vercel ||
        !e.supabase ||
        !Object.values(e.supabase).some((n) => n != null)
      : !e[name],
  );
  return { e, missing };
}
async function repairStatus(actor: string) {
  const [worker, repairs] = await Promise.all([
    loadCodeRepairWorkerStatus(),
    loadCodeRepairs(actor),
  ]);
  return {
    worker,
    recent: repairs.slice(0, 4).map((r) => ({
      status: r.status,
      page: r.page_path,
      checks: r.result?.checks,
    })),
  };
}
export async function POST(req: Request) {
  const auth = await verifyAdminAccess();
  if (!auth.ok || auth.identity.readOnly)
    return privateJson({ error: "Staff sign-in required." }, 403);
  const blocked = validateOwnerPost(req);
  if (blocked) return blocked;
  const parsed = input.safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    return privateJson(
      {
        error:
          "Check the request. Omit customer details, passwords and payment data.",
      },
      400,
    );
  const v = parsed.data,
    owner = auth.role === "owner";
  if (
    !owner &&
    (v.action === "library" ||
      v.action === "publish" ||
      (v.action === "ask" &&
        (v.screen || v.tool || (v.mode && v.mode !== "ask"))))
  )
    return privateJson({ error: "Owner required." }, 403);
  if (v.action === "publish") {
    try {
      const current = await loadSiteSettings();
      const { field, replacement } = v.copy;
      if (
        !current.updatedAt ||
        current.updatedAt !== v.revision ||
        current.websiteText[field] !== v.before
      )
        return privateJson(
          {
            error:
              "Website settings changed or are unavailable. Request a fresh preview.",
          },
          409,
        );
      current.websiteText[field] = replacement;
      await saveSiteSettings(current);
      for (const path of [
        "/",
        "/contact",
        "/rentals",
        "/facility-parties",
        "/admin/site-settings",
      ])
        revalidatePath(path);
      const verified = await loadSiteSettings();
      if (verified.updatedAt && verified.websiteText[field] === replacement)
        return privateJson({ verified: true, revision: verified.updatedAt });
    } catch {}
    return privateJson(
      {
        error:
          "Save could not be verified. Check Website Settings before retrying.",
      },
      503,
    );
  }
  if (v.action === "change") {
    if (!owner) return privateJson({ error: "Owner required." }, 403);
    try {
      const db = createServiceRoleClient();
      const { data: item, error } = await db
        .from("rental_inventory_items")
        .update({
          ...v.change,
          source: "admin",
          updated_at: new Date().toISOString(),
        })
        .eq("id", v.id)
        .eq("updated_at", v.revision)
        .eq("is_active", true)
        .neq("source", "admin-deleted")
        .select(columns)
        .maybeSingle();
      if (error || !item)
        return privateJson(
          {
            error:
              "No confirmed update. Check Inventory for changes before retrying.",
          },
          409,
        );
      for (const path of [
        "/admin/inventory",
        "/rentals",
        "/rentals/" + item.category_id,
        "/rentals/" + item.category_id + "/" + item.slug,
      ])
        revalidatePath(path);
      const { data } = await db
        .from("rental_inventory_items")
        .select(columns)
        .eq("id", v.id)
        .single();
      if (
        data &&
        Object.entries(v.change).every(
          ([k, val]) => data[k as keyof typeof data] === val,
        )
      )
        return privateJson({ item: data });
    } catch {}
    return privateJson(
      { error: "Could not verify the save. Check Inventory before retrying." },
      503,
    );
  }
  if ((v.action === "desktop" || v.action === "parties") && !owner)
    return privateJson({ error: "Owner required." }, 403);
  if (v.action === "parties") {
    try {
      const { loadPartyTaskBookings } = await import("@/lib/admin/operations");
      const { facilityAdminDay } =
        await import("@/lib/admin/facility-admin-date");
      const rows = await loadPartyTaskBookings({
        status: "all",
        view: "upcoming",
        today: facilityAdminDay(),
        search: "",
      });
      return privateJson({
        parties: rows
          .filter(
            (r) => !["cancelled", "canceled", "rejected"].includes(r.status),
          )
          .map((r) => ({
            id: r.id,
            label: [
              r.readableDate || r.startTime,
              r.readableTime,
              r.childName || r.customerName,
            ].join(" · "),
          })),
      });
    } catch {
      return privateJson({ error: "Party list unavailable." }, 503);
    }
  }
  const actor = permanentAgentOwnerScope(
    "jax:" + auth.role + ":" + auth.identity.id,
  );
  if (
    v.action === "desktop" ||
    v.action === "memory" ||
    v.action === "library"
  ) {
    let out: unknown = v;
    if (v.action === "library" && v.op === "remember" && v.kind === "tool") {
      try {
        const { missing } = await check(v.tool, auth.identity.id);
        if (missing.length)
          return privateJson(
            { error: "Cannot install. Missing checks: " + missing.join(", ") },
            409,
          );
        out = { op: v.op, kind: v.kind, body: JSON.stringify(v.tool) };
      } catch {
        return privateJson(
          { error: "Cannot install. Checks unavailable." },
          409,
        );
      }
    }
    const connection = getPermanentAgentConnection();
    if (connection)
      try {
        const res = await fetch(
          new URL("/api/internal/jumping-jax/sol", connection.origin),
          {
            method: "POST",
            body: JSON.stringify(out),
            headers: {
              Authorization: "Bearer " + connection.token,
              "Content-Type": "application/json",
              "X-Jumping-Jax-Owner": actor,
            },
            cache: "no-store",
            redirect: "error",
            signal: AbortSignal.timeout(6000),
          },
        );
        if (res.ok) return privateJson(await res.json());
      } catch {}
    return privateJson(
      { error: "Jax is unavailable. Reconnect and try again." },
      503,
    );
  }
  const mode = v.mode ?? "ask";
  const fault = !v.tool && (mode === "ask" || mode === "repair") &&
    navigationFault(v.question, v.history.at(-1)?.q);
  const review = fault && owner
    ? await inspectNavigation(createInvestigationReader({}, req.signal).execute)
    : undefined;
  const repairWork = review ? { repair: review.repair } : undefined;
  const nav = navigation(
    auth.role,
    v.question,
    v.history.map((t) => t.q),
  );
  if (v.screen || v.tool || mode !== "ask") nav.direct = undefined;
  if (fault) {
    nav.direct = review
      ? review.diagnosis + " If this persists, open Review repair below and check the draft before starting a paid coding run. Nothing has been queued."
      : "Switching tabs should keep your work open. Save your work and reopen the app once. If it continues, give the owner this report to open in Sol for review. “Admin tabs or print windows keep going back to Front Desk.”";
  }
  const settings =
    mode === "copy" ? await loadSiteSettings().catch(() => null) : null;
  const evidence: Evidence = nav.direct
    ? {}
    : v.tool
      ? await check(v.tool, auth.identity.id)
          .then(({ e, missing }) => ({ ...e, missing }))
          .catch(() => ({ missing: v.tool?.checks }))
      : await inspect(v.question, owner).catch(() => ({}));
  if (
    owner &&
    (review || mode === "repair" ||
      /repair (status|queue)|pending repairs/i.test(v.question))
  )
    evidence.repairs = await repairStatus(auth.identity.id).catch(
      () => undefined,
    );
  const upstream = getPermanentAgentConnection();
  const fallback = (answer: string) =>
    privateJson({
      answer: nav.direct ?? answer,
      evidence,
      failed: !nav.direct,
      work: repairWork,
    });
  if (!upstream)
    return fallback("Sol is disconnected. Only direct checks are shown.");
  const headers = {
    Authorization: "Bearer " + upstream.token,
    "X-Jumping-Jax-Owner": permanentAgentOwnerScope(auth.identity.id),
    "Content-Type": "application/json",
  };
  if (owner && !nav.direct) {
    try {
      const response = await fetch(
        new URL("/api/internal/jumping-jax/published", upstream.origin),
        {
          headers,
          redirect: "error",
          cache: "no-store",
          signal: AbortSignal.timeout(2500),
        },
      );
      if (response.ok)
        evidence.handbook = relevantHandbook(
          v.question,
          (await response.json()).entries,
        );
    } catch {
      /* Sol still receives available desk checks. */
    }
  }
  const context = {
    ...evidence,
    role: auth.role,
    navigationAnswer: nav.direct,
    websiteCopy: settings
      ? Object.fromEntries(copyFields.map((k) => [k, settings.websiteText[k]]))
      : undefined,
    requestedChecks: v.tool?.checks,
    inventoryGuide: nav.directions,
    tools: directory(auth.role).map((p) => [p.group, p.label, p.href]),
    shortcuts: nav.links.map((p) => p.label),
    desk: [
      "Live calls",
      "Conversations",
      "Follow-ups",
      "Bookings",
      "Customer memory",
      "Performance",
      ...(owner ? ["Knowledge", "Settings"] : []),
    ],
    inventory: evidence.inventory && {
      ...evidence.inventory,
      matches: evidence.inventory.matches.map((i) => ({
        title: i.title,
        slug: i.slug,
        listed: listed(i),
        deleted: i.source === "admin-deleted",
        price: i.starting_price,
      })),
    },
  };
  const payload = {
    mode,
    question: v.question,
    context,
    history: v.history,
    thread: v.thread,
  };
  if (Buffer.byteLength(JSON.stringify(payload)) > 13500)
    context.tools = context.tools.map(([, label]) => [label]);
  while (
    Buffer.byteLength(JSON.stringify(payload)) > 13500 &&
    payload.history.length
  )
    payload.history.shift();
  if (Buffer.byteLength(JSON.stringify(payload)) > 13500) delete context.source;
  if (Buffer.byteLength(JSON.stringify(payload)) > 13500)
    delete context.handbook;
  if (Buffer.byteLength(JSON.stringify(payload)) > 13500)
    return fallback(
      "These results are too large for one answer. Narrow the question or use the direct checks.",
    );
  try {
    const r = await fetch(
      new URL("/api/internal/jumping-jax/sol", upstream.origin),
      {
        method: "POST",
        headers: { ...headers, "X-Jumping-Jax-Owner": actor },
        body: JSON.stringify({ ...payload, screen: v.screen }),
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(27000),
      },
    );
    if (r.status === 429)
      return fallback(
        "Sol is busy. Review the direct checks or try again later.",
      );
    if (r.ok) {
      const { answer, model, saved, draft } = await r.json();
      const validated = owner ? proposal(mode, draft) : null;
      let work: Work | undefined = validated
        ? { [mode]: validated }
        : undefined;
      let warning =
        draft && !validated
          ? "The proposed fields failed validation. Try a more specific request."
          : undefined;
      if (mode === "copy" && validated) {
        const copy = copySchema.parse(validated);
        work = settings?.updatedAt
          ? {
              copy: {
                ...copy,
                before: settings.websiteText[copy.field],
                revision: settings.updatedAt,
              },
            }
          : undefined;
        if (!work)
          warning =
            "Could not verify the current website settings. Open Website Settings to review.";
      }
      if (fault)
        return privateJson({ answer: nav.direct, model: "Navigation check", evidence, saved, work: repairWork });
      if (answer)
        return privateJson({ answer, model, evidence, saved, work, warning });
    }
  } catch {}
  return fallback(
    "Sol could not complete this answer. Only direct checks are shown.",
  );
}
