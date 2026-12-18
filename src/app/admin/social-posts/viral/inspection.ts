function loaded(el: HTMLVideoElement, event: string) {
  return new Promise<void>((resolve, reject) => {
    const finish = () => {
      clearTimeout(timer);
      el.removeEventListener(event, ok);
      el.removeEventListener("error", fail);
    };
    const ok = () => {
      finish();
      resolve();
    };
    const fail = () => {
      finish();
      reject(new Error("Cannot decode this clip. Try H.264 MP4."));
    };
    const timer = setTimeout(fail, 10000);
    el.addEventListener(event, ok);
    el.addEventListener("error", fail);
  });
}
export async function inspect(
  url: string,
  progress: (msg: string) => void,
  frames?: string[],
) {
  const v = document.createElement("video");
  v.muted = true;
  v.playsInline = true;
  v.preload = "auto";
  const canvas = document.createElement("canvas");
  canvas.width = 48;
  canvas.height = 48;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Canvas analysis unavailable on this device.");
  try {
    const ready = loaded(v, "loadeddata");
    v.src = url;
    await ready;
    const { duration, videoWidth: width, videoHeight: height } = v;
    if (!Number.isFinite(duration) || duration <= 0)
      throw new Error(
        "Missing clip duration. Export a file with a fixed duration.",
      );
    const end = Math.min(3, duration);
    const times = [...Array.from({ length: 10 }, (_, i) => (end * i) / 10)];
    if (duration > 3)
      for (let i = 0; i < 32; i++) times.push(3 + ((duration - 3) * i) / 32);
    const samples = new Set([
      0,
      5,
      10,
      Math.floor(times.length * 0.45),
      Math.floor(times.length * 0.72),
      times.length - 1,
    ]);
    const preview = document.createElement("canvas");
    const factor = Math.min(1, 512 / Math.max(width, height));
    preview.width = Math.max(1, Math.round(width * factor));
    preview.height = Math.max(1, Math.round(height * factor));
    let brightness = 0,
      contrast = 0,
      openingMotion = 0;
    const transitions: number[] = [];
    const prev = new Float32Array(48 * 48);
    for (const [index, t] of times.entries()) {
      progress("Sampling frames · " + (index + 1) + " / " + times.length);
      if (t > 0) {
        const seek = loaded(v, "seeked");
        v.currentTime = t;
        await seek;
      }
      if (frames && samples.has(index)) {
        preview
          .getContext("2d")
          ?.drawImage(v, 0, 0, preview.width, preview.height);
        frames.push(preview.toDataURL("image/jpeg", 0.74));
      }
      context.drawImage(v, 0, 0, 48, 48);
      const pixels = context.getImageData(0, 0, 48, 48).data;
      let sum = 0,
        square = 0,
        delta = 0;
      for (let i = 0; i < prev.length; i++) {
        const j = i * 4;
        const y =
          0.2126 * pixels[j] + 0.7152 * pixels[j + 1] + 0.0722 * pixels[j + 2];
        delta += Math.abs(y - prev[i]);
        prev[i] = y;
        sum += y;
        square += y * y;
      }
      const avg = sum / prev.length;
      brightness += avg;
      contrast += Math.sqrt(Math.max(0, square / prev.length - avg * avg));
      delta /= prev.length;
      if (index > 0 && index < 10) openingMotion += delta / 9;
      if (index && delta > 40) transitions.push(+t.toFixed(2));
    }
    brightness = Math.round(brightness / times.length);
    contrast = Math.round(contrast / times.length);
    const tips = [
      width >= height
        ? "Preview a vertical crop and keep the subject centered."
        : "Keep captions clear of the top and bottom interface controls.",
      openingMotion < 6
        ? "Test starting directly on the action."
        : "Check that the opening action leaves the headline readable.",
      brightness < 55
        ? "Lift the shadows."
        : brightness > 205
          ? "Reduce highlight clipping."
          : contrast < 30
            ? "Add contrast behind the caption."
            : "Check text contrast on the busiest frame.",
      duration > 30
        ? "Test a tighter 15-second cut before the full version."
        : "Keep a single closing call to action.",
    ];
    return {
      metrics: {
        duration: +duration.toFixed(2),
        width,
        height,
        sceneChanges: transitions.length,
        contrast,
        brightness,
        openingMotion: +openingMotion.toFixed(2),
      },
      analysis: {
        tips,
        transitions,
        samples: times.length,
        method:
          "Sampled luminance on a 48 × 48 grid. Opening motion covers up to 3 seconds. Changes over 40/255 suggest cuts or movement. Retention unknown.",
      },
    };
  } finally {
    v.removeAttribute("src");
    v.load();
  }
}
function wav(samples: Float32Array) {
  const data = new ArrayBuffer(44 + samples.length * 2),
    view = new DataView(data);
  function text(at: number, value: string) {
    for (let i = 0; i < value.length; i++)
      view.setUint8(at + i, value.charCodeAt(i));
  }
  text(0, "RIFF");
  view.setUint32(4, data.byteLength - 8, true);
  text(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 16000, true);
  view.setUint32(28, 32000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((v, i) =>
    view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32767, true),
  );
  const bytes = new Uint8Array(data);
  let raw = "";
  for (let i = 0; i < bytes.length; i += 16384)
    raw += String.fromCharCode(...bytes.subarray(i, i + 16384));
  return btoa(raw);
}
export async function sound(
  blob: Blob,
): Promise<{ summary: string; audio?: string }> {
  const { Input, BlobSource, ALL_FORMATS, AudioBufferSink } =
    await import("mediabunny");
  const input = new Input({
    source: new BlobSource(blob),
    formats: ALL_FORMATS,
  });
  const samples = new Float32Array(30 * 16000);
  let length = 0;
  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track) return { summary: "No audio track detected." };
    const start = await track.getFirstTimestamp();
    for await (const { buffer, timestamp } of new AudioBufferSink(
      track,
    ).buffers(start, start + 30)) {
      const offset = Math.max(0, Math.round((timestamp - start) * 16000));
      const n = Math.min(
        samples.length - offset,
        Math.round(buffer.duration * 16000),
      );
      if (n <= 0) continue;
      const channels = Array.from({ length: buffer.numberOfChannels }, (_, j) =>
        buffer.getChannelData(j),
      );
      for (let i = 0; i < n; i++) {
        const ix = Math.min(
          buffer.length - 1,
          Math.floor((i * buffer.sampleRate) / 16000),
        );
        for (const channel of channels)
          samples[offset + i] += channel[ix] / channels.length;
      }
      length = Math.max(length, offset + n);
    }
  } finally {
    input.dispose();
  }
  if (!length) throw Error();
  return audioLevels(samples.subarray(0, length));
}
function audioLevels(clip: Float32Array) {
  const length = clip.length;
  let peak = 0,
    power = 0,
    first = -1;

  clip.forEach((x, i) => {
    peak = Math.max(peak, Math.abs(x));
    power += x * x;
    if (Math.abs(x) > 0.02 && first < 0) first = i;
  });
  const db = (x: number) => Math.round(20 * Math.log10(x));
  const span = (length / 16000).toFixed(1) + "s sampled";
  if (peak < 0.001) return { summary: span + " · near silent." };
  return {
    summary:
      span +
      " · average " +
      db(Math.sqrt(power / length)) +
      " dBFS · peak " +
      db(peak) +
      " dBFS. " +
      (first < 0
        ? "Very quiet."
        : "First prominent sound at " + (first / 16000).toFixed(2) + "s."),
    audio: first >= 0 ? wav(clip) : undefined,
  };
}
export async function sampleMedia(blob: Blob, progress: (m: string) => void) {
  const src = URL.createObjectURL(blob),
    frames: string[] = [];
  try {
    const video = await inspect(src, progress, frames);
    progress("Checking the first 30 seconds of audio…");
    const track = await sound(blob)
      .catch(async () => {
        // Some mobile browsers can decode AAC through Web Audio but lack WebCodecs.
        if (blob.size > 32000000 || video.metrics.duration > 90) throw Error();
        const context = new OfflineAudioContext(1, 1, 16000);
        const decoded = await context.decodeAudioData(await blob.arrayBuffer());
        return audioLevels(decoded.getChannelData(0).subarray(0, 30 * 16000));
      })
      .catch(() => ({
        summary: "Audio unavailable on this device.",
        audio: undefined,
      }));
    return {
      ...video,
      frames,
      audio: track.audio,
      analysis: { ...video.analysis, audio: track.summary },
    };
  } finally {
    URL.revokeObjectURL(src);
  }
}
