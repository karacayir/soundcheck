-- People get a profile, bands and events get pictures, and both people and
-- bands can be followed. Soundcheck is invite only: an account is only worth
-- something once somebody who is already here has let it in.

-- -------------------------------------------------------------- helpers --

-- The readable end of a web address. Accents go, letters without one that
-- Unicode can take off are replaced by hand.
create function private.slug_of(title text, otherwise text) returns text
language sql stable set search_path = '' as $$
  select coalesce(nullif(btrim(left(btrim(regexp_replace(lower(
    translate(regexp_replace(normalize(title, nfd), '[\u0300-\u036f]', '', 'g'), 'ıøØłŁđĐ', 'ioOlLdD')
  ), '[^a-z0-9]+', '-', 'g'), '-'), 50), '-'), ''), otherwise)
$$;

-- Pictures are files in the bucket below and never an address somewhere else,
-- which would tell its owner who is looking.
create function private.is_photo(path text) returns boolean
language sql immutable set search_path = '' as $$
  select path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg)$'
$$;

-- Short words from a list that the app keeps, such as instruments.
create function private.are_words(words text[], most integer) returns boolean
language sql immutable set search_path = '' as $$
  select cardinality(words) <= most
     and not exists (select 1 from unnest(words) w where w is null or w !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(w) > 40)
$$;

-- ------------------------------------------------------------- profiles --

create table public.profiles (
  user_id      uuid primary key references auth.users on delete cascade,
  slug         text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  first_name   text not null check (length(btrim(first_name)) between 1 and 100),
  last_name    text check (length(btrim(last_name)) between 1 and 100),
  name         text not null generated always as (first_name || coalesce(' ' || last_name, '')) stored,
  photo        text check (private.is_photo(photo)),
  about        text check (length(btrim(about)) between 1 and 300),
  -- In order: the first one is who they are when there is no photo.
  instruments  text[] not null check (cardinality(instruments) > 0 and private.are_words(instruments, 12)),
  genres       text[] not null default '{}' check (private.are_words(genres, 20)),
  visibility   text not null default 'public' check (visibility in ('public', 'private')),
  followers    integer not null default 0,
  following    integer not null default 0,
  created_at   timestamptz not null default now()
);

-- Apart, because policies work on rows and not on columns: nobody but the
-- person themselves ever reads these.
create table public.profile_details (
  user_id   uuid primary key references public.profiles on delete cascade,
  born_on   date check (born_on > '1900-01-01'),
  reasons   text[] not null default '{}' check (private.are_words(reasons, 10))
);

create function private.check_age() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.born_on > current_date - interval '13 years' then
    raise exception 'You have to be at least 13 to use Soundcheck.' using errcode = 'P0001';
  end if;
  return new;
end
$$;
create trigger check_age before insert or update on public.profile_details
  for each row execute function private.check_age();

-- -------------------------------------------------------------- invites --
-- From one person to another, without a band. An invite to a band lets
-- somebody in just as well.

create table public.invites (
  id          uuid primary key default gen_random_uuid(),
  token_hash  bytea not null unique,
  created_by  uuid references public.profiles on delete set null,
  used_by     uuid references auth.users on delete set null,
  used_at     timestamptz,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default now() + interval '14 days'
);
create index on public.invites (created_by);
create index on public.invites (used_by);

create function private.was_invited() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.band_users where user_id = (select auth.uid()))
      or exists (select 1 from public.invites where used_by = (select auth.uid()))
$$;

create function private.has_profile() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where user_id = (select auth.uid()))
$$;

