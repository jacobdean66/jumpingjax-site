import { RENTALS, rentalDetailPath } from "@/data/rentals";
import { getCanonicalSiteUrl } from "@/lib/site-url";
import { SOCIAL_SOURCE_IMAGES } from "./social-source-images";
import { facilityPhoto, type SceneSource } from "./play-scene";

export function playSources(): SceneSource[] {
  const site = getCanonicalSiteUrl();
  const sources: SceneSource[] = [];
  for (const image of SOCIAL_SOURCE_IMAGES) {
    if (image.assetKind !== "product") continue;
    const path = new URL(image.url).pathname;
    if (path === facilityPhoto) {
      sources.unshift({ title: "Jumping Jax indoor facility", category: "facility", url: image.url, link: site + "/facility-parties" });
      continue;
    }
    const rental = RENTALS.find(r => r.imageSrc === path);
    if (!rental || ["accessories", "yard-games", "foam-parties"].includes(rental.categoryId)) continue;
    sources.push({ title: rental.title, category: rental.categoryId, url: image.url, link: site + rentalDetailPath(rental) });
  }
  return sources;
}
