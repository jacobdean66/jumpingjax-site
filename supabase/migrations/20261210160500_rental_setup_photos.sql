insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('rental-setup-photos', 'rental-setup-photos', false, 3145728, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy rental_setup_photos_service_only on storage.objects as restrictive
for all to anon, authenticated using (bucket_id <> 'rental-setup-photos')
with check (bucket_id <> 'rental-setup-photos');