create function private.can_read_profile(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select target = (select auth.uid())
      or (private.has_profile()
          and exists (select 1 from public.profiles where user_id = target and visibility = 'public'))
      or exists (
        select 1 from public.band_users mine join public.band_users theirs using (band_id)
        where mine.user_id = (select auth.uid()) and theirs.user_id = target
      )
$$;

-- ---------------------------------------------------- bands and events --

alter table public.bands
  add column photo text check (private.is_photo(photo)),
  add column genres text[] not null default '{}' check (private.are_words(genres, 20)),
  add column followers integer not null default 0,
  -- One person's own songs are a band of one, so that everything a band can do
  -- with a song works there too.
  add column personal_of uuid unique references auth.users on delete cascade,
  add check (personal_of is null or visibility = 'private');

alter table public.events add column photo text check (private.is_photo(photo));

-- Whoever sees a person sees what they play.
create or replace function private.can_read_band(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.bands
    where id = target and (
      visibility = 'public' or (personal_of is not null and private.can_read_profile(personal_of))
    )
  ) or private.can_edit_band(target)
$$;

-- A free address for a band. Two can have the same name.
create function private.free_band_slug(name text) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  base text := private.slug_of(name, 'band');
  address text := base;
  n integer := 1;
begin
  while exists (select 1 from public.bands b where b.slug = address) loop
    n := n + 1;
    address := base || '-' || n;
  end loop;
  return address;
end
$$;

-- What a person says about themselves goes for the bands they are in, and for
-- their own songs, which open on the words for somebody who sings.
create function private.pass_on_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  book uuid;
  me uuid;
begin
  if tg_op = 'INSERT' then
    insert into public.bands (slug, name, personal_of)
    values (private.free_band_slug(new.name), new.name, new.user_id) returning id into book;
    insert into public.band_members (band_id, slug, first_name, last_name, position)
    values (book, 'me', new.first_name, new.last_name, 0) returning id into me;
    insert into public.band_users (band_id, user_id, member_id, access) values (book, new.user_id, me, 'owner');
  end if;

  if tg_op = 'INSERT' or (new.first_name, new.last_name) is distinct from (old.first_name, old.last_name) then
    update public.bands set name = new.name where personal_of = new.user_id;
    update public.band_members m set first_name = new.first_name, last_name = new.last_name
    from public.band_users u
    where u.user_id = new.user_id and m.id = u.member_id;
  end if;

  if tg_op = 'INSERT' or new.instruments <> old.instruments then
    select u.band_id, u.member_id into book, me
    from public.band_users u join public.bands b on b.id = u.band_id
    where b.personal_of = new.user_id and u.user_id = new.user_id;
    delete from public.band_roles where band_id = book;
    insert into public.band_roles (band_id, slug, label, view, position)
    select book, i, initcap(replace(i, '-', ' ')), case when i = 'vocals' then 'singer' else 'musician' end, n
    from unnest(new.instruments) with ordinality x(i, n);
    insert into public.member_roles (member_id, role_id, band_id, position)
    select me, r.id, book, r.position from public.band_roles r where r.band_id = book;
  end if;
  return new;
end
$$;
create trigger pass_on_profile after insert or update on public.profiles
  for each row execute function private.pass_on_profile();

-- -------------------------------------------------------------- follows --

create table public.profile_follows (
  follower    uuid not null default auth.uid() references public.profiles on delete cascade,
  followed    uuid not null references public.profiles on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (follower, followed),
  check (follower <> followed)
);
create index on public.profile_follows (followed);

create table public.band_follows (
  follower    uuid not null default auth.uid() references public.profiles on delete cascade,
  band_id     uuid not null references public.bands on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (follower, band_id)
);
create index on public.band_follows (band_id);

-- Counted here, so that a number is the same for everybody, also for somebody
-- who may not see all of the people behind it.
create function private.count_follows() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  follow jsonb := to_jsonb(coalesce(new, old));
  change integer := case when tg_op = 'INSERT' then 1 else -1 end;
begin
  update public.profiles set following = following + change where user_id = (follow ->> 'follower')::uuid;
  if tg_table_name = 'band_follows' then
    update public.bands set followers = followers + change where id = (follow ->> 'band_id')::uuid;
  else
    update public.profiles set followers = followers + change where user_id = (follow ->> 'followed')::uuid;
  end if;
  return null;
end
$$;
create trigger count_follows after insert or delete on public.profile_follows
  for each row execute function private.count_follows();
create trigger count_follows after insert or delete on public.band_follows
  for each row execute function private.count_follows();

create function private.can_follow_band(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.has_profile() and private.can_read_band(target)
     and exists (select 1 from public.bands where id = target and personal_of is null)
$$;

-- ---------------------------------------------------- row level security --

alter table public.profiles        enable row level security;
alter table public.profile_details enable row level security;
alter table public.invites         enable row level security;
alter table public.profile_follows enable row level security;
alter table public.band_follows    enable row level security;

create policy "read" on public.profiles for select to authenticated
  using (private.can_read_profile(user_id));
create policy "own" on public.profiles for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "own" on public.profile_details for select to authenticated
  using (user_id = (select auth.uid()));
create policy "own changes" on public.profile_details for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "read" on public.profile_follows for select to authenticated using (
  follower = (select auth.uid())
  or (private.can_read_profile(follower) and private.can_read_profile(followed))
);
create policy "follow" on public.profile_follows for insert to authenticated
  with check (follower = (select auth.uid()) and private.has_profile() and private.can_read_profile(followed));
create policy "unfollow, or be rid of a follower" on public.profile_follows for delete to authenticated
  using ((select auth.uid()) in (follower, followed));

create policy "read" on public.band_follows for select to authenticated using (
  follower = (select auth.uid())
  or (private.can_read_profile(follower) and private.can_read_band(band_id))
);
create policy "follow" on public.band_follows for insert to authenticated
  with check (follower = (select auth.uid()) and private.can_follow_band(band_id));
create policy "unfollow, or be rid of a follower" on public.band_follows for delete to authenticated
  using (follower = (select auth.uid()) or private.is_band_owner(band_id));

-- --------------------------------------------------------------- photos --
-- Anybody who has the address of a picture can open it, and the addresses
-- cannot be guessed: they are only in rows that somebody may read. That way
-- they can be kept on a phone, and in a cache on the way there.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', true, 2097152, '{image/webp,image/jpeg}')
on conflict (id) do nothing;

create policy "photos: own folder" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "photos: add to own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text
              and private.was_invited());
create policy "photos: remove from own folder" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ------------------------------------------------- what the app can call --

-- The end of the welcome. Only for somebody who was invited.
create function public.create_profile(
  first_name text, instruments text[], last_name text default null, photo text default null,
  genres text[] default '{}', born_on date default null, reasons text[] default '{}',
  visibility text default 'public'
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  base text := private.slug_of(concat_ws(' ', create_profile.first_name, create_profile.last_name), 'musician');
  handle text := base;
  n integer := 1;
begin
  if me is null or not private.was_invited() then
    raise exception 'Soundcheck is invite only. Ask somebody who is here for a link.' using errcode = 'P0001';
  end if;
  -- Sent twice by a phone that did not hear the answer.
  if private.has_profile() then
    return (select p.slug from public.profiles p where p.user_id = me);
  end if;
  while exists (select 1 from public.profiles p where p.slug = handle) loop
    n := n + 1;
    handle := base || '-' || n;
  end loop;
  insert into public.profiles (user_id, slug, first_name, last_name, photo, instruments, genres, visibility)
  values (me, handle, btrim(create_profile.first_name), nullif(btrim(create_profile.last_name), ''),
          create_profile.photo, create_profile.instruments, create_profile.genres, create_profile.visibility);
  insert into public.profile_details (user_id, born_on, reasons)
  values (me, create_profile.born_on, create_profile.reasons);
  return handle;
end
$$;

-- A band with whoever makes it as its owner and first member.
-- parts: [{"slug": "keys", "label": "Keys", "slots": 1, "mine": true}, ...]
create function public.create_band(
  name text, parts jsonb, tagline text default null, genres text[] default '{}',
  photo text default null, visibility text default 'private'
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles;
  band uuid;
  member uuid;
  address text;
begin
  select * into me from public.profiles p where p.user_id = auth.uid();
  if me.user_id is null then
    raise exception 'Make your profile first.' using errcode = '42501';
  end if;
  if jsonb_array_length(parts) not between 1 and 40 then
    raise exception 'A band needs somebody who plays something.' using errcode = 'P0001';
  end if;
  address := private.free_band_slug(create_band.name);
  insert into public.bands (slug, name, tagline, genres, photo, visibility)
  values (address, btrim(create_band.name), nullif(btrim(create_band.tagline), ''),
          create_band.genres, create_band.photo, create_band.visibility)
  returning id into band;
  insert into public.band_roles (band_id, slug, label, slots, view, position)
  select band, p ->> 'slug', p ->> 'label', coalesce((p ->> 'slots')::smallint, 1),
         case when p ->> 'slug' = 'vocals' then 'singer' else 'musician' end, n - 1
  from jsonb_array_elements(parts) with ordinality x(p, n);
  insert into public.band_members (band_id, slug, first_name, last_name, position)
  values (band, private.slug_of(me.first_name, 'member'), me.first_name, me.last_name, 0) returning id into member;
  insert into public.member_roles (member_id, role_id, band_id, position)
  select member, r.id, band, r.position
  from jsonb_array_elements(parts) p join public.band_roles r on r.band_id = band and r.slug = p ->> 'slug'
  where (p ->> 'mine')::boolean;
  insert into public.band_users (band_id, user_id, member_id, access) values (band, me.user_id, member, 'owner');
  return address;
end
$$;

-- Who the names on a roster are, as far as whoever asks may know.
create function public.band_people(band uuid)
returns table (member_id uuid, user_id uuid, slug text, photo text, instruments text[])
language sql stable security definer set search_path = '' as $$
  select u.member_id, p.user_id, p.slug, p.photo, p.instruments
  from public.band_users u join public.profiles p on p.user_id = u.user_id
  where u.band_id = band and u.member_id is not null
    and private.can_read_band(band) and private.can_read_profile(p.user_id)
$$;

-- The bands somebody plays in, as far as whoever asks may know.
create function public.profile_bands(person uuid)
returns table (id uuid, slug text, name text, tagline text, photo text, genres text[], followers integer, plays text[])
language sql stable security definer set search_path = '' as $$
  select b.id, b.slug, b.name, b.tagline, b.photo, b.genres, b.followers,
    array(select r.slug from public.member_roles m join public.band_roles r on r.id = m.role_id
          where m.member_id = u.member_id order by m.position, r.position)
  from public.band_users u join public.bands b on b.id = u.band_id
  where u.user_id = person and b.personal_of is null
    and private.can_read_profile(person) and private.can_read_band(b.id)
  order by b.name
$$;

-- Returns the secret for the link. This is the only time it exists in the clear.
create function public.invite_somebody() returns text
language plpgsql security definer set search_path = '' as $$
declare
  token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not private.has_profile() then
    raise exception 'Make your profile first.' using errcode = '42501';
  end if;
  if (select count(*) from public.invites
      where created_by = auth.uid() and used_at is null and expires_at > now()) >= 10 then
    raise exception 'Ten of your invites are still open. One has to be used or run out first.' using errcode = 'P0001';
  end if;
  insert into public.invites (token_hash, created_by) values (sha256(convert_to(token, 'UTF8')), auth.uid());
  return token;
end
$$;

-- What the invite page shows before anybody signs in.
create function public.peek_personal_invite(token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('from', p.name, 'first', p.first_name, 'photo', p.photo, 'instruments', p.instruments)
  from public.invites i join public.profiles p on p.user_id = i.created_by
  where i.token_hash = sha256(convert_to(token, 'UTF8')) and i.used_at is null and i.expires_at > now()
$$;

create function public.accept_personal_invite(token text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  -- Already in: the invite is still good for somebody else.
  if private.was_invited() then
    return;
  end if;
  update public.invites set used_by = auth.uid(), used_at = now()
  where token_hash = sha256(convert_to(token, 'UTF8')) and used_at is null and expires_at > now();
  if not found then
    raise exception 'This invite has expired or was already used.' using errcode = 'P0001';
  end if;
end
$$;

-- Whether a band has invited this address, so that somebody new can sign in
-- with it although they did not come by a link.
create function public.is_address_invited(address text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.band_invites
    where email = lower(btrim(address)) and uses_left > 0 and expires_at > now()
  )
$$;

-- For somebody who closed the app before the welcome was over.
create function public.am_i_invited() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.was_invited()
$$;

-- --------------------------------------------------------------- grants --

revoke all on public.profiles, public.profile_details, public.invites,
  public.profile_follows, public.band_follows from anon, authenticated;
grant select on public.profiles, public.profile_details, public.profile_follows, public.band_follows to authenticated;
grant update (first_name, last_name, photo, about, instruments, genres, visibility) on public.profiles to authenticated;
grant update (born_on, reasons) on public.profile_details to authenticated;
grant insert (followed), delete on public.profile_follows to authenticated;
grant insert (band_id), delete on public.band_follows to authenticated;
grant update (photo, genres) on public.bands to authenticated;
grant insert (photo), update (photo) on public.events to authenticated;

revoke all on all functions in schema private from public;
grant execute on function
  private.can_read_profile(uuid), private.has_profile(), private.was_invited(), private.can_follow_band(uuid),
  private.is_photo(text), private.are_words(text[], integer)
  to authenticated;

revoke all on function
  public.create_profile(text, text[], text, text, text[], date, text[], text),
  public.create_band(text, jsonb, text, text[], text, text),
  public.band_people(uuid), public.profile_bands(uuid), public.invite_somebody(),
  public.peek_personal_invite(text), public.accept_personal_invite(text), public.is_address_invited(text),
  public.am_i_invited()
  from public, anon, authenticated;
grant execute on function
  public.create_profile(text, text[], text, text, text[], date, text[], text),
  public.create_band(text, jsonb, text, text[], text, text),
  public.band_people(uuid), public.profile_bands(uuid), public.invite_somebody(),
  public.accept_personal_invite(text), public.am_i_invited()
  to authenticated;
grant execute on function public.peek_personal_invite(text), public.is_address_invited(text)
  to anon, authenticated;

-- ------------------------------------------------- what everything is for --

comment on table public.profiles is 'A person on Soundcheck. Only made by the welcome, and only for somebody who was invited.';
comment on column public.profiles.user_id is 'Their account.';
comment on column public.profiles.slug is 'Their web address: /people/<slug>. Made from the name, and numbered when two people share one.';
comment on column public.profiles.first_name is 'First name, and any middle names. The bands they are in show the same.';
comment on column public.profiles.last_name is 'Last name. Empty for somebody without one.';
comment on column public.profiles.name is 'First and last name together. Worked out from those two.';
comment on column public.profiles.photo is 'Their picture, in the bucket photos. Without one, their first instrument is shown.';
comment on column public.profiles.about is 'A line or two about themselves.';
comment on column public.profiles.instruments is 'What they play, the main one first. The names are in src/features/people/instruments.ts.';
comment on column public.profiles.genres is 'What they like to play. The names are in src/features/people/genres.ts.';
comment on column public.profiles.visibility is 'public is for everybody with a profile, private only for the people they share a band with.';
comment on column public.profiles.followers is 'How many follow them. Kept by a trigger.';
comment on column public.profiles.following is 'How many people and bands they follow. Kept by a trigger.';
comment on column public.profiles.created_at is 'When they joined.';

comment on table public.profile_details is 'What only the person themselves can read. Apart from profiles because rules work on rows, not columns.';
comment on column public.profile_details.user_id is 'Whose it is.';
comment on column public.profile_details.born_on is 'Date of birth. At least 13 years ago.';
comment on column public.profile_details.reasons is 'What they came for, as they said in the welcome.';

comment on table public.invites is 'Links from one person to another. An invite to a band is in band_invites.';
comment on column public.invites.id is 'Identifies the row. Never changes.';
comment on column public.invites.token_hash is 'Hash of the secret in the link. The secret itself is never stored.';
comment on column public.invites.created_by is 'Who invites.';
comment on column public.invites.used_by is 'The account that came in with it.';
comment on column public.invites.used_at is 'When it was used. It works once.';
comment on column public.invites.created_at is 'When it was made.';
comment on column public.invites.expires_at is 'When it stops working. 14 days after it was made.';

comment on table public.profile_follows is 'Who follows whom.';
comment on column public.profile_follows.follower is 'Who follows.';
comment on column public.profile_follows.followed is 'Whom they follow.';
comment on column public.profile_follows.created_at is 'Since when.';
comment on table public.band_follows is 'Who follows which band. Bands follow nobody.';
comment on column public.band_follows.follower is 'Who follows.';
comment on column public.band_follows.band_id is 'The band they follow.';
comment on column public.band_follows.created_at is 'Since when.';

comment on column public.bands.photo is 'Its picture, in the bucket photos.';
comment on column public.bands.genres is 'What it plays. The names are in src/features/people/genres.ts.';
comment on column public.bands.followers is 'How many follow it. Kept by a trigger.';
comment on column public.bands.personal_of is 'Set when this is not a band but one person''s own songs. Whoever can see the person can see them.';
comment on column public.events.photo is 'A picture or poster, in the bucket photos.';

comment on function public.create_profile is 'The end of the welcome. Makes the profile and the person''s own songbook, and returns their address.';
comment on function public.create_band is 'Makes a band with the caller as its owner, and returns its address.';
comment on function public.band_people is 'Which profiles belong to the names on a roster, leaving out those the caller may not see.';
comment on function public.profile_bands is 'The bands a person plays in and what they play there, leaving out those the caller may not see.';
comment on function public.invite_somebody is 'Makes an invite without a band. Returns the secret for the link, which cannot be looked up later.';
comment on function public.peek_personal_invite is 'What the invite page shows before signing in: who sent it.';
comment on function public.accept_personal_invite is 'Lets the caller in. Does not use the invite up when they are in already.';
comment on function public.is_address_invited is 'Is there an open invite to a band for this email address?';

comment on function public.am_i_invited is 'Was the caller let in? If so, they can make a profile.';

comment on function private.slug_of is 'Turns a name into the end of a web address.';
comment on function private.is_photo is 'Is this a file in the bucket photos, and not an address somewhere else?';
comment on function private.are_words is 'Is this a list of short names, and not longer than allowed?';
comment on function private.check_age is 'Refuses a date of birth less than 13 years ago.';
comment on function private.was_invited is 'Was this account let in, by a band or by a person?';
comment on function private.has_profile is 'Does this account have a profile?';
comment on function private.can_read_profile is 'Is it their own, public, or somebody they share a band with?';
comment on function private.free_band_slug is 'An address for a band that no other band has.';
comment on function private.pass_on_profile is 'Gives a new person their songbook, and keeps names in their bands and the parts of their songbook in step with the profile.';
comment on function private.count_follows is 'Keeps the numbers of followers.';
comment on function private.can_follow_band is 'May this account follow the band? Not somebody''s own songbook.';
