import { RENTALS, rentalDetailPath } from "@/data/rentals";
import { getCanonicalSiteUrl } from "@/lib/site-url";

const site = getCanonicalSiteUrl();

export const photoDrafts = [
  {
    title: "Indoor birthdays in Greenwood",
    focus: "facility-parties",
    image: site + "/marketing/jumping-jax-facility-empty-v2.png",
    caption: "Rain in the forecast for their birthday? Bring the cake to Jumping Jax in Greenwood. Kids can bounce and slide indoors, then head to your party room for candles and cake.\n\nCompare packages and check your date → " + site + "/facility-parties",
  },
  ...RENTALS.filter(r => r.categoryId === "bounce-houses" && r.startingPrice > 0).map(r => ({
    title: r.title,
    focus: "rentals",
    image: new URL(r.imageSrc, site).href,
    caption: `What if the birthday party was right outside your back door? Rent the ${r.title} from Jumping Jax in Greenwood, SC. One-day rentals start at $${r.startingPrice}. Delivery is priced separately.\n\nSee dimensions and check your date → ${site}${rentalDetailPath(r)}`,
  })),
];
