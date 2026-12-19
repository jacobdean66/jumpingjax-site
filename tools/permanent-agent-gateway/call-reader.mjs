import { createServer } from "node:http";
import { createHmac, timingSafeEqual } from "node:crypto";
import { readFileSync, chmodSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";

const tenantId = "jumping-jax";
const principal = "owner-dashboard-reader";
const hash = (key, value) =>
  createHmac("sha256", key).update(value).digest("hex");
export function readConversation({ id, time, signature }, key, calls, store) {
  if (
    !/^[a-f0-9]{64}$/.test(id) ||
    !Number.isSafeInteger(time) ||
    Math.abs(Date.now() - time) > 30000 ||
    !/^[a-f0-9]{64}$/.test(signature) ||
    !timingSafeEqual(
      Buffer.from(signature),
      Buffer.from(hash(key, "owner-transcript:" + time + ":" + id)),
    )
  )
    return [403, {}];
  // Reuse the connector's opaque ID. Never match by phone or start time.
  for (const { call_id: callId } of calls.iterate(tenantId)) {
    if (hash(key, "session:" + callId) !== id) continue;
    const call = store.read({ tenantId, callId, principal });
    if (!call) break;
    return [
      200,
      {
        expiresAt: call.expiresAt,
        events: call.events.map(({ role, delivery, occurredAt, text }) => ({
          role,
          delivery,
          occurredAt,
          text,
        })),
      },
    ];
  }
  return [404, {}];
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const { PrivateCallTranscriptStore } =
    await import("/opt/receptionist-private/signalwire-media/transcript-store.mjs");
  const key = (name) =>
    Buffer.from(
      readFileSync(
        process.env.CREDENTIALS_DIRECTORY + "/" + name,
        "utf8",
      ).trim(),
      "hex",
    );
  const desk = key("desk-key");
  if (desk.length !== 32) throw Error("Invalid configuration");
  const db = (name) =>
    new DatabaseSync(
      "/var/lib/receptionist-private/telephony/" + name + ".sqlite",
      { readOnly: true },
    );
  const calls = db("signalwire").prepare(
    "SELECT DISTINCT call_id FROM audio_grant WHERE tenant=?",
  );
  const store = new PrivateCallTranscriptStore({
    db: db("call-transcripts"),
    tenantId,
    masterKey: key("transcript-key"),
    readOnly: true,
    authorizeCapture: () => false,
    authorizeRead: (ctx) => ctx.principal === principal,
  });
  const path = process.env.RUNTIME_DIRECTORY + "/reader.sock";
  rmSync(path, { force: true });
  createServer(async (req, res) => {
    const end = (status, body = {}) => {
      res.writeHead(status, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify(body));
    };
    if (req.url !== "/conversation" || req.method !== "POST") return end(404);
    try {
      let body = "";
      for await (const part of req) {
        body += part;
        if (body.length > 512) return end(413);
      }
      end(...readConversation(JSON.parse(body), desk, calls, store));
    } catch {
      end(503);
    }
  }).listen(path, () => chmodSync(path, 0o660));
}
