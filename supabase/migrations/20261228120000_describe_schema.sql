-- What every table, column and function is for. docs/SCHEMA.md is generated
-- from this, and refuses to be generated when something new has no description.
-- To reword one, add another "comment on" in a new migration.

comment on table public.bands is 'A band. Everything else belongs to one.';
comment on column public.bands.slug is 'Its web address: /bands/<slug>.';
comment on column public.bands.name is 'The name as shown.';
comment on column public.bands.tagline is 'One line under the name.';
comment on column public.bands.visibility is 'Whether people outside the band can see it. New bands are private.';

comment on table public.band_roles is 'What there is to play in a band: vocals, keys, drums. Each is a column of the printed setlist.';
comment on column public.band_roles.slug is 'Short name used by the app, such as keys.';
comment on column public.band_roles.label is 'The name as shown.';
comment on column public.band_roles.slots is 'How many people can have this role in one song.';
comment on column public.band_roles.view is 'What a song opens on for them: singer shows lyrics, musician shows chords.';

comment on table public.band_members is 'The roster: the people in a band, whether or not they have an account.';
comment on column public.band_members.slug is 'Short name used by the app.';
comment on column public.band_members.name is 'The short name, which everybody can see.';

comment on table public.member_profiles is 'Full names. Apart from band_members because only the band may see them.';
comment on column public.member_profiles.member_id is 'Whose name it is.';
comment on column public.member_profiles.first_name is 'First name, and any middle names.';
comment on column public.member_profiles.last_name is 'Last name. Empty for somebody without one.';
comment on column public.member_profiles.full_name is 'First and last name together, kept in step by a trigger. For older versions of the app.';

comment on table public.member_roles is 'What each person can play. One row per instrument.';
comment on column public.member_roles.member_id is 'Who plays it.';
comment on column public.member_roles.role_id is 'What they play.';

comment on table public.band_users is 'Which accounts belong to a band, and who on the roster each one is.';
comment on column public.band_users.user_id is 'The account.';
comment on column public.band_users.member_id is 'Their name on the roster. Empty for somebody who is not on it.';
comment on column public.band_users.access is 'editor changes songs, setlists and events; owner also invites and removes people.';

comment on table public.band_invites is 'Open invites: a link, or an email address or phone number that is let in when it signs in.';
comment on column public.band_invites.member_id is 'The name it is for. Empty means they pick their own.';
comment on column public.band_invites.access is 'What they may do once in. Only an invite for one named person can make an owner.';
comment on column public.band_invites.token_hash is 'Hash of the secret in the link. The secret itself is never stored.';
comment on column public.band_invites.email is 'Lets in whoever proves this address is theirs.';
comment on column public.band_invites.phone is 'Lets in whoever proves this number is theirs. Digits only, with country code.';
comment on column public.band_invites.uses_left is 'How many more people can use it.';
comment on column public.band_invites.expires_at is 'When it stops working. 14 days after it was made.';

comment on table public.songs is 'A song as this band plays it.';
comment on column public.songs.slug is 'The readable end of its web address. Made from the title, and numbered when two songs share one.';
comment on column public.songs.title is 'The title.';
comment on column public.songs.artist is 'Who made it known.';
comment on column public.songs.key is 'The key the band plays it in, such as F#m.';
comment on column public.songs.meter is 'Time signature, such as 4/4 or 7/8. Single bars in the chart can differ.';
comment on column public.songs.tempo is 'Beats per minute.';
comment on column public.songs.feel is 'How the beat is divided.';
comment on column public.songs.style is 'Which groove the backing band plays.';
comment on column public.songs.duration_seconds is 'How long it takes.';
comment on column public.songs.notes is 'Anything the band should remember.';
comment on column public.songs.transition_in is 'How to get into it from the song before.';
comment on column public.songs.transition_out is 'How to get from it to the song after.';
comment on column public.songs.links is 'Web addresses by name, such as youtube.';
comment on column public.songs.tags is 'Free labels.';
comment on column public.songs.chart is 'The chord chart: sections, bars and cues. Its shape is in src/features/music/chart-schema.ts.';
comment on column public.songs.version is 'Goes up with every save. Saving over a newer version than the one you opened is refused.';

comment on table public.song_lyrics is 'Lyrics. Apart from songs because only the band may see them.';
comment on column public.song_lyrics.song_id is 'The song.';
comment on column public.song_lyrics.body is 'The words, with section names in square brackets.';
comment on column public.song_lyrics.version is 'Goes up with every save, separately from the song.';

comment on table public.song_revisions is 'What a song or its lyrics looked like before each save. Written by a trigger, never by hand.';
comment on column public.song_revisions.song_id is 'The song.';
comment on column public.song_revisions.kind is 'Whether this is the song or its lyrics.';
comment on column public.song_revisions.version is 'The version this was.';
comment on column public.song_revisions.snapshot is 'The whole row as it was.';
comment on column public.song_revisions.replaced_by is 'The account that saved over it.';
comment on column public.song_revisions.replaced_at is 'When that was.';

