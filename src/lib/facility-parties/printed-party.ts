import { createHmac } from "node:crypto";
import { CANONICAL_PRODUCTION_SITE_URL } from "@/lib/site-url";

function tag(id: string, name: string) {
  const key =
    process.env.INVITATION_THEME_TOKEN_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("Missing invitation signing key");
  const digest = createHmac("sha256", key)
    .update(`printed-party:${id}:${name}`)
    .digest();
  return digest.readUIntBE(0, 6).toString(36).padStart(10, "0");
}

export function printedPartyUrl(id: string, child: string) {
  const name =
    child
      .trim()
      .split(/\s+/)[0]
      .normalize("NFKD")
      .toLowerCase()
      .replace(/[^a-z]/g, "")
      .slice(0, 16) || "birthday";
  return `${CANONICAL_PRODUCTION_SITE_URL}/party/${name}-${id.slice(0, 8)}${tag(id, name)}`;
}

// Only look up the indexed UUID range matching the printed prefix.
export function partyRange(slug: string) {
  const match = /^([a-z]{1,16})-([a-f0-9]{8})([a-z0-9]{10})$/.exec(
    slug.toLowerCase(),
  );
  if (!match) return null;
  const [, name, prefix, signature] = match;
  return {
    low: prefix + "-0000-0000-0000-000000000000",
    high: prefix + "-ffff-ffff-ffff-ffffffffffff",
    matches: (id: string) =>
      id.startsWith(prefix) && tag(id, name) === signature,
  };
}
