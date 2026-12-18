import { verifyAdminAccess } from "@/lib/admin/session";
import { privateJson, validateOwnerPost } from "@/lib/security/request-guard";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import { customerRequest, phone, email } from "@/lib/receptionist/desk/model";
import { customerCards } from "@/lib/receptionist/desk/cards";

export async function POST(request: Request) {
  const auth = await verifyAdminAccess();
  if (!auth.ok || auth.identity.readOnly)
    return privateJson({ error: "Staff sign-in required." }, 403);
  const blocked = validateOwnerPost(request);
  if (blocked) return blocked;
  const v = customerRequest.safeParse(await request.json().catch(() => null));
  if (!v.success)
    return privateJson(
      {
        error:
          "Check the name, phone, email and preferred contact. Keep payment data out of notes.",
      },
      400,
    );
  const input = v.data;
  try {
    const db = createServiceRoleClient();
    if (input.type === "search") {
      let query = db
        .from("jjx_customers")
        .select("id,name,phone,email,preference,updated_at");
      const q = input.query,
        p = phone(q),
        e = email(q);
      if (q)
        query = p
          ? query.eq("phone", p)
          : e
            ? query.eq("email", e)
            : query.ilike("name", "%" + q.replace(/[\\%_]/g, "\\$&") + "%");
      const { data } = await query
        .order("updated_at", { ascending: false })
        .limit(50)
        .throwOnError();
      return privateJson({ rows: data });
    }
    const { id, revision, profile } = input;
    if (!input.distinct) {
      const matches = (await customerCards(profile)).filter((m) => m.id !== id);
      if (matches.length)
        return privateJson(
          {
            error:
              "This contact is already on file. Review the matching cards first.",
            matches,
          },
          409,
        );
    }
    const row = {
      ...profile,
      updated_by: auth.identity.name,
      updated_at: new Date().toISOString(),
    };
    const query = id
      ? db
          .from("jjx_customers")
          .update({ ...row, revision: revision! + 1 })
          .eq("id", id)
          .eq("revision", revision!)
      : db.from("jjx_customers").insert(row);
    const { data, error } = await query.select("id").maybeSingle();
    if (error?.code === "23505")
      return privateJson(
        {
          error:
            "That name and contact combination already exists. Open the existing card.",
        },
        409,
      );
    if (error) throw error;
    if (!data)
      return privateJson(
        {
          error:
            "Another staff member changed this card. Refresh before editing.",
        },
        409,
      );
    return privateJson(data);
  } catch {
    return privateJson(
      { error: "Customer records unavailable. Check before resubmitting." },
      503,
    );
  }
}
