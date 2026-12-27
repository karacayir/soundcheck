-- Soundcheck core schema: bands, songs, concerts, setlists and who may see them.
--
-- Three ideas hold it together:
--   * Every row carries its band_id, and composite foreign keys make it
--     impossible to reference another band's song, member or role.
--   * The roster (band_members) is separate from accounts (band_users), so a
--     band can list people who have never signed in.
--   * Nothing is reachable through the API unless it is granted below AND
--     allowed by a row level security policy.

create schema if not exists private;

-- ---------------------------------------------------------------- tables --

create table public.bands (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name        text not null check (length(name) between 1 and 200),
  tagline     text,
  visibility  text not null default 'private' check (visibility in ('public', 'private')),
  created_at  timestamptz not null default now()
);

create table public.band_roles (
  id        uuid primary key default gen_random_uuid(),
  band_id   uuid not null references public.bands on delete cascade,
  slug      text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  label     text not null check (length(label) between 1 and 100),
  slots     smallint not null default 1 check (slots between 1 and 50),
  view      text not null default 'musician' check (view in ('singer', 'musician')),
  position  integer not null,
  unique (band_id, slug),
  unique (id, band_id)
);

create table public.band_members (
  id        uuid primary key default gen_random_uuid(),
  band_id   uuid not null references public.bands on delete cascade,
  slug      text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name      text not null check (length(name) between 1 and 200),
  position  integer not null,
  unique (band_id, slug),
  unique (id, band_id)
);

-- What each person can play. Several rows per person: one per instrument.
create table public.member_roles (
  member_id  uuid not null,
  role_id    uuid not null,
  band_id    uuid not null,
  position   integer not null,
  primary key (member_id, role_id),
  foreign key (member_id, band_id) references public.band_members (id, band_id) on delete cascade,
  foreign key (role_id, band_id) references public.band_roles (id, band_id) on delete cascade
);
create index on public.member_roles (role_id, band_id);

-- Which accounts may edit which band, and who on the roster they are.
create table public.band_users (
  band_id     uuid not null references public.bands on delete cascade,
  user_id     uuid not null references auth.users on delete cascade,
  member_id   uuid unique,
  access      text not null default 'editor' check (access in ('owner', 'editor')),
  created_at  timestamptz not null default now(),
  primary key (band_id, user_id),
  foreign key (member_id, band_id) references public.band_members (id, band_id)
    on delete set null (member_id)
);
create index on public.band_users (user_id);

create table public.songs (
  id                uuid primary key default gen_random_uuid(),
  band_id           uuid not null references public.bands on delete cascade,
  slug              text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title             text not null check (length(title) between 1 and 300),
  artist            text,
  key               text check (length(key) <= 20),
  meter             text not null default '4/4' check (meter ~ '^[0-9]{1,2}/[0-9]{1,2}$'),
  tempo             smallint check (tempo between 20 and 400),
  feel              text not null default 'straight'
                      check (feel in ('straight', 'swing', 'shuffle', 'halftime', 'double')),
  style             text not null default 'pop'
                      check (style in ('pop', 'rock', 'funk', 'ballad', 'latin', 'disco')),
  duration_seconds  integer check (duration_seconds > 0),
  notes             text,
  transition_in     text,
  transition_out    text,
  links             jsonb not null default '{}' check (jsonb_typeof(links) = 'object'),
  tags              text[] not null default '{}',
  -- The chord chart. Shape: src/features/music/chart-doc.ts.
  chart             jsonb not null default '{"schema": 1, "sections": [], "cues": []}'
                      check (
                        jsonb_typeof(chart) = 'object'
                        and jsonb_typeof(chart -> 'schema') is not distinct from 'number'
                        and jsonb_typeof(chart -> 'sections') is not distinct from 'array'
                        and jsonb_typeof(chart -> 'cues') is not distinct from 'array'
                        and octet_length(chart::text) <= 500000
                      ),
  -- Goes up on every save. An editor sends back the version it loaded, so two
  -- people editing at once cannot silently overwrite each other.
  version           integer not null default 1,
  archived_at       timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (band_id, slug),
  unique (id, band_id)
);

