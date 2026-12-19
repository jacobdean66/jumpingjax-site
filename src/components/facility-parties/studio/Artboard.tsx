"use client";
/* eslint-disable @next/next/no-img-element */
import { useId, type PointerEventHandler } from "react";
import {useInvitationQr} from "../InvitationQrSource";
import type { Layer, Project } from "@/lib/facility-parties/invitations/studio";
import { birthdayLine } from "@/lib/facility-parties/invitations/details";
import { FACILITY_INVITATION_VENUE as venue } from "@/lib/facility-parties/invitations/snapshot";
import { approvedSourceArtworkSrc } from "@/lib/facility-parties/invitations/approved-artwork";
import type { PartyInvitationCardProps as Card } from "../PartyInvitationCard";
export function photo(card: Card) {
  return (
    card.snapshot.confirmedTheme?.imagePath ||
    approvedSourceArtworkSrc(card.snapshot.sourceText) ||
    ""
  );
}
export function wording(card: Card, value: string) {
  const d = card.snapshot.details;
  const data: Record<string, string> = {
    name: card.childName,
    age: card.childAge,
    birthday: birthdayLine(card.childAge, d),
    date: card.dateLabel,
    time: card.timeLabel,
    greeting: d?.greeting ?? "You’re invited",
    venue: d?.venueName ?? venue.name,
    address: [d?.address ?? venue.address, d?.venuePhone ?? venue.phone]
      .filter(Boolean)
      .join(" · "),
    contact: card.customerPhone
      ? (d?.contactLabel ?? "Party contact") + " " + card.customerPhone
      : "",
    qr: d?.qrCaption ?? "Scan to check in",
  };
  return value.replace(/\{(\w+)\}/g, (token, key) => data[key] ?? token);
}
function path(points: number[][] = []) {
  return points.length
    ? "M" + points.map((pt) => pt.join(" ")).join(" L") + " l0.01 0"
    : "";
}
function Item({
  l,
  id,
  card,
  editing,
}: {
  l: Layer;
  id: string;
  card: Card;
  editing: boolean;
}) {
  const { w, h } = l,
    src =
      l.kind === "photo"
        ? photo(card)
        : l.kind === "logo"
          ? "/logo.png"
          : l.src;
  const fill = l.end ? "url(#" + id + "g)" : l.fill;
  const paint = {
    fill,
    stroke: l.stroke,
    strokeWidth: l.outline,
    paintOrder: "stroke",
  };
  const text = wording(card, l.text);
  const x = l.align === "middle" ? w / 2 : l.align === "end" ? w : 0;
  const sharp = l.sharp;
  const light = l.brightness * 2 ** l.exposure;
  const offset = (1 - l.contrast) / 2;
  const adjusted = light !== 1 || l.contrast !== 1 || l.saturation !== 1 || l.blur > 0 || sharp > 0;
  const size = Math.max(
    6,
    Math.min(
      l.size,
      h * 0.9,
      w /
        Math.max(
          1,
          Array.from(text).reduce(
            (n, c) =>
              n +
              (l.font === "Courier New"
                ? 0.62
                : /[ il.,!:'|]/.test(c)
                  ? 0.3
                  : /[MW@]|[^\x00-\xff]/.test(c)
                    ? 0.95
                    : /[A-Z]/.test(c)
                      ? 0.74
                      : 0.58),
            0,
          ),
        ),
    ),
  );
  const pts = Array.from({ length: 10 }, (_, i) =>
    [
      w / 2 + Math.sin((i * Math.PI) / 5) * w * (i % 2 ? 0.23 : 0.5),
      h / 2 - Math.cos((i * Math.PI) / 5) * h * (i % 2 ? 0.23 : 0.5),
    ].map(n => n.toFixed(3)).join(","),
  ).join(" ");
  return (
    <>
      <defs>
        <linearGradient id={id + "g"} x2="1" y2="1">
          <stop stopColor={l.fill} />
          <stop offset="1" stopColor={l.end} />
        </linearGradient>
        <clipPath id={id + "c"}>
          <rect width={w} height={h} />
        </clipPath>
        <path
          id={id + "t"}
          d={
            "M0 " +
            h / 2 +
            " Q" +
            w / 2 +
            " " +
            (h / 2 - l.curve * 2) +
            " " +
            w +
            " " +
            h / 2
          }
        />
        {l.erasures?.length ? (
          <mask id={id + "m"}>
            <rect width={w} height={h} fill="white" />
            {l.erasures.map((e, i) => (
              <path
                key={i}
                d={path(e.points)}
                stroke={e.restore ? "white" : "black"}
                strokeWidth={e.width}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            ))}
          </mask>
        ) : null}
        {/* WebKit ignores CSS filter chains on SVG image nodes. Use one
            SVG pipeline for the editor, saved invitation and raster exports. */}
        {adjusted && (
          <filter id={id + "s"} colorInterpolationFilters="sRGB">
            {(light !== 1 || l.contrast !== 1) && (
              <feComponentTransfer>
                <feFuncR type="linear" slope={light * l.contrast} intercept={offset}/>
                <feFuncG type="linear" slope={light * l.contrast} intercept={offset}/>
                <feFuncB type="linear" slope={light * l.contrast} intercept={offset}/>
              </feComponentTransfer>
            )}
            {l.saturation !== 1 && <feColorMatrix type="saturate" values={String(l.saturation)}/>}
            {l.blur > 0 && <feGaussianBlur stdDeviation={l.blur}/>}
            {sharp > 0 && <feConvolveMatrix
              preserveAlpha="true"
              order="3"
              kernelMatrix={[
                0,
                -sharp,
                0,
                -sharp,
                1 + 4 * sharp,
                -sharp,
                0,
                -sharp,
                0,
              ].join(" ")}
            />}
          </filter>
        )}
        {l.shadow !== "none" && (
          <filter id={id+"shadow"} x="-60%" y="-60%" width="220%" height="220%" colorInterpolationFilters="sRGB">
            {l.shadow === "shadow"
              ? <feDropShadow dx="3" dy="6" stdDeviation="6" floodColor="#000000" floodOpacity=".4"/>
              : <feDropShadow dx="0" dy="0" stdDeviation="12" floodColor={l.fill}/>}
          </filter>
        )}
      </defs>
      <g
        mask={l.erasures?.length ? "url(#" + id + "m)" : undefined}
        opacity={l.opacity}
        transform={l.flip ? "translate(" + w + " 0) scale(-1 1)" : undefined}
        filter={l.shadow === "none" ? undefined : "url(#"+id+"shadow)"}
      >
        {l.kind === "text" ? (
          <text
            {...paint}
            x={l.curve ? undefined : x}
            y={l.curve ? undefined : h / 2}
            dominantBaseline="central"
            textAnchor={l.align}
            fontFamily={l.font + ", sans-serif"}
            fontWeight={l.bold ? 800 : 400}
            fontStyle={l.italic ? "italic" : "normal"}
            fontSize={size}
            letterSpacing={l.spacing}
          >
            {l.curve ? (
              <textPath href={"#" + id + "t"} startOffset={l.align==="start"?"0%":l.align==="end"?"100%":"50%"}>
                {text}
              </textPath>
            ) : (
              text
            )}
          </text>
        ) : l.kind === "ink" ? (
          <g fill="none" strokeLinecap="round" strokeLinejoin="round">
            {l.outline>0 && <path d={path(l.points)} stroke={l.stroke} strokeWidth={l.size+2*l.outline}/>}
            <path d={path(l.points)} stroke={fill} strokeWidth={l.size}/>
          </g>
        ) : l.kind === "ellipse" ? (
          <ellipse {...paint} cx={w / 2} cy={h / 2} rx={w / 2} ry={h / 2} />
        ) : l.kind === "star" ? (
          <polygon {...paint} points={pts} />
        ) : l.kind === "banner" ? (
          <path
            {...paint}
            d={`M0 0 H${w} L${w * 0.86} ${h / 2} L${w} ${h} H0 L${w * 0.14} ${h / 2}Z`}
          />
        ) : l.kind === "bubble" ? (
          <path
            {...paint}
            d={`M0 0 H${w} V${h * 0.8} H${w * 0.38} L${w * 0.16} ${h} V${h * 0.8} H0Z`}
          />
        ) : l.kind === "box" ? (
          <rect {...paint} width={w} height={h} rx={16} />
        ) : src ? (
          <g clipPath={"url(#" + id + "c)"}>
            <g filter={adjusted ? "url(#" + id + "s)" : undefined}>
              <image
                data-main-photo={l.kind==="photo" && l.opacity>0 ? "true":undefined}
                href={src}
                width={w * l.zoom}
                height={h * l.zoom}
                x={((1 - l.zoom) * w * (1 - l.panX)) / 2}
                y={((1 - l.zoom) * h * (1 - l.panY)) / 2}
                preserveAspectRatio={l.stretch ? "none" : l.cover ? "xMidYMid slice" : "xMidYMid meet"}
              />
            </g>
          </g>
        ) : editing ? (
          <text
            x={w / 2}
            y={h / 2}
            fontSize={32}
            textAnchor="middle"
            fill="#04557d"
          >
            + Add picture
          </text>
        ) : null}
      </g>
    </>
  );
}
export function Artboard({
  project: p,
  card,
  selected = -1,
  editing = false,
  onDown,
  grid = false,
}: {
  project: Project;
  card: Card;
  selected?: number;
  editing?: boolean;
  onDown?: PointerEventHandler<SVGSVGElement>;
  grid?: boolean;
}) {
  const id = "art" + useId().replace(/[^a-zA-Z0-9]/g, "");
  const src = useInvitationQr(card.waiverUrl,true)??card.qrUrl;
  return (
    <div
      data-artboard=""
      style={{
        position: "relative",
        width: "100%",
        aspectRatio: "3 / 2",
        margin: "auto",
        maxHeight: card.sheetMode ? "100%" : undefined,
      }}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 1200 800"
        width="100%"
        height="100%"
        style={{
          display: "block",
          touchAction: editing ? "none" : undefined,
          userSelect: "none",
        }}
        onPointerDown={onDown}
      >
        <defs>
          <linearGradient id={id} x2="1" y2="1">
            <stop stopColor={p.paper} />
            <stop offset="1" stopColor={p.gradient ?? p.paper} />
          </linearGradient>
        </defs>
        <rect width="1200" height="800" fill={"url(#" + id + ")"} />
        {p.layers.map((l, i) =>
          l.hidden ? null : (
            <g
              key={i}
              data-layer={i}
              transform={`translate(${l.x} ${l.y}) rotate(${l.rotation} ${l.w / 2} ${l.h / 2})`}
              style={{
                pointerEvents: editing && l.locked ? "none" : undefined,
              }}
            >
              <Item l={l} id={id + "L" + i} card={card} editing={editing} />
              {editing && (
                <rect
                  width={l.w}
                  height={l.h}
                  fill="transparent"
                  stroke={selected === i ? "#0068ed" : "none"}
                  strokeWidth={4}
                  strokeDasharray="12 6"
                />
              )}
              {editing && selected === i && !l.locked && (
                <circle
                  data-scale=""
                  cx={l.x+l.w>=1180 ? l.w-26 : l.w}
                  cy={l.y+l.h>=780 ? l.h-26 : l.h}
                  r="29"
                  fill="#0068ed"
                  stroke="white"
                  strokeWidth="5"
                />
              )}
            </g>
          ),
        )}
        {grid && (
          <path
            data-grid=""
            d="M600 0V800M0 400H1200"
            stroke="#0276b5"
            strokeWidth="3"
            strokeDasharray="10 10"
            pointerEvents="none"
          />
        )}
      </svg>
      {src && (
        <a
          href={editing ? undefined : card.waiverUrl}
          style={{
            position: "absolute",
            left: "79.166667%",
            top: "65%",
            width: "18.333333%",
            pointerEvents: editing ? "none" : undefined,
          }}
        >
          <img
            src={src}
            alt="Party check-in"
            data-invitation-qr="true"
            style={{ width: "100%", height: "auto", background: "white" }}
          />
        </a>
      )}
    </div>
  );
}
