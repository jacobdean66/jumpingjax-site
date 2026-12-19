import sharp from "sharp";
import { execFile } from "node:child_process";
import { brotliDecompress } from "node:zlib";
import { promisify } from "node:util";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

// A short original instrumental loop, generated locally. No photos leave the service.
function music(seconds: number) {
  const rate = 22050;
  const pcm = Buffer.alloc(seconds * rate * 2);
  const melody = [
    60, 64, 67, 72, 69, 67, 64, 67, 65, 69, 72, 76, 74, 72, 69, 65, 67, 71, 74,
    79, 76, 74, 71, 67, 64, 67, 72, 74, 72, 67, 64, 60,
  ];
  for (let i = 0; i < pcm.length / 2; i++) {
    const t = i / rate,
      beat = Math.floor(t * 3);
    const note = (n: number, time: number) =>
      Math.sin(Math.PI * 2 * 440 * 2 ** ((n - 69) / 12) * time) *
      Math.min(1, time * 80) *
      Math.exp(-5 * time);
    const sound =
      note(melody[beat % melody.length], t - beat / 3) +
      0.55 *
        note(
          [48, 53, 55, 48][Math.floor(beat / 8) % 4],
          t - (Math.floor(beat / 2) * 2) / 3,
        );
    pcm.writeInt16LE(
      Math.round(5300 * sound * Math.min(1, (seconds - t) / 2)),
      2 * i,
    );
  }
  return pcm;
}

export async function makeMovie(
  name: string,
  photos: string[],
  download: (key: string) => Promise<Buffer>,
) {
  if (!photos.length) return null;
  const cwd = await mkdtemp(join(tmpdir(), "memories-"));
  try {
    const ranked: { file: string; score: number; idx: number }[] = [];
    const seen: Buffer[] = [];
    for (const [idx, key] of photos.entries()) {
      const img = sharp(await download(key));
      const small = await img
        .clone()
        .resize(16, 16, { fit: "fill" })
        .greyscale()
        .raw()
        .toBuffer();
      if (
        seen.some(
          (a) =>
            a.reduce((sum, v, i) => sum + Math.abs(v - small[i]), 0) <
            5 * small.length,
        )
      )
        continue;
      seen.push(small);
      const lum = await img
        .clone()
        .resize(240, 180, { fit: "cover" })
        .greyscale()
        .raw()
        .toBuffer();
      let score = 0;
      for (let i = 1; i < lum.length; i++)
        score += Math.abs(lum[i] - lum[i - 1]);
      const file = join(cwd, "still" + idx + ".jpg");
      await img
        .resize(1280, 720, { fit: "contain", background: "#142748" })
        .jpeg({ quality: 90 })
        .toFile(file);
      ranked.push({ file, score: score / lum.length, idx });
    }
    const picks = ranked
      .sort((a, b) => b.score - a.score)
      .filter((x, i) => !i || x.score > 1.8)
      .slice(0, 30)
      .sort((a, b) => a.idx - b.idx);
    const title = name
      .trim()
      .split(/\s+/)[0]
      .replace(/[^\p{L}\p{M}'-]/gu, "")
      .slice(0, 18);
    const svg = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"><rect width="1280" height="720" fill="#132746"/><circle cx="60" cy="40" r="180" fill="#0284c7"/><circle cx="1220" cy="710" r="200" fill="#db2777"/><g text-anchor="middle" font-family="sans-serif" font-weight="bold"><text x="640" y="350" fill="#ffce55" font-size="68">${title ? title + "’s Party" : "Party Memories"}</text><text x="640" y="442" fill="white" font-size="42">Memories at Jumping Jax</text></g></svg>`,
    );
    await sharp(svg).jpeg().toFile(join(cwd, "0.jpg"));
    const { rename } = await import("node:fs/promises");
    for (const [i, p] of picks.entries())
      await rename(p.file, join(cwd, i + 1 + ".jpg"));
    const duration = (picks.length + 1) * 3;
    const path = join(cwd, "ffmpeg");
    await writeFile(
      path,
      await promisify(brotliDecompress)(
        await readFile(join(process.cwd(), ".generated/venue-encoder.br")),
      ),
      { mode: 0o700 },
    );
    await writeFile(join(cwd, "music.pcm"), music(duration));
    await promisify(execFile)(
      path,
      [
        "-nostdin",
        "-v",
        "error",
        "-threads",
        "2",
        "-framerate",
        "1/3",
        "-i",
        "%d.jpg",
        "-f",
        "s16le",
        "-ar",
        "22050",
        "-ac",
        "1",
        "-i",
        "music.pcm",
        "-vf",
        "fps=24,eq=brightness='-0.65*max(0,1-min(mod(t,3),3-mod(t,3))/0.28)':eval=frame,fade=t=in:d=0.4,fade=t=out:st=" +
          (duration - 1) +
          ":d=1,format=yuv420p",
        "-t",
        String(duration),
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-threads",
        "2",
        "-crf",
        "20",
        "-maxrate",
        "2800k",
        "-bufsize",
        "5600k",
        "-c:a",
        "aac",
        "-movflags",
        "+faststart",
        "party.mp4",
      ],
      { cwd, timeout: 85000, killSignal: "SIGKILL" },
    );
    return await readFile(join(cwd, "party.mp4"));
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}
