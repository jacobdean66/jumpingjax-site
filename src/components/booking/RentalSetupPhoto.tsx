"use client";

import { useRef, useState } from "react";
import { SETUP_PHOTO_ACCEPT, SETUP_PHOTO_MAX_BYTES } from "@/lib/rentals/setup-photo";

const allowedTypes = SETUP_PHOTO_ACCEPT.split(",");

async function fitPhoto(file: File): Promise<File> {
  if (!file.size || file.size > 20 * 1024 * 1024) throw new Error("Photo too large");
  if (allowedTypes.includes(file.type) && file.size <= SETUP_PHOTO_MAX_BYTES) return file;
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("Photo conversion unavailable");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", 0.8));
    if (!blob || blob.size > SETUP_PHOTO_MAX_BYTES) throw new Error("Photo too large");
    return new File([blob], "setup-photo.jpg", { type: "image/jpeg" });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function RentalSetupPhoto({ photo, setPhoto, setPreparing }: {
  photo: File | null;
  setPhoto: (photo: File | null) => void;
  setPreparing: (preparing: boolean) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  return (
    <section aria-labelledby="rental-setup-photo-heading" className="mt-6 rounded-2xl border border-white/15 p-4 text-white sm:p-6">
      <h3 id="rental-setup-photo-heading" className="font-bold">Want to add a photo of where we’ll set up? <span className="font-normal text-slate-300">(Optional)</span></h3>
      <p id="rental-setup-photo-help" className="mt-1 text-sm text-slate-300">One wide photo helps our delivery team see the space. Please avoid including people, license plates, or other private details.</p>
      <label className="mt-3 inline-flex min-h-12 cursor-pointer items-center rounded-full border border-cyan-300/60 px-4 py-2 text-sm font-bold text-cyan-100 focus-within:ring-2 focus-within:ring-cyan-300">
        {busy ? "Preparing photo…" : photo ? "Change photo" : "Add a photo"}
        <input type="file" ref={fileInput} className="sr-only" aria-describedby="rental-setup-photo-help" disabled={busy} accept={SETUP_PHOTO_ACCEPT + ",image/heic,image/heif,.heic,.heif"} onChange={async event => {
          const file = event.currentTarget.files?.[0];
          if (!file) return;
          setPreparing(true);
          setBusy(true);
          setError(null);
          try { setPhoto(await fitPhoto(file)); }
          catch {
            if (fileInput.current) fileInput.current.value = "";
            setError(photo ? "Could not read that photo. Your previous photo is still attached." : "Could not read that photo. Use a JPG, PNG, or WebP, or continue without one.");
          } finally {
            setPreparing(false);
            setBusy(false);
          }
        }} />
      </label>
      {photo && <div className="mt-2 flex flex-wrap items-center gap-3 text-sm"><span role="status">Photo attached</span><button type="button" disabled={busy} className="min-h-11 text-cyan-200 underline" onClick={() => {
        setPhoto(null);
        setError(null);
        if (fileInput.current) fileInput.current.value = "";
      }}>Remove photo</button></div>}
      {error && <p role="alert" className="mt-2 text-sm text-amber-100">{error}</p>}
    </section>
  );
}
