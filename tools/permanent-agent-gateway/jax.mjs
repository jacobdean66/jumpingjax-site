import { DatabaseSync } from "node:sqlite";
import { createServer } from "node:http";
import { randomInt } from "node:crypto";
import { chmodSync, rmSync } from "node:fs";
import { consult } from "./phone-reasoning.mjs";

export function jax({
  file = ":memory:",
  key,
  now = Date.now,
  reason = consult,
} = {}) {
  const db = new DatabaseSync(file);
  db.exec(
    "PRAGMA secure_delete=ON; CREATE TABLE IF NOT EXISTS chats(id INTEGER PRIMARY KEY, actor TEXT, thread TEXT, q TEXT, answer TEXT, at INTEGER); CREATE INDEX IF NOT EXISTS by_actor ON chats(actor,id)",
  );
  const calls = new Map(),
    codes = new Map();
  function clean() {
    for (const [id, c] of calls)
      if (c.until <= now() || (c.actor && now() - c.last > 30000)) {
        calls.delete(id);
        codes.delete(c.code);
      }
  }
  function history(actor, thread) {
    return db
      .prepare(
        "SELECT q,answer,at FROM chats WHERE actor=? AND thread=? ORDER BY id DESC LIMIT 50",
      )
      .all(actor, thread)
      .reverse();
  }
  function record(actor, thread, q, a) {
    db.prepare(
      "INSERT INTO chats(actor,thread,q,answer,at) VALUES (?,?,?,?,?)",
    ).run(actor, thread, q, a, now());
    db.prepare(
      "DELETE FROM chats WHERE actor=? AND id NOT IN (SELECT id FROM chats WHERE actor=? ORDER BY id DESC LIMIT 500)",
    ).run(actor, actor);
  }
  function web(actor, v) {
    clean();
    if (v.op === "threads")
      return {
        threads: db
          .prepare(
            "SELECT thread,q,MAX(id) AS seq FROM chats WHERE actor=? GROUP BY thread ORDER BY seq DESC LIMIT 50",
          )
          .all(actor),
      };
    if (v.op === "history") return { turns: history(actor, v.thread) };
    if (v.op === "forget") {
      db.prepare("DELETE FROM chats WHERE actor=? AND thread=?").run(
        actor,
        v.thread,
      );
      return { removed: true };
    }
    if (v.op === "pair") {
      const c = calls.get(codes.get(v.code));
      if (
        !c ||
        c.actor ||
        !v.device ||
        [...calls.values()].some(
          (entry) => entry.actor === actor && entry.device === v.device,
        )
      )
        return { paired: false };
      codes.delete(c.code);
      c.actor = actor;
      c.device = v.device;
      c.until = now() + 15 * 60_000;
      c.last = now();
      return { paired: true };
    }
    const c = [...calls.values()].find(
      (c) => c.actor === actor && c.device === v.device,
    );
    if (!c) return { paired: false };
    if (v.op === "disconnect") {
      calls.delete(c.id);
      return { paired: false };
    }
    if (v.op === "poll") {
      c.last = now();
      const command = c.pending;
      c.pending = null;
      return {
        paired: true,
        command: command && command.until > now() ? command.name : null,
      };
    }
    return {};
  }
  async function phone({ op, id, context }) {
    clean();
    if (op === "reason") return reason(key, context);
    if (typeof id !== "string" || !/^[-a-f0-9]{36}$/.test(id)) return null;
    let c = calls.get(id);
    if (op === "end") {
      if (c) {
        codes.delete(c.code);
        calls.delete(id);
      }
      return true;
    }
    if (op === "pair") {
      if (c?.actor) return { connected: true };
      if (!c) {
        let code;
        do {
          code = String(randomInt(100000, 1000000));
        } while (codes.has(code));
        c = { id, code, until: now() + 120000 };
        codes.set(code, id);
        calls.set(id, c);
      }
      return { code: c.code };
    }
    if (!c?.actor || now() - c.last > 12000) return { connected: false };
    if (
      [
        "invitations",
        "inventory",
        "booking",
        "repairs",
        "website",
        "print",
      ].includes(op)
    ) {
      c.pending = { name: op, until: now() + 12000 };
      return { connected: true, requested: true };
    }
    return { connected: true };
  }
  return { web, phone, history, record, close: () => db.close() };
}
export function localPhone(j, path) {
  rmSync(path, { force: true });
  const server = createServer(async (req, res) => {
    try {
      if (req.method !== "POST" || req.url !== "/phone") throw Error();
      let data = "";
      for await (const chunk of req) {
        data += chunk;
        if (data.length > 6000) throw Error();
      }
      res.end(JSON.stringify(await j.phone(JSON.parse(data))));
    } catch {
      res.end("null");
    }
  });
  server.listen(path, () => chmodSync(path, 0o660));
  return server;
}
