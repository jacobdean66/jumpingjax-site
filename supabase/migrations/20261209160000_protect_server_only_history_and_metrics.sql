-- These records are accessed by trusted server processes. Browser roles must
-- not read or mutate them, including through privileges (such as TRUNCATE)
-- that row-level security does not govern. Keep service_role grants intact.
alter table public.social_publication_metric_observations enable row level security;
alter table public.social_publication_metric_evidence enable row level security;
alter table public.route_assignment_history enable row level security;

revoke all privileges on table
  public.social_publication_metric_observations,
  public.social_publication_metric_evidence,
  public.route_assignment_history
from public, anon, authenticated;

-- No browser-role policies are intentional: RLS defaults to deny. The existing
-- service_role bypasses RLS and continues to use its existing table privileges.