comment on table public.setlists is 'A running order. Can exist without a date, and be used for several events.';
comment on column public.setlists.slug is 'Short name used by the app.';
comment on column public.setlists.title is 'The title.';

comment on table public.setlist_items is 'One line of a setlist: a song or a break.';
comment on column public.setlist_items.setlist_id is 'The setlist.';
comment on column public.setlist_items.kind is 'Whether it is a song or a break.';
comment on column public.setlist_items.song_id is 'The song. Empty for a break.';
comment on column public.setlist_items.notes is 'About this song at this show only.';
comment on column public.setlist_items.segue is 'Goes straight into the next song.';
comment on column public.setlist_items.break_title is 'What the break is called. Empty for a song.';
comment on column public.setlist_items.break_minutes is 'How long the break is.';

comment on table public.setlist_lineup is 'Who plays what in one song of a setlist. The same person can have several roles.';
comment on column public.setlist_lineup.item_id is 'The line of the setlist.';
comment on column public.setlist_lineup.role_id is 'What they play.';
comment on column public.setlist_lineup.member_id is 'Who plays it.';
comment on column public.setlist_lineup.position is 'Order within the role, from 0. The first one leads.';

comment on table public.events is 'A show: something people come to, with the setlist played there.';
comment on column public.events.slug is 'The end of its web address: /bands/<band>/<slug>.';
comment on column public.events.title is 'The title.';
comment on column public.events.held_on is 'The date.';
comment on column public.events.starts_at is 'When it starts, in local time.';
comment on column public.events.venue is 'Where it is.';
comment on column public.events.doors is 'When the doors open, as typed.';
comment on column public.events.notes is 'Anything else worth knowing.';
comment on column public.events.rsvp_open is 'Whether people can say they are coming.';
comment on column public.events.setlist_id is 'What is played there.';

comment on table public.event_rsvps is 'Who is coming to an event. One answer per account.';
comment on column public.event_rsvps.event_id is 'The event.';
comment on column public.event_rsvps.user_id is 'The account that answered. The band sees the name below, not the email address.';
comment on column public.event_rsvps.name is 'The name they gave.';
comment on column public.event_rsvps.status is 'Their answer.';
comment on column public.event_rsvps.guests is 'How many they bring, not counting themselves.';

-- Columns that mean the same thing wherever they appear.
do $$
declare
  c record;
  shared constant jsonb := '{
    "id": "Identifies the row. Never changes.",
    "band_id": "The band it belongs to.",
    "position": "Where it comes in the order, from 0.",
    "created_at": "When it was added.",
    "updated_at": "When it last changed.",
    "archived_at": "When it was put away. Only the band still sees it."
  }';
begin
  for c in
    select a.attrelid::regclass as tab, a.attname as col
    from pg_attribute a join pg_class t on t.oid = a.attrelid
    where t.relnamespace = 'public'::regnamespace and t.relkind = 'r'
      and a.attnum > 0 and not a.attisdropped
      and shared ? a.attname and col_description(a.attrelid, a.attnum) is null
  loop
    execute format('comment on column %s.%I is %L', c.tab, c.col, shared ->> c.col);
  end loop;
end
$$;

comment on function public.accept_invite is 'Joins the band an invite link is for, under a name on its roster. Returns the band''s slug.';
comment on function public.claim_invites is 'Run after every sign-in. Accepts invites addressed to this account''s email or phone, and returns how many.';
comment on function public.create_invite is 'Makes an invite. Returns the secret for the link, which cannot be looked up later.';
comment on function public.event_headcount is 'How many people are coming, guests included, without saying who.';
comment on function public.peek_invite is 'What the invite page shows before signing in: the band, and which name or names it is for.';
comment on function public.save_song is 'Saves a song and its lyrics together. Refused when somebody else saved either one in the meantime.';

comment on function private.can_edit_band is 'Is this account in the band?';
comment on function private.can_name_member is 'May this account change that person''s full name? Their own, or anybody''s for an owner.';
comment on function private.can_read_band is 'Is the band public, or is this account in it?';
comment on function private.can_read_setlist is 'May this account see the setlist?';
comment on function private.can_read_setlist_item is 'May this account see this line of a setlist?';
comment on function private.can_rsvp is 'Is the event open for answers, and visible to this account?';
comment on function private.is_band_owner is 'Does this account own the band?';
comment on function private.join_band is 'Adds the account to a band, for both kinds of invite.';
comment on function private.check_lineup_slot is 'Refuses more people in a role than it has slots.';
comment on function private.fill_song_slug is 'Makes a song''s slug from its title.';
comment on function private.keep_revision is 'Stores the old version of a song or its lyrics, and raises the version.';
comment on function private.sync_names is 'Keeps full_name in step with first and last name.';
comment on function private.touch is 'Sets updated_at.';
