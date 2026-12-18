import { verifyAdminOwnerAccess } from "@/lib/admin/session";
import { AdminAuthError } from "@/app/admin/auth-gate";
import { loadWebsiteRentals } from "@/lib/rentals/public-catalog";
import { rentalDetailPath } from "@/data/rentals";
import { facilityPhoto } from "@/lib/social-posts/play-scene";
import { listSocialPosts } from "@/lib/social-posts/social-post-data";
import { getCanonicalSiteUrl } from "@/lib/site-url";
import Studio from "./Studio";
export const dynamic = "force-dynamic";
export default async function StudioPage({
  searchParams,
}: {
  searchParams: Promise<{ item?: string; event?: string }>;
}) {
  const auth = await verifyAdminOwnerAccess();
  if (!auth.ok || auth.identity.readOnly)
    return <AdminAuthError reason={auth.ok ? "invalid_token" : auth.reason} />;
  const [inventory, posts, params] = await Promise.all([
    loadWebsiteRentals(),
    listSocialPosts().catch(() => []),
    searchParams,
  ]);
  const site = getCanonicalSiteUrl();
  const products = inventory
    .filter((r) => r.imageSrc)
    .map((r) => ({
      title: r.title,
      url: r.imageSrc,
      slug: r.slug,
      age: r.ageRecommendation,
      category: r.categoryId,
      link: site + rentalDetailPath(r),
      description: r.shortDescription,
    }));
  products.sort((a, b) => a.title.localeCompare(b.title));
  return (
    <Studio
      key={params.event === "1" ? "events" : "standard"}
      events={params.event === "1"}
      clips={
        params.event === "1"
          ? posts
              .flatMap((x) =>
                x.media_type === "video" &&
                x.media_url &&
                /^(https:\/\/|\/[^/])/.test(x.media_url)
                  ? [{ title: x.title || "Saved video", url: x.media_url }]
                  : [],
              )
              .slice(0, 60)
          : []
      }
      owner={auth.identity.id}
      initial={params.item}
      recent={posts.slice(0, 30).map((p) => p.title ?? "")}
      products={[
        {
          title: "Indoor party room",
          slug: "facility",
          category: "facility",
          url: facilityPhoto,
          link: site + "/facility-parties",
          description: "Indoor parties in Greenwood, SC",
          age: "Socks on the mats. Keep exits clear.",
        },
        ...products,
      ]}
    />
  );
}
