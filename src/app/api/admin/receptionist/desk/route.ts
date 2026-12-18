import { verifyAdminAccess } from "@/lib/admin/session";
import { privateJson, validateOwnerPost } from "@/lib/security/request-guard";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import { edit, live, waiting, guidance } from "@/lib/receptionist/desk/model";
import { dashboard, memory } from "@/lib/receptionist/desk/store";

const denied = () => privateJson({ error: "Staff sign-in required." }, 403);
const offline = () =>
  privateJson(
    {
      error:
        "Receptionist records unavailable. Check the connection before retrying.",
    },
    503,
  );
export async function GET(request: Request) {
  const auth = await verifyAdminAccess();
  if (!auth.ok || auth.identity.readOnly) return denied();
  try {
    if (new URL(request.url).searchParams.has("counts")) {
      const { data } = await createServiceRoleClient()
        .from("receptionist_sessions")
        .select("phase,seen,task")
        .order("started", { ascending: false })
        .limit(501)
        .throwOnError();
      const rows = data.slice(
        0,
        500,
      ) as import("@/lib/receptionist/desk/model").Call[];
      return privateJson({
        live: rows.filter((c) => live(c, Date.now())).length,
        open: rows.filter((c) => waiting(c, Date.now())).length,
        limited: data.length > 500,
      });
    }
    return privateJson(await dashboard(auth.role === "owner"));
  } catch {
    return offline();
  }
}
export async function POST(request: Request) {
  const auth = await verifyAdminAccess();
  if (!auth.ok || auth.identity.readOnly) return denied();
  const blocked = validateOwnerPost(request);
  if (blocked) return blocked;
  const parsed = edit.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return privateJson(
      {
        error:
          "Check contact details and field lengths. Never include card data.",
      },
      400,
    );
  const v = parsed.data,
    actor = auth.identity.name;
  try {
    const db = createServiceRoleClient();
    if (v.type === "memory")
      return privateJson(await memory(v.phone || null, v.email || null));
    if (v.type === "add") {
      const { name, phone, email, summary, address } = v;
      const { data } = await db
        .from("receptionist_sessions")
        .insert({
          id: crypto.randomUUID(),
          seq: 0,
          started: new Date().toISOString(),
          channel: "desk",
          phase: "callback",
          name,
          phone,
          email,
          summary,
          address,
        })
        .select("id")
        .single()
        .throwOnError();
      return privateJson(data);
    }
    if (v.type === "action") {
      const control = ["transfer", "guidance"].includes(v.action);
      if (control || v.action === "teach") {
        if (auth.role !== "owner") return denied();
      }
      if (["teach", "guidance"].includes(v.action) && !v.detail)
        return privateJson({ error: "Add instructions first." }, 400);
      if (control) {
        if (v.action === "guidance" && !Object.hasOwn(guidance, v.detail))
          return privateJson({ error: "Choose a supported instruction." }, 400);
        const { data } = await db
          .from("receptionist_sessions")
          .select("*")
          .eq("id", v.id)
          .single()
          .throwOnError();
        const { data: s } = await db
          .from("receptionist_preferences")
          .select("*")
          .single()
          .throwOnError();
        if (
          !live(data, Date.now()) ||
          !s.capabilities.includes(v.action) ||
          !(Date.now() - Date.parse(s.heartbeat) < 60000)
        )
          return privateJson({ error: "Live control unavailable." }, 409);
      }
      await db
        .from("receptionist_actions")
        .insert({
          session_id: v.id,
          actor,
          action: v.action,
          detail: v.detail,
          result: control ? null : "recorded",
        })
        .throwOnError();
      return privateJson({ ok: true });
    }
    if (v.type === "settings" && auth.role !== "owner") return denied();
    const revision = v.revision + 1;
    const query =
      v.type === "task"
        ? db
            .from("receptionist_sessions")
            .update({ task: { ...v.task, actor }, revision })
            .eq("id", v.id)
        : db
            .from("receptionist_preferences")
            .update({ settings: v.settings, revision, actor })
            .eq("id", true);
    const { data } = await query
      .eq("revision", v.revision)
      .select("revision")
      .maybeSingle()
      .throwOnError();
    return data
      ? privateJson(data)
      : privateJson(
          { error: "Another update arrived. Reopen this record to review it." },
          409,
        );
  } catch {
    return offline();
  }
}
