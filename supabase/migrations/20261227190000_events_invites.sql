-- Events and setlists become two things, guests can RSVP, and band members can
-- be invited to take over their name on the roster.

-- ------------------------------------------------- setlists and events --
-- A setlist belongs to the band and can exist without a date. An event is
-- something people come to, and points at the setlist played there.

create table public.setlists (
  id           uuid primary key default gen_random_uuid(),
  band_id      uuid not null references public.bands on delete cascade,
  slug         text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title        text not null check (length(title) between 1 and 300),
  archived_at  timestamptz,
  created_at   timestamptz not null default now(),
  unique (band_id, slug),
  unique (id, band_id)
);
alter table public.setlists enable row level security;

-- Every existing concert already is one setlist, so it keeps its id.
insert into public.setlists (id, band_id, slug, title, archived_at, created_at)
select id, band_id, slug, title, archived_at, created_at from public.concerts;

drop policy "read" on public.setlist_items;
drop policy "read" on public.setlist_lineup;
drop function private.can_read_setlist_item(uuid);
drop function private.can_read_concert(uuid);

alter table public.concerts rename to events;
alter table public.events
  add column starts_at time,
  add column rsvp_open boolean not null default false,
  add column setlist_id uuid,
  add foreign key (setlist_id, band_id) references public.setlists (id, band_id)
    on delete set null (setlist_id);
update public.events set setlist_id = id;
create index on public.events (setlist_id, band_id);

alter table public.setlist_items drop constraint setlist_items_concert_id_band_id_fkey;
alter table public.setlist_items rename column concert_id to setlist_id;
alter table public.setlist_items
  add foreign key (setlist_id, band_id) references public.setlists (id, band_id) on delete cascade;

create function private.can_read_setlist(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.setlists s
    where s.id = target
      and (private.can_edit_band(s.band_id)
           or (s.archived_at is null and private.can_read_band(s.band_id)))
  )
$$;

create function private.can_read_setlist_item(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.setlist_items i
    where i.id = target and private.can_read_setlist(i.setlist_id)
  )
$$;

create policy "read" on public.setlists for select using (
  private.can_edit_band(band_id) or (archived_at is null and private.can_read_band(band_id))
);
create policy "band adds" on public.setlists for insert to authenticated
  with check (private.can_edit_band(band_id));
create policy "band updates" on public.setlists for update to authenticated
  using (private.can_edit_band(band_id)) with check (private.can_edit_band(band_id));
create policy "read" on public.setlist_items for select
  using (private.can_read_setlist(setlist_id));
create policy "read" on public.setlist_lineup for select
  using (private.can_read_setlist_item(item_id));

-- ----------------------------------------------------------------- rsvp --
-- One answer per account per event. The name is what the guest typed; their
-- email address stays in auth.users, where the band cannot see it.

create table public.event_rsvps (
  event_id    uuid not null,
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  band_id     uuid not null,
  name        text not null check (length(btrim(name)) between 1 and 100),
  status      text not null check (status in ('going', 'maybe', 'declined')),
  guests      smallint not null default 0 check (guests between 0 and 10),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (event_id, user_id),
  foreign key (event_id, band_id) references public.events (id, band_id) on delete cascade
);
create index on public.event_rsvps (user_id);
alter table public.event_rsvps enable row level security;

create function private.can_rsvp(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.events e
    where e.id = target and e.rsvp_open and e.archived_at is null
      and private.can_read_band(e.band_id)
  )
$$;

create policy "guest and band read" on public.event_rsvps for select to authenticated
  using (user_id = (select auth.uid()) or private.can_edit_band(band_id));
create policy "guest answers" on public.event_rsvps for insert to authenticated
  with check (user_id = (select auth.uid()) and private.can_rsvp(event_id));
create policy "guest changes answer" on public.event_rsvps for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and private.can_rsvp(event_id));
create policy "guest withdraws" on public.event_rsvps for delete to authenticated
  using (user_id = (select auth.uid()));

create function private.touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end
$$;
create trigger touch before update on public.event_rsvps
  for each row execute function private.touch();

-- How many are coming, without saying who.
create function public.event_headcount(event uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(1 + r.guests), 0)::integer
  from public.event_rsvps r join public.events e on e.id = r.event_id
  where e.id = event and r.status = 'going' and e.archived_at is null
    and private.can_read_band(e.band_id)
$$;

