import { notFound } from "next/navigation";
import { z } from "zod";
import { verifyAdminAccess } from "@/lib/admin/session";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import { memory } from "@/lib/receptionist/desk/store";
import type { Profile } from "@/lib/receptionist/desk/model";
import { ProfileEditor } from "../Customers";
import { History } from "../../receptionist/Desk";
export const dynamic = "force-dynamic";
export default async function Customer({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const auth = await verifyAdminAccess();
  if (!auth.ok || auth.identity.readOnly) return null;
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const { data, error } = await createServiceRoleClient()
    .from("jjx_customers")
    .select(
      "id,name,phone,email,address,preference,notes,updated_at,updated_by,revision",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) return <p className="warn">Customer record unavailable.</p>;
  if (!data) notFound();
  const c: Profile = data;
  const history = await memory(c.phone, c.email).catch(() => null);
  const label = history?.cards.find((m) => m.id === id)?.paymentLabel;
  return (
    <div className="columns">
      <section className="panel">
        <div className="line">
          <h2>{c.name}</h2>
          <ProfileEditor key={c.revision} card={c} />
        </div>
        <p>Preferred contact · {c.preference}</p>
        {c.phone && <a href={"tel:+1" + c.phone}>{c.phone}</a>}
        {c.email && <a href={"mailto:" + c.email}>{c.email}</a>}
        <h3>Customer address</h3>
        <p>{c.address || "No address saved"}</p>
        <h3>Staff notes</h3>
        <p className="whitespace-pre-wrap">{c.notes || "No notes yet"}</p>
        {label && <p>{label}</p>}
        <small>
          Updated by {c.updated_by} ·{" "}
          {new Date(c.updated_at).toLocaleDateString("en-US", {
            timeZone: "America/New_York",
          })}
        </small>
      </section>
      <section className="panel">
        <h2>Possible matches</h2>
        <p>
          Matched by phone or email. Verify each booking and address before use.
        </p>
        {history ? (
          <History
            memory={{
              ...history,
              cards: history.cards.filter((m) => m.id !== id),
            }}
          />
        ) : (
          <p>History unavailable.</p>
        )}
      </section>
    </div>
  );
}
