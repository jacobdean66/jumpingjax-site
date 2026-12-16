import { execFile } from "node:child_process";
import { mkdtemp, open, readFile, rm, writeFile } from "node:fs/promises";
import { brotliDecompress } from "node:zlib";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import sharp from "sharp";
import { frameSize, overlayPeople, venuePlate, partyFrame } from "./venue-render";

export async function venueVideo(bytes: Buffer | null, cartoon = false, notes = "") {
  const cwd = await mkdtemp(join(tmpdir(), "venue-"));
  const ffmpeg = join(cwd, process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg");
  const run = (args: string[]) => promisify(execFile)(ffmpeg, ["-nostdin","-v","error","-threads","2",
    "-protocol_whitelist","file", ...args], {cwd, timeout: 25000});
  try {
    const packed = await readFile(join(process.cwd(), ".generated/venue-encoder.br"));
    await writeFile(ffmpeg, await promisify(brotliDecompress)(packed), { mode: 0o700 });
    let people: Buffer | undefined;
    if (bytes) {
      await writeFile(join(cwd,"cast.mp4"), bytes);
      await run(["-f","mov","-i","cast.mp4","-an","-sn","-dn","-vf","fps=16,scale=480:270",
        "-frames:v","80","-pix_fmt","rgb24","-f","rawvideo","people.rgb"]);
      people = await readFile(join(cwd,"people.rgb"));
      if (people.length < 76 * frameSize) throw new Error("Incomplete animation");
    }
    const background = await venuePlate(720);
    const plate = await sharp(background).removeAlpha().raw().toBuffer();
    const out = await open(join(cwd,"clip.rgb"), "w");
    try {
      for (let n=0; n<80; n++) {
        if (!people) {
          const rgba = await partyFrame(background,720,notes,n/16).ensureAlpha().raw().toBuffer();
          const rgb = await sharp(rgba,{raw:{width:720,height:1280,channels:4}}).removeAlpha().raw().toBuffer();
          await out.writeFile(rgb);
          continue;
        }
        const offset = Math.min(n*frameSize, people.length-frameSize);
        await out.writeFile(overlayPeople(plate,720,people.subarray(offset,offset+frameSize),cartoon));
      }
    } finally { await out.close(); }
    await run(["-f","rawvideo","-pix_fmt","rgb24","-s","720x1280","-r","16","-i","clip.rgb",
      "-c:v","libx264","-threads","2","-preset","veryfast","-crf","17","-pix_fmt","yuv420p","-movflags","+faststart","ad.mp4"]);
    return await readFile(join(cwd,"ad.mp4"));
  } finally { await rm(cwd,{recursive:true,force:true}); }
}
