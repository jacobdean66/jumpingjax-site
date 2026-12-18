"use client";
import { useState } from "react";
import Link from "next/link";
import { saveFile } from "./api";
export function SaveMedia({
  media,
  title,
  prompt = "",
}: {
  media: Blob | string;
  title: string;
  prompt?: string;
}) {
  const [saved, save] = useState(false),
    [message, show] = useState(""),
    [busy, set] = useState(false);
  if (saved)
    return (
      <Link
        className="block p-3 font-bold underline"
        href="/admin/social-posts?view=library"
      >
        Saved · Open library
      </Link>
    );
  return (
    <>
      <button
        type="button"
        className="min-h-11 rounded-xl border border-teal-500 px-3 font-bold"
        disabled={busy}
        onClick={async () => {
          if (
            !confirm(
              "Save this file in your private Marketing Studio library? Confirm rights and permissions, including guardian consent for minors.",
            )
          )
            return;
          set(true);
          try {
            const file =
              typeof media === "string"
                ? await fetch(media).then((r) => {
                    if (!r.ok) throw Error("Could not read the file.");
                    return r.blob();
                  })
                : media;
            await saveFile(file, title, prompt);
            save(true);
          } catch (e) {
            show(e instanceof Error ? e.message : "Could not save this file.");
          } finally {
            set(false);
          }
        }}
      >
        {busy ? "Saving…" : "Save privately · " + title}
      </button>
      {message && <small role="alert">{message}</small>}
    </>
  );
}
