import { sign } from "node:crypto";
import { connect } from "node:http2";

/**
 * Sends alerts through Apple. Nothing calls this yet: it needs an APNs key and
 * the owner's decision on which events alert whom. Keep customer details out
 * of `title` and `body`, which appear on locked phones.
 */
export type ApnsKey = { keyId: string; teamId: string; privateKey: string };
export type ApnsTarget = { token: string; bundleId: string; environment: "development" | "production" };
export type ApnsAlert = { title: string; body: string; path?: string };
/** "gone": delete the device row. "retry": Apple or the network had a problem. */
export type ApnsResult = "sent" | "gone" | "retry" | "rejected";

const HOSTS = { production: "https://api.push.apple.com", development: "https://api.sandbox.push.apple.com" };

export function apnsToken(key: ApnsKey, now = Date.now()): string {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const input = `${encode({ alg: "ES256", kid: key.keyId })}.${encode({ iss: key.teamId, iat: Math.floor(now / 1000) })}`;
  return `${input}.${sign("sha256", Buffer.from(input), { key: key.privateKey, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
}

export function apnsPayload(alert: ApnsAlert): string {
  return JSON.stringify({ aps: { alert: { title: "New update", body: "Open the app to view details." }, sound: "default" }, ...(alert.path ? { path: alert.path } : {}) });
}

export function apnsOutcome(status: number, reason: string): ApnsResult {
  if (status === 200) return "sent";
  if (status === 410 || reason === "BadDeviceToken" || reason === "DeviceTokenNotForTopic") return "gone";
  return status === 429 || status >= 500 ? "retry" : "rejected";
}

/** Reuse `jwt` for 20 to 60 minutes: Apple refuses tokens renewed too often. */
export function sendApns(jwt: string, target: ApnsTarget, alert: ApnsAlert, host = HOSTS[target.environment]): Promise<ApnsResult> {
  return new Promise((resolve) => {
    const session = connect(host);
    const finish = (result: ApnsResult) => { session.destroy(); resolve(result); };
    session.on("error", () => finish("retry"));
    session.setTimeout(15_000, () => finish("retry"));
    const request = session.request({
      ":method": "POST", ":path": `/3/device/${target.token}`, authorization: `bearer ${jwt}`,
      "apns-topic": target.bundleId, "apns-push-type": "alert", "apns-priority": "10",
    });
    let status = 0, text = "";
    request.on("response", (headers) => { status = Number(headers[":status"]); });
    request.setEncoding("utf8");
    request.on("data", (chunk: string) => { text += chunk; });
    request.on("error", () => finish("retry"));
    request.on("end", () => {
      let reason = "";
      try { reason = String((JSON.parse(text) as { reason?: unknown }).reason ?? ""); } catch { /* empty on success */ }
      finish(status ? apnsOutcome(status, reason) : "retry");
    });
    request.end(apnsPayload(alert));
  });
}
