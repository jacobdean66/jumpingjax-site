/* eslint-disable @next/next/no-img-element */

"use client";
import {useMemo,useSyncExternalStore} from "react";
import qr from "qrcode-generator";
const subscribe=()=>()=>{};
export function InvitationQr({ src, href, className }: { src: string; href?: string; className: string }) {
  const local=useSyncExternalStore(subscribe,()=>true,()=>false);
  const image=useMemo(()=>{
    if(!local||!href)return src;
    const q=qr(0,"M");q.addData(href);q.make();return q.createDataURL(7,28);
  },[href,local,src]);
  const picture = <img src={image} alt="Party check-in and guest list QR code" data-invitation-qr="true" data-qr-size="large" className={className} />;
  return href ? <a href={href} aria-label="Open this party’s check-in and guest list" className="block shrink-0">{picture}</a> : picture;
}
