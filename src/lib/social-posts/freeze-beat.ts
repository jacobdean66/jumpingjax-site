import { freezeCue } from "./directed-scene";
// Original 120 bpm marimba line with a muted bass and a rest on the freeze cue.
export function beat(seconds: number) {
  const rate = 24000;
  const out = Buffer.alloc(seconds * rate * 2);
  let seed = 127;
  for (let i = 0; i < seconds * rate; i++) {
    const t = i / rate,
      b = Math.floor(t * 4),
      s = t - b / 4,
      q = t % 0.5;
    const { frozen } = freezeCue(seconds, t);
    const sine = (hz: number, u: number) => Math.sin(Math.PI * 2 * hz * u);
    const note = [72, 76, 79, 0, 81, 79, 76, 74, 72, 0, 76, 79, 83, 81, 79, 76][
      b % 16
    ];
    const f = 440 * 2 ** ((note - 69) / 12);
    const bass = [130.81, 110, 87.31, 98][Math.floor(t) % 4];
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const pluck = note
      ? 0.34 * (sine(f, s) + 0.25 * sine(f * 2, s)) * Math.exp(-12 * s)
      : 0;
    const kick =
      0.31 * sine(54 + 70 * Math.exp(-32 * q), q) * Math.exp(-16 * q);
    const hat =
      (seed / 2147483648 - 1) * Math.exp(-65 * s) * (b % 4 === 2 ? 0.22 : 0.08);
    const envelope = Math.min(
      1,
      s * 300,
      (0.25 - s) * 130,
      Math.max(0, seconds - t) * 5,
    );
    const mixed = pluck + kick + hat + 0.2 * sine(bass, q) * Math.exp(-5 * q);
    out.writeInt16LE(
      frozen ? 0 : Math.round(Math.tanh(mixed) * envelope * 29500),
      2 * i,
    );
  }
  return out;
}
