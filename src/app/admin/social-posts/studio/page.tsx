import {marketingDesk} from "@/lib/social-posts/marketing-library";
import { verifyAdminOwnerAccess } from "@/lib/admin/session";
import { AdminAuthError } from "@/app/admin/auth-gate";
import { loadWebsiteRentals } from "@/lib/rentals/public-catalog";
import { rentalDetailPath } from "@/data/rentals";
import { facilityPhoto } from "@/lib/social-posts/play-scene";

import { getCanonicalSiteUrl } from "@/lib/site-url";
import {SuggestionOwner} from "../marketing/SuggestionHistory";
import Studio from "./Studio";
export const dynamic = "force-dynamic";
export default async function StudioPage({
  searchParams,
}: {
  searchParams: Promise<{ trend?:string; item?: string; event?: string;asset?:string;imports?:string }>;
}) {
  const auth = await verifyAdminOwnerAccess();
  if (!auth.ok || auth.identity.readOnly)
    return <AdminAuthError reason={auth.ok ? "invalid_token" : auth.reason} />;
  const [inventory, desk, params] = await Promise.all([
    loadWebsiteRentals(),
    marketingDesk(auth.identity.id),
    searchParams,
  ]);
  const posts=desk.posts;
  const incoming=desk.items.find(x=>x.id===params.asset);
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
    <SuggestionOwner scope={auth.identity.id+(params.event==="1"?":event":":studio")}><Studio
      key={params.event === "1" ? "events" : "standard"}
      events={params.event === "1"}
      incoming={incoming}
      imports={params.imports==="1"}
      preferences={desk.items.filter(x=>desk.feedback[x.id]).map(x=>({title:x.title,campaign:x.campaign,vote:desk.feedback[x.id].vote,bookings:desk.feedback[x.id].bookings})).slice(0,40)}
      clips={params.event==="1"?desk.items.flatMap(x=>x.kind==="video"&&x.url?[{title:x.title,url:x.url}]:[]):[]}
      owner={auth.identity.id}
      trend={params.trend} initial={params.item}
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
    /></SuggestionOwner>
  );
}
