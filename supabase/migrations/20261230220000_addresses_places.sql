-- People and bands choose where their page is, /<address>, and people say what
-- city they play in.

-- ------------------------------------------------------------ addresses --
-- One list for both, since both are the first thing after the domain. The slug
-- of a person or a band is the address they have now. The ones they had before
-- stay theirs and lead to it, so that no link stops working.

-- The same words always give the same address, so it can be stored. New are the
-- letters that become two. In step with src/lib/latin.ts.
create or replace function private.slug_of(title text, otherwise text) returns text
language sql immutable set search_path = '' as $$
  select coalesce(nullif(btrim(left(btrim(regexp_replace(lower(
    replace(replace(replace(replace(replace(
      translate(regexp_replace(normalize(title, nfd), '[\u0300-\u036f]', '', 'g'), 'ıøØłŁđĐ', 'ioOlLdD'),
    'ß', 'ss'), 'æ', 'ae'), 'Æ', 'Ae'), 'œ', 'oe'), 'Œ', 'Oe')
  ), '[^a-z0-9]+', '-', 'g'), '-'), 50), '-'), ''), otherwise)
$$;

create table public.addresses (
  address  text primary key check (address ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  user_id  uuid references public.profiles on delete cascade,
  band_id  uuid references public.bands on delete cascade,
  since    timestamptz not null default clock_timestamp(),
  check (num_nonnulls(user_id, band_id) = 1)
);
create index on public.addresses (user_id);
create index on public.addresses (band_id);
alter table public.addresses enable row level security;
revoke all on public.addresses from anon, authenticated;

-- Pages of the app itself, files on the site, and what might become either.
create function private.is_reserved(address text) returns boolean
language sql immutable set search_path = '' as $$
  select address = any ('{
    about,account,accounts,add,admin,administrator,api,app,apps,artist,artists,assets,auth,
    band,bands,billing,blog,careers,chat,chord,chords,classical,community,contact,cookies,
    delete,dev,discover,docs,download,edit,event,events,explore,faq,favicon,feed,feedback,
    genre,genres,gig,gigs,groups,help,home,icon-192,icon-512,index,info,instrument,instruments,
    invite,invites,join,jobs,legal,live,login,logout,lyrics,mail,manifest,me,member,members,
    messages,music,musician,musicians,new,news,"null",official,orchestra,orchestras,people,
    person,places,preview,previews,pricing,print,privacy,profile,profiles,public,register,
    registersw,robots,root,samples,score,scores,search,security,setlist,setlists,settings,
    shop,show,shows,sign-in,sign-out,sign-up,signin,signout,signup,sitemap,song,songs,
    soundcheck,staff,static,status,store,support,sw,system,team,terms,test,undefined,user,
    username,users,verify,welcome,workbox,www,you
  }'::text[])
$$;

-- Made from a name, for whoever does not choose. Numbered when it is taken.
create function private.free_address(name text, otherwise text) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  base text := private.slug_of(name, otherwise);
  candidate text;
  n integer := 1;
begin
  if length(base) < 2 then
    base := base || '-' || otherwise;
  end if;
  candidate := base;
  while private.is_reserved(candidate) or exists (select 1 from public.addresses a where a.address = candidate) loop
    n := n + 1;
    candidate := base || '-' || n;
  end loop;
  return candidate;
end
$$;

-- Everybody who is here keeps the address they have, unless the app needs it or
-- a band and a person have the same one. Then the band keeps it.
do $$
declare
  one record;
begin
  for one in select id, slug from public.bands where personal_of is null order by created_at loop
    insert into public.addresses (address, band_id) values (private.free_address(one.slug, 'band'), one.id);
  end loop;
  for one in select user_id, slug from public.profiles order by created_at loop
    insert into public.addresses (address, user_id) values (private.free_address(one.slug, 'musician'), one.user_id);
  end loop;
end
$$;
-- Out of each other's way first: a slug can only be there once.
update public.bands set slug = 'own-' || id where personal_of is not null;
update public.bands b set slug = a.address from public.addresses a where a.band_id = b.id and a.address <> b.slug;
update public.profiles p set slug = a.address from public.addresses a where a.user_id = p.user_id and a.address <> p.slug;
-- Somebody's own songs are below their own address.
update public.bands b set slug = p.slug from public.profiles p where b.personal_of = p.user_id;

create function private.hold_address() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  person uuid := case when tg_table_name = 'profiles' then (to_jsonb(new) ->> 'user_id')::uuid end;
  band uuid := case when tg_table_name = 'bands' then (to_jsonb(new) ->> 'id')::uuid end;
begin
  if tg_op = 'UPDATE' and old.slug = new.slug then
    return null;
  end if;
  insert into public.addresses as a (address, user_id, band_id) values (new.slug, person, band)
  on conflict (address) do update set since = clock_timestamp()
    where a.user_id is not distinct from excluded.user_id and a.band_id is not distinct from excluded.band_id;
  if not found then
    raise exception 'Somebody else has that address.' using errcode = '23505';
  end if;
  -- Five old ones, so that nobody collects them.
  delete from public.addresses a
  where (a.user_id = person or a.band_id = band) and a.address <> new.slug and a.address not in (
    select b.address from public.addresses b
    where (b.user_id = person or b.band_id = band) and b.address <> new.slug
    order by b.since desc limit 5
  );
  return null;
end
$$;
create trigger hold_address after insert or update of slug on public.profiles
  for each row execute function private.hold_address();
create trigger hold_address after insert or update of slug on public.bands
  for each row when (new.personal_of is null) execute function private.hold_address();

create or replace function private.pass_on_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  book uuid;
  me uuid;
begin
  if tg_op = 'INSERT' then
    insert into public.bands (slug, name, personal_of)
    values (new.slug, new.name, new.user_id) returning id into book;
    insert into public.band_members (band_id, slug, first_name, last_name, position)
    values (book, 'me', new.first_name, new.last_name, 0) returning id into me;
    insert into public.band_users (band_id, user_id, member_id, access) values (book, new.user_id, me, 'owner');
  end if;

  if tg_op = 'UPDATE' and new.slug <> old.slug then
    update public.bands set slug = new.slug where personal_of = new.user_id;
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

create function private.refuse_address(wanted text) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if wanted !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(wanted) not between 2 and 30 then
    raise exception 'An address has 2 to 30 letters and numbers, with dashes between them.' using errcode = 'P0001', hint = 'address';
  end if;
  if private.is_reserved(wanted) then
    raise exception 'Soundcheck needs that address itself. Choose another.' using errcode = 'P0001', hint = 'address';
  end if;
end
$$;

-- ---------------------------------------------------------------- places --
-- A city and its country, "Istanbul, TR", and nothing closer than that.

alter table public.profiles
  add column city text check (length(btrim(city)) between 1 and 80),
  add column country text check (country ~ '^[A-Z]{2}$'),
  add check ((city is null) = (country is null)),
  -- What somebody is found by: "doga-simsek drums-and-tea istanbul-tr".
  add column search text not null generated always as (
    private.slug_of(first_name || ' ' || coalesce(last_name, ''), '') || ' ' || slug
    || coalesce(' ' || private.slug_of(city, '') || '-' || case country when 'GB' then 'uk' else lower(country) end, '')
  ) stored;
alter table public.bands
  add column search text not null generated always as (private.slug_of(name, '') || ' ' || slug) stored;

-- ------------------------------------------------- what the app can call --

-- With an address and a place. The rest is as it was, also for an app that does
-- not know of them yet.
drop function public.create_profile(text, text[], text, text, text[], date, text[], text);
create function public.create_profile(
  first_name text, instruments text[], last_name text default null, photo text default null,
  genres text[] default '{}', born_on date default null, reasons text[] default '{}',
  visibility text default 'public', address text default null, city text default null, country text default null
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  handle text := create_profile.address;
begin
  if me is null or not private.was_invited() then
    raise exception 'Soundcheck is invite only. Ask somebody who is here for a link.' using errcode = 'P0001';
  end if;
  -- Sent twice by a phone that did not hear the answer.
  if private.has_profile() then
    return (select p.slug from public.profiles p where p.user_id = me);
  end if;
  if handle is null then
    handle := private.free_address(concat_ws(' ', create_profile.first_name, create_profile.last_name), 'musician');
  else
    perform private.refuse_address(handle);
    if exists (select 1 from public.addresses a where a.address = handle) then
      raise exception 'Somebody else has just taken %. Choose another.', handle using errcode = 'P0001', hint = 'address';
    end if;
  end if;
  insert into public.profiles (user_id, slug, first_name, last_name, photo, instruments, genres, visibility, city, country)
  values (me, handle, btrim(create_profile.first_name), nullif(btrim(create_profile.last_name), ''),
          create_profile.photo, create_profile.instruments, create_profile.genres, create_profile.visibility,
          btrim(create_profile.city), create_profile.country);
  insert into public.profile_details (user_id, born_on, reasons)
  values (me, create_profile.born_on, create_profile.reasons);
  return handle;
end
$$;

drop function public.create_band(text, jsonb, text, text[], text, text);
create function public.create_band(
  name text, parts jsonb, tagline text default null, genres text[] default '{}',
  photo text default null, visibility text default 'private', address text default null
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles;
  band uuid;
  member uuid;
  handle text := create_band.address;
begin
  select * into me from public.profiles p where p.user_id = auth.uid();
  if me.user_id is null then
    raise exception 'Make your profile first.' using errcode = '42501';
  end if;
  if jsonb_array_length(parts) not between 1 and 40 then
    raise exception 'A band needs somebody who plays something.' using errcode = 'P0001';
  end if;
  if handle is null then
    handle := private.free_address(create_band.name, 'band');
  else
    perform private.refuse_address(handle);
    if exists (select 1 from public.addresses a where a.address = handle) then
      raise exception 'Somebody else has just taken %. Choose another.', handle using errcode = 'P0001', hint = 'address';
    end if;
  end if;
  insert into public.bands (slug, name, tagline, genres, photo, visibility)
  values (handle, btrim(create_band.name), nullif(btrim(create_band.tagline), ''),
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
  return handle;
end
$$;
drop function private.free_band_slug(text);

-- While somebody types. Several at once, so that there is something to offer
-- when the first one is gone.
create function public.check_addresses(wanted text[], band uuid default null) returns table (address text, state text)
language sql stable security definer set search_path = '' as $$
  select w,
    case
      when a.address is null and length(w) between 2 and 30 and w ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and not private.is_reserved(w) then 'free'
      when band is null and a.user_id = (select auth.uid()) then 'yours'
      when a.band_id = band and private.is_band_owner(band) then 'yours'
      else 'taken'
    end
  from unnest(wanted[1:10]) with ordinality x (w, n) left join public.addresses a on a.address = w
  where private.was_invited()
  order by n
$$;

create function public.choose_address(wanted text, band uuid default null) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform private.refuse_address(wanted);
  if band is null then
    update public.profiles p set slug = wanted where p.user_id = auth.uid();
  elsif private.is_band_owner(band) then
    update public.bands b set slug = wanted where b.id = band and b.personal_of is null;
  else
    raise exception 'You are not allowed to do that.' using errcode = '42501';
  end if;
  if not found then
    raise exception 'You are not allowed to do that.' using errcode = '42501';
  end if;
  return wanted;
end
$$;

-- What is at an address, and where it is now. Nothing for somebody who may not
-- see it, the same as when nothing is there.
create function public.find_address(address text) returns table (kind text, slug text)
language sql stable security definer set search_path = '' as $$
  select 'person', p.slug from public.addresses a join public.profiles p on p.user_id = a.user_id
  where a.address = lower(find_address.address) and private.can_read_profile(p.user_id)
  union all
  select 'band', b.slug from public.addresses a join public.bands b on b.id = a.band_id
  where a.address = lower(find_address.address) and private.can_read_band(b.id)
$$;

-- --------------------------------------------------------------- grants --

grant update (city, country) on public.profiles to authenticated;

revoke all on function
  private.is_reserved(text), private.free_address(text, text), private.hold_address(), private.refuse_address(text)
  from public;
-- `search` is worked out by whoever changes the row.
grant execute on function private.slug_of(text, text) to authenticated;

revoke all on function
  public.create_profile(text, text[], text, text, text[], date, text[], text, text, text, text),
  public.create_band(text, jsonb, text, text[], text, text, text),
  public.check_addresses(text[], uuid), public.choose_address(text, uuid), public.find_address(text)
  from public, anon, authenticated;
grant execute on function
  public.create_profile(text, text[], text, text, text[], date, text[], text, text, text, text),
  public.create_band(text, jsonb, text, text[], text, text, text),
  public.check_addresses(text[], uuid), public.choose_address(text, uuid)
  to authenticated;
grant execute on function public.find_address(text) to anon, authenticated;

-- ------------------------------------------------- what everything is for --

comment on table public.addresses is 'Every address that a person or a band has or had: /<address>. Only read and changed through functions.';
comment on column public.addresses.address is 'What comes after the domain. Nobody else can have it.';
comment on column public.addresses.user_id is 'The person it leads to, or empty for a band.';
comment on column public.addresses.band_id is 'The band it leads to, or empty for a person.';
comment on column public.addresses.since is 'When they took it. Of the ones they had before, the five newest are kept.';

comment on column public.profiles.slug is 'Their address now: /<slug>. Chosen by them, or made from the name. Changed with choose_address.';
comment on column public.profiles.city is 'The city they play in, as the app''s list has it (src/features/people/places.txt). Never anything closer.';
comment on column public.profiles.country is 'Its country, in two letters. The app shows GB as UK.';
comment on column public.profiles.search is 'What Discover looks through: name, address and place, without accents. Worked out from those.';
comment on column public.bands.slug is 'Its address now: /<slug>. Chosen by an owner, or made from the name. Changed with choose_address. For somebody''s own songs, the address of the person.';
comment on column public.bands.search is 'What Discover looks through: name and address, without accents. Worked out from those.';
comment on column public.events.slug is 'The end of its web address: /<band>/<slug>.';

comment on function public.create_profile is 'The end of the welcome. Makes the profile and the person''s own songbook, and returns their address. Without an address, makes one from the name.';
comment on function public.create_band is 'Makes a band with the caller as its owner, and returns its address. Without an address, makes one from the name.';
comment on function public.check_addresses is 'Which of these are free, taken, or the caller''s own? With band: the band''s own.';
comment on function public.choose_address is 'Moves the caller, or a band of theirs, to another address. The old one leads to it.';
comment on function public.find_address is 'Is there a person or a band at this address, and what is their address now? Empty when the caller may not see them.';
comment on function private.is_reserved is 'Does the app need this address itself?';
comment on function private.free_address is 'An address made from a name that nobody has.';
comment on function private.refuse_address is 'Refuses an address that nobody can have.';
comment on function private.hold_address is 'Keeps the list of addresses, and with it that nobody has the same one.';
