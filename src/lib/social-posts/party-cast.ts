// The stage uses the original photograph's 600 x 450 coordinate system.
// Only numeric positions and our palette reach the SVG. Never interpolate user text.
const numbers = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
];
const colors = [
  "#ff596a",
  "#36cfff",
  "#ffc328",
  "#b582ff",
  "#ff7838",
  "#40dbac",
  "#ff67b2",
  "#659dff",
  "#fee253",
];
const skins = [
  "#b9673c",
  "#ffcb92",
  "#8f472c",
  "#ffd5a5",
  "#da8851",
  "#ffbb91",
  "#a45431",
  "#ffce99",
];
const hair = [
  "#25192c",
  "#693b25",
  "#302033",
  "#cd7728",
  "#392033",
  "#783327",
  "#291931",
  "#423047",
];
export const studio = "party-cast-v1";

export function castPlan(notes: string) {
  const matches = [
    ...notes
      .toLowerCase()
      .matchAll(
        /\b(\d+|one|two|three|four|five|six|seven|eight|nine)\b(?:\s+\w+){0,3}?\s+(kids?|children|child|mid-hop|hop\w*|jump\w*|clap\w*|cheer\w*)\b/g,
      ),
  ];
  const countFor = (pattern: RegExp) => {
    const n = matches.find((m) => pattern.test(m[2]))?.[1];
    return n ? Number(n) || numbers.indexOf(n) : 0;
  };
  const hops = countFor(/hop|jump/),
    claps = countFor(/clap/),
    cheers = countFor(/cheer/);
  const count = Math.max(
    1,
    Math.min(9, countFor(/kids?|child/) || hops + claps + cheers || 4),
  );
  const actions = Array.from({ length: count }, (_, i) => {
    if (hops || claps || cheers)
      return i < hops ? "hop" : i < hops + claps ? "clap" : "cheer";
    if (
      /shoot|basketball|jump shot/i.test(notes) &&
      !/mime|pretend/i.test(notes)
    )
      return i === 0 ? "shoot" : "cheer";
    if (/running|sprint|jog/i.test(notes)) return "run";
    if (/wave/i.test(notes)) return "wave";
    if (/dance|shuffle/i.test(notes)) return "dance";
    if (/hop|jump|launch|shot/i.test(notes)) return "hop";
    if (/clap/i.test(notes)) return "clap";
    if (/cheer|arms raised|pose/i.test(notes)) return "cheer";
    return ["hop", "clap", "cheer"][i % 3];
  });
  return actions;
}

type Move = "jump" | "wave" | "dance" | "clap" | "shoot" | "run";
const ink = "#211937";
const tau = Math.PI * 2;
const pair = [-1, 1];
const clamp = (t: number) => Math.max(0, Math.min(1, t));
function smooth(t: number) {
  const k = clamp(t);
  return k * k * (3 - 2 * k);
}
const round = (t: number) => Math.round(t * 100) / 100;
function fill(d: string, c: string, stroke = true) {
  return `<path d="${d}" fill="${c}"${stroke ? "" : ' stroke="none"'}/>`;
}
function spot(
  x: number,
  y: number,
  rx: number,
  ry: number,
  c: string,
  line = false,
) {
  return `<ellipse cx="${round(x)}" cy="${round(y)}" rx="${rx}" ry="${ry}" fill="${c}"${line ? "" : ' stroke="none"'}/>`;
}
function stripe(d: string, c: string, w: number) {
  return `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}"/>`;
}
const shadow = (d: string) =>
  `<g opacity=".18">${fill(d, "#431643", false)}</g>`;
