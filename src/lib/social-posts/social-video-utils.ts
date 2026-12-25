const DEFAULT_AI_VIDEO_APP_URL = "https://ai-video-app-orcin.vercel.app";

export function aiVideoAppUrl(): string {
  return (
    process.env.AI_VIDEO_APP_URL?.trim() || DEFAULT_AI_VIDEO_APP_URL
  ).replace(/\/+$/, "");
}

// The only addresses that may ever receive the worker credential: the hosted
// worker and the private worker on the self-hosted server's internal network.
const TRUSTED_VIDEO_WORKER_URLS: readonly string[] = [
  DEFAULT_AI_VIDEO_APP_URL,
  "http://jjx-video-edge:3000",
];

export function isTrustedVideoWorkerUrl(baseUrl: string): boolean {
  return TRUSTED_VIDEO_WORKER_URLS.includes(baseUrl);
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
