-- First and last names, stored apart. full_name stays and is always the two
-- together: a phone still running the previous version of the app reads and
-- writes that one, and its answer is split at the last space.

alter table public.member_profiles
  add column first_name text,
  add column last_name text;

create function private.sync_names() returns trigger
language plpgsql set search_path = '' as $$
declare
  whole text;
begin
  if (tg_op = 'INSERT' and new.first_name is null)
     or (tg_op = 'UPDATE' and new.full_name is distinct from old.full_name
         and new.first_name is not distinct from old.first_name
         and new.last_name is not distinct from old.last_name) then
    whole := btrim(regexp_replace(new.full_name, '\s+', ' ', 'g'));
    new.first_name := regexp_replace(whole, ' [^ ]+$', '');
    new.last_name := substring(whole from ' ([^ ]+)$');
  end if;
  new.first_name := btrim(regexp_replace(new.first_name, '\s+', ' ', 'g'));
  new.last_name := nullif(btrim(regexp_replace(new.last_name, '\s+', ' ', 'g')), '');
  new.full_name := concat_ws(' ', new.first_name, new.last_name);
  return new;
end
$$;
revoke all on function private.sync_names() from public;

update public.member_profiles set
  first_name = regexp_replace(btrim(full_name), '\s+[^\s]+$', ''),
  last_name = substring(btrim(full_name) from '\s([^\s]+)$');

alter table public.member_profiles
  alter column first_name set not null,
  add check (length(first_name) between 1 and 100),
  add check (length(last_name) between 1 and 100);
create trigger sync_names before insert or update on public.member_profiles
  for each row execute function private.sync_names();

grant insert (first_name, last_name), update (first_name, last_name)
  on public.member_profiles to authenticated;

drop function public.accept_invite(text, uuid, text);
create function public.accept_invite(
  token text, member uuid default null, full_name text default null,
  first_name text default null, last_name text default null
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  invite public.band_invites;
  joined_as uuid;
  whole text := btrim(coalesce(
    nullif(btrim(concat_ws(' ', accept_invite.first_name, accept_invite.last_name)), ''),
    accept_invite.full_name, ''));
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  update public.band_invites set uses_left = uses_left - 1
  where token_hash = sha256(convert_to(token, 'UTF8')) and uses_left > 0 and expires_at > now()
  returning * into invite;
  if invite.id is null then
    raise exception 'This invite has expired or was already used.' using errcode = 'P0001';
  end if;
  perform private.join_band(invite.band_id, coalesce(invite.member_id, member), invite.access);

  -- Whoever they are in the band now, which for a returning member is not
  -- necessarily the name on this invite.
  select u.member_id into joined_as from public.band_users u
  where u.band_id = invite.band_id and u.user_id = auth.uid();
  if joined_as is not null and whole <> '' then
    -- Replaced rather than updated, so the names always come out of one rule.
    delete from public.member_profiles p where p.member_id = joined_as;
    insert into public.member_profiles (member_id, band_id, full_name, first_name, last_name)
    values (joined_as, invite.band_id, whole,
            nullif(btrim(accept_invite.first_name), ''), accept_invite.last_name);
  end if;
  return (select slug from public.bands where id = invite.band_id);
end
$$;
revoke all on function public.accept_invite(text, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.accept_invite(text, uuid, text, text, text) to authenticated;