function face(
  index: number,
  time: number,
  look: number,
  squint: boolean,
  anticipation: number,
) {
  const skin = skins[index % skins.length],
    locks = hair[index % hair.length];
  const style = index % 4;
  const blink = (time + 1.16 + index * 0.47) % 2.68 < 0.105 || squint;
  const smile = Math.sin(time * 5 + index);
  const eyes = pair
    .map((s) => {
      const x = s * 8;
      const pupil = x + look;
      return (
        spot(x + s * 4, 5, 4.6, 2.4, "#f56c60") +
        stripe(`M${x - 4} -8 Q${x} ${-11 + s} ${x + 4} -8`, locks, 1.9) +
        (blink
          ? stripe(`M${x - 4} 1 Q${x} -4 ${x + 4} 1`, ink, 2.1)
          : spot(x, -1, 5, 6, "#fff9ee") +
            spot(pupil, -1, 3.8, 5.5, ink) +
            spot(pupil, 1, 2.6, 2.3, "#905144") +
            spot(pupil, -1, 2.5, 3.6, ink) +
            spot(pupil - 1.1, -3, 1.45, 1.45, "#fff") +
            spot(pupil + 1, 1, 0.65, 0.65, "#fff") +
            stripe(`M${x - 5} -3 Q${x} -10 ${x + 5} -3`, ink, 1.5))
      );
    })
    .join("");
  const curls = (x: number, y: number) =>
    Array.from({ length: 8 }, (_, n) =>
      spot(
        x + 6 * Math.cos((n * tau) / 8),
        y + 6 * Math.sin((n * tau) / 8),
        5,
        5,
        locks,
        true,
      ),
    ).join("") + spot(x, y, 9, 9, locks);
  const back =
    style === 0
      ? curls(-19, -18 + anticipation) + curls(19, -18 + anticipation)
      : style === 2
        ? fill(
            "M-20 -6Q-25 16 -29 18Q-19 25 -15 21Q0 29 20 21L29 17Q21 15 20 -6Z",
            locks,
          )
        : style === 3
          ? spot(8, -21 + anticipation, 12, 10, locks, true)
          : "";
  const bangs = [
    "M-19 2Q-22 -8 -20 -15C-15 -28 16 -30 20 -14Q23 -5 19 2Q17 -9 14 -11Q5 -8 -2 -13Q-12 -9 -15 -12Z",
    "M-19 2Q-26 -14 -18 -19L-22 -24L-7 -22L-7 -29L6 -23Q18 -27 22 -21L17 -18Q24 -14 19 2L15 -11L8 -10L10 -15Q3 -9 -8 -10L-6 -14L-15 -10Z",
    "M-19 3C-32 -35 29 -35 20 2Q14 -4 12 -14Q-2 -7 -12 -10L-8 -14L-16 -10Z",
    "M-19 2C-29 -32 26 -31 19 1L14 -11Q-2 -12 -11 -17L-8 -12L-14 -14Z",
  ][style];
  return (
    back +
    spot(-19, 2, 5, 5.5, skin, true) +
    spot(19, 2, 5, 5.5, skin, true) +
    fill("M-19 -3C-19 -29 19 -29 19 -3L19 5C19 23 -19 23 -19 5Z", skin) +
    shadow("M-18 -5Q-16 13 1 15Q13 15 18 7Q15 20 -3 17Q-21 15 -18 -5") +
    fill(bangs, locks) +
    stripe("M-13 -17Q-7 -21 0 -20", "#ffffff33", 2.5) +
    (style === 0 || style === 3
      ? stripe("M-19 -13Q-2 -28 19 -13", colors[index], 2.7)
      : "") +
    eyes +
    stripe("M-1 3Q0 4 2 3", "#a84e41", 1.3) +
    `<g transform="translate(0 7) scale(1 ${round(0.87 + smile * 0.14)})">` +
    fill("M-7 -1Q0 1 7 -1C5 8 -4 9 -7 -1Z", ink) +
    fill("M-4 4Q0 1 4 4Q0 8 -4 4", "#ff7182", false) +
    fill("M-6 -1Q0 .5 6 -1L4 1Q0 2 -4 1Z", "white", false) +
    "</g>"
  );
}

