-- People have a first name and a last name, and everybody may see both. There
-- is no separate short name any more: the names move from member_profiles, which
-- only the band could read, to the roster itself.

alter table public.band_members
  add column first_name text check (length(btrim(first_name)) between 1 and 100),
  add column last_name text check (length(btrim(last_name)) between 1 and 100);

update public.band_members m set
  first_name = coalesce(p.first_name, m.name),
  last_name = p.last_name
from public.band_members self
left join public.member_profiles p on p.member_id = self.id
where self.id = m.id;

alter table public.band_members alter column first_name set not null;

-- Still called name, which is what phones with the previous version of the app
-- and the invite page read, but no longer something of its own.
alter table public.band_members drop column name;
alter table public.band_members
  add column name text generated always as (first_name || coalesce(' ' || last_name, '')) stored;

grant update (first_name, last_name) on public.band_members to authenticated;

-- The previous version of the app saves a name here. Passed on until no phone
-- runs it any more, and then this table can go.
create function private.pass_on_name() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.band_members
  set first_name = new.first_name, last_name = new.last_name
  where id = new.member_id;
  return new;
end
$$;
revoke all on function private.pass_on_name() from public;
create trigger zz_pass_on_name after insert or update on public.member_profiles
  for each row execute function private.pass_on_name();

-- Joining writes to the roster, and no longer takes one name to be split.
drop function public.accept_invite(text, uuid, text, text, text);
create function public.accept_invite(
  token text, member uuid default null, first_name text default null, last_name text default null
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  invite public.band_invites;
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

  if btrim(coalesce(accept_invite.first_name, '')) <> '' then
    -- Whoever they are in the band now, which for a returning member is not
    -- necessarily the name on this invite.
    update public.band_members m
    set first_name = btrim(accept_invite.first_name),
        last_name = nullif(btrim(accept_invite.last_name), '')
    from public.band_users u
    where u.band_id = invite.band_id and u.user_id = auth.uid() and m.id = u.member_id;
  end if;
  return (select slug from public.bands where id = invite.band_id);
end
$$;
revoke all on function public.accept_invite(text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.accept_invite(text, uuid, text, text) to authenticated;

-- With first and last name apart, so the invite page can fill them in.
create or replace function public.peek_invite(token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'band', b.name,
    'band_slug', b.slug,
    'member', (select jsonb_build_object('id', m.id, 'name', m.name, 'first', m.first_name, 'last', m.last_name)
               from public.band_members m where m.id = i.member_id),
    'open_members', case when i.member_id is null then (
      select coalesce(jsonb_agg(
        jsonb_build_object('id', m.id, 'name', m.name, 'first', m.first_name, 'last', m.last_name)
        order by m.position), '[]')
      from public.band_members m
      where m.band_id = b.id
        and not exists (select 1 from public.band_users u where u.member_id = m.id)
    ) else '[]' end
  )
  from public.band_invites i join public.bands b on b.id = i.band_id
  where i.token_hash = sha256(convert_to(token, 'UTF8')) and i.uses_left > 0 and i.expires_at > now()
$$;

comment on column public.band_members.first_name is 'First name, and any middle names.';
comment on column public.band_members.last_name is 'Last name. Empty for somebody without one.';
comment on column public.band_members.name is 'First and last name together. Worked out from those two.';
comment on table public.member_profiles is 'No longer used: names are in band_members. Kept for phones that still run an older version of the app, and passed on from here.';
comment on function public.accept_invite is 'Joins the band an invite link is for, as somebody on its roster, and corrects their name if one is given. Returns the band''s slug.';
comment on function private.pass_on_name is 'Copies a name saved by an older version of the app to the roster.';
