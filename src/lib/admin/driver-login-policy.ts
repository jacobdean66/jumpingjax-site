import { createHash, pbkdf2Sync, randomBytes, timingSafeEqual } from "node:crypto";

export type DriverLoginAccount = {
  username: string;
  display_name: string;
  password_hash: string;
  password_salt: string;
  is_active: boolean;
};

export function normalizeDriverUsername(value: string | null | undefined): string {
  return value?.trim().replace(/\s+/g, " ").toLowerCase() ?? "";
}

export function hashDriverPassword(password: string, salt = randomBytes(16).toString("hex")) {
  const hash = pbkdf2Sync(password, salt, 210_000, 32, "sha256").toString("hex");
  return { hash, salt };
}

function passwordMatches(password: string, account: DriverLoginAccount): boolean {
  if (!/^[a-f0-9]{64}$/.test(account.password_hash) || !/^[a-f0-9]{32}$/.test(account.password_salt)) {
    return false;
  }
  const actual = Buffer.from(hashDriverPassword(password, account.password_salt).hash, "hex");
  const expected = Buffer.from(account.password_hash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export const DRIVER_SHARED_PASSWORD_MIN_LENGTH = 12;

/**
 * The shared driver password is off unless DRIVER_SHARED_PASSWORD is set to at
 * least 12 characters. There is no built-in default; drivers sign in with their
 * individual account. A shorter value is ignored so a weak shared password can
 * never be turned on by mistake.
 */
export function transitionalSharedDriverPassword(
  value: string | null | undefined = process.env.DRIVER_SHARED_PASSWORD,
): string | null {
  const clean = value?.trim() ?? "";
  return clean.length >= DRIVER_SHARED_PASSWORD_MIN_LENGTH ? clean : null;
}

function sharedPasswordMatches(password: string, sharedPassword: string | null | undefined): boolean {
  if (!sharedPassword || sharedPassword.length < DRIVER_SHARED_PASSWORD_MIN_LENGTH) return false;
  // Compare fixed-length digests so timing does not reveal the length or a prefix.
  const actual = createHash("sha256").update(password).digest();
  const expected = createHash("sha256").update(sharedPassword).digest();
  return timingSafeEqual(actual, expected);
}

export async function resolveDriverLoginName(
  input: { username: string | null | undefined; password: string | null | undefined },
  dependencies: {
    findAccount: (username: string) => Promise<DriverLoginAccount | null>;
    findLegacyDriverName: (username: string) => Promise<string | null>;
    /** Null or omitted keeps the shared password off, which is the default. */
    sharedPassword?: string | null;
  },
): Promise<string | null> {
  const username = normalizeDriverUsername(input.username);
  const password = input.password?.trim();
  if (!username || !password || username.length > 100 || password.length > 1024) return null;

  const account = await dependencies.findAccount(username);
  if (account) {
    // An individual account owns this username, including when disabled.
    // Never fall back to the shared password for an individual account.
    return account.is_active && passwordMatches(password, account) ? account.display_name : null;
  }

  if (!sharedPasswordMatches(password, dependencies.sharedPassword)) return null;
  return dependencies.findLegacyDriverName(username);
}
