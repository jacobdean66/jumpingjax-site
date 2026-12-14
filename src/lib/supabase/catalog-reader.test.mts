import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("catalog reader sees only approved projections and cannot access or change source tables", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE TABLE public.rental_inventory_items(
        id uuid PRIMARY KEY, slug text, category_id text, title text,
        short_description text, description text, starting_price numeric,
        image_src text, image_alt text, age_recommendation text,
        setup_requirements text[], public_visible boolean, is_active boolean,
        length_ft numeric, width_ft numeric, height_ft numeric, internal_notes text);
      CREATE TABLE public.rental_inventory_media(
        id uuid, rental_id uuid, media_type text, url text, alt_text text,
        caption text, sort_order integer, is_cover boolean, poster_url text);
      CREATE TABLE public.bookings(id integer, customer_email text);
      INSERT INTO public.rental_inventory_items(id,slug,title,public_visible,is_active,internal_notes)
        VALUES ('11111111-1111-4111-8111-111111111111','approved','Approved',true,true,'private'),
               ('22222222-2222-4222-8222-222222222222','hidden','Hidden',false,true,'private'),
               ('33333333-3333-4333-8333-333333333333','inactive','Inactive',true,false,'private');
      INSERT INTO public.rental_inventory_media(id,rental_id,url)
        SELECT id,id,'/public.jpg' FROM public.rental_inventory_items;
    `);
    await db.exec(await readFile(new URL("../../../supabase/migrations/20261210210000_preview_catalog_reader.sql", import.meta.url), "utf8"));
    await db.exec("SET ROLE jjx_preview_catalog_reader");
    assert.deepEqual((await db.query("SELECT slug FROM catalog_preview.items")).rows, [{slug:"approved"}]);
    assert.deepEqual((await db.query("SELECT slug FROM catalog_preview.media")).rows, [{slug:"approved"}]);
    await assert.rejects(db.query("SELECT internal_notes FROM catalog_preview.items"));
    await assert.rejects(db.query("SELECT * FROM public.rental_inventory_items"), /permission denied/);
    await assert.rejects(db.query("SELECT * FROM public.bookings"), /permission denied/);
    await assert.rejects(db.query("UPDATE catalog_preview.items SET title='changed'"), /permission denied/);
    await assert.rejects(db.query("DELETE FROM public.rental_inventory_items"), /permission denied/);
  } finally {
    await db.close();
  }
});
