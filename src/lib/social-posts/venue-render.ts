import { partyCast } from "./party-cast";
import sharp from "sharp";
import { join } from "node:path";
import { facilityPhoto } from "./play-scene";

// The plate is always drawn from local assets, never from a prediction.
export async function venuePlate(width: number) {
  const height = width * 16 / 9;
  const top = (height - width * 3 / 4) / 2;
  const room = await sharp(join(process.cwd(), "public", facilityPhoto)).resize(width).png().toBuffer();
  const logo = await sharp(join(process.cwd(), "public/logo.png")).resize(Math.round(width * .7)).png().toBuffer();
  const footer = await sharp(join(process.cwd(), "public/marketing/venue-footer.svg")).resize(width).png().toBuffer();
  return sharp({ create: { width, height, channels: 3, background: "#102541" } })
    .composite([{ input: room, left: 0, top }, { input: logo, left: Math.round(width * .15), top: Math.round(width * .09) },
      { input: footer, top: top + width * 3 / 4, left: 0 }]).png().toBuffer();
}

export const castWidth = 480;
export const castHeight = 270;
export const frameSize = castWidth * castHeight * 3;

// Keep the overlay inside the foreground of this particular play-floor photograph.
// Require an open green border and gaps. Discard a bad matte instead of using a full AI frame.
export function overlayPeople(plate: Buffer, width: number, rgb: Buffer, cartoon = false) {
  if (rgb.length !== frameSize) throw new Error("Incomplete foreground");
  const result = Buffer.from(plate);
  const w = Math.round(width * .6), h = Math.round(w * 9 / 16);
  const x0 = Math.round(width * .24), y0 = Math.round(width * (8/9 + .16)) - h;
  let solid = 0, border = 0, spill = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = 3 * (Math.floor(y * castHeight / h) * castWidth + Math.floor(x * castWidth / w));
      const r = rgb[i], g = rgb[i+1], b = rgb[i+2];
      const excess = g - Math.max(r, b);
      const alpha = Math.min(1, Math.max(0, (65 - excess) / 50));
      if (x < 3 || x >= w-3 || y < 3 || y >= h-3) {
        border++;
        if (alpha > .1 || g < 110) spill++;
      }
      if (!alpha) continue;
      solid += alpha;
      const j = ((y+y0)*width+x+x0)*3;
      if (cartoon) {
        // Ink the silhouette and quantize only the people, leaving the room untouched.
        let ink = false;
        for (const offset of [-6,6,-6*castWidth,6*castWidth]) {
          const k = i+offset;
          if (rgb[k+1] - Math.max(rgb[k], rgb[k+2]) > 65) ink = true;
        }
        for (let c=0; c<3; c++) {
          const tone = ink ? 24 : Math.round(rgb[i+c]/51)*51;
          result[j+c] = Math.round(tone*alpha + (1-alpha)*plate[j+c]);
        }
        continue;
      }
      result[j] = Math.round(r*alpha + (1-alpha)*plate[j]);
      result[j+1] = Math.round((g-Math.max(0,excess))*alpha + (1-alpha)*plate[j+1]);
      result[j+2] = Math.round(b*alpha + (1-alpha)*plate[j+2]);
    }
  }
  if (spill > border * .025 || solid < w*h*.04 || solid > w*h*.51) throw new Error("Unusable people layer");
  return result;
}

export async function venueImage(bytes: Buffer, cartoon = false) {
  const cast = await sharp(bytes, { limitInputPixels: 16000000 }).removeAlpha().toColourspace("srgb")
    .resize(castWidth*2,castHeight*2,{fit:"fill"}).png().toBuffer();
  const rgb = await sharp(cast).resize(castWidth,castHeight).raw().toBuffer();
  const plate = await sharp(await venuePlate(1080)).removeAlpha().raw().toBuffer();
  const image = await sharp(overlayPeople(plate,1080,rgb,cartoon), { raw:{width:1080,height:1920,channels:3} }).png().toBuffer();
  return { image, cast };
}

export function partyFrame(plate: Buffer, width: number, notes: string, time = 0) {
  return sharp(plate).composite([{ input: Buffer.from(partyCast(notes,time,width)), gravity:"center" }]);
}

// Reuse a reviewed transparent group instead of asking a model to draw a keyable background.
export async function gameDayImage() {
  const group = await sharp(join(process.cwd(),"public/marketing/game-day-group.webp")).resize(820).png().toBuffer();
  const cast = await sharp({create:{width:960,height:540,channels:3,background:"#00ff00"}})
    .composite([{input:group,left:70,top:10}]).png().toBuffer();
  const foreground = await sharp(group).resize(554).png().toBuffer();
  const image = await sharp(await venuePlate(1080)).composite([{input:foreground,left:306,top:774}]).png().toBuffer();
  return {cast,image};
}
