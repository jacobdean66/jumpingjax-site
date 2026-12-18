// Commands are private, bounded instructions. Only reviewed wording goes to speech.
const replies = {
  clarify: [
    "Could you repeat the part you would like me to help with?",
    "¿Podría repetir en qué le puedo ayudar?",
  ],
  date: [
    "Which date should we check for your event?",
    "¿Para qué fecha es su evento?",
  ],
  service: [
    "Are you asking about a rental, a party at our facility, or open play?",
    "¿Busca un alquiler, una fiesta en nuestro local o juego libre?",
  ],
  verify: [
    "Please confirm the event details before we continue. Please leave out payment information.",
    "Confirme los datos del evento antes de continuar. No incluya información de pago.",
  ],
  callback: [
    "Our team can follow up. Is this a good number to call you back on?",
    "Nuestro equipo puede hacer seguimiento. ¿Podemos devolverle la llamada a este número?",
  ],
};
const modes = ["Full service", "Human routing", "Enquiries only"];
const eastern = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
export function validSettings(s) {
  return (
    !!s &&
    modes.includes(s.mode) &&
    modes.includes(s.afterHours) &&
    typeof s.schedule === "boolean" &&
    Array.isArray(s.days) &&
    s.days.every((d) =>
      ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].includes(d),
    ) &&
    time.test(s.open) &&
    time.test(s.close) &&
    (!s.schedule || (s.open !== s.close && s.days.length > 0)) &&
    typeof s.escalate === "boolean" &&
    typeof s.onRequest === "boolean"
  );
}
export function modeAt(s, now) {
  if (!validSettings(s)) return "Enquiries only";
  if (!s.schedule) return s.mode;
  const parts = Object.fromEntries(
    eastern.formatToParts(now).map((x) => [x.type, x.value]),
  );
  const hm = parts.hour + ":" + parts.minute;
  let day = parts.weekday;
  const overnight = s.open > s.close;
  if (overnight && hm < s.close) {
    const week = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    day = week[(week.indexOf(day) + 6) % 7];
  }
  const within = overnight
    ? hm >= s.open || hm < s.close
    : hm >= s.open && hm < s.close;
  return s.days.includes(day) && within ? s.mode : s.afterHours;
}
export function createRouting({ transfer, information, now = Date.now }) {
  const active = new Map();
  let config,
    until = 0;
  const get = (scope) =>
    scope?.tenantId === "jumping-jax" ? active.get(scope.callId) : null;
  const settings = () => (now() < until ? config : null);
  const handoff = async (scope) => {
    const row = get(scope);
    if (!row || row.status) return { accepted: false };
    row.status = "requesting";
    row.next = null;
    try {
      const result = await transfer(row.scope);
      row.status = result?.accepted === true ? "requested" : "failed";
    } catch {
      row.status = "failed";
    }
    return { accepted: row.status === "requested" };
  };
  return {
    applySettings(s) {
      if (!validSettings(s)) {
        until = 0;
        return false;
      }
      config = structuredClone(s);
      until = now() + 60000;
      return true;
    },
    start(scope) {
      if (scope.tenantId !== "jumping-jax" || !scope.callId || get(scope))
        return;
      const snapshot = settings(),
        at = now();
      const staffed =
        snapshot &&
        modeAt(
          { ...snapshot, mode: "Full service", afterHours: "Enquiries only" },
          at,
        ) === "Full service";
      const row = {
        scope: { tenantId: scope.tenantId, callId: scope.callId },
        mode: modeAt(snapshot, at),
        staffed,
        misses: 0,
        config: snapshot,
      };
      active.set(scope.callId, row);
      if (row.mode === "Human routing") void handoff(scope);
    },
    end(scope) {
      if (get(scope)) active.delete(scope.callId);
    },
    transfer: handoff,
    async callerTransfer(scope) {
      const row = get(scope);
      if (!settings() || !row?.staffed || !row.config?.onRequest)
        return { accepted: false, connected: false };
      return handoff(scope);
    },
    guidance(scope, command) {
      const row = get(scope);
      if (
        !row ||
        row.status ||
        !Object.hasOwn(replies, command) ||
        (row.next && row.next.expires > now())
      )
        return { accepted: false };
      row.next = { command, expires: now() + 30000 };
      return { accepted: true };
    },
    outcome(scope) {
      const row = get(scope);
      if (!row) return null;
      if (row.status)
        return {
          phase: "manager",
          summary:
            row.status === "failed"
              ? "Transfer unavailable. Staff follow-up required."
              : "Transfer requested. Check connection with staff.",
        };
      if (row.follow)
        return {
          phase: "review",
          summary: "Staff follow-up needed. Verify callback permission.",
        };
      return null;
    },
    async respond(input, normal) {
      const row = get(input),
        lang = input.language === "es" ? 1 : 0;
      if (!row)
        return {
          text: [
            "Please contact the front desk for help.",
            "Comuníquese con recepción.",
          ][lang],
          source: "desk-review",
        };
      const s = settings() && row.config;
      const asking =
        /^(?:please |can i |could i |i (?:want|need) to )?(?:speak (?:with|to) |talk to |transfer me to )?(?:a |an |the )?(?:human|real person|manager|employee|staff member|persona|gerente)(?: please)?[.!?]*$/i.test(
          input.text.trim(),
        );
      if (asking && row.staffed && s?.onRequest) void handoff(input);
      if (row.status) {
        if (row.status === "failed") {
          if (row.informed) {
            try {
              const answer = await information(input);
              if (answer?.kind === "public-fact" && answer.text)
                return { text: answer.text, source: "public-fact" };
            } catch {}
          }
          row.informed = true;
          return {
            text: [
              "I couldn’t connect you. I can answer general questions while staff review this call.",
              "No pude comunicarle. Puedo contestar preguntas generales.",
            ][lang],
            source: "desk-review",
          };
        }
        return {
          text: [
            "I’ve requested a transfer to the team.",
            "He solicitado una transferencia al equipo.",
          ][lang],
          source: "desk-transfer",
        };
      }
      const next = row.next;
      row.next = null;
      if (next && now() < next.expires) {
        if (next.command === "callback") row.follow = true;
        return { text: replies[next.command][lang], source: "desk-guidance" };
      }
      if (row.mode !== "Full service" || !s) {
        let answer;
        try {
          answer = await information(input);
        } catch {}
        if (answer?.kind === "public-fact" && answer.text)
          return { text: answer.text, source: "public-fact" };
        row.follow = true;
        return {
          text: [
            "I can answer general questions only. Staff will need to review that request.",
            "Solo puedo responder preguntas generales. El equipo debe revisar esa solicitud.",
          ][lang],
          source: "desk-review",
        };
      }
      const result = await normal();
      row.misses = result?.source === "clarification" ? row.misses + 1 : 0;
      if (row.misses >= 2 && row.staffed && s.escalate && get(input) === row)
        void handoff(input);
      return result;
    },
  };
}
