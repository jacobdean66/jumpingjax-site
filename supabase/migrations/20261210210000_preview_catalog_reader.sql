-- A dedicated login is enabled separately with a generated, privately stored password.
CREATE ROLE jjx_preview_catalog_reader NOLOGIN NOINHERIT NOSUPERUSER
  NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 4;

CREATE SCHEMA catalog_preview;
REVOKE ALL ON SCHEMA catalog_preview FROM PUBLIC;

CREATE VIEW catalog_preview.items WITH (security_barrier = true) AS
SELECT slug, category_id, title, short_description, description, starting_price,
       image_src, image_alt, age_recommendation, setup_requirements,
       public_visible, is_active, length_ft, width_ft, height_ft
FROM public.rental_inventory_items
WHERE public_visible IS TRUE AND is_active IS NOT FALSE;

CREATE VIEW catalog_preview.media WITH (security_barrier = true) AS
SELECT i.slug, m.id, m.media_type, m.url, m.alt_text, m.caption,
       m.sort_order, m.is_cover, m.poster_url
FROM public.rental_inventory_media m
JOIN public.rental_inventory_items i ON i.id = m.rental_id
WHERE i.public_visible IS TRUE AND i.is_active IS NOT FALSE;

REVOKE ALL ON ALL TABLES IN SCHEMA catalog_preview FROM PUBLIC;
GRANT USAGE ON SCHEMA catalog_preview TO jjx_preview_catalog_reader;
GRANT SELECT ON catalog_preview.items, catalog_preview.media TO jjx_preview_catalog_reader;
GRANT CONNECT ON DATABASE postgres TO jjx_preview_catalog_reader;
ALTER ROLE jjx_preview_catalog_reader SET statement_timeout = '5s';
ALTER ROLE jjx_preview_catalog_reader SET idle_in_transaction_session_timeout = '5s';
