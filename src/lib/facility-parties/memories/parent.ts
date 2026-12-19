import { NextRequest, type NextResponse } from "next/server";
import { sign, matches } from "../reminders/delivery";

type Purpose = "known" | "active" | "link" | "review";
export function parentMatches(name: string, first: string, last: string) {
  const words = (text: string) =>
    text.normalize("NFKC").trim().toLowerCase().split(/\s+/);
  const parts = words(name);
  if (parts.length < 2) return false;
  const given = words(first).join(" "),
    family = words(last).join(" ");
  return (
    !!given &&
    !!family &&
    (parts.join(" ") === given + " " + family ||
      (parts[0] === given && parts[parts.length - 1] === family))
  );
}
const cookieName = (id: string) => "jax-memory-parent-" + id;
export function parentProof(id: string, purpose: Purpose, expires: number) {
  return (
    purpose +
    "." +
    expires +
    "." +
    sign("album-parent:" + id + ":" + purpose + ":" + expires)
  );
}
export function validParentProof(id: string, purpose: Purpose, value: string) {
  const expires = Number(value.split(".")[1]);
  return (
    Number.isSafeInteger(expires) &&
    expires > Date.now() &&
    matches(value, parentProof(id, purpose, expires))
  );
}
export function parentDevice(req: Request, id: string) {
  const value =
    new NextRequest(req.url, { headers: req.headers }).cookies.get(
      cookieName(id),
    )?.value ?? "";
  const active = validParentProof(id, "active", value);
  return { active, known: active || validParentProof(id, "known", value) };
}
export function parentCookie(
  res: NextResponse,
  id: string,
  purpose: "active" | "known" | "clear",
) {
  const maxAge =
    purpose === "active" ? 3600 : purpose === "known" ? 30 * 86400 : 0;
  res.cookies.set(
    cookieName(id),
    purpose === "clear"
      ? ""
      : parentProof(id, purpose, Date.now() + maxAge * 1000),
    {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/api/facility-party/memories",
      maxAge,
    },
  );
  return res;
}
