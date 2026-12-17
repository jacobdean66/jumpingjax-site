import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { brotliDecompress } from "node:zlib";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

// MP4 MediaRecorder may produce VP9 and Opus. Decode and rebuild the file
// before it reaches public storage, retaining just one video and optional audio.
export async function encodeJourney(bytes: Buffer) {
  const cwd = await mkdtemp(join(tmpdir(), "journey-"));
  try {
    const path = join(cwd, "ffmpeg");
    const packed = await readFile(
      join(process.cwd(), ".generated/venue-encoder.br"),
    );
    await writeFile(path, await promisify(brotliDecompress)(packed), {
      mode: 0o700,
    });
    await writeFile(join(cwd, "input.mp4"), bytes);
    await promisify(execFile)(
      path,
      [
        "-nostdin",
        "-v",
        "error",
        "-xerror",
        "-threads",
        "2",
        "-protocol_whitelist",
        "file",
        "-f",
        "mov",
        "-i",
        "input.mp4",
        "-map",
        "0:v:0",
        "-map",
        "0:a:0?",
        "-map_metadata",
        "-1",
        "-map_chapters",
        "-1",
        "-t",
        "56",
        "-vf",
        "fps=24,scale=720:1280,setsar=1",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-threads",
        "2",
        "-crf",
        "20",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-ac",
        "2",
        "-ar",
        "48000",
        "-movflags",
        "+faststart",
        "output.mp4",
      ],
      { cwd, timeout: 42000, killSignal: "SIGKILL" },
    );
    const video = await readFile(join(cwd, "output.mp4"));
    if (!video.includes("avc1") || !video.includes("mdat"))
      throw Error("Invalid MP4");
    return video;
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}
