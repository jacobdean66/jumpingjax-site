import Delaunator from "delaunator";

type Point = [number, number];
export type Shot = {
  id: string;
  image: HTMLCanvasElement;
  thumb: string;
  label: string;
  points: Point[];
  fade: boolean;
  cinematic?: { end: string; video: HTMLVideoElement };
};
const width = 720,
  height = 1280;
function canvas() {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  return c;
}
type FaceAPI = typeof import("@vladmandic/face-api") & {
  tf: { setBackend(name: "cpu"): Promise<boolean> };
};
let loading: Promise<FaceAPI> | undefined;
async function loadDetector() {
  const base = "/journey-models";
  await new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = base + "/face-api.js";
    script.onload = () => resolve();
    script.onerror = reject;
    document.head.append(script);
  });
  const api = (window as unknown as Window & { faceapi: FaceAPI }).faceapi;
  await api.tf.setBackend("cpu");
  await Promise.all([
    api.nets.tinyFaceDetector.loadFromUri(base),
    api.nets.faceLandmark68TinyNet.loadFromUri(base),
  ]);
  return api;
}

export async function prepare(file: File, detect = true): Promise<Shot> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 16000000)
    throw Error("Choose JPEG, PNG or WebP under 16 MB.");
  const bitmap = await createImageBitmap(file);
  const image = canvas(),
    ctx = image.getContext("2d")!;
  const scale = Math.min(width / bitmap.width, height / bitmap.height);
  const w = bitmap.width * scale,
    h = bitmap.height * scale,
    x = (width - w) / 2,
    y = (height - h) / 2;
  ctx.fillStyle = "#101b33";
  ctx.fillRect(0, 0, width, height);
  ctx.save();
  ctx.filter = "blur(32px)";
  ctx.globalAlpha = 0.55;
  const cover = Math.max(width / bitmap.width, height / bitmap.height) * 1.2;
  ctx.translate(width / 2, height / 2);
  ctx.scale(cover, cover);
  ctx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);
  ctx.restore();
  ctx.drawImage(bitmap, x, y, w, h);
  bitmap.close();
  const mini = document.createElement("canvas");
  mini.width = 180;
  mini.height = 320;
  mini.getContext("2d")!.drawImage(image, 0, 0, 180, 320);
  let points: Point[] = [];
  if (detect)
    try {
      const api = await (loading ??= loadDetector());
      const crop = document.createElement("canvas");
      const ratio = 416 / Math.max(w, h);
      crop.width = Math.max(1, Math.round(w * ratio));
      crop.height = Math.max(1, Math.round(h * ratio));
      crop
        .getContext("2d")!
        .drawImage(image, x, y, w, h, 0, 0, crop.width, crop.height);
      const faces = await api
        .detectAllFaces(
          crop,
          new api.TinyFaceDetectorOptions({
            inputSize: 416,
            scoreThreshold: 0.4,
          }),
        )
        .withFaceLandmarks(true);
      if (faces.length === 1)
        points = faces[0].landmarks.positions.map((p) => [
          (x + (p.x * w) / crop.width) / width,
          (y + (p.y * h) / crop.height) / height,
        ]);
    } catch {
      loading = undefined;
    }
  return {
    id: crypto.randomUUID(),
    image,
    thumb: mini.toDataURL("image/jpeg"),
    label: "",
    points,
    fade: false,
  };
}

