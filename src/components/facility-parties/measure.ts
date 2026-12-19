import jsQR from "jsqr";
import { toCanvas } from "html-to-image";
import { renderBoard } from "./studio/files";
import { contrastRatio } from "@/lib/facility-parties/invitations/contrast";
import type { Observations } from "@/lib/facility-parties/invitations/quality";
export function decode(canvas: HTMLCanvasElement, expected: string) {
  const { width: w, height: h } = canvas;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  for (const [x, y] of [
    [Math.floor(w * 0.5), Math.floor(h * 0.5)],
    [0, 0],
  ]) {
    const pixels = ctx.getImageData(x, y, w - x, h - y);
    const result = jsQR(pixels.data, pixels.width, pixels.height, {
      inversionAttempts: "dontInvert",
    });
    if (result) return result.data === expected;
  }
  return false;
}
export async function measure(
  root: HTMLElement,
  expected: string,
  printWidth = 6,
) {
  await document.fonts.ready;
  const el = root.querySelector<HTMLElement>("[data-artboard],article") ?? root;
  const images = [...el.querySelectorAll("img")];
  const qr = el.querySelector<HTMLImageElement>("[data-invitation-qr]");
  await Promise.all(images.map((img) => img.decode().catch(() => null)));
  const studio = el.hasAttribute("data-artboard");
  const area = el.getBoundingClientRect();
  if (!area.width || !area.height)
    throw Error("Open the invitation preview and retry.");
  const boxes: DOMRect[] = [];
  const text: string[] = [];
  let clipped = false,
    small = false,
    margin = 1;
  const ink: { box: DOMRect; color: string }[] = [];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const p = node.parentElement!;
    if (!node.textContent?.trim() || p.closest("style,script,defs")) continue;
    const style = getComputedStyle(p);
    if (style.visibility === "hidden" || style.opacity === "0") continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const rects =
      p instanceof SVGElement
        ? [p.getBoundingClientRect()]
        : [...range.getClientRects()];
    for (const b of rects) {
      if (b.width < 1 || b.height < 1) continue;
      text.push(node.textContent);
      boxes.push(b);
      ink.push({
        box: b,
        color: p instanceof SVGElement ? style.fill : style.color,
      });
      margin = Math.min(
        margin,
        (b.left - area.left) / area.width,
        (area.right - b.right) / area.width,
        (b.top - area.top) / area.height,
        (area.bottom - b.bottom) / area.height,
      );
      if (b.height / area.width < 0.017) small = true;
      for (let a: Element | null = p; a && a !== el; a = a.parentElement) {
        const r = a.getBoundingClientRect();
        if (
          /hidden|clip/.test(getComputedStyle(a).overflow) &&
          (b.left < r.left - 2 ||
            b.right > r.right + 2 ||
            b.top < r.top - 2 ||
            b.bottom > r.bottom + 2)
        )
          clipped = true;
      }
    }
  }
  if (qr && !el.hasAttribute("data-approved-print-id"))
    boxes.push(qr.getBoundingClientRect());
  const overlap = boxes.some((a, i) =>
    boxes
      .slice(i + 1)
      .some(
        (b) =>
          Math.min(a.right, b.right) - Math.max(a.left, b.left) >
            0.16 * Math.min(a.width, b.width) &&
          Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) >
            0.32 * Math.min(a.height, b.height),
      ),
  );
  const canvas = studio
    ? await renderBoard(el)
    : await toCanvas(el, {
        pixelRatio: Math.min(4, 1500 / area.width),
        skipFonts: true,
        backgroundColor: "white",
      });
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const contrast = ink.map(({ box, color }) => {
    const x = Math.floor(
      ((box.left - area.left + box.width * 0.5) / area.width) * canvas.width,
    );
    const y = Math.floor(((box.top - area.top) / area.height) * canvas.height);
    const [r, g, b] = ctx.getImageData(x, y, 1, 1).data;
    return contrastRatio(color, "rgb(" + [r, g, b].join(",") + ")");
  });
  const photo = images
    .filter((i) => i !== qr && !i.src.endsWith("/logo.png"))
    .sort((a, b) => b.width - a.width)[0];
  const main = el.querySelector<SVGImageElement>("image[data-main-photo]");
  let resolution =
    photo?.naturalWidth && photo.width
      ? Math.round(
          photo.naturalWidth / ((printWidth * photo.width) / area.width),
        )
      : null;
  if (main) {
    const original = new Image();
    original.src = main.href.baseVal;
    await original.decode();
    const box = main.getBoundingClientRect();
    if (
      box.width &&
      box.height &&
      box.right > area.left &&
      box.left < area.right &&
      box.bottom > area.top &&
      box.top < area.bottom
    )
      resolution = Math.round(
        (Math.min(
          original.naturalWidth / box.width,
          original.naturalHeight / box.height,
        ) *
          area.width) /
          printWidth,
      );
  }
  const art = studio
    ? !!main && !!resolution
    : el.hasAttribute("data-approved-print-id")
      ? !!qr?.naturalWidth
      : !!photo?.naturalWidth;
  const o: Observations = {
    text: text.join(" "),
    margin,
    small,
    clipped,
    overlap,
    contrast: contrast.length
      ? Math.round(Math.min(...contrast) * 10) / 10
      : null,
    resolution,
    art,
    qr: !!expected && decode(canvas, expected),
  };
  return { o, canvas };
}

export async function beforeApproval(
  root: HTMLElement | null,
  card: import("./PartyInvitationCard").PartyInvitationCardProps,
  original: import("@/lib/facility-parties/invitations/quality").Facts,
) {
  if (!root || !card.waiverUrl)
    throw Error("Reopen the invitation to verify the guest link.");
  const { inspect } =
    await import("@/lib/facility-parties/invitations/quality");
  const { o } = await measure(root, card.waiverUrl);
  const report = inspect(card, original, o);
  if (report.errors.length)
    throw Error("Review before saving. " + report.errors.join(" "));
}
