import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DRIVER_SHARED_PASSWORD_MIN_LENGTH,
  hashDriverPassword,
  resolveDriverLoginName,
  transitionalSharedDriverPassword,
  type DriverLoginAccount,
} from "./driver-login-policy";

// Synthetic credentials only; never include live passwords in tests.
const testPassword = "synthetic-driver-passphrase";
const sharedPassword = "synthetic-legacy-passphrase";
const { hash, salt } = hashDriverPassword(testPassword);
const account: DriverLoginAccount = {
  username: "temporary driver", display_name: "Temporary Driver",
  password_hash: hash, password_salt: salt, is_active: true,
};

function dependencies(row: DriverLoginAccount | null = account, shared: string | null | undefined = sharedPassword) {
  return {
    sharedPassword: shared,
    findAccount: async (username: string) => username === "temporary driver" ? row : null,
    findLegacyDriverName: async (username: string) =>
      username === "legacy driver" ? "Legacy Driver" : username === "temporary driver" ? "Temporary Driver" : null,
  };
}

test("individual credentials work without a booking or shared password", async () => {
  assert.equal(await resolveDriverLoginName({ username: "  TEMPORARY   Driver ", password: testPassword }, dependencies()), "Temporary Driver");
});

test("individual accounts reject both incorrect and shared passwords", async () => {
  for (const password of ["incorrect-passphrase", sharedPassword]) {
    assert.equal(await resolveDriverLoginName({ username: "Temporary Driver", password }, dependencies()), null);
  }
});

test("disabled individual account cannot fall back to a known driver name", async () => {
  for (const password of [testPassword, sharedPassword]) {
    assert.equal(await resolveDriverLoginName({ username: "Temporary Driver", password }, dependencies({ ...account, is_active: false })), null);
  }
});

test("the shared password is off by default; the old literal signs no one in", async () => {
  assert.equal(transitionalSharedDriverPassword(undefined), null);
  assert.equal(transitionalSharedDriverPassword(""), null);
  for (const shared of [undefined, null, "", "password"]) {
    for (const password of ["password", "Password", " password ", ""]) {
      for (const username of ["Legacy Driver", "Temporary Driver", "Unknown Driver"]) {
        assert.equal(await resolveDriverLoginName({ username, password }, dependencies(account, shared)), null);
      }
    }
  }
  // Individual accounts keep working with the shared password off.
  assert.equal(await resolveDriverLoginName({ username: "Temporary Driver", password: testPassword }, dependencies(account, null)), "Temporary Driver");
});

test("the shared password turns on only when set to at least 12 characters", async () => {
  assert.equal(DRIVER_SHARED_PASSWORD_MIN_LENGTH, 12);
  assert.equal(transitionalSharedDriverPassword("password"), null);
  assert.equal(transitionalSharedDriverPassword("elevenchars"), null);
  assert.equal(transitionalSharedDriverPassword("  short  pad "), null);
  assert.equal(transitionalSharedDriverPassword("twelve-chars"), "twelve-chars");
  // A too-short value is refused even if it reaches the login check directly.
  assert.equal(await resolveDriverLoginName({ username: "Legacy Driver", password: "elevenchars" }, dependencies(account, "elevenchars")), null);
  assert.equal(await resolveDriverLoginName({ username: "Legacy Driver", password: "twelve-chars" }, dependencies(account, "twelve-chars")), "Legacy Driver");
  assert.equal(await resolveDriverLoginName({ username: "Legacy Driver", password: "twelve-charz" }, dependencies(account, "twelve-chars")), null);
  assert.equal(await resolveDriverLoginName({ username: "Legacy Driver", password: "twelve-chars-and-more" }, dependencies(account, "twelve-chars")), null);
});

test("the environment setting is read at sign-in and is off when unset", async () => {
  const previous = process.env.DRIVER_SHARED_PASSWORD;
  try {
    delete process.env.DRIVER_SHARED_PASSWORD;
    assert.equal(transitionalSharedDriverPassword(), null);
    process.env.DRIVER_SHARED_PASSWORD = "password";
    assert.equal(transitionalSharedDriverPassword(), null);
    process.env.DRIVER_SHARED_PASSWORD = sharedPassword;
    assert.equal(transitionalSharedDriverPassword(), sharedPassword);
  } finally {
    if (previous === undefined) delete process.env.DRIVER_SHARED_PASSWORD;
    else process.env.DRIVER_SHARED_PASSWORD = previous;
  }
});

test("with the setting on, drivers without an account can use the shared password", async () => {
  assert.equal(await resolveDriverLoginName({ username: "Legacy Driver", password: sharedPassword }, dependencies()), "Legacy Driver");
  assert.equal(await resolveDriverLoginName({ username: "Legacy Driver", password: testPassword }, dependencies()), null);
});

test("unknown usernames and malformed stored credentials fail closed", async () => {
  assert.equal(await resolveDriverLoginName({ username: "Unknown Driver", password: sharedPassword }, dependencies()), null);
  assert.equal(await resolveDriverLoginName({ username: "Temporary Driver", password: testPassword }, dependencies({ ...account, password_hash: "malformed" })), null);
});

test("hashing uses a fresh salt for each password record", () => {
  const second = hashDriverPassword(testPassword);
  assert.notEqual(second.salt, salt);
  assert.notEqual(second.hash, hash);
});
