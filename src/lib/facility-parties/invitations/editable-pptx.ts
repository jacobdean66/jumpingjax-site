import sharp from "sharp";
import jsQR from "jsqr";
import { birthdayLine } from "./details";
import { invitationPalette } from "./invitation-palette";
import path from "node:path";
import { assertInvitationArtwork } from "./artwork-policy";

import PptxGenJS from "pptxgenjs";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import { pickReadableTextColor } from "./contrast";
import { invitationArtworkBucket } from "./artwork-bucket";

import { agentPrintArtworkSrc, approvedArtworkSrc } from "./approved-artwork";
import { INVITATION_AGENT_STANDARD } from "./agent";
import { buildInvitationCopy } from "./content";
import { composeLibraryInvitation } from "./library/compose";
import { buildQrCodeImageUrl, normalizeInvitationQuantity } from "../invitations";
import {
  FACILITY_INVITATION_VENUE,
  type InvitationSnapshot,
} from "./snapshot";

export type EditableInvitationPptxInput = {
  snapshot: InvitationSnapshot;
  childName: string;
  childAge: string;
  customerPhone?: string;
  dateLabel: string;
  timeLabel: string;
  qrUrl?: string;
  waiverUrl?: string;
  invitationQuantity: number;
};

const PAGE_WIDTH = 11;
const PAGE_HEIGHT = 8.5;
const PRINT_SAFE_MARGIN = INVITATION_AGENT_STANDARD.printSafeMarginInches;
const INVITE_WIDTH = (PAGE_WIDTH - PRINT_SAFE_MARGIN * 2) / 2;
const INVITE_HEIGHT = (PAGE_HEIGHT - PRINT_SAFE_MARGIN * 2) / 2;

function publicAssetPath(src: string): string {
  return path.join(process.cwd(), "public", src.replace(/^\/+/, ""));
}

function pptxColor(value: string, fallback: string): string {
  const normalized = value.replace(/^#/, "").toUpperCase();
  return /^[0-9A-F]{6}$/.test(normalized) ? normalized : fallback;
}

async function imageDataUri(url: string | undefined): Promise<string | null> {
  if (!url) return null;
  try {
    const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(10_000) });
    if (!response.ok) return null;
    const mime = response.headers.get("content-type")?.split(";")[0];
    if (!mime || !["image/png", "image/jpeg"].includes(mime)) return null;
    const buffer = Buffer.from(await response.arrayBuffer());
    if (!buffer.length || buffer.length > 1_000_000) return null;
    return `data:${mime};base64,${buffer.toString("base64")}`;
  } catch {
    return null;
  }
}

