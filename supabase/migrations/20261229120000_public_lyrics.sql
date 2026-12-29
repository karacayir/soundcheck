-- The words are for everybody who can see the song, signed in or not. The rules
-- on songs decide that: a private band's songs and archived ones stay hidden,
-- and so do their words. Only the band can still add and change them.

drop policy "band reads" on public.song_lyrics;
create policy "read" on public.song_lyrics for select
  using (exists (select 1 from public.songs s where s.id = song_id));

grant select on public.song_lyrics to anon;

comment on table public.song_lyrics is 'Lyrics, with a version of their own. Whoever can see the song can read them.';
