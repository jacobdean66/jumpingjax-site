import { z } from "zod";

export const detailFields = {
  childName: ["Guest of honor", 60],
  childAge: ["Age", 12],
  dateLabel: ["Date", 56],
  timeLabel: ["Time", 48],
  venueName: ["Venue", 60],
  address: ["Address", 110],
  venuePhone: ["Venue phone", 30],
  contactLabel: ["Contact label", 30],
  customerPhone: ["Party contact or RSVP", 64],
  greeting: ["Opening line", 56],
  ageLine: ["Birthday line", 60],
  qrCaption: ["QR code instructions", 80],
} as const;

export type DetailKey = keyof typeof detailFields;
export type InvitationDetails = Partial<Record<DetailKey, string>>;
export const detailKeys = Object.keys(detailFields) as DetailKey[];
export const detailsSchema = z.partialRecord(z.enum(detailKeys), z.string().trim().max(110).regex(/^[^<>\x00-\x1f]*$/))
  .refine(fields => detailKeys.every(key => (fields[key]?.length ?? 0) <= detailFields[key][1]))
  .refine(fields => ["childName","dateLabel","timeLabel","venueName","address"].every(key => !(key in fields) || Boolean(fields[key as DetailKey])));

export function birthdayLine(age: string, details?: InvitationDetails) {
  return details?.ageLine?.replaceAll("{age}", age.trim()) ??
    (age.trim() ? "is turning " + age.trim() + "!" : "Birthday celebration");
}