// Each vertex carries corresponding coordinates in both portraits. Interpolate the
// mesh geometry before mixing colors so the eyes and mouth move together.
const corners: Point[] = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];
export function mesh(a: Point[], b: Point[]) {
  const start = [...corners, ...a],
    end = [...corners, ...b];
  const mid = start.map(([x, y], i) => [
    (x + end[i][0]) / 2,
    (y + end[i][1]) / 2,
  ]);
  const { triangles } = Delaunator.from(mid);
  return new Float32Array(
    Array.from(triangles).flatMap((i) => [...start[i], ...end[i]]),
  );
}
function renderer() {
  const surface = canvas(),
    gl = surface.getContext("webgl", {
      alpha: false,
      preserveDrawingBuffer: true,
    });
  if (!gl) return null;
  const program = gl.createProgram()!;
  for (const [kind, source] of [
    [
      gl.VERTEX_SHADER,
      `attribute vec4 coords; uniform float t; varying vec4 uv;
 void main(){uv=coords; gl_Position=vec4(mix(coords.xy,coords.zw,t)*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);}`,
    ],
    [
      gl.FRAGMENT_SHADER,
      `precision highp float; varying vec4 uv; uniform float t; uniform sampler2D a,b;
 void main(){gl_FragColor=mix(texture2D(a,uv.xy),texture2D(b,uv.zw),t);}`,
    ],
  ] as const) {
    const shader = gl.createShader(kind)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  const attr = gl.getAttribLocation(program, "coords");
  gl.enableVertexAttribArray(attr);
  gl.vertexAttribPointer(attr, 4, gl.FLOAT, false, 0, 0);
  for (let i = 0; i < 2; i++) {
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D, axis, gl.CLAMP_TO_EDGE);
    gl.uniform1i(gl.getUniformLocation(program, i ? "b" : "a"), i);
  }
  const time = gl.getUniformLocation(program, "t");
  let key = "",
    count = 0;
  return (a: Shot, b: Shot, t: number) => {
    if (gl.isContextLost())
      throw Error("Graphics interrupted. Reload to restore morphing.");
    if (key !== a.id + b.id) {
      key = a.id + b.id;
      const data = mesh(a.points, b.points);
      count = data.length / 4;
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      [a, b].forEach((shot, i) => {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          shot.image,
        );
      });
    }
    gl.uniform1f(time, t);
    gl.drawArrays(gl.TRIANGLES, 0, count);
    return surface;
  };
}
export function painter(target: HTMLCanvasElement) {
  const ctx = target.getContext("2d")!,
    warp = renderer();
  let active: HTMLVideoElement | undefined;
  function stop() {
    if (active) {
      active.pause();
      active.onseeked = null;
      active = undefined;
    }
  }
  return {
    stop,
    available: !!warp,
    draw(
      shots: Shot[],
      position: number,
      title: string,
      brand: boolean,
      playing = false,
      seconds = 5,
    ) {
      const index = Math.min(shots.length - 2, Math.floor(position));
      const a = shots[index],
        b = shots[index + 1];
      const u = Math.max(0, Math.min(1, (position - index - 0.15) / 0.7)),
        t = u * u * (3 - 2 * u);
      const video = a.cinematic?.end === b.id ? a.cinematic.video : undefined;
      if (active !== video) stop();
      if (video) {
        const time = (position - index) * video.duration;
        if (playing) {
          if (active !== video) {
            active = video;
            video.onseeked = null;
            video.currentTime = time;
            video.playbackRate = video.duration / seconds;
            void video.play().catch(() => {});
          }
          if (video.error || (video.ended && time < video.duration - 0.25))
            throw Error("AI clip playback interrupted.");
          if (video.paused && !video.ended && time > 0.25)
            throw Error("Allow video playback before recording.");
        } else {
          active = video;
          video.pause();
          video.onseeked = () => {
            if (active === video) this.draw(shots, position, title, brand);
          };
          if (Math.abs(video.currentTime - time) > 0.02)
            video.currentTime = time;
        }
        ctx.drawImage(video, 0, 0, width, height);
      } else if (
        warp &&
        a.points.length &&
        b.points.length &&
        !a.fade &&
        t > 0 &&
        t < 1
      )
        ctx.drawImage(warp(a, b, t), 0, 0);
      else {
        ctx.drawImage(a.image, 0, 0);
        ctx.globalAlpha = t;
        ctx.drawImage(b.image, 0, 0);
        ctx.globalAlpha = 1;
      }
      const text = (s: string, y: number, size: number) => {
        if (!s) return;
        ctx.font = "bold " + size + "px sans-serif";
        ctx.textAlign = "center";
        ctx.fillStyle = "rgba(6,15,34,.76)";
        ctx.fillRect(0, y - size - 10, width, size + 32);
        ctx.fillStyle = "#fff";
        ctx.fillText(s, width / 2, y, width - 64);
      };
      if (position < 0.5) text(title, 180, 52);
      if (brand) text("Jumping Jax", 1190, 32);
      text(t < 0.5 ? a.label : b.label, 1060, 46);
    },
  };
}

export async function record(
  canvas: HTMLCanvasElement,
  duration: number,
  music: File | null,
  draw: (elapsed: number) => void,
  signal: AbortSignal,
) {
  const mime =
    typeof MediaRecorder !== "undefined" &&
    [
      "video/mp4;codecs=avc1.42001f" + (music ? ",mp4a.40.2" : ""),
      "video/mp4",
    ].find((type) => MediaRecorder.isTypeSupported(type));
  if (!mime || !canvas.captureStream)
    throw Error("MP4 recording needs a recent Chrome or Safari browser.");
  const audio = music ? new AudioContext() : null;
  const stream = canvas.captureStream(24);
  try {
    let source: AudioBufferSourceNode | undefined;
    if (audio && music) {
      await audio.resume();
      source = audio.createBufferSource();
      source.buffer = await audio.decodeAudioData(await music.arrayBuffer());
      source.loop = true;
      const dest = audio.createMediaStreamDestination(),
        gain = audio.createGain();
      source.connect(gain).connect(dest);
      stream.addTrack(dest.stream.getAudioTracks()[0]);
      gain.gain.setValueAtTime(0.8, audio.currentTime + duration - 0.75);
      gain.gain.linearRampToValueAtTime(0, audio.currentTime + duration);
    }
    signal.throwIfAborted();
    const rec = new MediaRecorder(stream, {
      mimeType: mime,
      videoBitsPerSecond: Math.min(3500000, 27000000 / duration),
      audioBitsPerSecond: 96000,
    });
    const chunks: Blob[] = [];
    return await new Promise<Blob>((resolve, reject) => {
      let frame = 0;
      const stop = () => {
        cancelAnimationFrame(frame);
        if (rec.state !== "inactive") rec.stop();
      };
      const abort = () => {
        stop();
        reject(
          Error("Recording cancelled. Keep this tab visible during export."),
        );
      };
      const visibility = () => {
        if (document.hidden) abort();
      };
      rec.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      rec.onerror = () => {
        stop();
        reject(Error("Recording failed. Try a shorter journey."));
      };
      rec.onstop = () => {
        signal.removeEventListener("abort", abort);
        document.removeEventListener("visibilitychange", visibility);
        const blob = new Blob(chunks, { type: "video/mp4" });
        if (blob.size) resolve(blob);
        else reject(Error("The recorder produced an empty video."));
      };
      draw(0);
      rec.start();
      source?.start();
      signal.addEventListener("abort", abort);
      document.addEventListener("visibilitychange", visibility);
      const start = performance.now();
      function tick() {
        const elapsed = Math.min(duration, (performance.now() - start) / 1000);
        try {
          draw(elapsed);
        } catch (error) {
          stop();
          reject(error);
          return;
        }
        if (elapsed >= duration) stop();
        else frame = requestAnimationFrame(tick);
      }
      tick();
    });
  } finally {
    stream.getTracks().forEach((t) => t.stop());
    await audio?.close();
  }
}
