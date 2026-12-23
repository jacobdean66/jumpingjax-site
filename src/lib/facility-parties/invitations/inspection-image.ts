import sharp from "sharp";
import jsQR from "jsqr";

export function scanInvitation(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  destination: string,
) {
  const decoded = jsQR(pixels, width, height, {
    inversionAttempts: "dontInvert",
  });
  if (!decoded || !destination || decoded.data !== destination) return null;
  const { topLeftCorner, topRightCorner, bottomLeftCorner, bottomRightCorner } =
    decoded.location;
  const corners = [
    topLeftCorner,
    topRightCorner,
    bottomLeftCorner,
    bottomRightCorner,
  ];
  const xs = corners.map((p) => p.x);
  const ys = corners.map((p) => p.y);
  const pad = Math.ceil(
    Math.max(
      Math.max(...xs) - Math.min(...xs),
      Math.max(...ys) - Math.min(...ys),
    ) * 0.06,
  );
  const left = Math.max(0, Math.floor(Math.min(...xs)) - pad);
  const top = Math.max(0, Math.floor(Math.min(...ys)) - pad);
  return {
    left,
    top,
    width: Math.min(width, Math.ceil(Math.max(...xs)) + pad) - left,
    height: Math.min(height, Math.ceil(Math.max(...ys)) + pad) - top,
  };
}

export async function redactCode(
  image: Buffer,
  box: NonNullable<ReturnType<typeof scanInvitation>>,
) {
  const { left, top, width, height } = box;
  return sharp(image)
    .composite([
      {
        input: { create: { width, height, channels: 3, background: "white" } },
        left,
        top,
      },
    ])
    .jpeg()
    .toBuffer();
}
