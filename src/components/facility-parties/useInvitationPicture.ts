"use client";

import { useEffect, useState, type ClipboardEvent } from "react";

export function useInvitationPicture() {
  const [picture, setPicture] = useState<{ file: File; url: string } | null>(null);
  const [error, setError] = useState("");
  const [inspire, setInspire] = useState(false);
  const [description, setDescription] = useState("");
  useEffect(() => () => { if (picture) URL.revokeObjectURL(picture.url); }, [picture]);

  function clear() {
    setPicture(null);
    setError("");
    setInspire(false);
    setDescription("");
  }

  function choose(file?: File) {
    if (!file) return false;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 4 * 1024 * 1024) {
      setError("Choose a JPG, PNG or WebP up to 4 MB.");
      return false;
    }
    setError("");
    setPicture({ file, url: URL.createObjectURL(file) });
    return true;
  }

  function paste(event: ClipboardEvent) {
    const data = event.clipboardData;
    const file = Array.from(data.files).find(item => item.type.startsWith("image/"))
      ?? Array.from(data.items).find(item => item.kind === "file" && item.type.startsWith("image/"))?.getAsFile();
    if (!file) return false;
    event.preventDefault();
    return choose(file);
  }

  return { picture, error, clear, choose, paste, inspire, setInspire, description, setDescription };
}

// Send a small reference to the agent. Keep the original file for explicit artwork confirmation.
export async function pictureReference(url: string, maxSide = 768) {
  const image = new Image();
  image.src = url;
  await image.decode();
  const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Couldn’t read this picture. Try another screenshot.");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.82);
}