-- Kept apart from songs because policies work on rows, not columns: a public
-- band's songs are visible to everyone, its lyrics only to the band.
create table public.song_lyrics (
  song_id     uuid primary key,
  band_id     uuid not null,
  body        text not null check (length(body) <= 100000),
  version     integer not null default 1,
  updated_at  timestamptz not null default now(),
  foreign key (song_id, band_id) references public.songs (id, band_id) on delete cascade
);
create index on public.song_lyrics (band_id);

-- What a song or its lyrics looked like before each save. Written by trigger.
create table public.song_revisions (
  id           bigint generated always as identity primary key,
  song_id      uuid not null,
  band_id      uuid not null,
  kind         text not null check (kind in ('song', 'lyrics')),
  version      integer not null,
  snapshot     jsonb not null,
  replaced_by  uuid references auth.users on delete set null,
  replaced_at  timestamptz not null default now(),
  foreign key (song_id, band_id) references public.songs (id, band_id) on delete cascade
);
create index on public.song_revisions (song_id, kind, version desc);
create index on public.song_revisions (replaced_by);

create table public.concerts (
  id           uuid primary key default gen_random_uuid(),
  band_id      uuid not null references public.bands on delete cascade,
  slug         text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title        text not null check (length(title) between 1 and 300),
  held_on      date,
  venue        text,
  doors        text,
  notes        text,
  archived_at  timestamptz,
  created_at   timestamptz not null default now(),
  unique (band_id, slug),
  unique (id, band_id)
);

create table public.setlist_items (
  id           uuid primary key default gen_random_uuid(),
  concert_id   uuid not null,
  band_id      uuid not null,
  position     integer not null check (position >= 0),
  kind         text not null check (kind in ('song', 'break')),
  song_id      uuid,
  notes        text,
  segue        boolean not null default false,
  break_title  text,
  break_minutes smallint check (break_minutes > 0),
  -- Deferred so that a reorder can pass through a moment with two items on
  -- the same position, as long as it is settled by commit.
  unique (concert_id, position) deferrable initially deferred,
  unique (id, band_id),
  foreign key (concert_id, band_id) references public.concerts (id, band_id) on delete cascade,
  foreign key (song_id, band_id) references public.songs (id, band_id),
  check (
    (kind = 'song' and song_id is not null and break_title is null and break_minutes is null)
    or (kind = 'break' and song_id is null and break_title is not null
        and notes is null and not segue)
  )
);
create index on public.setlist_items (song_id, band_id);

-- Who plays what on one setlist item. The same person may appear under several
-- roles. Position 0 is the lead.
create table public.setlist_lineup (
  item_id    uuid not null,
  role_id    uuid not null,
  member_id  uuid not null,
  band_id    uuid not null,
  position   smallint not null check (position >= 0),
  primary key (item_id, role_id, member_id),
  unique (item_id, role_id, position) deferrable initially deferred,
  foreign key (item_id, band_id) references public.setlist_items (id, band_id) on delete cascade,
  foreign key (role_id, band_id) references public.band_roles (id, band_id),
  foreign key (member_id, band_id) references public.band_members (id, band_id)
);
create index on public.setlist_lineup (role_id, band_id);
create index on public.setlist_lineup (member_id, band_id);

-- -------------------------------------------------------- access helpers --
-- security definer, so a policy can look up membership without the caller
-- needing to read band_users. They live in `private`, which the API never
-- exposes.

create function private.can_edit_band(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.band_users
    where band_id = target and user_id = (select auth.uid())
  )
$$;

create function private.is_band_owner(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.band_users
    where band_id = target and user_id = (select auth.uid()) and access = 'owner'
  )
$$;

create function private.can_read_band(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.bands where id = target and visibility = 'public')
      or private.can_edit_band(target)
$$;

