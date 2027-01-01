const PRIVATE_VIDEO_WORKER = "http://jjx-video-edge:3000";

export function aiVideoAppUrl(): string {
  const configured = process.env.AI_VIDEO_APP_URL?.trim().replace(/\/+$/, "");
  if (configured && !isTrustedVideoWorkerUrl(configured)) {
    throw new Error("The video worker must use the private Contabo endpoint.");
  }
  return PRIVATE_VIDEO_WORKER;
}

export function isTrustedVideoWorkerUrl(baseUrl: string): boolean {
  return baseUrl === PRIVATE_VIDEO_WORKER;
}

export function socialPostEffectiveSourceImageUrl(input: {
  approved_image_url?: string | null;
  source_image_url?: string | null;
}): string | null {
  return socialVideoSourceImageUrl(
    input.approved_image_url ?? input.source_image_url ?? null,
  );
}

export function socialVideoSourceImageUrl(
  postSourceImageUrl: string | null,
): string | null {
  if (postSourceImageUrl?.trim()) return postSourceImageUrl.trim();

  const configured = process.env.SOCIAL_POST_VIDEO_SOURCE_IMAGE_URL?.trim();
  if (configured) return configured;

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!siteUrl) return null;

  return `${siteUrl.replace(/\/+$/, "")}/logo.png`;
}

export function isPublicHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}
