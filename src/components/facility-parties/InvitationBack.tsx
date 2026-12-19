import { EnvelopeBack } from "./EnvelopeBack";
import type { EnvelopeParty } from "@/lib/facility-parties/invitations/envelope";
import {
  backColors,
  defaultBack,
  type BackDesign,
} from "@/lib/facility-parties/invitations/back";

export function InvitationBack({
  guestUrl,
  image,
  design = defaultBack,
  party,
}: {
  guestUrl: string;
  image: string;
  design?: BackDesign;
  party?: EnvelopeParty;
}) {
  if (design.layout !== "simple" && party)
    return <EnvelopeBack {...{ guestUrl, image, design, party }} />;
  const slash = guestUrl.lastIndexOf("/") + 1;
  const slug = guestUrl.slice(slash);
  return (
    <div
      className="flex h-full w-full flex-col items-center justify-center bg-white text-center font-bold text-indigo-950"
      style={{
        containerType: "size",
        fontFamily: "Fredoka, sans-serif",
        lineHeight: 1.12,
        overflowWrap: "anywhere",
      }}
    >
      <p
        className="max-w-[96%] text-balance"
        style={{
          fontSize:
            design.heading.length > 18
              ? "min(5.4cqw, 6cqh)"
              : "min(7cqw, 8cqh)",
          color:
            design.color === "Auto"
              ? (party?.accents[0] ?? backColors.Berry)
              : backColors[design.color],
        }}
      >
        ★ {design.heading} ★
      </p>
      <p
        className="max-w-[91%] text-balance"
        style={{ fontSize: "min(4.4cqw, 5cqh)", margin: "2cqh 0" }}
      >
        {design.message}
      </p>
      <a
        href={guestUrl}
        className="max-w-[96%] text-indigo-800"
        style={{
          fontSize:
            slug.length > 27 ? "min(3.65cqw, 5cqh)" : "min(4.7cqw, 6cqh)",
        }}
      >
        {guestUrl.slice(0, slash).replace("https://", "")}
        <br />
        {slug}
      </a>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={image}
        data-guest-qr="true"
        alt="Scan for the party guest list"
        style={{ width: "min(33cqw, 32cqh)" }}
      />
      <p style={{ fontSize: "min(3.6cqw, 4.5cqh)" }}>RSVP to view the list</p>
    </div>
  );
}
