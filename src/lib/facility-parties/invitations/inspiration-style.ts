import sharp from "sharp";
import { parseRequestedColors, relativeLuminance } from "./library/colors";

import type { InspirationStyle } from "./theme-search";

function motif(text: string): InspirationStyle["pattern"] | undefined {
  if (/\b(minimal(?:ist)?|simple|plain|clean|(?:no|without) (?:stars?|confetti|pattern|bursts?))\b/i.test(text)) return "minimal";
  if (/\b(confetti|streamers?|balloons?)\b/i.test(text)) return "confetti";
  if (/\b(stars?|starry|space|galaxy|sparkles?|magic|princess|unicorns?)\b/i.test(text)) return "stars";
  if (/\b(bursts?|starburst|lightning|comic|action|fortnite|games?|gamers?|gaming|arcade)\b/i.test(text)) return "burst";
}

// Keep colors in the order the user named them. The library lookup normally sorts by dictionary order.
function namedPalette(text: string) {
  const words = text.toLowerCase().replace(/\b(?:no|without|avoid|not)\s+\S+/g, " ").match(/#[a-f0-9]{6}\b|[a-z]+/g) ?? [];
  return [...new Set(words.flatMap(word => parseRequestedColors(word)))];
}

function distinct(a: string, b: string) {
  const left = Buffer.from(a.slice(1), "hex");
  const right = Buffer.from(b.slice(1), "hex");
  return Math.hypot(left[0] - right[0], left[1] - right[1], left[2] - right[2]) > 75;
}

async function samplePalette(reference: Buffer) {
  const pixels = await sharp(reference, { limitInputPixels: 24_000_000 })
    .resize(48, 48, { fit: "fill", kernel: "nearest" }).toColourspace("srgb").removeAlpha().raw().toBuffer();
  // Group JPEG noise into 32-level channel bands. Favor colorful subjects over blank backgrounds.
  const buckets = new Map<number, { color: string; score: number }>();
  for (let i = 0; i < pixels.length; i += 3) {
    const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
    const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    const bucket = buckets.get(key) ?? { color: "#" + pixels.toString("hex", i, i + 3), score: 0 };
    bucket.score += 6 + Math.max(r, g, b) - Math.min(r, g, b);
    buckets.set(key, bucket);
  }
  return [...buckets.values()].sort((a, b) => b.score - a.score).map(bucket => bucket.color);
}

export async function inspirationStyle(reference: Buffer, theme: string, description: string): Promise<InspirationStyle> {
  const sampled = await samplePalette(reference);
  const requested = namedPalette(description);
  const colors = requested.length ? requested : namedPalette(theme);
  const primary = colors[0] ?? sampled[0];
  const secondary = colors[1] ?? sampled.find(color => distinct(primary, color))
    ?? (relativeLuminance(primary) < 0.3 ? "#F8FAFC" : "#1E293B");
  return {
    primary: primary.toUpperCase(),
    secondary: secondary.toUpperCase(),
    pattern: motif(description) ?? motif(theme) ?? "confetti",
  };
}
