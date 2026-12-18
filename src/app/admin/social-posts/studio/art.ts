import type { Shot, Point, Mark } from "./project";
export const W = 720,
  H = 1280;
type Surface = HTMLCanvasElement | OffscreenCanvas;
type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export function surface(w = W, h = H): Surface {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(w, h);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}
export function ctx(c: Surface) {
  return c.getContext("2d")! as Context;
}
export function jpeg(c: Surface, quality = 0.88): Promise<Blob> {
  return "convertToBlob" in c
    ? c.convertToBlob({ type: "image/jpeg", quality })
    : new Promise((resolve, reject) =>
        c.toBlob(
          (b) => (b ? resolve(b) : reject(Error("Image export failed."))),
          "image/jpeg",
          quality,
        ),
      );
}
export function fit(
  c: Context,
  im: CanvasImageSource,
  w: number,
  h: number,
  cover = false,
) {
  const scale = (cover ? Math.max : Math.min)(W / w, H / h);
  const width = w * scale,
    height = h * scale;
  c.drawImage(im, (W - width) / 2, (H - height) / 2, width, height);
  return {
    x: (W - width) / 2 / W,
    y: (H - height) / 2 / H,
    width: width / W,
    height: height / H,
  };
}
export function mark(c: Context, m: Mark, color: string, erase = false) {
  c.save();
  c.globalCompositeOperation = erase ? "destination-out" : "source-over";
  c.lineWidth = m.size;
  c.lineCap = "round";
  c.lineJoin = "round";
  c.strokeStyle = color;
  c.beginPath();
  m.points.forEach(([x, y], i) => {
    if (!i) c.moveTo(x * W - 0.1, y * H);
    c.lineTo(x * W, y * H);
  });
  c.stroke();
  c.restore();
}
// Remove only matching pixels connected to the outside of the photograph.
function cut(c: Context) {
  const im = c.getImageData(0, 0, W, H),
    d = im.data;
  const queue = new Int32Array(W * H),
    seen = new Uint8Array(W * H);
  let end = 0;
  function add(i: number) {
    if (i < 0 || i >= seen.length || seen[i]) return;
    seen[i] = 1;
    const j = i * 4;
    if (d[j + 3] && Math.min(d[j], d[j + 1], d[j + 2]) < 226) return;
    d[j + 3] = 0;
    queue[end++] = i;
  }
  for (let i = 0; i < W; i++) {
    add(i);
    add(W * (H - 1) + i);
  }
  for (let i = 0; i < H; i++) {
    add(i * W);
    add((i + 1) * W - 1);
  }
  for (let i = 0; i < end; i++) {
    const j = queue[i];
    add(j + 1);
    add(j - 1);
    add(j + W);
    add(j - W);
  }
  c.putImageData(im, 0, 0);
}
export const palettes: Record<string, string[]> = {
  Original: ["#0c1f38", "#274b68", "#122644"],
  Backyard: ["#69bdeb", "#fff7d1", "#4b995c"],
  Beach: ["#458fd9", "#4bdbdf", "#ffd891"],
  Galaxy: ["#170d3e", "#5453a7", "#131c42"],
  "Night game": ["#060e1e", "#2e5786", "#0e573b"],
  "Snow day": ["#7da0d3", "#f3f5ff", "#aedeea"],
  Jungle: ["#094949", "#6ace81", "#176249"],
  Sunset: ["#633e83", "#ff9861", "#702647"],
};
export function background(c: Context, style: string) {
  const colors = palettes[style] ?? palettes.Original;
  const g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, colors[0]);
  g.addColorStop(0.64, colors[1]);
  g.addColorStop(1, colors[2]);
  c.fillStyle = g;
  c.fillRect(0, 0, W, H);
  if (style !== "Original") {
    for (let i = 0; i < 52; i++) {
      c.fillStyle = "rgba(255,255,255,.35)";
      c.beginPath();
      c.arc((i * 311) % W, (i * 193) % H, 2 + (i % 4), 0, 7);
      c.fill();
    }
    c.fillStyle = colors[2];
    c.beginPath();
    c.ellipse(350, 1200, 820, 320, 0, 0, 7);
    c.fill();
  }
}
export async function plate(
  file: Blob,
  s: Shot,
  style: string,
  bg?: Blob,
  raw = false,
) {
  const photo = await createImageBitmap(file);
  const src = surface(),
    a = ctx(src),
    bounds = fit(a, photo, photo.width, photo.height);
  photo.close();
  const out = surface(),
    b = ctx(out);
  if (raw) return { out: src, bounds, protect: src };
  if (style !== "Transparent") background(b, style);
  if (bg && style === "Custom photo") {
    const pic = await createImageBitmap(bg);
    fit(b, pic, pic.width, pic.height, true);
    pic.close();
  }
  const obj = surface(),
    c = ctx(obj);
  c.drawImage(src, 0, 0);
  if (style !== "Original") cut(c);
  const area = surface(),
    mask = ctx(area),
    protect = surface(),
    lock = ctx(protect);
  for (const m of s.marks) {
    if (m.op === "Cut out") mark(c, m, "black", true);
    if (m.op === "Paint") mark(mask, m, "white");
    if (m.op === "Lock") mark(lock, m, "white");
    if (m.op === "Restore") {
      mark(mask, m, "white", true);
      mark(lock, m, "white", true);
      const back = surface(),
        u = ctx(back);
      mark(u, m, "white");
      u.globalCompositeOperation = "source-in";
      u.drawImage(src, 0, 0);
      c.drawImage(back, 0, 0);
    }
  }
  if (s.material !== "Original") {
    const im = c.getImageData(0, 0, W, H),
      data = im.data,
      sel = mask.getImageData(0, 0, W, H).data,
      all = !s.marks.some((m) => m.op === "Paint");
    for (let i = 0; i < data.length; i += 4) {
      if (!data[i + 3] || (!all && !sel[i + 3])) continue;
      const l = data[i] * 0.3 + data[i + 1] * 0.6 + data[i + 2] * 0.1;
      const shine = 120 + 110 * Math.sin(l / 18 + (i / 4 / W) * 0.04);
      const edge =
        Math.abs(
          l - (data[i + 4] * 0.3 + data[i + 5] * 0.6 + data[i + 6] * 0.1),
        ) > 25;
      const color =
        s.material === "Chrome"
          ? [shine * 0.85, shine, shine + 24]
          : s.material === "Ice"
            ? [l * 0.6, 90 + l * 0.7, 155 + l * 0.5]
            : s.material === "Neon"
              ? [l * 0.35, l * 1.6, 255 - l * 0.35]
              : s.material === "Sketch"
                ? [1, 1, 1].map(() => (edge ? 18 : 60 + l * 0.85))
                : [0, 1, 2].map((j) =>
                    s.material === "Pastel"
                      ? 90 + data[i + j] * 0.66
                      : edge
                        ? 22
                        : Math.round(data[i + j] / 54) * 54,
                  );
      data.set(color, i);
    }
    c.putImageData(im, 0, 0);
  }
  b.drawImage(obj, 0, 0);
  lock.globalCompositeOperation = "source-in";
  lock.drawImage(src, 0, 0);
  b.drawImage(protect, 0, 0);
  return { out, bounds, protect };
}
export type Plate = Awaited<ReturnType<typeof plate>>;
function circle(c: Context, x: number, y: number, r: number, color: string) {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, 7);
  c.fill();
}
function line(c: Context, pts: Point[], color: string, width: number) {
  c.beginPath();
  for (const [x, y] of pts) c.lineTo(x, y);
  c.lineCap = "round";
  c.lineJoin = "round";
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke();
}
function person(c: Context, s: Shot, t: number) {
  const kind = s.actor;
  if (kind === "Off" || s.cast === "Nobody") return;
  const [x, y] = s.from,
    [ex, ey] = s.to;
  const progress = ["Glide", "Walk"].includes(kind) ? Math.min(1, t * 1.3) : 0;
  const bounce =
    kind === "Bounce" ? -100 * Math.abs(Math.sin(Math.PI * 2 * t)) : 0;
  const sway = Math.sin(t * Math.PI * 4),
    wave = kind === "Wave",
    sit = kind === "Glide",
    clap = kind === "Clap",
    shoot = kind === "Shoot";
  const adult = ["Adults", "Corporate team"].includes(s.cast);
  c.save();
  c.translate(
    (x + (ex - x) * progress) * W,
    (y + (ey - y) * progress) * H + bounce,
  );
  const size = s.scale * (adult ? 1.26 : 1);
  c.scale(size, size);
  const skin = "#d99968",
    shirt = adult ? "#7af2e6" : "#ffb74c";
  for (const j of [-1, 1]) {
    const stride = kind === "Walk" ? Math.sin(progress * 12) * j * 18 : 0;
    const end: Point = sit ? [68, -10 + j * 5] : [j * 16 + stride, 0];
    line(
      c,
      [[j * 8, -61], sit ? [35, -40 + j * 4] : [j * 12 + stride / 2, -32], end],
      "#243d75",
      15,
    );
    line(c, [end, [end[0] + 10, end[1]]], "#f8fafc", 10);
  }
  c.translate(0, sit ? 44 : 0);
  if (kind === "Dance") c.rotate(0.19 * sway);
  line(
    c,
    [
      [0, -63],
      [0, -105],
    ],
    shirt,
    40,
  );
  for (const j of [-1, 1]) {
    const hand: Point = shoot
      ? [18 * j, -163]
      : clap
        ? [j * (5 + 23 * Math.abs(sway)), -108]
        : wave && j === 1
          ? [45 + 14 * sway, -154]
          : [j * 50, -83 + (kind === "Dance" ? sway * j * 28 : 0)];
    line(c, [[j * 16, -105], [j * 36, (hand[1] - 88) / 2], hand], skin, 12);
    circle(c, hand[0], hand[1], 8, skin);
  }
  circle(c, 0, -142, 26, skin);
  c.fillStyle = "#392d3e";
  c.beginPath();
  c.arc(0, -145, 27, Math.PI, Math.PI * 2);
  c.fill();
  for (const x of [-10, 10]) circle(c, x, -139, 2.7, "#182135");
  c.strokeStyle = "#40213a";
  c.lineWidth = 3;
  c.beginPath();
  c.arc(0, -135, 8, 0.35, 2.8);
  c.stroke();
  c.restore();
  if (shoot) {
    const f = Math.min(1, t * 1.35);
    circle(
      c,
      W * (x + (ex - x) * f),
      H * (y + (ey - y) * f) -
        166 * size * (1 - f) -
        120 * Math.sin(Math.PI * f),
      15 * size,
      "#ef7238",
    );
  }
}
function fx(c: Context, s: Shot, t: number) {
  if (s.effect === "None") return;
  c.save();
  c.translate(s.x * W, s.y * H);
  c.scale(s.scale, s.scale);
  const a = 2 * Math.PI * t,
    sw = Math.sin(a),
    kind = s.effect;
  if (kind === "Color bands") {
    for (let i = 0; i < 3; i++) {
      c.fillStyle = ["#ff846e", "#ffdb69", "#6ae8f0"][i];
      c.save();
      c.rotate(0.25 * sw);
      c.globalAlpha = 0.72;
      c.fillRect(-470 + 60 * Math.sin(a + i), -80 + i * 56, 940, 43);
      c.restore();
    }
  } else if (kind === "Waveform") {
    for (let j = -15; j <= 15; j++) {
      const h =
        8 + 65 * Math.abs(Math.sin(j * 0.34 + a) * Math.cos(j * 0.18 - a));
      line(
        c,
        [
          [j * 18, -h],
          [j * 18, h],
        ],
        "#70ffe4",
        8,
      );
    }
  } else if (kind === "Wink") {
    c.scale(1, Math.max(0.06, 1 - Math.pow(Math.max(0, sw), 8)));
    c.fillStyle = "white";
    c.beginPath();
    c.ellipse(0, 0, 43, 27, 0, 0, 7);
    c.fill();
    circle(c, sw * 12, 0, 21, "#152b48");
    circle(c, sw * 12 - 6, -6, 6, "white");
  } else if (kind === "Flutter") {
    line(
      c,
      [
        [0, 0],
        [0, -90],
      ],
      "#f7ea9f",
      6,
    );
    c.fillStyle = "#ff5c68";
    c.beginPath();
    c.moveTo(0, -90);
    c.quadraticCurveTo(45, -108 + sw * 21, 97, -73 + sw * 12);
    c.lineTo(0, -45);
    c.fill();
  } else if (kind === "Swing") {
    c.rotate(sw * 0.55);
    line(
      c,
      [
        [0, 0],
        [0, 97],
      ],
      "#ffd688",
      10,
    );
    line(
      c,
      [
        [-45, 61],
        [-24, 86],
        [0, 97],
        [24, 86],
        [45, 61],
      ],
      "#ffd688",
      9,
    );
    line(
      c,
      [
        [-22, 26],
        [22, 26],
      ],
      "#ffd688",
      8,
    );
  } else if (kind === "Paw prints") {
    for (let j = 0; j < 4; j++) {
      c.globalAlpha = Math.max(0, Math.sin((t - j * 0.17) * Math.PI));
      const x = j * 72 - 100,
        y = (j % 2) * 34;
      circle(c, x, y, 16, "#ffca73");
      for (let i = -1; i <= 1; i++)
        circle(c, x + i * 16, y - 24 + Math.abs(i) * 5, 6, "#ffca73");
    }
  } else if (kind === "Ripple" || kind === "Glow") {
    for (let i = 0; i < 4; i++) {
      const f = (t + i / 4) % 1;
      c.globalAlpha = 1 - f;
      c.strokeStyle = kind === "Glow" ? "#83ffe8" : "#9ce4ff";
      c.lineWidth = 7;
      c.beginPath();
      c.ellipse(0, 0, 180 * f, (kind === "Glow" ? 165 : 52) * f, 0, 0, 7);
      c.stroke();
    }
  } else if (kind === "Lightning") {
    if (Math.sin(7 * a) > 0.1)
      line(
        c,
        [
          [12, -116],
          [-34, -3],
          [17, -3],
          [-13, 108],
        ],
        "#ffec8c",
        13,
      );
  } else {
    const colors = ["#6bf5da", "#ffee98", "#ff888c", "#99cfff"];
    for (let i = 0; i < 26; i++) {
      const angle = i * 2.4 + a * 0.45,
        r = 62 + ((i * 47) % 180),
        x = Math.sin(angle) * r,
        y = Math.cos(angle) * r,
        fall = ((i * 89 + t * 520) % 520) - 260;
      c.globalAlpha = 0.5 + 0.36 * Math.sin(i + a);
      if (kind === "Snow" || kind === "Bubbles")
        circle(
          c,
          x,
          kind === "Snow" ? fall : -fall,
          kind === "Snow" ? 5 : 12,
          "#e8ffff",
        );
      else if (kind === "Confetti") {
        c.fillStyle = colors[i % 4];
        c.fillRect(x, fall, 10, 19);
      } else if (kind === "Sunbeams" || kind === "Comic burst")
        line(
          c,
          [
            [x * 0.6, y * 0.6],
            [x * 1.3, y * 1.3],
          ],
          kind === "Sunbeams" ? "#fffab6" : colors[i % 4],
          kind === "Sunbeams" ? 18 : 7,
        );
      else if (kind === "Mist") {
        c.globalAlpha = 0.09;
        circle(c, x, y * 0.5, 85, "white");
      } else {
        const len = kind === "Orbiting stars" ? 14 : 7 + sw * 5;
        line(
          c,
          [
            [x - len, y],
            [x + len, y],
          ],
          "#fff2ac",
          5,
        );
        line(
          c,
          [
            [x, y - len],
            [x, y + len],
          ],
          "white",
          5,
        );
      }
    }
  }
  c.restore();
}
function title(c: Context, text: string, y: number) {
  c.font = "bold 44px sans-serif";
  c.textAlign = "center";
  const lines: string[] = [];
  for (const word of text.split(/\s+/)) {
    const i = lines.length - 1;
    if (!lines.length || c.measureText(lines[i] + " " + word).width > 578)
      lines.push(word);
    else lines[i] += " " + word;
  }
  const h = lines.length * 54 + 32;
  c.fillStyle = "rgba(7,19,37,.9)";
  c.beginPath();
  c.roundRect(35, y - h / 2, 650, h, 30);
  c.fill();
  c.fillStyle = "white";
  lines.forEach((v, i) => c.fillText(v, 360, y - h / 2 + 57 + i * 54, 580));
}
export function draw(
  c: Context,
  p: Plate,
  s: Shot,
  t: number,
  video?: CanvasImageSource,
  edit = false,
  copy = true,
) {
  c.save();
  c.fillStyle = "#081321";
  c.fillRect(0, 0, W, H);
  c.save();
  if (!edit && !video) {
    const z =
      s.camera === "Push in"
        ? 1 + 0.17 * t
        : s.camera === "Pull back"
          ? 1 + 0.17 * (1 - t)
          : s.camera === "Locked"
            ? 1
            : 1.13;
    const shift =
      s.camera === "Pan left"
        ? 1
        : s.camera === "Pan right"
          ? -1
          : s.camera === "Follow the action"
            ? s.to[0] - s.from[0]
            : 0;
    c.translate(
      W / 2 + shift * (t - 0.5) * 80,
      H / 2 + (s.camera === "Low wide angle" ? 40 * (1 - t) : 0),
    );
    c.scale(z, z);
    c.translate(-W / 2, -H / 2);
  }
  if (video && s.imported) {
    const frame = video as HTMLCanvasElement;
    fit(c, frame, frame.width, frame.height);
  } else c.drawImage(video || p.out, 0, 0, W, H);
  if (!video) {
    person(c, s, t);
    fx(c, s, t);
    c.drawImage(p.protect, 0, 0);
  }
  c.restore();
  if (copy && s.text) title(c, s.text, 193);
  if (edit) {
    for (const m of s.marks) if (m.op === "Lock") mark(c, m, "#42ffbb66");
    c.strokeStyle = "#fff";
    c.lineWidth = 3;
    c.beginPath();
    c.arc(s.x * W, s.y * H, 22, 0, 7);
    c.stroke();
  }
  c.restore();
}
