-- List and switch existing campaign memberships without exposing invite codes
-- or accepting a role or email supplied by the browser.
begin;

create or replace function public.get_my_campaign_choices()
returns table (id text, name text, description text, access_role text)
language sql
stable
security definer
set search_path = ''
as $$
  with profile as (
    select r.data, lower(auth.jwt()->>'email') as email,
      lower(r.data->>'role') = 'admin'
        and lower(auth.jwt()->>'email') = 'ameliapaisleyspam123@gmail.com' as is_global_admin
    from public.app_records r
    where r.entity = 'User' and lower(r.data->>'email') = lower(auth.jwt()->>'email')
    order by r.updated_date desc nulls last, r.id
    limit 1
  )
  select c.record_id, c.data->>'name', c.data->>'description',
    case
      when p.is_global_admin then 'admin'
      when lower(c.data->>'dm_email') = p.email then 'dm'
      when c.record_id = p.data->>'campaign_id'
        and lower(p.data->>'campaign_role') = 'dm' then 'dm'
      else 'player'
    end
  from public.app_records c
  cross join profile p
  where c.entity = 'Campaign'
    and auth.uid() is not null
    and p.email <> ''
    and (
      p.is_global_admin
      or lower(c.data->>'dm_email') = p.email
      or c.record_id = p.data->>'campaign_id'
      or exists (
        select 1
        from jsonb_array_elements_text(
          case when jsonb_typeof(c.data->'player_emails') = 'array'
            then c.data->'player_emails' else '[]'::jsonb end
        ) as player(email)
        where lower(btrim(player.email)) = p.email
      )
    )
  order by c.created_date desc nulls last, c.record_id;
$$;

create or replace function public.switch_my_campaign(p_campaign_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  profile_id text;
  selected_role text;
  updated_profile jsonb;
begin
  if auth.uid() is null or coalesce(auth.jwt()->>'email', '') = '' then
    raise exception 'Sign in before opening a campaign' using errcode = '42501';
  end if;

  select r.id into profile_id
  from public.app_records r
  where r.entity = 'User' and lower(r.data->>'email') = lower(auth.jwt()->>'email')
  order by r.updated_date desc nulls last, r.id
  limit 1
  for update;

  select choice.access_role into selected_role
  from public.get_my_campaign_choices() choice
  where choice.id = p_campaign_id;

  if profile_id is null or selected_role is null then
    raise exception 'This account does not have access to that campaign' using errcode = '42501';
  end if;

  update public.app_records r
  set data = (r.data - 'password') || jsonb_build_object(
        'campaign_id', p_campaign_id,
        'campaign_role', case when selected_role in ('admin', 'dm') then 'dm' else 'player' end,
        'last_seen_at', '',
        'updated_date', now()
      ),
      updated_date = now()
  where r.id = profile_id
  returning r.data into updated_profile;

  return updated_profile;
end;
$$;

revoke all on function public.get_my_campaign_choices() from public, anon;
revoke all on function public.switch_my_campaign(text) from public, anon;
grant execute on function public.get_my_campaign_choices() to authenticated;
grant execute on function public.switch_my_campaign(text) to authenticated;

commit;
