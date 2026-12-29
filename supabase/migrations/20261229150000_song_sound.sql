-- More grooves for the backing band, and a count-in per song.

alter table public.songs drop constraint songs_style_check;
alter table public.songs add constraint songs_style_check check (
  style in ('pop', 'rock', 'hardrock', 'funk', 'disco', 'dance', 'rnb', 'ballad', 'reggae', 'latin')
);

alter table public.songs add column count_in smallint not null default 1
  constraint songs_count_in_check check (count_in between 0 and 2);
comment on column public.songs.count_in is 'Bars of click before the first bar.';
comment on column public.songs.style is 'Which groove the backing band plays, and on which instruments.';

grant insert (count_in), update (count_in) on public.songs to authenticated;

-- As before, with the count-in. An app that was opened before this does not
-- send one, and then it stays what it is.
create or replace function public.save_song(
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
    feel = f.feel, style = f.style, count_in = coalesce(f.count_in, s.count_in),
    duration_seconds = f.duration_seconds, notes = f.notes,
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