-- -------------------------------------------------------------- invites --
-- Two ways in, both ending in a band_users row:
--   * a link holding a secret, of which only the hash is stored
--   * an email address or phone number the owner entered, matched when
--     somebody signs in having proved it is theirs

create table public.band_invites (
  id          uuid primary key default gen_random_uuid(),
  band_id     uuid not null references public.bands on delete cascade,
  -- Null means whoever opens it picks their own name.
  member_id   uuid,
  access      text not null default 'editor' check (access in ('owner', 'editor')),
  token_hash  bytea unique,
  email       text check (email = lower(btrim(email)) and email like '%_@_%'),
  phone       text check (phone ~ '^[0-9]{7,15}$'),
  uses_left   integer not null default 1 check (uses_left >= 0),
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default now() + interval '14 days',
  foreign key (member_id, band_id) references public.band_members (id, band_id) on delete cascade,
  check (num_nonnulls(token_hash, email, phone) > 0),
  -- A link anybody could open must never hand over the band.
  check (access = 'editor' or member_id is not null)
);
create index on public.band_invites (band_id);
create index on public.band_invites (member_id, band_id);
create index on public.band_invites (email) where email is not null;
create index on public.band_invites (phone) where phone is not null;
alter table public.band_invites enable row level security;

create policy "owner reads" on public.band_invites for select to authenticated
  using (private.is_band_owner(band_id));
create policy "owner cancels" on public.band_invites for delete to authenticated
  using (private.is_band_owner(band_id));
create policy "owner removes others" on public.band_users for delete to authenticated
  using (private.is_band_owner(band_id) and user_id <> (select auth.uid()));

-- Shared by both ways in. Callers have already checked the invite.
create function private.join_band(band uuid, member uuid, grant_access text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if member is not null then
    if not exists (select 1 from public.band_members where id = member and band_id = band) then
      raise exception 'That name is not in this band.' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.band_users where member_id = member and user_id <> me) then
      raise exception 'Somebody has already taken that name.' using errcode = 'P0001';
    end if;
  end if;
  insert into public.band_users as existing (band_id, user_id, member_id, access)
  values (band, me, member, grant_access)
  on conflict (band_id, user_id) do update set
    member_id = coalesce(existing.member_id, excluded.member_id),
    -- Opening an ordinary invite never demotes an owner.
    access = case when 'owner' in (existing.access, excluded.access) then 'owner' else 'editor' end;
end
$$;

-- Returns the secret for the link. This is the only time it exists in the clear.
create function public.create_invite(
  band uuid, member uuid default null, uses integer default 1,
  email text default null, phone text default null
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not private.is_band_owner(band) then
    raise exception 'Only the band owner can invite people.' using errcode = '42501';
  end if;
  insert into public.band_invites (band_id, member_id, token_hash, uses_left, email, phone)
  values (band, member, sha256(convert_to(token, 'UTF8')), least(greatest(uses, 1), 50),
          nullif(lower(btrim(email)), ''), nullif(regexp_replace(phone, '\D', '', 'g'), ''));
  return token;
end
$$;

-- What the invite page shows before anybody signs in.
create function public.peek_invite(token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'band', b.name,
    'band_slug', b.slug,
    'member', (select jsonb_build_object('id', m.id, 'name', m.name)
               from public.band_members m where m.id = i.member_id),
    'open_members', case when i.member_id is null then (
      select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name) order by m.position), '[]')
      from public.band_members m
      where m.band_id = b.id
        and not exists (select 1 from public.band_users u where u.member_id = m.id)
    ) else '[]' end
  )
  from public.band_invites i join public.bands b on b.id = i.band_id
  where i.token_hash = sha256(convert_to(token, 'UTF8')) and i.uses_left > 0 and i.expires_at > now()
$$;

create function public.accept_invite(token text, member uuid default null) returns text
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
  return (select slug from public.bands where id = invite.band_id);
end
$$;

-- Run after every sign-in: picks up invites addressed to this person's
-- confirmed email address or phone number. Returns how many bands they joined.
create function public.claim_invites() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  me auth.users;
  invite public.band_invites;
  joined integer := 0;
begin
  select * into me from auth.users where id = auth.uid();
  if me.id is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  for invite in
    select * from public.band_invites i
    where i.uses_left > 0 and i.expires_at > now()
      and ((me.email_confirmed_at is not null and i.email = lower(me.email))
        or (me.phone_confirmed_at is not null and i.phone = me.phone))
    order by i.created_at
    for update
  loop
    continue when exists (
      select 1 from public.band_users u where u.member_id = invite.member_id and u.user_id <> me.id
    );
    perform private.join_band(invite.band_id, invite.member_id, invite.access);
    update public.band_invites set uses_left = uses_left - 1 where id = invite.id;
    joined := joined + 1;
  end loop;
  return joined;
