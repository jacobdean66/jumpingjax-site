import {privateFreeLayout} from "@/lib/facility-parties/invitations/design-library";
import type { Project } from "@/lib/facility-parties/invitations/studio";
export function download(blob: Blob, ext: string) {
  const url = URL.createObjectURL(blob),
    link = document.createElement("a");
  link.href = url;
  link.download = "invitation." + ext;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
async function load(src: string) {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}
function asData(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
export async function renderBoard(board: HTMLElement) {
  const svg = board.querySelector("svg")!.cloneNode(true) as SVGSVGElement;
  svg
    .querySelectorAll('[data-layer] > rect[fill="transparent"],[data-scale],[data-grid]')
    .forEach((n) => n.remove());
  svg.setAttribute("width", "2400");
  svg.setAttribute("height", "1600");
  await Promise.all(
    [...svg.querySelectorAll("image")].map(async (el) => {
      const res = await fetch(el.getAttribute("href")!);
      if (!res.ok)
        throw Error("A picture is missing. Replace it before exporting.");
      el.setAttribute("href", await asData(await res.blob()));
    }),
  );
  const image = await load(
    await asData(
      new Blob([new XMLSerializer().serializeToString(svg)], {
        type: "image/svg+xml",
      }),
    ),
  );
  const canvas = document.createElement("canvas");
  canvas.width = 2400;
  canvas.height = 1600;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(image, 0, 0);
  const qr = board.querySelector("img");
  if (!qr) throw Error("Missing check-in code.");
  await qr.decode();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(qr, 1900, 1040, 440, 440);
  return canvas;
}
export async function exportCard(board: HTMLElement|HTMLCanvasElement, format: string, expected:string) {
  const canvas=board instanceof HTMLCanvasElement ? board : await renderBoard(board);
  const {decode}=await import("../measure");
  if(!expected||!decode(canvas,expected)) throw Error("The QR could not be verified. Reload the invitation and retry.");
  if (format === "pptx") {
    const Pptx = (await import("pptxgenjs")).default;
    const ppt = new Pptx();
    ppt.defineLayout({ name: "Invitation", width: 6, height: 4 });
    ppt.layout = "Invitation";
    ppt
      .addSlide()
      .addImage({ data: canvas.toDataURL(), x: 0, y: 0, w: 6, h: 4 });
    await ppt.writeFile({ fileName: "invitation.pptx" });
    return;
  }
  if (format === "print") {
    const frame = document.createElement("iframe");
    frame.style.cssText = "position:fixed;left:-200vw;width:6in;height:4in";
    document.body.append(frame);
    const doc = frame.contentDocument!,
      img = doc.createElement("img"),
      style = doc.createElement("style");
    style.textContent =
      "@page{size:6in 4in;margin:0}body{margin:0}img{width:6in;display:block}";
    doc.head.append(style);
    img.src = canvas.toDataURL();
    doc.body.append(img);
    await img.decode();
    frame.contentWindow!.print();
    setTimeout(() => frame.remove(), 120000);
    return;
  }
  canvas.toBlob(
    (b) => {
      if (b) download(b, format);
    },
    format === "jpg" ? "image/jpeg" : "image/png",
    0.96,
  );
}
// Remove only matching pixels connected to one of the four corners.
export async function cutout(src: string, tolerance: number) {
  const img = await load(src),
    c = document.createElement("canvas"),
    w = (c.width = img.naturalWidth),
    h = (c.height = img.naturalHeight);
  const ctx = c.getContext("2d")!;
  ctx.drawImage(img, 0, 0);
  const pixels = ctx.getImageData(0, 0, w, h),
    a = pixels.data;
  const seen = new Uint8Array(w * h),
    queue = new Int32Array(w * h);
  for (const corner of [0, w - 1, w * (h - 1), w * h - 1]) {
    const [r, g, b] = a.slice(corner * 4, corner * 4 + 3);
    let end = 0;
    function visit(i: number) {
      if (seen[i]) return;
      const k = i * 4;
      if (
        a[k + 3] &&
        Math.hypot(a[k] - r, a[k + 1] - g, a[k + 2] - b) > tolerance
      )
        return;
      seen[i] = 1;
      queue[end++] = i;
      a[k + 3] = 0;
    }
    visit(corner);
    for (let j = 0; j < end; j++) {
      const i = queue[j];
      if (i % w) visit(i - 1);
      if (i % w !== w - 1) visit(i + 1);
      if (i >= w) visit(i - w);
      if (i < w * (h - 1)) visit(i + w);
    }
  }
  ctx.putImageData(pixels, 0, 0);
  return new Promise<File>((resolve, reject) =>
    c.toBlob((blob) =>
      blob
        ? resolve(new File([blob], "cutout.png", { type: "image/png" }))
        : reject(Error("Could not process picture.")),
    ),
  );
}
export function template(project: Project) {
  return privateFreeLayout(project);
}
