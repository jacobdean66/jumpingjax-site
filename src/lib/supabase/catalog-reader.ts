import "server-only";
import { Pool } from "pg";

let pool: Pool | undefined;

export function isCatalogReaderConfigured(): boolean {
  return Boolean(process.env.CATALOG_READONLY_DATABASE_CONFIG?.trim());
}

function catalogPool(): Pool {
  if (pool) return pool;
  try {
    const config = JSON.parse(process.env.CATALOG_READONLY_DATABASE_CONFIG ?? "{}");
    const projectUrl = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
    if (projectUrl.protocol !== "https:" || !/^[a-z0-9]{20}\.supabase\.co$/.test(projectUrl.hostname) ||
        config.host !== `db.${projectUrl.hostname}` || config.user !== "jjx_preview_catalog_reader" ||
        typeof config.password !== "string" || !config.password ||
        typeof config.ca !== "string" || !config.ca.includes("BEGIN CERTIFICATE")) {
      throw new Error("Invalid catalog reader configuration");
    }
    pool = new Pool({
      host: config.host, port: 5432, database: "postgres", user: config.user,
      password: config.password, ssl: { ca: config.ca, rejectUnauthorized: true },
      max: 2, idleTimeoutMillis: 10000, connectionTimeoutMillis: 5000,
      statement_timeout: 5000, query_timeout: 7000,
      application_name: "preview_catalog_reader",
    });
    pool.on("error", () => console.error("[public-catalog] catalog connection unavailable"));
    return pool;
  } catch {
    throw new Error("Catalog reader configuration is unavailable");
  }
}

export async function readCatalogInventory() {
  try {
    const result = await catalogPool().query("SELECT * FROM catalog_preview.items");
    return result.rows;
  } catch {
    throw new Error("Read-only catalog is unavailable");
  }
}

export async function readCatalogMedia(slug: string) {
  try {
    const result = await catalogPool().query(
      "SELECT id, media_type, url, alt_text, caption, sort_order, is_cover, poster_url FROM catalog_preview.media WHERE slug=$1 ORDER BY sort_order ASC, id ASC",
      [slug],
    );
    return result.rows;
  } catch {
    throw new Error("Read-only catalog media is unavailable");
  }
}
