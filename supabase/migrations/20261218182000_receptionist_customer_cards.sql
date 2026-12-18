-- A customer is a staff-maintained identity. A shared contact is not a unique identifier.
create table public.jjx_customers (
 id uuid primary key default gen_random_uuid(),
 name text not null check(length(trim(name)) between 1 and 100),
 phone text check(phone ~ '^[2-9][0-9]{9}$'),
 email text check(email=lower(trim(email)) and length(email)<=254),
 address text not null default '' check(length(address)<=240),
 preference text not null default 'Ask first' check(preference in ('Ask first','Phone','Email','Text')),
 notes text not null default '' check(length(notes)<=800),
 revision integer not null default 1,
 updated_at timestamptz not null default now(), updated_by text not null,
 created_at timestamptz not null default now(),
 check(phone is not null or email is not null)
);
create unique index jjx_customer_exact on public.jjx_customers(lower(trim(name)),coalesce(phone,''),coalesce(email,''));
create index jjx_customer_phone on public.jjx_customers(phone);
create index jjx_customer_email on public.jjx_customers(email);
create index jjx_customer_recent on public.jjx_customers(updated_at desc);
alter table public.jjx_customers enable row level security;
revoke all on public.jjx_customers from public,anon,authenticated;
grant select,insert,update on public.jjx_customers to service_role;
create function public.receptionist_customer_cards(p text,e text)
returns table(id text,href text,name text,address text,brand text,last4 text)
language sql stable security invoker set search_path='' as $$
 select c.id::text,'/admin/customers/'||c.id::text,c.name,c.address,null::text,null::text
 from public.jjx_customers c where (p is not null and c.phone=p) or (e is not null and c.email=e)
 order by c.updated_at desc limit 50
$$;
revoke execute on function public.receptionist_customer_cards(text,text) from public,anon,authenticated;
grant execute on function public.receptionist_customer_cards(text,text) to service_role;