create function private.can_read_concert(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.concerts c
    where c.id = target
      and (private.can_edit_band(c.band_id)
           or (c.archived_at is null and private.can_read_band(c.band_id)))
  )
$$;

create function private.can_read_setlist_item(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.setlist_items i
    where i.id = target and private.can_read_concert(i.concert_id)
  )
$$;

-- -------------------------------------------------------------- triggers --

create function private.keep_revision() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.song_revisions (song_id, band_id, kind, version, snapshot, replaced_by)
  values (
    case when tg_table_name = 'songs' then (to_jsonb(old) ->> 'id')::uuid
         else (to_jsonb(old) ->> 'song_id')::uuid end,
    old.band_id,
    case when tg_table_name = 'songs' then 'song' else 'lyrics' end,
    old.version,
    to_jsonb(old),
    (select auth.uid())
  );
  new.version := old.version + 1;
  new.updated_at := now();
  return new;
end
$$;

create trigger keep_revision before update on public.songs
  for each row when (old.* is distinct from new.*) execute function private.keep_revision();
create trigger keep_revision before update on public.song_lyrics
  for each row when (old.* is distinct from new.*) execute function private.keep_revision();

-- The printable setlist has a fixed number of columns per role.
create function private.check_lineup_slot() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  allowed smallint;
begin
  select slots into allowed from public.band_roles where id = new.role_id;
  if new.position >= allowed then
    raise exception 'role has only % slot(s)', allowed using errcode = 'check_violation';
  end if;
  return new;
end
$$;

create trigger check_lineup_slot before insert or update on public.setlist_lineup
  for each row execute function private.check_lineup_slot();

-- ---------------------------------------------------- row level security --

alter table public.bands          enable row level security;
alter table public.band_roles     enable row level security;
alter table public.band_members   enable row level security;
alter table public.member_roles   enable row level security;
alter table public.band_users     enable row level security;
alter table public.songs          enable row level security;
alter table public.song_lyrics    enable row level security;
alter table public.song_revisions enable row level security;
alter table public.concerts       enable row level security;
alter table public.setlist_items  enable row level security;
alter table public.setlist_lineup enable row level security;

create policy "read" on public.bands for select using (private.can_read_band(id));
create policy "owner updates" on public.bands for update to authenticated
  using (private.is_band_owner(id)) with check (private.is_band_owner(id));

create policy "read" on public.band_roles for select using (private.can_read_band(band_id));
create policy "band adds" on public.band_roles for insert to authenticated
  with check (private.can_edit_band(band_id));
create policy "band updates" on public.band_roles for update to authenticated
  using (private.can_edit_band(band_id)) with check (private.can_edit_band(band_id));
create policy "band removes" on public.band_roles for delete to authenticated
  using (private.can_edit_band(band_id));

create policy "read" on public.band_members for select using (private.can_read_band(band_id));
create policy "band adds" on public.band_members for insert to authenticated
  with check (private.can_edit_band(band_id));
create policy "band updates" on public.band_members for update to authenticated
  using (private.can_edit_band(band_id)) with check (private.can_edit_band(band_id));
create policy "band removes" on public.band_members for delete to authenticated
  using (private.can_edit_band(band_id));

create policy "read" on public.member_roles for select using (private.can_read_band(band_id));
create policy "band adds" on public.member_roles for insert to authenticated
  with check (private.can_edit_band(band_id));
create policy "band updates" on public.member_roles for update to authenticated
  using (private.can_edit_band(band_id)) with check (private.can_edit_band(band_id));
create policy "band removes" on public.member_roles for delete to authenticated
  using (private.can_edit_band(band_id));

-- Accounts are visible to their own band only. Nobody can add themselves:
-- there is deliberately no insert or update policy.
create policy "band reads" on public.band_users for select to authenticated
  using (private.can_edit_band(band_id));

create policy "read" on public.songs for select using (
  private.can_edit_band(band_id) or (archived_at is null and private.can_read_band(band_id))
);
create policy "band adds" on public.songs for insert to authenticated
  with check (private.can_edit_band(band_id));
