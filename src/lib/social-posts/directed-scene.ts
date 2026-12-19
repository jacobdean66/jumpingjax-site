export const actions = [
  "jump",
  "wave",
  "dance",
  "clap",
  "shoot",
  "run",
  "art",
] as const;
export type Actor = {
  action: (typeof actions)[number];
  look: number;
  x: number;
  y: number;
  size: number;
  travel: number;
  delay: number;
};
export function validActor(a: Actor) {
  return (
    a &&
    actions.includes(a.action) &&
    [a.x, a.y, a.size, a.travel, a.delay, a.look].every(Number.isFinite) &&
    a.x >= 0 &&
    a.x <= 1 &&
    a.y >= 0 &&
    a.y <= 1 &&
    Math.abs(a.travel) <= 0.8 &&
    a.size >= 0.1 &&
    a.size <= 0.72 &&
    a.delay >= 0 &&
    a.delay <= 5 &&
    Number.isInteger(a.look) &&
    a.look >= 0 &&
    a.look < 9
  );
}
export function pose(a: Actor, t: number, seconds: number) {
  const elapsed = Math.max(0, t - a.delay);
  const f = Math.min(1, elapsed / Math.max(1, seconds - a.delay - 1));
  const h = Math.round(1280 * a.size);
  const w = Math.round((h * 2) / 3);
  const left = Math.round(
    Math.min(
      720 - w,
      Math.max(0, (a.x + a.travel * f * f * (3 - 2 * f)) * 720 - w / 2),
    ),
  );
  const top = Math.round(Math.min(1280 - h, Math.max(0, a.y * 1280 - h)));
  return { w, h, left, top, elapsed };
}

export function retimeMotion(prompt: string, seconds: number) {
  if (![6, 8, 10].includes(seconds)) return prompt;
  return prompt
    .replace(/10-second/g, seconds + "-second")
    .replace(/over 10 seconds/g, "over " + seconds + " seconds")
    .replace(
      /(\d+)–(\d+)s\./g,
      (_, a, b) =>
        Math.round((+a * seconds) / 10) +
        "–" +
        Math.round((+b * seconds) / 10) +
        "s.",
    );
}

export function freezeCue(seconds: number, t: number) {
  const stop = seconds - 2.5;
  const frozen = t >= stop && t < stop + 1;
  return {
    frozen,
    time: t - Math.min(1, Math.max(0, t - stop)),
    label: frozen
      ? "FREEZE!"
      : t >= stop + 1
        ? "Your turn!"
        : t < 2
          ? "Can you freeze?"
          : t >= stop - 1
            ? "Get ready…"
            : "Dance along!",
  };
}
