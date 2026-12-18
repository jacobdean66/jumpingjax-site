import type { Movie } from "./mux";
import type { Project } from "./project";
import { draw, ctx, surface, jpeg, plate } from "./art";

export function effect(sound: string) {
  const rate = 48000,
    buf = new AudioBuffer({
      numberOfChannels: 1,
      sampleRate: rate,
      length: rate * 1.6,
    });
  const a = buf.getChannelData(0);
  let seed = 127;
  for (let i = 0; i < a.length; i++) {
    const t = i / rate;
    seed = (seed * 16807) % 2147483647;
    const noise = seed / 1073741824 - 1,
      sin = Math.sin,
      pi = 2 * Math.PI;
    const note =
      sound === "Sound quiz"
        ? t < 0.5
          ? sin(pi * t * 90) * 0.55
          : t < 1
            ? sin(pi * (t - 0.5) * (400 - 240 * t)) * Math.exp(-5 * (t - 0.5))
            : noise * Math.exp(-4 * (t - 1))
        : sound === "Whistle"
          ? sin(pi * (1300 * t + 210 * t * t)) * Math.exp(-4 * t)
          : sound === "Bell"
            ? (sin(pi * 784 * t) + 0.5 * sin(pi * 1176 * t)) *
              Math.exp(-3.6 * t)
            : sound === "Boing"
              ? sin(pi * (170 * t + 470 * t * t) + 8 * sin(t * 49)) *
                Math.exp(-4 * t)
              : sound === "Purr"
                ? sin(pi * 88 * t) *
                  (0.5 + 0.4 * sin(145 * t)) *
                  Math.exp(-2 * t)
                : sound === "Clap"
                  ? noise * Math.exp(-32 * (t % 0.3)) * (t < 0.59 ? 1 : 0)
                  : sound === "Crowd"
                    ? noise * sin(11 * t) ** 2 * Math.exp(-1.6 * t)
                    : sound === "Splash"
                      ? (noise + 0.25 * sin(pi * (320 * t + 140 * t * t))) *
                        Math.exp(-3 * t)
                      : sound === "Whoosh"
                        ? noise * Math.exp(-40 * (t - 0.35) ** 2)
                        : 0;
    a[i] = note * 0.33 * Math.min(1, t * 150, 0.01 * (a.length - i));
  }
  return buf;
}
export async function mix(d: Project) {
  if (!d.voice && !d.music && !d.idea.music && d.idea.sound === "None") return;
  const rate = 48000,
    duration = d.shots.reduce((a, b) => a + b.seconds, 0);
  const c = new OfflineAudioContext(2, rate * duration, rate);
  async function layer(
    file: Blob | AudioBuffer,
    start: number,
    gain: number,
    loop = false,
  ) {
    const track = c.createBufferSource(),
      g = c.createGain();
    track.buffer =
      file instanceof Blob
        ? await c.decodeAudioData(await file.arrayBuffer())
        : file;
    track.loop = loop;
    g.gain.setValueAtTime(gain, 0);
    if (loop)
      g.gain
        .setValueAtTime(gain, duration - 0.6)
        .linearRampToValueAtTime(0, duration);
    track.connect(g).connect(c.destination);
    track.start(start);
  }
  if (d.music || d.idea.music) {
    let file: Blob | undefined = d.music;
    if (!file) {
      const r = await fetch("/journey-music/" + d.idea.music + ".mp3", {
        signal: AbortSignal.timeout(15000),
      });
      if (!r.ok) throw Error("Choose a different soundtrack.");
      file = await r.blob();
    }
    await layer(file, 0, (d.volume / 100) * (d.voice ? 0.54 : 0.86), true);
  }
  if (d.voice) await layer(d.voice, 0, 0.78);
  if (d.idea.sound !== "None") {
    const index = d.shots.length > 1 ? 1 : 0;
    await layer(
      effect(d.idea.sound),
      (index ? d.shots[0].seconds : 0) + d.shots[index].seconds * 0.57,
      0.75,
    );
  }
  const out = await c.startRendering(),
    stereo = new Float32Array(out.length * 2);
  stereo.set(out.getChannelData(0));
  stereo.set(out.getChannelData(1), out.length);
  return stereo;
}
export async function compose(
  d: Project,
  photo: Blob,
  signal: AbortSignal,
  progress: (n: string) => void,
) {
  if (d.format !== "Reel") {
    const images: Blob[] = [];
    for (const s of d.format === "Photo" ? [d.shots[d.index]] : d.shots) {
      signal.throwIfAborted();
      const p = await plate(
          s.still ?? s.source ?? photo,
          s,
          s.still ? "Original" : d.backdrop,
          d.bg,
        ),
        canvas = surface();
      draw(ctx(canvas), p, s, 0.42);
      images.push(await jpeg(canvas));
    }
    return images;
  }
  progress("Mixing soundtrack");
  const audio = await mix(d);
  signal.throwIfAborted();
  const data: Movie = {
    shots: d.shots,
    highQuality: d.highQuality,
    photo,
    bg: d.bg,
    backdrop: d.backdrop,
    audio,
  };
  if (typeof Worker !== "undefined" && typeof OffscreenCanvas !== "undefined") {
    let worker: Worker | undefined,
      timer: ReturnType<typeof setTimeout> | undefined,
      stop: (() => void) | undefined,
      rearm: (() => void) | undefined;
    try {
      const w = new Worker(new URL("./studio.worker.ts", import.meta.url), {
        type: "module",
      });
      worker = w;
      progress("Starting video");
      return [
        await new Promise<Blob>((resolve, reject) => {
          stop = () => reject(signal.reason);
          signal.addEventListener("abort", stop, { once: true });
          rearm = () => {
            clearTimeout(timer);
            if (!document.hidden)
              timer = setTimeout(() => reject(Error("Worker stalled")), 60000);
          };
          document.addEventListener("visibilitychange", rearm);
          rearm();
          w.onerror = (e) => {
            e.preventDefault();
            reject(Error("No worker"));
          };
          w.onmessage = ({ data }) => {
            rearm?.();
            if (data.error) reject(Error("No encoder"));
            else if (data.blob) resolve(data.blob);
            else progress("Exporting " + data.progress + "%");
          };
          w.postMessage(data);
        }),
      ];
    } catch {
      signal.throwIfAborted();
      progress("Switching to browser export");
    } finally {
      worker?.terminate();
      clearTimeout(timer);
      if (stop) signal.removeEventListener("abort", stop);
      if (rearm) document.removeEventListener("visibilitychange", rearm);
    }
  }
  const { render } = await import("./mux");
  return [await render(data, (n) => progress("Exporting " + n + "%"), signal)];
}