function addConfirmedInvitation(pptx: PptxGenJS, slide: PptxGenJS.Slide, input: EditableInvitationPptxInput, x:number, y:number, artwork:string, qr:string|null) {
  const variant=input.snapshot.optionIndex%3;
  const background='FFFFFF';
  const palette = invitationPalette(input.snapshot.confirmedTheme?.inspiration);
  const accent = palette ? pptxColor(palette.ink, "172033") : variant === 2 ? "14738B" : "75508E";
  slide.addShape(pptx.ShapeType.rect,{x,y,w:INVITE_WIDTH,h:INVITE_HEIGHT,line:{color:background,transparency:100},fill:{color:background}});
  if (palette) {
    const width = INVITE_WIDTH - 0.6;
    const stripe = (left: number, w: number, color: string) => slide.addShape(pptx.ShapeType.rect, {
      x: x + 0.3 + left, y: y + 0.08, w, h: 0.05,
      line: { transparency: 100 }, fill: { color: pptxColor(color, accent) },
    });
    stripe(0, width * 0.68, palette.primary);
    stripe(width * 0.68, width * 0.32, palette.secondary);
  }
  const copy=buildInvitationCopy({childName:input.childName,childAge:input.childAge,customerPhone:input.customerPhone,dateLabel:input.dateLabel,timeLabel:input.timeLabel,themeText:input.snapshot.sourceText,customHeadline:input.snapshot.customHeadline});
  const textX=x+(variant===1?3.0:0.3);
  slide.addImage({path:publicAssetPath('/logo.png'),x:textX,y:y+0.18,w:0.95,h:0.43,sizing:{type:'contain',w:0.95,h:0.43}});
  slide.addText(input.snapshot.customHeadline ? copy.headline : copy.childName,{x:variant===2?x+1.4:textX,y:y+0.7*(variant===2?0.4:1),w:variant===2?3.75:2.2,h:0.75,fontSize:23,bold:true,fontFace:'Aptos Display',color:'172033',fit:'shrink',margin:0,align:variant===2?'center':'left'});
  slide.addText(birthdayLine(input.childAge,input.snapshot.details).toUpperCase(),{x:variant===2?x+1.4:textX,y:y+(variant===2?0.97:1.5),w:variant===2?3.75:2.2,h:0.3,fontSize:13,bold:true,fontFace:'Aptos',color:accent,fit:'shrink',margin:0,align:variant===2?'center':'left'});
  const imageX=x+(variant===1?0.25:variant===2?0.3:2.85), imageY=y+(variant===2?1.35:0.18), imageW=variant===2?4.9:2.35, imageH=variant===2?1.5:2.2;
  slide.addImage({data:artwork,altText:input.snapshot.confirmedTheme?.label,x:imageX,y:imageY,w:imageW,h:imageH,sizing:{type:'contain',w:imageW,h:imageH}});
  const footerY=y+(variant===2?3.0:2.6);
  slide.addText(copy.dateLabel+'\n'+copy.timeLabel,{x:x+0.3,y:footerY,w:3.7,h:0.48,fontSize:variant===2?10:12,bold:true,color:'172033',fit:'shrink',margin:0});
  slide.addText([input.snapshot.details?.venueName ?? FACILITY_INVITATION_VENUE.name,input.snapshot.details?.address ?? FACILITY_INVITATION_VENUE.address,input.snapshot.details?.venuePhone].filter(Boolean).join(' • ')+(copy.customerPhone?'\n'+(input.snapshot.details?.contactLabel ?? 'Party contact')+': '+copy.customerPhone:''),{x:x+0.3,y:footerY+0.5,w:3.7,h:variant===2?0.54:0.8,fontSize:10.5,color:'172033',fit:'shrink',margin:0});
  if (qr) {
    const qrTop = y + (palette ? INVITE_HEIGHT - 1.36 : 3.02);
    slide.addImage({data:qr,altText:'Party RSVP and guest list',x:x+4.2,y:qrTop,w:0.9,h:0.9,...(input.waiverUrl?{hyperlink:{url:input.waiverUrl.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;')}}:{})});
    slide.addText(input.snapshot.details?.qrCaption ?? 'Check in as soon as you know you’re coming', {
      x:x+4.05, y:qrTop+0.93, w:1.2, h:0.35, fontSize:7, align:'center', margin:0, color:'172033', fit:'shrink',
    });
  }
}

function addInvitation(
  pptx: PptxGenJS,
  slide: PptxGenJS.Slide,
  input: EditableInvitationPptxInput,
  x: number,
  y: number,
  qrData: string | null,
  confirmedArtworkData: string | null,
) {
  if (input.snapshot.confirmedTheme && confirmedArtworkData) {
    addConfirmedInvitation(pptx, slide, input, x, y, confirmedArtworkData, qrData);
    return;
  }
  const composed = composeLibraryInvitation({
    themeId: input.snapshot.themeId,
    optionIndex: input.snapshot.optionIndex,
    artworkVariant: input.snapshot.artworkVariant,
    colorHint: input.snapshot.colorHint,
  });
  const artworkSrc =
    agentPrintArtworkSrc(input.snapshot.themeId, input.snapshot.sourceText) ??
    approvedArtworkSrc(input.snapshot.themeId, input.snapshot.sourceText);
  const artworkPath = artworkSrc ? publicAssetPath(artworkSrc) : null;
  const background = "FFFEF8";
  const accent = pptxColor(input.snapshot.confirmedTheme ? pickReadableTextColor("#fffef8", composed.palette.accent) : composed.palette.accent, "0F172A");
  const copy = buildInvitationCopy({
    ...input.snapshot.details,
    customHeadline: input.snapshot.customHeadline,
    childName: input.childName,
    childAge: input.childAge,
    customerPhone: input.customerPhone,
    dateLabel: input.dateLabel,
    timeLabel: input.timeLabel,
    themeText: input.snapshot.sourceText || composed.themeLabel,
  });

  slide.addShape(pptx.ShapeType.rect, {
    x,
    y,
    w: INVITE_WIDTH,
    h: INVITE_HEIGHT,
    line: { color: background, transparency: 100 },
    fill: { color: background },
  });

  if (artworkPath || confirmedArtworkData) {
    slide.addImage({
      ...(confirmedArtworkData ? { data: confirmedArtworkData } : { path: artworkPath! }),
      x: x + 2.7,
      y: y + 0.08,
      w: 2.65,
      h: 2.35,
      sizing: { type: "contain", w: 2.65, h: 2.35 },
    });
  }

  slide.addShape(pptx.ShapeType.rect, {
    x,
    y: y + 2.05,
    w: INVITE_WIDTH,
    h: INVITE_HEIGHT - 2.05,
    line: { color: "FFFFFF", transparency: 100 },
    fill: { color: "FFFFFF", transparency: 100 },
  });
  slide.addShape(pptx.ShapeType.roundRect, {
    x: x + 0.22,
    y: y + 0.2,
    w: 3.72,
    h: 0.96,
    rectRadius: 0.06,
    line: { color: "FFFFFF", transparency: 100 },
    fill: { color: "FFFFFF", transparency: 100 },
  });
  slide.addText(input.snapshot.customHeadline ? copy.headline : copy.childName, {
    x: x + 0.36,
    y: y + 0.3,
    w: 3.4,
    h: 0.36,
    margin: 0,
    color: "111827",
    fontFace: "Aptos Display",
    fontSize: 23,
    bold: true,
    fit: "shrink",
    breakLine: false,
  });
  slide.addText(
    birthdayLine(input.childAge, input.snapshot.details).toUpperCase(),
    {
      x: x + 0.36,
      y: y + 0.69,
      w: 3.4,
      h: 0.24,
      margin: 0,
      color: accent,
      fontFace: "Aptos",
      fontSize: 13,
      bold: true,
      charSpacing: 1.5,
      fit: "shrink",
    },
  );

  slide.addText(copy.dateLabel, {
    x: x + 0.3,
    y: y + 2.2,
    w: 3.7,
    h: 0.3,
    margin: 0,
    color: "111827",
    fontFace: "Aptos",
    fontSize: 15,
    bold: true,
    fit: "shrink",
  });
  slide.addText(copy.timeLabel, {
    x: x + 0.3,
    y: y + 2.53,
    w: 3.7,
    h: 0.28,
    margin: 0,
    color: "111827",
    fontFace: "Aptos",
    fontSize: 14,
    bold: true,
    fit: "shrink",
  });
  slide.addText(`${copy.venueLine}${copy.customerPhone ? `\n${input.snapshot.details?.contactLabel ?? "Party contact"}: ${copy.customerPhone}` : ""}`, {
    x: x + 0.3,
    y: y + 2.88,
    w: 3.62,
    h: 0.7,
    margin: 0,
    color: "1F2937",
    fontFace: "Aptos",
    fontSize: 10.5,
    bold: true,
    breakLine: false,
    fit: "shrink",
  });

  if (qrData) {
    slide.addText(input.snapshot.details?.qrCaption ?? "Check in as soon as you know you’re coming", {
      x: x + 4.04,
      y: y + 2.82,
      w: 1.13,
      h: 0.2,
      margin: 0,
      align: "center",
      color: "111827",
      fontFace: "Aptos",
      fontSize: 8,
      bold: true,
    });
    slide.addImage({
      data: qrData,
      altText: "Party check-in and guest list QR code",
      // PptxGenJS image hyperlinks are inserted directly into relationship XML.
      ...(input.waiverUrl ? { hyperlink: { url: input.waiverUrl.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;") } } : {}),
      x: x + 4.17,
      y: y + 3.03,
      w: 0.82,
      h: 0.82,
    });
  }
}

export async function buildEditableInvitationPptx(
  input: EditableInvitationPptxInput,
): Promise<Uint8Array> {
  assertInvitationArtwork(input.snapshot);
  const quantity = normalizeInvitationQuantity(input.invitationQuantity);
  const qrUrl = input.waiverUrl ? buildQrCodeImageUrl(input.waiverUrl, 300) : input.qrUrl;
  const qrData = await imageDataUri(qrUrl);
  if (qrUrl && !qrData) throw new Error("The party QR code could not be loaded. Please retry the download.");
  if (input.waiverUrl && qrData) {
    const { data, info } = await sharp(Buffer.from(qrData.split(",")[1], "base64"), {limitInputPixels: 1000000}).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const pixels = new Uint8ClampedArray(data.buffer, data.byteOffset, data.length);
    if (jsQR(pixels,info.width,info.height)?.data !== input.waiverUrl) throw Error("The party QR code could not be verified.");
  }
  let confirmedArtworkData: string | null = null;
  if (input.snapshot.confirmedTheme) {
    const id = input.snapshot.confirmedTheme.imagePath.split("/").pop();
    if (!id || !/^[a-f0-9]{64}$/.test(id)) throw new Error("Invalid confirmed invitation artwork.");
    const { data, error } = await createServiceRoleClient().storage.from(invitationArtworkBucket()).download(`${id}.png`);
    if (error || !data) throw new Error("The confirmed theme picture could not be loaded. Please retry the download.");
    confirmedArtworkData = `data:image/png;base64,${Buffer.from(await data.arrayBuffer()).toString("base64")}`;
  }
  const pptx = new PptxGenJS();
  pptx.defineLayout({ name: "LETTER_LANDSCAPE", width: PAGE_WIDTH, height: PAGE_HEIGHT });
  pptx.layout = "LETTER_LANDSCAPE";
  pptx.author = "Jumping Jax";
  pptx.company = "Jumping Jax";
  pptx.subject = "Editable four-up birthday invitations";
  pptx.title = `${input.childName || "Birthday"} invitations`;
  pptx.theme = {
    headFontFace: "Aptos Display",
    bodyFontFace: "Aptos",
  };

  for (let pageIndex = 0; pageIndex < quantity / 4; pageIndex += 1) {
    const slide = pptx.addSlide();
    slide.background = { color: "FFFFFF" };
    addInvitation(pptx, slide, input, PRINT_SAFE_MARGIN, PRINT_SAFE_MARGIN, qrData, confirmedArtworkData);
    addInvitation(
      pptx,
      slide,
      input,
      PRINT_SAFE_MARGIN + INVITE_WIDTH,
      PRINT_SAFE_MARGIN,
      qrData,
      confirmedArtworkData,
    );
    addInvitation(
      pptx,
      slide,
      input,
      PRINT_SAFE_MARGIN,
      PRINT_SAFE_MARGIN + INVITE_HEIGHT,
      qrData,
      confirmedArtworkData,
    );
    addInvitation(
      pptx,
      slide,
      input,
      PRINT_SAFE_MARGIN + INVITE_WIDTH,
      PRINT_SAFE_MARGIN + INVITE_HEIGHT,
      qrData,
      confirmedArtworkData,
    );
    slide.addNotes(
      `[Sources]\n- Theme artwork: ${input.snapshot.confirmedTheme?.sourceUrl ?? "Jumping Jax approved local invitation asset"}.\n- Booking details: Jumping Jax facility booking record.`,
    );
  }

  const output = await pptx.write({ outputType: "uint8array", compression: true });
  return output as Uint8Array;
}

export function editableInvitationFileName(childName: string): string {
  const safe = childName
    .trim()
    .replace(/[^a-z0-9]+/gi, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();
  return `${safe || "birthday"}-editable-invitations.pptx`;
}
