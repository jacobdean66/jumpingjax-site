/* eslint-disable @next/next/no-img-element */

"use client";
import {useInvitationQr} from "./InvitationQrSource";
export function InvitationQr({ src, href, className }: { src: string; href?: string; className: string }) {
  const image=useInvitationQr(href,false)??src;
  const picture = <img src={image} alt="Party check-in and guest list QR code" data-invitation-qr="true" data-qr-size="large" className={className} />;
  return href ? <a href={href} aria-label="Open this party’s check-in and guest list" className="block shrink-0">{picture}</a> : picture;
}