create policy "band updates" on public.songs for update to authenticated
  using (private.can_edit_band(band_id)) with check (private.can_edit_band(band_id));

create policy "band reads" on public.song_lyrics for select to authenticated
  using (private.can_edit_band(band_id));
create policy "band adds" on public.song_lyrics for insert to authenticated
  with check (private.can_edit_band(band_id));
create policy "band updates" on public.song_lyrics for update to authenticated
  using (private.can_edit_band(band_id)) with check (private.can_edit_band(band_id));

create policy "band reads" on public.song_revisions for select to authenticated
  using (private.can_edit_band(band_id));

create policy "read" on public.concerts for select using (
  private.can_edit_band(band_id) or (archived_at is null and private.can_read_band(band_id))
);
create policy "band adds" on public.concerts for insert to authenticated
  with check (private.can_edit_band(band_id));
create policy "band updates" on public.concerts for update to authenticated
  using (private.can_edit_band(band_id)) with check (private.can_edit_band(band_id));

create policy "read" on public.setlist_items for select
  using (private.can_read_concert(concert_id));
create policy "band adds" on public.setlist_items for insert to authenticated
  with check (private.can_edit_band(band_id));
create policy "band updates" on public.setlist_items for update to authenticated
  using (private.can_edit_band(band_id)) with check (private.can_edit_band(band_id));
create policy "band removes" on public.setlist_items for delete to authenticated
  using (private.can_edit_band(band_id));

create policy "read" on public.setlist_lineup for select
  using (private.can_read_setlist_item(item_id));
create policy "band adds" on public.setlist_lineup for insert to authenticated
  with check (private.can_edit_band(band_id));
create policy "band updates" on public.setlist_lineup for update to authenticated
  using (private.can_edit_band(band_id)) with check (private.can_edit_band(band_id));
create policy "band removes" on public.setlist_lineup for delete to authenticated
  using (private.can_edit_band(band_id));

-- ---------------------------------------------------------------- grants --
-- Start from nothing, whatever the project's defaults are, then open exactly
-- what the app needs. Songs and concerts have no delete: they are archived.

revoke all on all tables in schema public from anon, authenticated;
revoke all on all functions in schema private from public;

grant usage on schema private to anon, authenticated;
grant execute on function
  private.can_edit_band(uuid), private.is_band_owner(uuid), private.can_read_band(uuid),
  private.can_read_concert(uuid), private.can_read_setlist_item(uuid)
  to anon, authenticated;

grant select on
  public.bands, public.band_roles, public.band_members, public.member_roles,
  public.songs, public.concerts, public.setlist_items, public.setlist_lineup
  to anon, authenticated;
grant select on public.band_users, public.song_lyrics, public.song_revisions to authenticated;

grant update (name, tagline, visibility) on public.bands to authenticated;

grant insert, delete on public.band_roles, public.band_members, public.member_roles,
  public.setlist_items, public.setlist_lineup to authenticated;
grant update (slug, label, slots, view, position) on public.band_roles to authenticated;
grant update (slug, name, position) on public.band_members to authenticated;
grant update (position) on public.member_roles to authenticated;
grant update (position, kind, song_id, notes, segue, break_title, break_minutes)
  on public.setlist_items to authenticated;
grant update (position) on public.setlist_lineup to authenticated;

grant insert (id, band_id, slug, title, artist, key, meter, tempo, feel, style, duration_seconds,
              notes, transition_in, transition_out, links, tags, chart),
      update (slug, title, artist, key, meter, tempo, feel, style, duration_seconds,
              notes, transition_in, transition_out, links, tags, chart, archived_at)
  on public.songs to authenticated;
grant insert (song_id, band_id, body), update (body) on public.song_lyrics to authenticated;
grant insert (id, band_id, slug, title, held_on, venue, doors, notes),
      update (slug, title, held_on, venue, doors, notes, archived_at)
  on public.concerts to authenticated;
