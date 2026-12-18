-- Return only whether the caller has a site password.
begin;

create or replace function public.has_my_account_password()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from auth.users u
    where u.id = auth.uid()
      and nullif(u.encrypted_password, '') is not null
  );
$$;

revoke all on function public.has_my_account_password() from public, anon;
grant execute on function public.has_my_account_password() to authenticated;

commit;
