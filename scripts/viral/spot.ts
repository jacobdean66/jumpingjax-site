import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServiceRoleClient } from "../../src/lib/supabase/admin";
import { tenant } from "../../src/lib/viral/store";
import type { plan } from "../../src/lib/viral/engine";

export async function renderSpot(
  draft: ReturnType<typeof plan>,
  id: string,
  job: string,
) {
  if (!draft.creative || draft.occasion?.sport !== "basketball") return null;
  const folder = await mkdtemp(join(tmpdir(), "hoops-"));
  const kit = resolve("hoops");
  const run = (cmd: string, args: string[]) =>
    promisify(execFile)(cmd, args, {
      cwd: folder,
      timeout: 85000,
      env: {
        NODE_ENV: "production",
        PATH: "/usr/bin:/bin",
        OPENBLAS_NUM_THREADS: "1",
        PYTHONDONTWRITEBYTECODE: "1",
      },
    });
  try {
    await writeFile(
      join(folder, "brief.json"),
      JSON.stringify({
        ...draft.creative,
        photo: join(kit, "photo.webp"),
        logo: join(kit, "logo.png"),
      }),
    );
    await run("python3", [join(kit, "render.py"), "brief.json", "silent.mp4"]);
    await run("python3", [join(kit, "audio.py"), "brief.json", "music.wav"]);
    await run("ffmpeg", [
      "-nostdin",
      "-v",
      "error",
      "-i",
      "silent.mp4",
      "-i",
      "music.wav",
      "-af",
      "atempo=1.2,apad",
      "-t",
      "10",
      "-c:v",
      "copy",
      "-c:a",
      "aac",
      "-b:a",
      "160k",
      "-movflags",
      "+faststart",
      "spot.mp4",
    ]);
    const key = tenant() + "/" + id + "/" + job + ".mp4";
    const { error } = await createServiceRoleClient()
      .storage.from("viral-previews")
      .upload(key, await readFile(join(folder, "spot.mp4")), {
        contentType: "video/mp4",
        upsert: true,
      });
    if (error) throw error;
    return key;
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
