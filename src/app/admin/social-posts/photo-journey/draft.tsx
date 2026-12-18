"use client";
import {
  useEffectEvent,
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
  useRef,
  type ReactNode,
} from "react";
import { prepare, sourceFiles } from "./engine";
import { loadClip, videoFiles } from "./cinematic";

// Store the source bytes, never a document-local object URL or a DOM node.
function pack(value: unknown): unknown {
  if (value instanceof HTMLCanvasElement || value instanceof HTMLVideoElement) {
    const source =
      value instanceof HTMLCanvasElement
        ? sourceFiles.get(value)
        : videoFiles.get(value);
    if (!source) throw Error("Missing media");
    return {
      journeyMedia: value instanceof HTMLCanvasElement ? "image" : "video",
      source,
    };
  }
  if (Array.isArray(value)) return value.map(pack);
  if (value && typeof value === "object" && !(value instanceof Blob)) {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, pack(v)]),
    );
  }
  return value;
}
async function unpack(value: unknown): Promise<unknown> {
  if (Array.isArray(value)) return Promise.all(value.map(unpack));
  if (!value || typeof value !== "object" || value instanceof Blob)
    return value;
  if ("journeyMedia" in value && "source" in value) {
    if (value.journeyMedia === "image" && value.source instanceof File)
      return (await prepare(value.source, false)).image;
    if (value.journeyMedia === "video" && value.source instanceof Blob)
      return loadClip(value.source);
    throw Error("Missing saved media");
  }
  if ("blob" in value && value.blob instanceof Blob && "url" in value)
    return { blob: value.blob, url: URL.createObjectURL(value.blob) };
  return Object.fromEntries(
    await Promise.all(
      Object.entries(value).map(async ([k, v]) => [k, await unpack(v)]),
    ),
  );
}
type Draft = {
  data: Map<string, unknown>;
  write: (key: string, value: unknown) => void;
  clear: () => Promise<void>;
  close: () => void;
  settled: () => Promise<void>;
};
const Context = createContext<Draft | null>(null);
async function openDraft(
  owner: string,
  status: (message: string) => void,
): Promise<Draft> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("jjx-photo-journey-v1-" + owner, 1);
    req.onupgradeneeded = () => req.result.createObjectStore("fields");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  try {
    const store = db.transaction("fields").objectStore("fields");
    const keys = store.getAllKeys(),
      values = store.getAll();
    await new Promise<void>((resolve, reject) => {
      values.onsuccess = () => resolve();
      values.onerror = () => reject(values.error);
    });
    const data = new Map<string, unknown>();
    for (const [i, key] of keys.result.entries())
      data.set(String(key), await unpack(values.result[i]));
    let closed = false;
    const changes = new Map<string, unknown>();
    const failed = new Set<string>();
    let pending = 0;
    const listeners = new Set<() => void>();
    function flush() {
      if (closed) return;
      const batch = new Map(changes);
      changes.clear();
      pending++;
      function finish(ok: boolean) {
        for (const key of batch.keys())
          if (ok) failed.delete(key);
          else failed.add(key);
        pending--;
        if (!pending) {
          for (const done of listeners) done();
          listeners.clear();
        }
        if (!closed)
          status(
            failed.size
              ? "Some changes couldn’t be saved. Free space or download your video before leaving."
              : pending
                ? "Saving…"
                : "Saved on this device",
          );
      }
      let tx: IDBTransaction | undefined;
      try {
        tx = db.transaction("fields", "readwrite", { durability: "strict" });
        tx.oncomplete = () => finish(true);
        tx.onabort = () => finish(false);
        const fields = tx.objectStore("fields");
        for (const [key, value] of batch)
          if (value === undefined) fields.delete(key);
          else fields.put(pack(value), key);
      } catch {
        if (tx) tx.abort();
        else finish(false);
      }
    }
    return {
      data,
      write(key, value) {
        if (closed) return;
        if (value === undefined) data.delete(key);
        else data.set(key, value);
        if (!changes.size) queueMicrotask(flush);
        changes.set(key, value);
        status("Saving…");
      },
      async settled() {
        // Let useField's batched IndexedDB transaction begin before checking it.
        await Promise.resolve();
        if (pending && !closed)
          await new Promise<void>((resolve) => listeners.add(resolve));
      },
      clear() {
        return new Promise<void>((resolve, reject) => {
          const tx = db.transaction("fields", "readwrite", {
            durability: "strict",
          });
          tx.objectStore("fields").clear();
          tx.oncomplete = () => {
            closed = true;
            resolve();
          };
          tx.onabort = () => reject(tx.error);
        });
      },
      close() {
        closed = true;
        db.close();
      },
    };
  } catch (e) {
    db.close();
    throw e;
  }
}
export function useDraftCheckpoint() {
  const draft = useContext(Context);
  return async () => {
    await draft?.settled();
  };
}
export function useField<T>(key: string, initial: T | (() => T)) {
  const draft = useContext(Context);
  const state = useState<T>(() =>
    draft?.data.has(key)
      ? (draft.data.get(key) as T)
      : typeof initial === "function"
        ? (initial as () => T)()
        : initial,
  );
  const value = state[0];
  const previous = useRef(value);
  useLayoutEffect(() => {
    if (!Object.is(previous.current, value)) draft?.write(key, value);
    previous.current = value;
  }, [draft, key, value]);
  return state;
}
export function LatestJourney({
  owner,
  children,
}: {
  owner: string;
  children: ReactNode;
}) {
  const [draft, setDraft] = useState<Draft | null | undefined>();
  const [status, setStatus] = useState("Restoring latest journey…");
  useEffect(() => {
    let active = true,
      session: Draft | undefined;
    openDraft(owner, setStatus)
      .then((d) => {
        if (!active) return d.close();
        session = d;
        setDraft(d);
        setStatus(
          d.data.size
            ? "Latest journey restored on this device"
            : "Autosave on this device",
        );
      })
      .catch(() => {
        if (active) {
          setDraft(null);
          setStatus(
            "Local save unavailable. Your changes won’t survive a reload.",
          );
        }
      });
    return () => {
      active = false;
      session?.close();
    };
  }, [owner]);
  async function clear() {
    if (
      !window.confirm(
        "Clear all Photo Journey edits, photos and videos in this browser and start over? Submitted jobs may still be billed.",
      )
    )
      return;
    try {
      await draft?.clear();
      location.reload();
    } catch {
      setStatus("Couldn’t clear this journey. Try again.");
    }
  }
  return (
    <Context.Provider value={draft ?? null}>
      <div className="mb-4 text-sm text-teal-200">
        <span role="status">{status}</span>
        {draft && (
          <button className="ml-3 min-h-11 underline" onClick={clear}>
            Clear local journey
          </button>
        )}
        <p>
          Autosave keeps private photos and edits in this browser. Wait for
          “Saved on this device” before closing. Submitted AI scenes keep
          rendering when you switch apps. Your phone may pause local exports and
          remaining steps until you return.
        </p>
      </div>
      {draft !== undefined && children}
    </Context.Provider>
  );
}
export function useResetResult() {
  const draft = useContext(Context);
  return () => {
    if (draft)
      for (const key of draft.data.keys())
        if (key.startsWith("result.")) draft.write(key, undefined);
  };
}

// Only reconnect on mount. New jobs are already polled by their submitter.
export function useOnRestore(recover: () => void) {
  const run = useEffectEvent(recover);
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) run();
    });
    return () => {
      active = false;
    };
  }, []);
}
