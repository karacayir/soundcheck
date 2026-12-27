-- People's full names. Kept apart from band_members, whose short names are on
-- the public setlist: these are for signed-in band members only.

create table public.member_profiles (
  member_id   uuid primary key,
  band_id     uuid not null,
  full_name   text not null check (length(btrim(full_name)) between 1 and 200),
  updated_at  timestamptz not null default now(),
  foreign key (member_id, band_id) references public.band_members (id, band_id) on delete cascade
);
create index on public.member_profiles (band_id);
alter table public.member_profiles enable row level security;
create trigger touch before update on public.member_profiles
  for each row execute function private.touch();

-- Your own name, or anybody's if you own the band.
create function private.can_name_member(target uuid, band uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_band_owner(band) or exists (
    select 1 from public.band_users
    where member_id = target and band_id = band and user_id = (select auth.uid())
  )
$$;

create policy "band reads" on public.member_profiles for select to authenticated
  using (private.can_edit_band(band_id));
create policy "self or owner adds" on public.member_profiles for insert to authenticated
  with check (private.can_name_member(member_id, band_id));
create policy "self or owner updates" on public.member_profiles for update to authenticated
  using (private.can_name_member(member_id, band_id))
  with check (private.can_name_member(member_id, band_id));

revoke all on public.member_profiles from anon, authenticated;
grant select on public.member_profiles to authenticated;
-- The keys too, because insert-or-update writes every column it is sent.
grant insert (member_id, band_id, full_name), update (member_id, band_id, full_name)
  on public.member_profiles to authenticated;
revoke all on function private.can_name_member(uuid, uuid) from public;
grant execute on function private.can_name_member(uuid, uuid) to authenticated;

-- Accepting an invite now takes the full name along, in the same step.
drop function public.accept_invite(text, uuid);
create function public.accept_invite(token text, member uuid default null, full_name text default null)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  invite public.band_invites;
  joined_as uuid;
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
  if joined_as is not null and btrim(coalesce(accept_invite.full_name, '')) <> '' then
    insert into public.member_profiles as p (member_id, band_id, full_name)
    values (joined_as, invite.band_id, btrim(accept_invite.full_name))
    on conflict on constraint member_profiles_pkey do update set full_name = excluded.full_name;
  end if;
  return (select slug from public.bands where id = invite.band_id);
end
$$;
revoke all on function public.accept_invite(text, uuid, text) from public, anon, authenticated;
grant execute on function public.accept_invite(text, uuid, text) to authenticated;
