-- Authenticated campaign data gateway for the legacy app_records store.
-- Direct table privileges stay revoked; clients may only use these functions.

begin;

create or replace function public.get_my_app_records()
returns table (entity text, data jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (
    select
      lower(coalesce(auth.jwt()->>'email', '')) as email,
      profile.data->>'campaign_id' as campaign_id,
      lower(coalesce(profile.data->>'campaign_role', '')) as campaign_role,
      lower(coalesce(profile.data->>'role', '')) as app_role
    from public.app_records as profile
    where profile.entity = 'User'
      and lower(profile.data->>'email') = lower(coalesce(auth.jwt()->>'email', ''))
    order by profile.updated_date desc
    limit 1
  )
  select
    records.entity,
    case when records.entity = 'User' then records.data - 'password' else records.data end
  from public.app_records as records
  cross join me
  where me.email <> ''
    and (
      records.entity = 'WhatsNew'
      or (records.entity = 'PlayerNote' and lower(coalesce(records.data->>'created_by', '')) = me.email)
      or (
        me.app_role = 'admin'
        and records.entity <> 'PlayerNote'
      )
      or (
        me.app_role <> 'admin'
        and (
          (records.entity = 'Campaign' and records.record_id = me.campaign_id)
          or (
            records.entity = 'User'
            and records.data->>'campaign_id' = me.campaign_id
          )
          or (
            me.campaign_role = 'dm'
            and records.entity <> 'PlayerNote'
            and (
              records.data->>'campaign_id' = me.campaign_id
              or (
                records.entity = 'Broadcast'
                and coalesce(records.data->>'campaign_id', '') in ('', me.campaign_id)
              )
            )
          )
          or (
            me.campaign_role <> 'dm'
            and records.data->>'campaign_id' = me.campaign_id
            and (
              records.entity in ('Initiative', 'Shop')
              or (
                records.entity in ('LoreEntry', 'CharacterSheet', 'TimelineEvent')
                and coalesce(records.data->>'visibility', 'public') not in ('archived', 'dm_only')
                and (
                  coalesce(records.data->>'visibility', 'public') <> 'specific_players'
                  or coalesce(records.data->'allowed_emails', '[]'::jsonb) ? me.email
                )
              )
              or (
                records.entity = 'Document'
                and coalesce(records.data->>'visibility', 'public') <> 'archived'
                and (
                  coalesce(records.data->>'visibility', 'public') = 'public'
                  or coalesce(records.data->'allowed_emails', '[]'::jsonb) ? me.email
                )
              )
              or (
                records.entity = 'Message'
                and (
                  coalesce(records.data->>'channel', '') = 'group'
                  or me.email = any(string_to_array(coalesce(records.data->>'channel', ''), '|'))
                )
              )
              or records.entity = 'Broadcast'
            )
          )
        )
      )
    );
$$;

revoke all on function public.get_my_app_records() from public, anon;
grant execute on function public.get_my_app_records() to authenticated;

create or replace function public.upsert_my_app_record(p_entity text, p_record jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  auth_email text := lower(coalesce(auth.jwt()->>'email', ''));
  me jsonb;
  existing jsonb;
  clean_record jsonb := coalesce(p_record, '{}'::jsonb) - 'password';
  target_record_id text := clean_record->>'id';
  my_campaign text;
  is_admin boolean;
  is_dm boolean;
  allowed boolean := false;
begin
  if auth_email = '' or target_record_id is null or target_record_id = '' then
    raise exception 'Authentication and a record id are required';
  end if;

  select records.data - 'password' into me
  from public.app_records as records
  where records.entity = 'User'
    and lower(records.data->>'email') = auth_email
  order by records.updated_date desc
  limit 1;

  if me is null then raise exception 'No campaign profile exists for this account'; end if;

  my_campaign := me->>'campaign_id';
  is_admin := lower(coalesce(me->>'role', '')) = 'admin';
  is_dm := is_admin or lower(coalesce(me->>'campaign_role', '')) = 'dm';

  select records.data - 'password' into existing
  from public.app_records as records
  where records.entity = p_entity and records.record_id = target_record_id
  limit 1;

  if p_entity = 'PlayerNote' then
    allowed := clean_record->>'campaign_id' = my_campaign
      and lower(coalesce(clean_record->>'created_by', auth_email)) = auth_email;
    clean_record := jsonb_set(clean_record, '{created_by}', to_jsonb(auth_email), true);
  elsif is_admin then
    allowed := true;
  elsif is_dm then
    allowed :=
      (p_entity = 'Campaign' and target_record_id = my_campaign)
      or (p_entity = 'User' and coalesce(existing->>'campaign_id', clean_record->>'campaign_id') = my_campaign)
      or (p_entity = 'Broadcast' and coalesce(clean_record->>'campaign_id', '') in ('', my_campaign))
      or clean_record->>'campaign_id' = my_campaign;
    if p_entity = 'User' and existing is not null then
      clean_record := jsonb_set(clean_record, '{role}', coalesce(existing->'role', '"user"'::jsonb), true);
    end if;
  elsif p_entity = 'User' and lower(coalesce(existing->>'email', clean_record->>'email', '')) = auth_email then
    allowed := true;
    clean_record := existing || jsonb_build_object(
      'display_name', coalesce(clean_record->>'display_name', existing->>'display_name'),
      'full_name', coalesce(clean_record->>'full_name', existing->>'full_name'),
      'last_seen_at', coalesce(clean_record->>'last_seen_at', existing->>'last_seen_at'),
      'updated_date', now()
    );
  elsif p_entity = 'Message' then
    allowed := clean_record->>'campaign_id' = my_campaign
      and lower(coalesce(clean_record->>'created_by', auth_email)) = auth_email
      and (
        coalesce(clean_record->>'channel', '') = 'group'
        or auth_email = any(string_to_array(coalesce(clean_record->>'channel', ''), '|'))
      );
    clean_record := jsonb_set(clean_record, '{created_by}', to_jsonb(auth_email), true);
  elsif p_entity = 'CharacterSheet' then
    allowed := clean_record->>'campaign_id' = my_campaign
      and (
        lower(coalesce(existing->>'created_by', clean_record->>'created_by', '')) = auth_email
        or lower(coalesce(existing->>'assigned_to_email', clean_record->>'assigned_to_email', '')) = auth_email
      );
  end if;

  if not allowed then raise exception 'This account cannot write that record'; end if;

  clean_record := jsonb_set(clean_record, '{updated_date}', to_jsonb(now()), true);
  if existing is null then
    clean_record := jsonb_set(clean_record, '{created_date}', to_jsonb(now()), true);
  else
    clean_record := jsonb_set(clean_record, '{created_date}', coalesce(existing->'created_date', to_jsonb(now())), true);
  end if;

  insert into public.app_records (id, entity, record_id, data, created_date, updated_date)
  values (
    p_entity || ':' || target_record_id,
    p_entity,
    target_record_id,
    clean_record,
    coalesce((clean_record->>'created_date')::timestamptz, now()),
    now()
  )
  on conflict (id) do update set
    data = excluded.data,
    updated_date = now();

  return clean_record;
end;
$$;

revoke all on function public.upsert_my_app_record(text, jsonb) from public, anon;
grant execute on function public.upsert_my_app_record(text, jsonb) to authenticated;

create or replace function public.delete_my_app_record(p_entity text, p_record_id text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  auth_email text := lower(coalesce(auth.jwt()->>'email', ''));
  me jsonb;
  existing jsonb;
  my_campaign text;
  is_admin boolean;
  is_dm boolean;
  allowed boolean := false;
begin
  if auth_email = '' then raise exception 'Authentication is required'; end if;

  select records.data - 'password' into me
  from public.app_records as records
  where records.entity = 'User' and lower(records.data->>'email') = auth_email
  order by records.updated_date desc limit 1;

  select records.data - 'password' into existing
  from public.app_records as records
  where records.entity = p_entity and records.record_id = p_record_id limit 1;

  if me is null or existing is null then return false; end if;
  my_campaign := me->>'campaign_id';
  is_admin := lower(coalesce(me->>'role', '')) = 'admin';
  is_dm := is_admin or lower(coalesce(me->>'campaign_role', '')) = 'dm';

  if p_entity = 'PlayerNote' then
    allowed := existing->>'campaign_id' = my_campaign
      and lower(coalesce(existing->>'created_by', '')) = auth_email;
  elsif is_admin then
    allowed := true;
  elsif is_dm then
    allowed :=
      (p_entity = 'Campaign' and p_record_id = my_campaign)
      or (p_entity = 'User' and existing->>'campaign_id' = my_campaign)
      or existing->>'campaign_id' = my_campaign;
  elsif p_entity in ('Message', 'CharacterSheet') then
    allowed := existing->>'campaign_id' = my_campaign
      and (
        lower(coalesce(existing->>'created_by', '')) = auth_email
        or lower(coalesce(existing->>'assigned_to_email', '')) = auth_email
      );
  end if;

  if not allowed then raise exception 'This account cannot delete that record'; end if;
  delete from public.app_records where entity = p_entity and record_id = p_record_id;
  return true;
end;
$$;

revoke all on function public.delete_my_app_record(text, text) from public, anon;
grant execute on function public.delete_my_app_record(text, text) to authenticated;

commit;
