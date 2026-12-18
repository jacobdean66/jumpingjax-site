create policy marketing_studio_service_only on storage.objects as restrictive for all to anon,authenticated
using (bucket_id <> 'marketing-studio') with check (bucket_id <> 'marketing-studio');
