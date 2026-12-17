alter table public.bookings
 add column customer_arrival_note text check(length(customer_arrival_note)<=500),
 add column requested_new_address text check(length(requested_new_address) between 8 and 250),
 add column requested_new_time text check(requested_new_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');

-- Staff resolve each request separately using the existing rental editor.
create function public.resolve_delivery_requests() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if new.event_address is distinct from old.event_address then new.requested_new_address:=null; end if;
 if new.requested_delivery_window is distinct from old.requested_delivery_window then new.requested_new_time:=null; end if;
 return new;
end $$;
revoke all on function public.resolve_delivery_requests() from public,anon,authenticated;
create trigger resolve_delivery_requests before update of event_address,requested_delivery_window
 on public.bookings for each row execute function public.resolve_delivery_requests();

create function public.save_delivery_preferences(p_id text,p_email text,p_revision text,p_address text,p_time text,p_note text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare b public.bookings%rowtype;
begin
 select * into b from public.bookings where id::text=p_id for update;
 if not found or (p_email<>'' and lower(btrim(b.customer_email))=p_email
   and b.status in ('pending','approved')
   and b.event_date>(now() at time zone 'America/New_York')::date
   and public.booking_return_revision('rental',p_id,p_email)=p_revision) is not true
 then return false; end if;
 update public.bookings set customer_arrival_note=nullif(btrim(p_note),''),
   requested_new_address=case when btrim(p_address) is distinct from btrim(b.event_address) then nullif(btrim(p_address),'') end,
   requested_new_time=case when p_time is distinct from b.requested_delivery_window then nullif(p_time,'') end
 where id=b.id;
 return found;
end $$;
revoke all on function public.save_delivery_preferences(text,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.save_delivery_preferences(text,text,text,text,text,text) to service_role;
