import {
  AudioBufferSource,
  canEncodeAudio,
  BlobSource,
  BufferTarget,
  CanvasSink,
  CanvasSource,
  Input,
  MP4,
  Mp4OutputFormat,
  Output,
  canEncodeVideo,
} from "mediabunny";
import { painter, type Shot } from "../engine";

export async function videoCodec() {
  for (const codec of ["avc", "vp9"] as const) {
    if (
      await canEncodeVideo(codec, {
        width: 720,
        height: 1280,
        bitrate: 1800000,
      })
    )
      return codec;
  }
  throw Error(
    "MP4 encoding requires a browser with WebCodecs. Try recent Chrome or Safari.",
  );
}

// Use explicit timestamps rather than the speed at which this device can draw.
export async function encode(
  canvas: HTMLCanvasElement,
  shots: Shot[],
  duration: number,
  signal: AbortSignal,
  progress: (value: number) => void,
  cut?: {
    videos: HTMLVideoElement[];
    seconds: number[];
    title: string;
    endText: string;
    music: File | null;
  },
  edit?: { title: string; brand: boolean; music: File | null },
) {
  const target = new BufferTarget();
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: "in-memory" }),
    target,
  });
  const source = new CanvasSource(canvas, {
    codec: await videoCodec(),
    bitrate: Math.floor(Math.min(3000000, 24500000 / duration)),
  });
  const fps = 24,
    total = Math.round(fps * duration),
    pairs = cut ? cut.videos.length : shots.length - 1;
  const screen = painter(canvas);
  output.addVideoTrack(source, { frameRate: fps });
  let frame = 0;
  let audio: AudioBufferSource | undefined;
  let music: AudioBuffer | undefined;
  const trackFile = cut?.music ?? edit?.music;
  if (trackFile) {
    const sampleRate = 48000;
    const codec = (await canEncodeAudio("aac", {
      sampleRate,
      numberOfChannels: 2,
    }))
      ? "aac"
      : "opus";
    const mixer = new OfflineAudioContext(
      2,
      Math.round(duration * sampleRate),
      sampleRate,
    );
    const track = mixer.createBufferSource();
    track.buffer = await mixer.decodeAudioData(await trackFile.arrayBuffer());
    track.loop = true;
    const gain = mixer.createGain();
    gain.gain.setValueAtTime(0.8, Math.max(0, duration - 0.8));
    gain.gain.linearRampToValueAtTime(0, duration);
    track.connect(gain).connect(mixer.destination);
    track.start();
    music = await mixer.startRendering();
    audio = new AudioBufferSource({ codec, bitrate: 96000 });
    output.addAudioTrack(audio);
  }
  async function append() {
    signal.throwIfAborted();
    if (cut) {
      const ctx = canvas.getContext("2d")!;
      const text =
        frame >= total - 1.6 * fps
          ? cut.endText
          : frame < 1.4 * fps
            ? cut.title
            : "";
      if (text) {
        ctx.fillStyle = "rgba(5,12,24,.72)";
        ctx.fillRect(0, 967, 720, 94);
        ctx.fillStyle = "white";
        ctx.font = "bold 44px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(text, 360, 1028, 650);
      }
    }
    await source.add(frame / fps, 1 / fps);
    if (++frame % 12 === 0) progress(Math.round((100 * frame) / total));
  }
  await output.start();
  try {
    for (let i = 0; i < pairs; i++) {
      const count = cut
        ? cut.seconds[i] * fps
        : Math.round((total * (i + 1)) / pairs) - frame;
      const video = cut ? cut.videos[i] : shots[i].cinematic?.video;
      if (cut && !video) throw Error("Finish every scene before exporting.");
      if (video) {
        const blob = await (await fetch(video.src, { signal })).blob();
        const input = new Input({
          source: new BlobSource(blob),
          formats: [MP4],
        });
        try {
          const track = await input.getPrimaryVideoTrack();
          if (!track) throw Error("Missing video track.");
          const start = await track.getFirstTimestamp();
          const sink = new CanvasSink(track, { poolSize: 2 });
          const timestamps = Array.from(
            { length: count },
            (_, j) => start + (video.duration * j) / count,
          );
          let sampleIndex = 0;
          for await (const sample of sink.canvasesAtTimestamps(timestamps)) {
            if (!sample) throw Error("Unable to decode a generated frame.");
            canvas.getContext("2d")!.drawImage(sample.canvas, 0, 0, 720, 1280);
            if (edit)
              screen.draw(
                shots,
                i + sampleIndex++ / count,
                edit.title,
                edit.brand,
                true,
              );
            await append();
          }
        } finally {
          input.dispose();
        }
      } else {
        for (let j = 0; j < count; j++) {
          screen.draw(
            shots,
            i + j / (count - 1),
            edit?.title ?? "",
            edit?.brand ?? false,
          );
          await append();
        }
      }
    }
    if (frame !== total) throw Error("Video length mismatch.");
    if (audio && music) await audio.add(music);
    await output.finalize();
    return new Blob([target.buffer!], { type: "video/mp4" });
  } catch (e) {
    await output.cancel().catch(() => {});
    throw e;
  } finally {
    screen.stop();
  }
}
