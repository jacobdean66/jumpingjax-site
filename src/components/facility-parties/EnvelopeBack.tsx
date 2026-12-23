/* eslint-disable @next/next/no-img-element */
import { type CSSProperties } from "react";
import {
  backColors,
  type BackDesign,
} from "@/lib/facility-parties/invitations/back";
import {
  stampText,
  type EnvelopeParty,
} from "@/lib/facility-parties/invitations/envelope";

function CupcakeSeal() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 100 100"
      style={{
        position: "absolute",
        left: "50%",
        top: "44%",
        transform: "translate(-50%,-50%)",
        width: "min(18cqw,18cqh)",
        filter: "drop-shadow(0 .6cqh .4cqh #23355230)",
      }}
    >
      <circle cx="50" cy="50" r="48" fill="white" />
      <circle cx="50" cy="50" r="44" fill="var(--accent)" />
      <circle
        cx="50"
        cy="50"
        r="39"
        fill="none"
        stroke="white"
        strokeWidth="1.6"
        strokeDasharray="3 3"
      />
      <path
        d="M29 52H71L65 75H35Z"
        fill="#ffca4b"
        stroke="white"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path
        d="M41 54L44 72M50 54V72M59 54L56 72"
        stroke="#ef872a"
        strokeWidth="3"
      />
      <path
        d="M27 50Q26 43 34 41Q31 32 44 31L53 24Q56 30 63 32Q71 34 67 41Q76 43 73 51Q69 57 62 53Q55 59 50 53Q43 59 37 53Q31 57 27 50"
        fill="#fff6e8"
      />
      <circle
        cx="51"
        cy="26"
        r="6"
        fill="#fa4969"
        stroke="white"
        strokeWidth="2"
      />
      <path
        d="M37 45l3 2M47 38l4 2M58 47l3-3"
        stroke="var(--accent)"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function EnvelopeBack({
  design,
  guestUrl,
  image,
  party,
}: {
  design: BackDesign;
  guestUrl: string;
  image: string;
  party: EnvelopeParty;
}) {
  const { name, birthday, date } = stampText(party);
  const [theme, trim] = party.accents;
  const accent = design.color === "Auto" ? theme : backColors[design.color];
  const slug = guestUrl.slice(guestUrl.lastIndexOf("/") + 1);
  return (
    <div
      data-envelope-back=""
      style={
        {
          "--accent": accent,
          "--ink": "color-mix(in srgb,var(--accent) 48%,#0b1936)",
          "--trim": trim,
          containerType: "size",
          position: "relative",
          width: "100%",
          height: "100%",
          textAlign: "center",
          fontFamily: "Fredoka, sans-serif",
          fontWeight: 700,
          lineHeight: 1.08,
          color: "#15284b",
          background: "white",
          overflow: "hidden",
          overflowWrap: "anywhere",
        } as CSSProperties
      }
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 1000 700"
        preserveAspectRatio="none"
        className="absolute inset-0 h-full w-full"
      >
        <path d="M0 0H1000V700H0Z" fill="var(--accent)" opacity=".065" />
        <path
          d="M0 674L500 180L1000 674V700H0Z"
          fill="white"
          stroke="#15284b"
          strokeOpacity=".13"
          strokeWidth="3"
        />
        <path
          d="M0 683L500 189L1000 683"
          fill="none"
          stroke="var(--accent)"
          strokeWidth="3"
          opacity=".22"
        />
        <path
          d="M0 0H1000V108L531 330Q500 345 469 330L0 108Z"
          fill="#223955"
          opacity=".09"
        />
        <path
          d="M0 0H1000V94L531 316Q500 331 469 316L0 94Z"
          fill="white"
          stroke="var(--accent)"
          strokeWidth="4"
        />
        <path
          d="M0 76L469 298Q500 313 531 298L1000 76"
          fill="none"
          stroke="var(--trim)"
          strokeWidth="4"
          strokeDasharray="10 9"
        />
      </svg>
      <div
        style={{
          position: "absolute",
          top: "6%",
          left: "4%",
          width: "32%",
          background: "white",
          borderRadius: "2cqw",
          paddingBottom: "1cqh",
          boxShadow: "0 .35cqh 1cqh #15284b15",
        }}
      >
        <img
          data-guest-qr="true"
          alt="Scan for the party guest list"
          src={image}
          style={{ width: "min(31cqw,26cqh)", margin: "auto" }}
        />
        <p
          style={{
            fontSize:
              design.heading.length > 18
                ? "min(3.2cqw,3.8cqh)"
                : "min(3.85cqw,4.2cqh)",
            padding: "0 1cqw",
            color: "var(--ink)",
          }}
        >
          {design.heading}
        </p>
      </div>
      <div
        style={{
          position: "absolute",
          top: "6%",
          right: "5%",
          width: "45%",
          background: "white",
          border: ".43cqw dashed var(--accent)",
          outline: "1cqw solid white",
          padding: "1cqw",
          transform: "rotate(3deg)",
          boxShadow: "0 1cqh 1.5cqh #15284b21",
        }}
      >
        <div
          style={{
            border: ".22cqw solid var(--trim)",
            padding: "1.4cqh 1cqw",
            background: "color-mix(in srgb,var(--accent) 5%,white)",
          }}
        >
          <p
            style={{
              color: "var(--ink)",
              fontSize:
                name.length > 25
                  ? "min(3.2cqw,3.8cqh)"
                  : name.length > 13
                    ? "min(4.2cqw,5cqh)"
                    : "min(6cqw,7.3cqh)",
            }}
          >
            {name}
          </p>
          <p style={{ fontSize: "min(4.8cqw,5.6cqh)" }}>{birthday}</p>
          <p
            style={{
              fontSize:
                date.length > 25 ? "min(3cqw,3.5cqh)" : "min(3.6cqw,4.2cqh)",
              marginTop: "1cqh",
            }}
          >
            {date}
          </p>
        </div>
      </div>
      <CupcakeSeal />
      <div
        style={{
          position: "absolute",
          inset: "54% 5% 21%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: "1cqh",
          background:
            "radial-gradient(ellipse at center, white 50%, transparent 76%)",
        }}
      >
        <p
          style={{
            fontSize:
              design.message.length > 60
                ? "min(3.5cqw,3.6cqh)"
                : "min(4.1cqw,4.6cqh)",
            textWrap: "balance",
            textShadow: "0 0 .45cqw white,0 0 .45cqw white,0 0 .45cqw white",
          }}
        >
          {design.message}
        </p>
        <a
          href={guestUrl}
          style={{
            fontSize:
              slug.length > 27 ? "min(3.5cqw,4.1cqh)" : "min(4cqw,4.5cqh)",
            textShadow: "0 0 .5cqw white,0 0 .5cqw white",
            color: "var(--ink)",
          }}
        >
          {guestUrl.slice(0, -slug.length).replace("https://", "")}
          <br />
          {slug}
        </a>
      </div>
      <img
        alt="Jumping Jax"
        data-back-logo=""
        src="/logo.png"
        style={{
          position: "absolute",
          bottom: "6%",
          left: "25%",
          width: "50%",
          height: "15.5%",
          objectFit: "contain",
        }}
      />
    </div>
  );
}
