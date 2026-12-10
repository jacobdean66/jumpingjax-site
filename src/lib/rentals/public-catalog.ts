import { isCatalogReaderConfigured, readCatalogInventory, readCatalogMedia } from "@/lib/supabase/catalog-reader";
import {
  isCategoryId,
  type Rental,
  type RentalCategoryId,
  type RentalMedia,
} from "@/data/rentals";
import { OWNER_DIMENSIONS } from "@/data/owner-dimensions";
import { normalizeRentalMedia } from "@/lib/admin/inventory-media";
import {
  isSupabaseServiceConfigured,
  createServiceRoleClient,
} from "@/lib/supabase/admin";

type PublicCatalogRow = {
  slug: string;
  category_id: string;
  title: string;
  short_description: string | null;
  description: string | null;
  starting_price: number | string | null;
  image_src: string | null;
  image_alt: string | null;
  age_recommendation: string | null;
  setup_requirements: string[] | null;
  public_visible: boolean | null;
  is_active: boolean | null;
  length_ft?: number | string | null;
  width_ft?: number | string | null;
  height_ft?: number | string | null;
};

function numberValue(value: number | string | null | undefined): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function inventoryRowToRental(row: PublicCatalogRow): Rental | null {
  if (!isCategoryId(row.category_id)) return null;
  const slug = row.slug.trim();
  const title = row.title.trim();
  if (!slug || !title) return null;

  return {
    id: `${row.category_id}/${slug}`,
    slug,
    categoryId: row.category_id,
    title,
    shortDescription: row.short_description ?? "",
    description: row.description ?? "",
    startingPrice: numberValue(row.starting_price),
    imageSrc: row.image_src ?? "",
    imageAlt: row.image_alt ?? title,
    ageRecommendation: row.age_recommendation ?? "",
    setupRequirements: row.setup_requirements ?? [],
    dimensions: OWNER_DIMENSIONS[slug] ?? {
      lengthFt: row.length_ft == null ? null : numberValue(row.length_ft),
      widthFt: row.width_ft == null ? null : numberValue(row.width_ft),
      heightFt: row.height_ft == null ? null : numberValue(row.height_ft),
    },
  };
}

/** Only approved inventory rows may appear on the public website. */
export function mergeWebsiteRentals(
  inventoryRows: readonly PublicCatalogRow[],
): Rental[] {
  return inventoryRows
    .filter((row) => row.public_visible === true && row.is_active !== false)
    .map(inventoryRowToRental)
    .filter((rental): rental is Rental => rental !== null)
    .sort((a, b) => {
    if (a.categoryId === b.categoryId) {
      return a.title.localeCompare(b.title);
    }
    return a.categoryId.localeCompare(b.categoryId);
  });
}

async function loadInventoryCatalogRows(): Promise<PublicCatalogRow[]> {
  if (isCatalogReaderConfigured()) return await readCatalogInventory() as unknown as PublicCatalogRow[];
  if (!isSupabaseServiceConfigured()) throw new Error("Rental catalog database is not configured");

  try {
    const supabase = createServiceRoleClient();
    const { data, error } = await supabase
      .from("rental_inventory_items")
      .select(
        [
          "slug",
          "category_id",
          "title",
          "short_description",
          "description",
          "starting_price",
          "image_src",
          "image_alt",
          "age_recommendation",
          "setup_requirements",
          "public_visible",
          "is_active",
          "length_ft",
          "width_ft",
          "height_ft",
        ].join(", "),
      );

    if (error) {
      throw error;
    }

    return (data ?? []) as unknown as PublicCatalogRow[];
  } catch (error) {
    console.error("[public-catalog] inventory load failed", error);
    throw new Error("Rental catalog database is unavailable");
  }
}

/** Website-facing rental catalog driven by inventory public approval. */
export async function loadWebsiteRentals(): Promise<Rental[]> {
  const rows = await loadInventoryCatalogRows();
  return mergeWebsiteRentals(rows);
}

export async function loadWebsiteRentalsInCategory(
  categoryId: RentalCategoryId,
): Promise<Rental[]> {
  const rentals = await loadWebsiteRentals();
  return rentals.filter((rental) => rental.categoryId === categoryId);
}

export async function getWebsiteRentalInCategory(
  categoryId: string,
  slug: string,
): Promise<Rental | undefined> {
  if (!isCategoryId(categoryId)) return undefined;
  const rentals = await loadWebsiteRentals();
  const rental = rentals.find(
    (rental) => rental.categoryId === categoryId && rental.slug === slug,
  );
  if (!rental) return undefined;
  return { ...rental, media: await loadRentalDetailMedia(rental) };
}

type PublicMediaRow = {
  id: string;
  media_type: "image" | "video";
  url: string;
  alt_text: string | null;
  caption: string | null;
  sort_order: number | null;
  is_cover: boolean | null;
  poster_url: string | null;
};

async function loadRentalDetailMedia(rental: Rental): Promise<RentalMedia[]> {
  const fallback = {
    rentalId: rental.id,
    imageSrc: rental.imageSrc,
    imageAlt: rental.imageAlt,
  };
  if (isCatalogReaderConfigured()) {
    try {
      const rows = await readCatalogMedia(rental.slug) as unknown as PublicMediaRow[];
      return normalizeRentalMedia(rows.map((row) => ({
        id: row.id, mediaType: row.media_type, url: row.url, altText: row.alt_text ?? "",
        caption: row.caption ?? "", sortOrder: row.sort_order ?? 0,
        isCover: row.is_cover === true, posterUrl: row.poster_url,
      })), fallback);
    } catch {
      return normalizeRentalMedia([], fallback);
    }
  }
  if (!isSupabaseServiceConfigured()) return normalizeRentalMedia([], fallback);
  try {
    const supabase = createServiceRoleClient();
    const { data: item, error: itemError } = await supabase
      .from("rental_inventory_items")
      .select("id")
      .eq("slug", rental.slug)
      .maybeSingle();
    if (itemError || !item?.id) return normalizeRentalMedia([], fallback);
    const { data, error } = await supabase
      .from("rental_inventory_media")
      .select("id, media_type, url, alt_text, caption, sort_order, is_cover, poster_url")
      .eq("rental_id", item.id)
      .order("sort_order", { ascending: true });
    if (error) {
      console.error("[public-catalog] rental media load failed", error.message);
      return normalizeRentalMedia([], fallback);
    }
    const media = ((data ?? []) as unknown as PublicMediaRow[]).map((row) => ({
      id: row.id,
      mediaType: row.media_type,
      url: row.url,
      altText: row.alt_text ?? "",
      caption: row.caption ?? "",
      sortOrder: row.sort_order ?? 0,
      isCover: row.is_cover === true,
      posterUrl: row.poster_url,
    }));
    return normalizeRentalMedia(media, fallback);
  } catch (error) {
    console.error("[public-catalog] rental media load failed", error);
    return normalizeRentalMedia([], fallback);
  }
}

export async function getWebsiteRentalBySlug(
  slug: string,
): Promise<Rental | undefined> {
  const clean = slug.trim();
  if (!clean) return undefined;
  const rentals = await loadWebsiteRentals();
  return rentals.find((rental) => rental.slug === clean);
}
