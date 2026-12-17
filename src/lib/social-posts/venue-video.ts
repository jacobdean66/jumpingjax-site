import { execFile } from "node:child_process";
import { mkdtemp, open, readFile, rm, writeFile } from "node:fs/promises";
import { brotliDecompress } from "node:zlib";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import sharp from "sharp";
import {
  frameSize,
  overlayPeople,
  venuePlate,
  partyFrame,
} from "./venue-render";

export async function venueVideo(
  bytes: Buffer | null,
  cartoon = false,
  notes = "",
) {
  const cwd = await mkdtemp(join(tmpdir(), "venue-"));
  const ffmpeg = join(
    cwd,
    process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg",
  );
  const run = (args: string[]) =>
    promisify(execFile)(
      ffmpeg,
      [
        "-nostdin",
        "-v",
        "error",
        "-threads",
        "2",
        "-protocol_whitelist",
        "file",
        ...args,
      ],
      { cwd, timeout: 25000 },
    );
  try {
    const packed = await readFile(
      join(process.cwd(), ".generated/venue-encoder.br"),
    );
    await writeFile(ffmpeg, await promisify(brotliDecompress)(packed), {
      mode: 0o700,
    });
    let people: Buffer | undefined;
    if (bytes) {
      await writeFile(join(cwd, "cast.mp4"), bytes);
      await run([
        "-f",
        "mov",
        "-i",
        "cast.mp4",
        "-an",
        "-sn",
        "-dn",
        "-vf",
        "fps=16,scale=480:270",
        "-frames:v",
        "160",
        "-pix_fmt",
        "rgb24",
        "-f",
        "rawvideo",
        "people.rgb",
      ]);
      people = await readFile(join(cwd, "people.rgb"));
      if (people.length < 96 * frameSize)
        throw new Error("Incomplete animation");
    }
    const background = await venuePlate(720);
    const plate = await sharp(background).removeAlpha().raw().toBuffer();
    const out = await open(join(cwd, "clip.rgb"), "w");
    try {
      for (
        let n = 0;
        n <
        (people ? Math.min(160, Math.floor(people.length / frameSize)) : 160);
        n++
      ) {
        if (!people) {
          const rgba = await partyFrame(background, 720, notes, n / 16)
            .ensureAlpha()
            .raw()
            .toBuffer();
          const rgb = await sharp(rgba, {
            raw: { width: 720, height: 1280, channels: 4 },
          })
            .removeAlpha()
            .raw()
            .toBuffer();
          await out.writeFile(rgb);
          continue;
        }
        const offset = Math.min(n * frameSize, people.length - frameSize);
        await out.writeFile(
          overlayPeople(
            plate,
            720,
            people.subarray(offset, offset + frameSize),
            cartoon,
          ),
        );
      }
    } finally {
      await out.close();
    }
    await run([
      "-f",
      "rawvideo",
      "-pix_fmt",
      "rgb24",
      "-s",
      "720x1280",
      "-r",
      "16",
      "-i",
      "clip.rgb",
      "-c:v",
      "libx264",
      "-threads",
      "2",
      "-preset",
      "veryfast",
      "-crf",
      "17",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      "ad.mp4",
    ]);
    return await readFile(join(cwd, "ad.mp4"));
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

import { kidSprite } from "./party-cast";
import { beat } from "./freeze-beat";
import { pose, freezeCue, type Actor } from "./directed-scene";

// Reuse the venue encoder and stream frames to keep /tmp small on mobile exports.
export async function directedClip(
  photo: Buffer,
  actors: Actor[],
  seconds: number,
  art?: Buffer,
  freeze = false,
) {
  const cwd = await mkdtemp(join(tmpdir(), "scene-"));
  try {
    const path = join(cwd, "ffmpeg");
    const packed = await readFile(
      join(process.cwd(), ".generated/venue-encoder.br"),
    );
    await writeFile(path, await promisify(brotliDecompress)(packed), {
      mode: 0o700,
    });
    const base = await sharp(photo, { limitInputPixels: 1000000 })
      .removeAlpha()
      .resize(720, 1280)
      .raw()
      .toBuffer();
    const raw = { width: 720, height: 1280, channels: 3 as const };
    const stamps = await Promise.all(
      actors.map(async (a) => {
        const { w, h } = pose(a, 0, seconds);
        return a.action === "art" && art
          ? sharp(art, { limitInputPixels: 1200000 })
              .resize(w, h, { fit: "contain", background: "#00000000" })
              .png()
              .toBuffer()
          : null;
      }),
    );
    const { spawn } = await import("node:child_process");
    if (freeze) await writeFile(join(cwd, "beat.pcm"), beat(seconds));
    const audio = freeze
      ? [
          "-f",
          "s16le",
          "-ar",
          "24000",
          "-ac",
          "1",
          "-i",
          "beat.pcm",
          "-c:a",
          "aac",
          "-b:a",
          "96k",
        ]
      : [];
    const proc = spawn(
      path,
      [
        "-nostdin",
        "-v",
        "error",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgb24",
        "-s",
        "720x1280",
        "-r",
        "20",
        "-i",
        "pipe:0",
        ...audio,
        "-c:v",
        "libx264",
        "-threads",
        "2",
        "-preset",
        "veryfast",
        "-crf",
        "17",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        "clip.mp4",
      ],
      { cwd, timeout: 48000, stdio: ["pipe", "ignore", "ignore"] },
    );
    const ended = new Promise<boolean>((resolve) => {
      proc.once("error", () => resolve(false));
      proc.once("close", (c) => resolve(c === 0));
    });
    proc.stdin.on("error", () => {});
    try {
      for (let i = 0; i < seconds * 20; i++) {
        const cue = freezeCue(seconds, i / 20);
        const layers = await Promise.all(
          actors.map(async (a, j) => {
            const { w, h, left, top, elapsed } = pose(
              a,
              freeze ? cue.time : i / 20,
              freeze ? seconds - 1 : seconds,
            );
            const input =
              a.action === "art"
                ? stamps[j]
                : await sharp(Buffer.from(kidSprite(a.look, a.action, elapsed)))
                    .resize(w, h)
                    .png()
                    .toBuffer();
            if (!input) throw Error("Missing artwork");
            return { input, left, top };
          }),
        );
        if (freeze) {
          layers.unshift({
            input: Buffer.from(
              `<svg width="620" height="112" xmlns="http://www.w3.org/2000/svg"><rect x="4" y="6" rx="45" width="612" height="100" fill="${cue.frozen ? "#ffcd38" : "#51f2cc"}"/><text x="310" y="76" font-family="DejaVu Sans" font-size="54" font-weight="bold" text-anchor="middle" fill="#102541">${cue.label}</text></svg>`,
            ),
            left: 50,
            top: 236,
          });
        }
        const rgb = await sharp(base, { raw })
          .composite(layers)
          .removeAlpha()
          .raw()
          .toBuffer();
        const frame =
          rgb.length === base.length
            ? rgb
            : await sharp(rgb, { raw: { ...raw, channels: 4 } })
                .removeAlpha()
                .raw()
                .toBuffer();
        await new Promise<void>((ok, fail) =>
          proc.stdin.write(frame, (e) => (e ? fail(e) : ok())),
        );
      }
      proc.stdin.end();
      if (!(await ended)) throw Error("Encoding failed");
      return await readFile(join(cwd, "clip.mp4"));
    } finally {
      if (proc.exitCode === null) proc.kill();
    }
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}
