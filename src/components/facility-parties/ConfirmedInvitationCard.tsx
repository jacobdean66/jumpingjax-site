"use client";
/* eslint-disable @next/next/no-img-element */
import { birthdayLine } from "@/lib/facility-parties/invitations/details";
import { useRef, useState, type ReactNode, type CSSProperties } from 'react';
import { invitationPalette } from "@/lib/facility-parties/invitations/invitation-palette";
import type { PartyInvitationCardProps } from './PartyInvitationCard';
import { FACILITY_INVITATION_VENUE } from '@/lib/facility-parties/invitations/snapshot';
import { InvitationQr } from './InvitationQr';
import { buildInvitationCopy } from '@/lib/facility-parties/invitations/content';
const styles: Record<string,string> = {"frame":"confirmed-invitation-frame","card":"confirmed-invitation-card","spotlight":"confirmed-invitation-spotlight","portrait":"confirmed-invitation-portrait","banner":"confirmed-invitation-banner","sheet":"confirmed-invitation-sheet","heading":"confirmed-invitation-heading","logo":"confirmed-invitation-logo","eyebrow":"confirmed-invitation-eyebrow","age":"confirmed-invitation-age","artwork":"confirmed-invitation-artwork","footer":"confirmed-invitation-footer","details":"confirmed-invitation-details","venue":"confirmed-invitation-venue","qr":"confirmed-invitation-qr","qrImage":"confirmed-invitation-qrImage"};

export function ConfirmedInvitationCard({ snapshot, childName, childAge, customerPhone, dateLabel, timeLabel, qrUrl, waiverUrl, sheetMode, sample, onEditField, onPan }: PartyInvitationCardProps & { sample?: boolean }) {
  const [failed, setFailed] = useState(false);
  const details = snapshot.details;
  const theme = sample ? undefined : snapshot.confirmedTheme;
  const design = snapshot.design;
  const drag = useRef<{ id: number; left: number; top: number } | null>(null);
  const limit = ((design?.zoom ?? 100) - 100) / 2;
  const x = limit * (design?.x ?? 0) / 100;
  const y = limit * (design?.y ?? 0) / 100;
  function editable(key: Parameters<NonNullable<typeof onEditField>>[0], text: ReactNode) {
    return onEditField && text ? <button className="invitation-edit-text" type="button" onClick={() => onEditField(key)}>{text}</button> : text;
  }
  const variant = snapshot.optionIndex % 3;
  const palette = invitationPalette(theme?.inspiration);
  const colors = palette && {
    "--party-primary": palette.primary,
    "--party-secondary": palette.secondary,
    "--party-ink": palette.ink,
    "--party-paper": palette.paper,
    "--party-wash": palette.wash,
  } as CSSProperties;
  return <article className={styles.frame} data-confirmed-theme-id={theme?.id} data-sample={sample || undefined} data-confirmed-layout={['spotlight','portrait','banner'][variant]} data-sheet-mode={sheetMode ? 'true' : undefined} data-inspiration={palette && theme?.inspiration?.pattern} style={colors}>
    <div className={[styles.card, styles[['spotlight','portrait','banner'][variant]], sheetMode ? styles.sheet : ''].join(' ')}>
      <div className={styles.heading}>
        <img src="/logo.png" alt="Jumping Jax" className={styles.logo} />
        <p className={styles.eyebrow}>{editable("greeting", details?.greeting ?? "You’re invited")}</p>
        <h2 style={design && { color: design.color, fontFamily: design.font }}>{editable(snapshot.customHeadline ? "headline" : "childName", snapshot.customHeadline ? buildInvitationCopy({ childName, childAge, customHeadline: snapshot.customHeadline }).headline : childName.trim() || 'Birthday Star')}</h2>
        <p className={styles.age}>{editable("ageLine", birthdayLine(childAge, details))}</p>
      </div>
      <div className={styles.artwork}
        style={onPan && limit ? { touchAction: "none", cursor: "move" } : undefined}
        onPointerDown={event => {
          if (!onPan || !limit || !event.isPrimary) return;
          const el = event.currentTarget;
          el.setPointerCapture(event.pointerId);
          drag.current = { id: event.pointerId, left: event.clientX - x * el.clientWidth / 100, top: event.clientY - y * el.clientHeight / 100 };
        }}
        onLostPointerCapture={() => { drag.current = null; }}
        onPointerMove={event => {
          const start = drag.current;
          if (!start || start.id !== event.pointerId || !onPan || !limit) return;
          const offset = (delta: number, size: number) => Math.round(Math.max(-100, Math.min(100, delta * 10000 / (size * limit))));
          onPan(offset(event.clientX - start.left, event.currentTarget.clientWidth), offset(event.clientY - start.top, event.currentTarget.clientHeight));
        }}>
        {!theme ? <a href="#create-invitation" className="block rounded-xl border-2 border-dashed border-sky-400 bg-sky-50 px-3 py-5 text-center font-bold text-sky-900">+ Choose a picture</a> : failed ? <p role="alert">Your confirmed picture could not load. Please reload to try again. Your selection is saved.</p> : <img draggable={false} style={design && { transform: `translate(${x}%, ${y}%) scale(${design.zoom / 100})` }} key={theme.imagePath} src={theme.imagePath} alt={theme.label} onError={() => setFailed(true)} />}
      </div>
      <footer className={styles.footer}>
        <div className={styles.details}>
          <p><strong>{editable("dateLabel", dateLabel || 'Date coming soon')}</strong></p>
          <p>{editable("timeLabel", timeLabel || 'Time coming soon')}</p>
          <p className={styles.venue}><strong>{editable("venueName", details?.venueName ?? FACILITY_INVITATION_VENUE.name)}</strong><br />{editable("address", details?.address ?? FACILITY_INVITATION_VENUE.address)}{(details?.venuePhone ?? (sample ? FACILITY_INVITATION_VENUE.phone : "")) && <> · {editable("venuePhone", details?.venuePhone ?? FACILITY_INVITATION_VENUE.phone)}</>}</p>
          {customerPhone ? <p>{editable("contactLabel", details?.contactLabel ?? "Party contact")}: {editable("customerPhone", customerPhone)}</p> : null}
        </div>
        {qrUrl ? <div className={styles.qr}><InvitationQr src={qrUrl} href={waiverUrl} className={styles.qrImage} /><p>{editable("qrCaption", details?.qrCaption ?? "Scan to check in as soon as you know you’re coming.")}</p></div> : null}
      </footer>
    </div>
  </article>;
}