function person(
  i: number,
  x: number,
  y: number,
  scale: number,
  action: string,
  time: number,
) {
  const adult = action === "watch";
  const skin = skins[i % skins.length],
    shirt = adult ? "#7f54cb" : colors[i];
  const shoot = action === "shoot",
    run = action === "run",
    dance = action === "dance";
  const t = time + i * 0.13;
  const beat = Math.sin(t * tau * (run ? 1.82 : 1.55));
  const shot = t % 2.5;
  const release = smooth((shot - 0.37) / 0.27) - smooth((shot - 1.24) / 0.54);
  const cycle = (t + 0.42) % 1.27;
  const jumping = action === "hop" || action === "jump";
  const progress = clamp((cycle - 0.24) / 0.58);
  const air = jumping ? 4 * progress * (1 - progress) : 0;
  const crouch = jumping
    ? Math.max(
        0,
        1 - Math.abs(cycle - 0.12) / 0.12,
        1 - Math.abs(cycle - 0.91) / 0.16,
      )
    : shoot
      ? Math.sin(Math.PI * clamp(shot / 0.54))
      : 0;
  const bob = adult
    ? 0
    : 8 * crouch + (dance ? 4 : run ? 1 : 1.5) * (1 - beat * beat);
  const lift = round(air * 26 + (run ? 4 * (1 - beat * beat) : 0));
  const sway = round((dance ? 8 : adult ? 1 : 1.5) * beat);
  const lean = round(
    adult ? -5 : run ? 8 : dance ? beat * 11 : shoot ? -5 * release : beat * 2,
  );
  function leg(s: number) {
    const footX = round(
      s * (9 + air * 5 + (dance ? 3 : 0)) + (run ? 18 * s * beat : 0),
    );
    const footY = round(
      -7 -
        air * (s === 1 ? 10 : 4) -
        (run
          ? 12 * Math.max(0, -s * beat)
          : dance
            ? 6 * Math.max(0, s * beat)
            : 0),
    );
    const kneeX = round(
      (footX + sway) / 2 + s * (6 + 5 * crouch) + (run ? 7 : 0),
    );
    const d = `M${s * 6 + sway} ${round(-36 + bob)}L${kneeX} ${round(-20 + bob * 0.6 - air * 3)}L${footX} ${footY}`;
    return (
      stripe(d, ink, 12) +
      stripe(d, "#33426a", 8) +
      `<g transform="translate(${footX} ${footY}) scale(${run ? 1 : s} 1)">` +
      fill("M-4 -5H4V0L10 2Q13 7 9 7H-5Z", "#fcf6ef") +
      stripe("M-3 1H3L7 3", shirt, 2.4) +
      stripe("M-3 4H9", ink, 1.3) +
      "</g>"
    );
  }
  function arm(s: number) {
    const clapping = action === "clap";
    const waving = action === "wave" && s === 1;
    const rise = jumping
      ? air
      : waving
        ? 0.99 - 0.05 * beat
        : action === "cheer"
          ? 0.92 + 0.08 * beat
          : dance
            ? 0.55 + 0.4 * s * beat
            : 0;
    const reach = clapping
      ? 4 + 14 * beat * beat
      : shoot
        ? 26 + 6 * s
        : run
          ? 15 - 12 * s * beat
          : waving
            ? 37 + 6 * beat
            : 20 + 12 * rise;
    const hx = round(shoot ? reach : s * reach);
    const hy = round(
      clapping
        ? -51 + 2 * beat
        : shoot
          ? -49 - 26 * release + 4 * s
          : run
            ? -49 + 10 * s * beat
            : -34 - 42 * rise,
    );
    const ex = round(
      waving
        ? 31
        : shoot
          ? (s === 1 ? 28 : 0) + release * 5
          : s * (20 + rise * 10),
    );
    const ey = round(
      shoot ? -37 - 18 * release : -41 - 15 * rise + (clapping ? 4 : 0),
    );
    const path = `M${s * 11} -58L${ex} ${ey}L${hx} ${hy}`;
    return (
      stripe(path, ink, 10) +
      stripe(path, skin, 6.6) +
      `<g transform="translate(${hx} ${hy}) scale(${s} 1)">` +
      fill(
        waving
          ? "M-4 2L-8 -3Q-7 -5 -4 -3L-5 -9Q-4 -11 -3 -9L-1 -5V-12Q0 -13 1 -12V-5L3 -9Q5 -10 5 -8L4 -1Q3 6 -4 2Z"
          : "M-4 2Q-8 -2 -6 -3L-4 -2Q-5 -9 -1 -7Q4 -8 4 -3Q6 4 1 5Q-2 5 -4 2Z",
        skin,
      ) +
      (waving ? "" : stripe("M0 -6V-4", "#8e4438", 0.8)) +
      "</g>"
    );
  }
  const arms = arm(-1) + arm(1);
  const ballPhase = clamp((shot - 0.64) / 1.07);
  const ball = shoot
    ? `<g transform="translate(${round(26 + 14 * Math.sin(Math.PI * ballPhase))} ${round(-56 - 26 * release - 71 * 4 * ballPhase * (1 - ballPhase))}) rotate(${round(720 * ballPhase)})">` +
      spot(0, 0, 10, 10, "#ff7c23", true) +
      stripe("M0 -10V10M-10 0H10M-7 -7Q0 0 -7 7M7 -7Q0 0 7 7", ink, 1.2) +
      "</g>"
    : "";
  const front = action === "clap" || shoot || run;
  return (
    `<g transform="translate(${x} ${y}) scale(${scale})" stroke="${ink}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
    <g opacity=".24">${spot(0, 0, round(22 - lift * 0.23), 2.4, ink)}</g>
    <g transform="translate(0 ${-lift})">${leg(-1)}${leg(1)}
    <g transform="translate(${sway} ${round(bob)}) rotate(${lean} 0 -36)">` +
    (front ? "" : arms) +
    fill("M-5 -68H5V-58H-5Z", skin) +
    fill(
      "M-6 -62L-14 -61L-20 -52L-13 -47L-12 -36Q-5 -32 15 -35L13 -48L20 -52L15 -60L6 -62Q0 -55 -6 -62Z",
      shirt,
    ) +
    shadow("M-14 -59L-8 -43Q-3 -38 14 -40V-35Q0 -33 -12 -36L-13 -47L-18 -51Z") +
    stripe("M-10 -39Q0 -37 12 -39", "#fff6d8", 1.5) +
    fill(
      "M-1 -56L-6 -47H-1L-2 -42L7 -52H2L4 -56Z",
      adult ? "#fff" : "#fff7dd",
      false,
    ) +
    `<g transform="translate(0 ${round(-80 + 1.6 * beat)}) rotate(${round(-lean * 0.48 + beat * 3)})">` +
    face(
      i,
      time,
      shoot ? 1.6 : adult ? -1.5 : dance ? beat : 0,
      crouch > 0.85,
      round(-air * 3),
    ) +
    "</g>" +
    (front ? arms : "") +
    ball +
    "</g></g></g>"
  );
}
export function kidSprite(index: number, action: Move, t: number) {
  const i = Number.isFinite(index)
    ? Math.abs(Math.trunc(index)) % colors.length
    : 0;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="540" viewBox="-60 -177 120 180">${person(i, 0, 0, 1, action, Number.isFinite(t) ? Math.max(0, t) : 0)}</svg>`;
}
export function partyCast(notes: string, time = 0, width = 600) {
  const actions = castPlan(notes);
  const scale = Math.min(0.94, 6.4 / actions.length);
  const people = actions.map((action, i) => {
    const x =
      actions.length === 1 ? 345 : 154 + (i * 349) / (actions.length - 1);
    const y = 235 + (x - 150) * 0.13 + (i % 2 ? 0 : 13);
    // Hold each child's last posture for the freeze cue. Never switch poses mid-flight.
    const tick = /freeze/i.test(notes) ? Math.min(7.5, time) : time;
    return {
      y,
      svg: person(i, x, y, scale * (0.78 + (x - 150) * 0.0006), action, tick),
    };
  });
  people.push({ y: 300, svg: person(7, 562, 300, 1.22, "watch", time) });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 450" width="${width}" height="${width * 0.75}">${people
    .sort((a, b) => a.y - b.y)
    .map((p) => p.svg)
    .join("")}</svg>`;
}
