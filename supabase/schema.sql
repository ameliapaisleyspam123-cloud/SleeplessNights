create table if not exists public.app_records (
  id text primary key,
  entity text not null,
  record_id text not null,
  data jsonb not null,
  created_date timestamptz default now(),
  updated_date timestamptz default now()
);

create index if not exists app_records_entity_idx on public.app_records (entity);
create unique index if not exists app_records_entity_record_id_idx on public.app_records (entity, record_id);

alter table public.app_records enable row level security;

-- app_records contains campaign data and legacy credentials. Keep it private
-- until access is mediated by authenticated, campaign-scoped server code.
revoke all privileges on table public.app_records from anon, authenticated;

drop policy if exists "App records are readable" on public.app_records;
drop policy if exists "App records can be inserted" on public.app_records;
drop policy if exists "App records can be updated" on public.app_records;
drop policy if exists "App records can be deleted" on public.app_records;

-- A verified Supabase Auth user may retrieve only their own legacy profile.
-- This reconnects an authenticated email to its campaign membership without
-- granting direct table access or returning the legacy password field.
create or replace function public.get_my_app_profile()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select records.data - 'password'
  from public.app_records as records
  where records.entity = 'User'
    and lower(records.data->>'email') = lower(coalesce(auth.jwt()->>'email', ''))
  order by records.updated_date desc
  limit 1;
$$;

revoke all on function public.get_my_app_profile() from public, anon;
grant execute on function public.get_my_app_profile() to authenticated;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'app_records'
  ) then
    alter publication supabase_realtime add table public.app_records;
  end if;
end $$;

drop policy if exists "Campaign assets are readable" on storage.objects;
drop policy if exists "Campaign assets can be uploaded" on storage.objects;
drop policy if exists "Campaign assets can be updated" on storage.objects;
drop policy if exists "Campaign assets can be deleted" on storage.objects;

-- Do not create a public campaign-assets bucket here. A future private bucket
-- must use signed URLs and campaign-scoped authorization.

with admin_campaign as (
  select
    record_id,
    data
  from public.app_records
  where entity = 'Campaign'
  order by
    case when lower(data->>'name') = 'sleepless nights' then 0 else 1 end,
    created_date
  limit 1
),
upsert_admin_campaign as (
  update public.app_records records
  set
    data = jsonb_set(records.data, '{dm_email}', '"ameliapaisleyspam123@gmail.com"', true),
    updated_date = now()
  from admin_campaign
  where records.entity = 'Campaign'
    and records.record_id = admin_campaign.record_id
  returning records.record_id
),
admin_user as (
  select
    coalesce((select record_id from public.app_records where entity = 'User' and lower(data->>'email') = 'ameliapaisleyspam123@gmail.com' limit 1), 'admin_ameliapaisleyspam123') as record_id,
    coalesce((select record_id from admin_campaign), '') as campaign_id
)
insert into public.app_records (id, entity, record_id, data, created_date, updated_date)
select
  'User:' || record_id,
  'User',
  record_id,
  jsonb_build_object(
    'id', record_id,
    'email', 'ameliapaisleyspam123@gmail.com',
    'full_name', 'Amelia',
    'display_name', 'Amelia',
    'campaign_id', campaign_id,
    'campaign_role', 'dm',
    'role', 'admin',
    'created_date', now(),
    'updated_date', now()
  ),
  now(),
  now()
from admin_user
on conflict (id) do update
set
  data = app_records.data
    || jsonb_build_object(
      'email', 'ameliapaisleyspam123@gmail.com',
      'campaign_id', excluded.data->>'campaign_id',
      'campaign_role', 'dm',
      'role', 'admin',
      'updated_date', now()
    ),
  updated_date = now();
