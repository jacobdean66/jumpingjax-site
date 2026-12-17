import { backSchema, defaultBack } from "./back";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { InvitationSheet } from "../../../components/facility-parties/InvitationSheet";
import { invitationRevision } from "./admin-save";
import { studioSchema,starter } from "./studio";
import { designSchema, defaultDesign, detailsSchema } from "./details";
import { invitationHeadlineSchema } from "./correction";
import { resolveInvitationSnapshot } from "./snapshot";
import { privateJson, validateOwnerPost } from "@/lib/security/request-guard";

test("invitation edits preserve artwork and booking fields, block stale edits and reach all four copies", async () => {
  const source = readFileSync(new URL("../../../app/api/admin/facility/[id]/invitation/route.ts", import.meta.url), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const theme = { id:"sonic", label:"Sonic", description:"Sonic", originalQuery:"Sonic", confirmedAt:new Date().toISOString(),
    imagePath:"/api/facility/invitations/artwork/"+"a".repeat(64), sourceUrl:"https://example.com/sonic", imageUrl:"https://example.com/art" };
  let saved = { confirmedTheme: theme, optionIndex:2, quantity:8 };
  let signedIn = false, writes = 0;
  const db = { from: () => {
    let patch: { invitation: typeof saved } | undefined;
    const query = { select: () => query, eq: () => query,
      update: (value: typeof patch) => { patch = value; return query; },
      maybeSingle: async () => {
        if (patch) {
          assert.deepEqual(Object.keys(patch),["invitation"]);
          saved = patch.invitation;
          writes++;
        }
        return { data: { id:"party", status:"confirmed", invitation:saved } };
      } };
    return query;
  }};
  const imports: Record<string, unknown> = {
    "next/cache":{revalidatePath:()=>{}}, zod:await import("zod"),
    "@/lib/security/request-guard":{privateJson,validateOwnerPost},
    "@/lib/admin/session":{verifyAdminAccess:async()=>({ok:signedIn})},
    "@/lib/admin/booking-edit":{isValidBookingId:()=>true},
    "@/lib/supabase/admin":{createServiceRoleClient:()=>db},
    "@/lib/facility-parties/invitations/back":{backSchema},
    "@/lib/facility-parties/invitations/studio":{studioSchema},
    "@/lib/facility-parties/invitations/details":{detailsSchema,designSchema},
    "@/lib/facility-parties/invitations/correction":{invitationHeadlineSchema},
    "@/lib/facility-parties/invitations/admin-save":{invitationRevision},
  };
  const exports: Record<string, (...args: unknown[])=>Promise<Response>> = {};
  runInNewContext(code,{exports,crypto,require:(key:string)=>imports[key]});
  const body = { backDesign: {...defaultBack, heading:"Friends!"}, design: { ...defaultDesign, zoom: 150, x: 20, color: "#224499" }, revision: invitationRevision(saved), details:{childName:"Alex",customerPhone:"",venueName:"The Hall",dateLabel:"Friday"},customHeadline:"Join {name}!" };
  const send = (payload: unknown) => exports.PATCH(new Request("https://example.com/edit",{method:"PATCH",headers:{"content-type":"application/json",origin:"https://example.com"},body:JSON.stringify(payload)}),{params:Promise.resolve({id:"party"})});
  assert.equal((await send(body)).status,401);
  signedIn=true;
  assert.equal((await send({...body,design:{...body.design,zoom:999}})).status,400);
  assert.equal((await send({...body,details:{waiverUrl:"https://example.com"}})).status,400);
  assert.equal((await send(body)).status,200);
  assert.equal((await send(body)).status,409);
  assert.equal(writes,1);
  assert.equal(saved.quantity,8);
  const snapshot = resolveInvitationSnapshot({partyTheme:"Sonic",stored:saved});
  assert.equal(snapshot.optionIndex,2);
  assert.deepEqual(snapshot.design,body.design);
  assert.deepEqual(snapshot.backDesign,body.backDesign);
  const html = renderToStaticMarkup(createElement(InvitationSheet,{snapshot,childName:"Old",childAge:"7",customerPhone:"555-1234",dateLabel:"Thursday",timeLabel:"2 PM",...snapshot.details}));
  const cards = html.match(/<article[\s\S]*?<\/article>/g) ?? [];
  assert.equal(cards.length,4);
  for (const card of cards) {
    for (const text of ["scale(1.5)","#224499","Join Alex!",theme.imagePath,"The Hall","Friday"]) assert.ok(card.includes(text),text);
  }
  assert.doesNotMatch(html,/555-1234|Thursday/);
  const studio=starter();
  assert.equal((await send({...body,revision:invitationRevision(saved),studio})).status,200);
  const edited=resolveInvitationSnapshot({partyTheme:"Sonic",stored:saved});
  assert.deepEqual(edited.studio,studio);
  const four=renderToStaticMarkup(createElement(InvitationSheet,{snapshot:edited,childName:"Alex",childAge:"7",dateLabel:"Friday",timeLabel:"2 PM",waiverUrl:"https://example.com/test"}));
  assert.equal(four.match(/data-artboard/g)?.length,4);
  assert.equal(four.match(/data-invitation-qr/g)?.length,4);
});
