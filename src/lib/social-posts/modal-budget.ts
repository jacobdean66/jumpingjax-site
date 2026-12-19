type Controls = {
  cycle_start: string | null;
  expires: string | null;
  heartbeat: string | null;
  enabled: boolean;
  allowance_cents: number;
  cap_cents: number;
  baseline_cents: number;
  engines: string[];
};

// Display the same conservative holds as modal_video_submit. Admission still
// requires its database lock and the broker's separate live billing check.
export function videoBudget(c: Controls, holds: number[], now = Date.now()) {
  const available = Math.max(
    0,
    Math.min(c.cap_cents, c.allowance_cents - 300) -
      c.baseline_cents -
      holds.reduce((n, cost) => n + cost, 0),
  );
  const live =
    c.enabled &&
    Date.parse(c.heartbeat || "") > now - 90000 &&
    Date.parse(c.cycle_start || "") <= now &&
    Date.parse(c.expires || "") > now + 3600000;
  const engines = live
    ? c.engines.filter(
        (e) =>
          (e === "wan" && available >= 280) ||
          (e === "ltx" && available >= 230),
      )
    : [];
  return {
    available,
    engines,
    limit: Math.min(c.cap_cents, c.allowance_cents),
  };
}
