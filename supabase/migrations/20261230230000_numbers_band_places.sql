-- Events, setlists and songs have a number to be shared by, and bands say what
-- city they are in.

-- -------------------------------------------------------------- numbers --
-- /<band>/<number>. One counter for all three, so that a number is one thing
-- only, whatever it is and whoever's. A title can change and two songs can have
-- the same one; a number is for good.

-- In `public`, because that is what the backups hold. One that is loaded without
-- its counter would give out the same numbers again.
create sequence public.numbers maxvalue 9000000;
revoke all on sequence public.numbers from anon, authenticated;

-- Seven digits, and not one after the other: how many songs there are is nobody's
-- business. The step has no divisor in common with the nine million, so each of
-- them comes up once before any comes up again.
create function private.next_number() returns integer
language sql volatile security definer set search_path = '' as $$
  select (1000000 + nextval('public.numbers') * 5562307 % 9000000)::integer
$$;
revoke all on function private.next_number() from public;
-- Whoever adds a row runs its defaults.
grant execute on function private.next_number() to authenticated, service_role;

alter table public.events add column number integer not null unique default private.next_number();
alter table public.setlists add column number integer not null unique default private.next_number();
alter table public.songs add column number integer not null unique default private.next_number();

-- For a link with another band in it, or with one that has moved too often to be
-- found. With the rights of whoever asks: what they may not read is not there.
create function public.find_number(number integer) returns table (kind text, band text)
language sql stable set search_path = '' as $$
  select 'event', b.slug from public.events e join public.bands b on b.id = e.band_id where e.number = find_number.number
  union all
  select 'setlist', b.slug from public.setlists l join public.bands b on b.id = l.band_id where l.number = find_number.number
  union all
  select 'song', b.slug from public.songs s join public.bands b on b.id = s.band_id where s.number = find_number.number
$$;
revoke all on function public.find_number(integer) from public, anon, authenticated;
grant execute on function public.find_number(integer) to anon, authenticated;

-- --------------------------------------------------- where a band is from --
-- The same as for people, and as optional.

alter table public.bands
  add column city text check (length(btrim(city)) between 1 and 80),
  add column country text check (country ~ '^[A-Z]{2}$'),
  add check ((city is null) = (country is null)),
  drop column search;
-- What a band is found by: "funky-monkey the-monkeys istanbul-tr".
alter table public.bands
  add column search text not null generated always as (
    private.slug_of(name, '') || ' ' || slug
    || coalesce(' ' || private.slug_of(city, '') || '-' || case country when 'GB' then 'uk' else lower(country) end, '')
  ) stored;
grant update (city, country) on public.bands to authenticated;

-- With a place. The rest is as it was, also for an app that does not send one.
drop function public.create_band(text, jsonb, text, text[], text, text, text);
create function public.create_band(
  name text, parts jsonb, tagline text default null, genres text[] default '{}',
  photo text default null, visibility text default 'private', address text default null,
  city text default null, country text default null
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
  insert into public.bands (slug, name, tagline, genres, photo, visibility, city, country)
  values (handle, btrim(create_band.name), nullif(btrim(create_band.tagline), ''),
          create_band.genres, create_band.photo, create_band.visibility,
          btrim(create_band.city), create_band.country)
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
revoke all on function public.create_band(text, jsonb, text, text[], text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.create_band(text, jsonb, text, text[], text, text, text, text, text) to authenticated;

-- ------------------------------------------------- what everything is for --

comment on sequence public.numbers is 'Counts the events, setlists and songs of all bands together. private.next_number makes a number of it.';
comment on column public.events.number is 'What it is shared by: /<band>/<number>. No other event, setlist or song has it.';
comment on column public.setlists.number is 'What it is shared by: /<band>/<number>. No other event, setlist or song has it.';
comment on column public.songs.number is 'What it is shared by: /<band>/<number>. No other event, setlist or song has it.';
comment on column public.events.slug is 'Short name used by the app, and the end of its address in links from before there were numbers.';
comment on column public.songs.slug is 'Short name used by the app, made from the title and numbered when two songs share one. Also the end of its address in links from before there were numbers.';
comment on column public.bands.city is 'The city it is from, as the app''s list has it (src/features/people/places.txt). Never anything closer.';
comment on column public.bands.country is 'Its country, in two letters. The app shows GB as UK.';
comment on column public.bands.search is 'What Discover looks through: name, address and place, without accents. Worked out from those.';
comment on function public.create_band is 'Makes a band with the caller as its owner, and returns its address. Without an address, makes one from the name.';
comment on function public.find_number is 'What has this number, and in which band? Empty when the caller may not see it.';
comment on function private.next_number is 'A number that no event, setlist or song has had.';
