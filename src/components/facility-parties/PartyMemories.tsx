"use client";
/* eslint-disable @next/next/no-img-element */
import { useCallback, useEffect, useState } from "react";

type Photo = { id: string; approved: boolean; own: boolean; url: string };
type Album = {
  photos: Photo[];
  videoReady: boolean;
  videoStart: string;
  serverTime: number;
  videoExpires: string | null;
  notify: boolean;
  paused: boolean;
  expires: string;
  upload: boolean;
};
class AccessError extends Error {}
async function call<T>(
  id: string,
  action: string,
  options: Record<string, unknown> = {},
): Promise<T> {
  const res = await fetch("/api/facility-party/memories", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, action, ...options }),
    cache: "no-store",
  });
  const json = await res
    .json()
    .catch(() => ({ error: "Please try a smaller photo." }));
  if (!res.ok)
    throw new (res.status === 403 || res.status === 410 ? AccessError : Error)(
      json.error || "Please try again.",
    );
  return json;
}
const button =
  "inline-flex min-h-11 items-center justify-center rounded-xl bg-indigo-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50";
const secondary =
  "min-h-11 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-indigo-900";
const field =
  "w-full rounded-xl border border-slate-300 bg-white p-3 text-base";

export function MemoriesSwitch({
  id,
  compact = false,
}: {
  id: string;
  compact?: boolean;
}) {
  const [active, set] = useState<boolean>();
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  const [paused, pause] = useState(false);
  useEffect(() => {
    let live = true;
    const sync = (e: Event) => {
      const change = (e as CustomEvent).detail;
      if (change.id === id) {
        set(change.enabled);
        warn("");
      }
    };
    window.addEventListener("party-memories-setting", sync);
    call<{ enabled: boolean; paused: boolean }>(id, "setting")
      .then((data) => {
        if (live) {
          set(data.enabled);
          pause(data.paused);
        }
      })
      .catch(() => {
        if (live) warn("Party Memories is unavailable for this party.");
      });
    return () => {
      window.removeEventListener("party-memories-setting", sync);
      live = false;
    };
  }, [id]);
  async function change() {
    wait(true);
    warn("");
    try {
      const data = await call<{ enabled: boolean }>(id, "enable", {
        value: !active,
      });
      set(data.enabled);
      window.dispatchEvent(
        new CustomEvent("party-memories-setting", {
          detail: { id, enabled: data.enabled },
        }),
      );
    } catch {
      warn("Could not save this setting. Please try again.");
    } finally {
      wait(false);
    }
  }
  if (compact)
    return (
      <button
        type="button"
        role="switch"
        aria-checked={!!active}
        aria-label="Party Memories"
        disabled={busy || active === undefined}
        onClick={change}
      >
        {error
          ? "Memories unavailable"
          : busy
            ? "Saving…"
            : "Party Memories " + (active ? "On" : "Off")}
      </button>
    );
  return (
    <section className="my-3 rounded-2xl border border-indigo-200 bg-indigo-50 p-4 text-slate-950 print:hidden">
      <div className="flex items-center justify-between gap-3">
        <strong>Party Memories</strong>
        <button
          type="button"
          role="switch"
          aria-label="Party Memories"
          aria-checked={!!active}
          disabled={busy || active === undefined}
          onClick={change}
          className={active ? button : secondary}
        >
          {busy ? "Saving…" : active ? "On" : "Off"}
        </button>
      </div>
      <p className="mt-1 text-sm">
        Let checked-in families share photos on the party page. The host
        approves photos before sharing. Saves immediately for both QR codes.
      </p>
      {active && (
        <p role="status" className="mt-2 text-sm font-bold">
          {paused
            ? "The host has paused sharing."
            : "Enabled · The video is scheduled for five minutes after the party and lasts 48 hours. Uploads close after 24 hours. Photos expire after 30 days."}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

async function photoData(file: File) {
  if (file.size > 35000000) throw Error("Choose a photo under 35 MB.");
  const img = new Image();
  const url = URL.createObjectURL(file);
  try {
    img.src = url;
    await img.decode();
    const canvas = document.createElement("canvas");
    for (const limit of [4096, 3000, 2048, 1440]) {
      const ratio = Math.min(
        1,
        limit / Math.max(img.naturalWidth, img.naturalHeight),
      );
      canvas.width = Math.max(1, Math.round(img.naturalWidth * ratio));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * ratio));
      const ctx = canvas.getContext("2d");
      if (!ctx) break;
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL("image/jpeg", 0.94).split(",")[1];
      if (data && data.length <= 4100000) return data;
    }
  } finally {
    URL.revokeObjectURL(url);
  }
  throw Error("Unable to read photo.");
}
function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
}
async function bytes(url: string) {
  const r = await fetch(url, {
    cache: "no-store",
    referrerPolicy: "no-referrer",
  });
  if (!r.ok) throw Error("Please refresh the album and try again.");
  return r.arrayBuffer();
}

export function PartyMemories({
  id,
  host,
  standalone = false,
}: {
  id: string;
  host?: string;
  standalone?: boolean;
}) {
  const [enabled, show] = useState(false);
  const [open, expand] = useState(standalone || !!host);
  const [album, set] = useState<Album>();
  const [busy, wait] = useState(false);
  const [message, say] = useState("");
  const [address, write] = useState("");
  const [pin, enter] = useState("");
  const [sent, asked] = useState(false);
  const [consent, agree] = useState(false);
  const [movie, watch] = useState("");
  const [failure, warn] = useState("");

  const api = useCallback(
    <T,>(action: string, options: Record<string, unknown> = {}) =>
      call<T>(id, action, { host, ...options }),
    [id, host],
  );
  const refresh = useCallback(async () => {
    try {
      const data = await api<Album>("list");
      set(data);
      if (!data.videoReady) watch("");
      warn("");
    } catch (e) {
      if (e instanceof AccessError) {
        set(undefined);
        watch("");
      } else throw e;
    }
  }, [api]);
  useEffect(() => {
    let live = true;
    const status = async () => {
      try {
        const info = await api<{ enabled: boolean }>("status");
        if (live) {
          show(info.enabled);
          if (!info.enabled) {
            set(undefined);
            watch("");
          }
        }
      } catch {
        if (live) show(false);
      }
    };
    void status();
    const timer = setInterval(status, 90000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [api]);
  useEffect(() => {
    if (!open || !enabled) return;
    const load = () =>
      void refresh().catch(() => warn("Could not load photos. Try again."));
    load();
    const timer = setInterval(load, 90000);
    return () => clearInterval(timer);
  }, [open, enabled, refresh]);
  useEffect(() => {
    if (!open || !enabled || !album) return;
    const boundary = album.videoReady ? album.videoExpires : album.videoStart;
    if (!boundary) return;
    const delay = Date.parse(boundary) - album.serverTime;
    if (!(delay > 0) || delay > 2147483000) return;
    const timer = setTimeout(() => {
      if (album.videoReady) watch("");
      void refresh().catch(() => warn("Refresh to check the video."));
    }, delay + 250);
    return () => clearTimeout(timer);
  }, [open, enabled, album, refresh]);
  async function run(task: () => Promise<void>) {
    wait(true);
    say("");
    warn("");
    try {
      await task();
    } catch (e) {
      if (e instanceof AccessError) {
        set(undefined);
        watch("");
      }
      warn(e instanceof Error ? e.message : "Please try again.");
    } finally {
      wait(false);
    }
  }
  async function upload(files: File[]) {
    let done = 0;
    let error = "";
    for (const file of files) {
      say("Uploading " + (done + 1) + " of " + files.length + "…");
      try {
        await api("upload", { image: await photoData(file), consent });
        done++;
      } catch (e) {
        error = e instanceof Error ? e.message : "Could not upload photo.";
        if (e instanceof AccessError) break;
      }
    }
    await refresh();
    say(
      done +
        " of " +
        files.length +
        " uploaded." +
        (host ? "" : " Photos need host approval."),
    );
    warn(error);
  }
  async function download(photos: Photo[], single = false) {
    const fresh = await api<Album>("list");
    const selected = fresh.photos.filter((p) =>
      photos.some((f) => f.id === p.id),
    );
    if (!selected.length) throw Error("These photos are no longer available.");
    if (single)
      return save(
        new Blob([await bytes(selected[0].url)], { type: "image/jpeg" }),
        "Party-photo.jpg",
      );
    const { default: JSZip } = await import("jszip");
    const zip = new JSZip();
    for (const [i, p] of selected.entries()) {
      say("Preparing photo " + (i + 1) + " of " + selected.length + "…");
      zip.file("Party-" + (i + 1) + ".jpg", await bytes(p.url));
    }
    save(await zip.generateAsync({ type: "blob" }), "Jumping-Jax-Party.zip");
    say("Album ready.");
  }
  if (!enabled)
    return standalone ? (
      <p className="p-6">Party Memories is unavailable or has expired.</p>
    ) : null;
  const approved = album?.photos.filter((p) => p.approved) ?? [];
  return (
    <div className="my-3 scroll-mt-3 text-slate-950">
      {!standalone && !host && (
        <div className="flex justify-end">
          <button
            type="button"
            aria-expanded={open}
            className={button}
            onClick={() => expand(!open)}
          >
            {open ? "Close Party Memories" : "Upload party photos"}
          </button>
        </div>
      )}
      {open && (
        <section className="mt-2 space-y-3 rounded-2xl border border-indigo-200 bg-indigo-50 p-4 text-sm">
          <h2 className="text-xl font-black">Party Memories</h2>
          {!album && !host && (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                void run(async () => {
                  if (!sent) {
                    await api("request", { address });
                    asked(true);
                    return;
                  }
                  await api("confirm", { code: pin });
                  enter("");
                  asked(false);
                  await refresh();
                });
              }}
            >
              <p>
                After checking in, enter the email used to sign your waiver.
                Only checked-in families and the host can open the shared album.
              </p>
              {!sent ? (
                <input
                  className={field}
                  type="email"
                  autoComplete="email"
                  required
                  aria-label="Waiver email"
                  placeholder="Waiver email"
                  value={address}
                  onChange={(e) => write(e.target.value)}
                />
              ) : (
                <>
                  <p>
                    If that email matches a checked-in guest, a code is on its
                    way. It expires in 10 minutes.
                  </p>
                  <input
                    className={field}
                    required
                    autoComplete="one-time-code"
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    placeholder="6-digit code"
                    aria-label="Email code"
                    value={pin}
                    onChange={(e) => enter(e.target.value)}
                  />
                  <button
                    className={secondary}
                    type="button"
                    onClick={() => {
                      asked(false);
                      enter("");
                    }}
                  >
                    Change email or request another code
                  </button>
                </>
              )}
              <button type="submit" className={button} disabled={busy}>
                {sent ? "Open album" : "Email me a code"}
              </button>
            </form>
          )}
          {album && (
            <>
              <p>
                {approved.length} shared photos · Available through{" "}
                {new Date(album.expires).toLocaleDateString("en-US")}
              </p>
              <p>
                Uploads close 24 hours after the party. Photos expire after 30
                days. The video lasts 48 hours from release. Saved downloads
                remain on your device.
              </p>
              {host && (
                <>
                  <p>
                    Approve only photos with permission from everyone pictured,
                    including parents or guardians of children. Approved photos
                    are downloadable by checked-in families.
                  </p>
                  <button
                    className={secondary}
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await api("pause", { value: !album.paused });
                        await refresh();
                      })
                    }
                  >
                    {album.paused
                      ? "Resume photo sharing"
                      : "Pause photo sharing"}
                  </button>
                </>
              )}
              {album.upload && (
                <>
                  <label className="flex items-start gap-2 rounded-xl bg-white p-3">
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={consent}
                      onChange={(e) => agree(e.target.checked)}
                    />
                    I’m an adult with permission from everyone pictured,
                    including children’s guardians, to share these photos in
                    this party’s downloadable album and video.
                  </label>
                  <label className="block font-bold">
                    Upload party photos
                    <input
                      type="file"
                      multiple
                      accept="image/*"
                      disabled={!consent || busy}
                      className="mt-2 block w-full min-w-0 max-w-full rounded-xl bg-white p-3 disabled:opacity-60"
                      onChange={(e) => {
                        const files = Array.from(e.target.files ?? []);
                        e.target.value = "";
                        if (files.length) void run(() => upload(files));
                      }}
                    />
                  </label>
                  <p>
                    Up to 100 photos per party. Location data is removed. The
                    host reviews photos before sharing.
                  </p>
                </>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  className={secondary}
                  disabled={busy}
                  onClick={() => void run(refresh)}
                >
                  Refresh album
                </button>
                {!!approved.length && (
                  <button
                    className={button}
                    disabled={busy}
                    onClick={() => void run(() => download(approved))}
                  >
                    Download album (.zip)
                  </button>
                )}
                {album.videoReady ? (
                  <>
                    <button
                      className={secondary}
                      disabled={busy}
                      onClick={() =>
                        void run(async () =>
                          watch((await api<{ url: string }>("movie")).url),
                        )
                      }
                    >
                      Watch video
                    </button>
                    <button
                      className={button}
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          location.assign(
                            (
                              await api<{ url: string }>("movie", {
                                value: true,
                              })
                            ).url,
                          );
                        })
                      }
                    >
                      Download video
                    </button>
                  </>
                ) : null}
              </div>
              {movie && (
                <video
                  className="w-full rounded-lg"
                  controls
                  playsInline
                  src={movie}
                />
              )}
              <p>
                {album.videoExpires &&
                Date.parse(album.videoExpires) <= album.serverTime
                  ? "The video has expired."
                  : album.videoReady && album.videoExpires
                    ? "Video available until " +
                      new Date(album.videoExpires).toLocaleString("en-US")
                    : Date.parse(album.videoStart) > album.serverTime
                      ? "Video scheduled for " +
                        new Date(album.videoStart).toLocaleString("en-US") +
                        ". Only approved photos are included."
                      : approved.length
                        ? "Preparing the video from approved photos…"
                        : "The video needs at least one approved photo."}
              </p>
              {!host && (
                <>
                  {!album.videoReady && !album.videoExpires && (
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={album.notify}
                        disabled={busy}
                        onChange={(e) => {
                          const value = e.target.checked;
                          void run(async () => {
                            await api("notify", { value });
                            await refresh();
                          });
                        }}
                      />
                      Email me once when the video is ready.
                    </label>
                  )}
                  <button
                    className={secondary}
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await api("logout");
                        set(undefined);
                        watch("");
                        agree(false);
                        write("");
                      })
                    }
                  >
                    Sign out of album
                  </button>
                </>
              )}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {album.photos.map((p) => (
                  <div key={p.id} className="space-y-1 rounded-xl bg-white p-2">
                    <a href={p.url} target="_blank" rel="noreferrer">
                      <img
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        alt="Party photo"
                        src={p.url}
                        className="aspect-square w-full rounded-lg object-cover"
                      />
                    </a>
                    {!p.approved && <strong>Awaiting approval</strong>}
                    {host && !p.approved && (
                      <button
                        className={button}
                        disabled={busy}
                        onClick={() =>
                          void run(async () => {
                            await api("approve", { photo: p.id });
                            await refresh();
                          })
                        }
                      >
                        Approve
                      </button>
                    )}
                    <button
                      className={secondary}
                      disabled={busy}
                      onClick={() => void run(() => download([p], true))}
                    >
                      Download
                    </button>
                    {(host || p.own) && (
                      <button
                        className="min-h-11 px-2 font-bold text-red-700"
                        disabled={busy}
                        onClick={() => {
                          if (
                            confirm(
                              "Remove this photo from the shared album and future video?",
                            )
                          )
                            void run(async () => {
                              await api("remove", { photo: p.id });
                              await refresh();
                            });
                        }}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
          {busy && <p role="status">Working…</p>}
          {message && <p role="status">{message}</p>}
          {failure && (
            <p role="alert" className="font-bold text-red-800">
              {failure}
            </p>
          )}
        </section>
      )}
    </div>
  );
}