end
$$;

-- ---------------------------------------------------------------- songs --
-- The id is a uuid; the slug is only the readable end of the web address. Left
-- out, it is made from the title and numbered if the band already has one, so
-- two different songs may share a name.

create function private.fill_song_slug() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  base text;
  n integer := 1;
begin
  if new.slug is not null then
    return new;
  end if;
  base := lower(translate(new.title, 'çğıöşüâîûÇĞİÖŞÜÂÎÛ', 'cgiosuaiuCGIOSUAIU'));
  base := btrim(left(btrim(regexp_replace(base, '[^a-z0-9]+', '-', 'g'), '-'), 60), '-');
  if base = '' then
    base := 'song';
  end if;
  new.slug := base;
  while exists (select 1 from public.songs where band_id = new.band_id and slug = new.slug) loop
    n := n + 1;
    new.slug := base || '-' || n;
  end loop;
  return new;
end
$$;
create trigger fill_song_slug before insert on public.songs
  for each row execute function private.fill_song_slug();

-- Song and lyrics in one step, so an edit is saved whole or not at all. Runs
-- as the caller, so the policies above still decide. A stale version is
-- refused with HTTP 409 instead of overwriting somebody else's work.
create function public.save_song(
  song uuid, base_version integer, fields jsonb,
  lyrics text default null, base_lyrics_version integer default null
) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  f public.songs;
  current_lyrics public.song_lyrics;
begin
  f := jsonb_populate_record(null::public.songs, fields);
  update public.songs s set
    title = f.title, artist = f.artist, key = f.key, meter = f.meter, tempo = f.tempo,
    feel = f.feel, style = f.style, duration_seconds = f.duration_seconds, notes = f.notes,
    transition_in = f.transition_in, transition_out = f.transition_out, chart = f.chart
  where s.id = song and s.version = base_version;
  if not found then
    raise exception 'Somebody else changed this song while you were editing.' using errcode = 'PT409';
  end if;

  select * into current_lyrics from public.song_lyrics l where l.song_id = song;
  if coalesce(current_lyrics.version, 0) <> coalesce(base_lyrics_version, 0) then
    raise exception 'Somebody else changed these lyrics while you were editing.' using errcode = 'PT409';
  end if;
  if current_lyrics.song_id is not null then
    update public.song_lyrics l set body = coalesce(lyrics, '') where l.song_id = song;
  elsif coalesce(lyrics, '') <> '' then
    insert into public.song_lyrics (song_id, band_id, body)
    select s.id, s.band_id, lyrics from public.songs s where s.id = song;
  end if;
end
$$;

-- --------------------------------------------------------------- grants --

revoke all on public.setlists, public.event_rsvps, public.band_invites from anon, authenticated;
grant select on public.setlists to anon, authenticated;
grant insert (id, band_id, slug, title), update (slug, title, archived_at)
  on public.setlists to authenticated;

grant insert (starts_at, rsvp_open, setlist_id), update (starts_at, rsvp_open, setlist_id)
  on public.events to authenticated;

grant select, delete on public.event_rsvps to authenticated;
grant insert (event_id, band_id, name, status, guests), update (name, status, guests)
  on public.event_rsvps to authenticated;

-- Everything but the hash.
grant select (id, band_id, member_id, access, email, phone, uses_left, created_at, expires_at),
      delete on public.band_invites to authenticated;
grant delete on public.band_users to authenticated;

revoke all on all functions in schema private from public;
grant execute on function
  private.can_read_setlist(uuid), private.can_read_setlist_item(uuid) to anon, authenticated;
grant execute on function private.can_rsvp(uuid) to authenticated;

revoke all on function
  public.event_headcount(uuid), public.create_invite(uuid, uuid, integer, text, text),
  public.peek_invite(text), public.accept_invite(text, uuid), public.claim_invites(),
  public.save_song(uuid, integer, jsonb, text, integer)
  from public, anon, authenticated;
grant execute on function public.event_headcount(uuid), public.peek_invite(text)
  to anon, authenticated;
grant execute on function
  public.create_invite(uuid, uuid, integer, text, text), public.accept_invite(text, uuid),
  public.claim_invites(), public.save_song(uuid, integer, jsonb, text, integer)
  to authenticated;
