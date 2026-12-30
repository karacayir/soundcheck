-- Who can see and change what. Makes its own two bands and three accounts and
-- always ends by raising, so nothing it creates is ever committed:
--   "ALL ACCESS RULES HOLD"  every check passed
--   anything else            the first check that failed
do $test$
declare
  owner_a uuid := gen_random_uuid();
  editor_a uuid := gen_random_uuid();
  stranger uuid := gen_random_uuid();
  a uuid; z uuid; song_a uuid; song_z uuid; song_old uuid; gig uuid; list uuid; item uuid;
  token text; other uuid; info jsonb;
  sing uuid; play uuid; person uuid;
  song_new uuid; gig_new uuid; list_new uuid;
  n integer; v integer;
begin
  insert into auth.users (id, email) values
    (owner_a, owner_a || '@example.test'), (editor_a, editor_a || '@example.test'),
    (stranger, stranger || '@example.test');
  insert into public.bands (slug, name, visibility) values ('test-a-' || left(owner_a::text, 8), 'A', 'public') returning id into a;
  insert into public.bands (slug, name) values ('test-z-' || left(owner_a::text, 8), 'Z') returning id into z;
  insert into public.band_users (band_id, user_id, access) values (a, owner_a, 'owner'), (a, editor_a, 'editor');
  insert into public.songs (band_id, slug, title) values (a, 'one', 'One') returning id into song_a;
  insert into public.songs (band_id, slug, title) values (z, 'one', 'One') returning id into song_z;
  insert into public.song_lyrics (song_id, band_id, body) values (song_a, a, 'la la'), (song_z, z, 'psst');
  insert into public.songs (band_id, slug, title, archived_at) values (a, 'old', 'Old', now()) returning id into song_old;
  insert into public.song_lyrics (song_id, band_id, body) values (song_old, a, 'gone');
  insert into public.band_roles (band_id, slug, label, position) values (a, 'sing', 'Sing', 0) returning id into sing;
  insert into public.band_roles (band_id, slug, label, position) values (a, 'play', 'Play', 1) returning id into play;
  insert into public.band_members (band_id, slug, first_name, position) values (a, 'p', 'P', 0) returning id into person;
  insert into public.band_members (band_id, slug, first_name, position) values (a, 'q', 'Q', 1) returning id into other;
  insert into public.band_members (band_id, slug, first_name, position) values (z, 'p', 'Hidden', 0);
  insert into public.setlists (band_id, slug, title) values (a, 'gig', 'Gig') returning id into list;
  insert into public.events (band_id, slug, title, setlist_id) values (a, 'gig', 'Gig', list) returning id into gig;

  -- signed out ------------------------------------------------------------
  set local role anon;
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  select count(*) into n from public.songs where band_id = a;
  assert n = 1, 'signed-out visitor should see a public band''s songs';
  select count(*) into n from public.songs where band_id = z;
  assert n = 0, 'signed-out visitor must not see a private band''s songs';
  select count(*) into n from public.bands where id = z;
  assert n = 0, 'signed-out visitor must not see a private band';
  select count(*) into n from public.song_lyrics where song_id = song_a;
  assert n = 1, 'signed-out visitor should read a public band''s lyrics';
  select count(*) into n from public.song_lyrics where song_id in (song_z, song_old);
  assert n = 0, 'signed-out visitor must not read lyrics of a private band or an archived song';
  begin
    update public.song_lyrics set body = 'hacked' where song_id = song_a;
    assert false, 'signed-out visitor must not edit lyrics';
  exception when insufficient_privilege then null; end;
  begin
    perform 1 from public.band_users;
    assert false, 'signed-out visitor must not read accounts';
  exception when insufficient_privilege then null; end;
  begin
    update public.songs set title = 'hacked' where id = song_a;
    assert false, 'signed-out visitor must not edit songs';
  exception when insufficient_privilege then null; end;

  -- signed in, not in the band --------------------------------------------
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', stranger, 'role', 'authenticated')::text, true);
  select count(*) into n from public.song_lyrics where band_id in (a, z);
  assert n = 1, 'stranger should read the lyrics of visible songs only';
  update public.song_lyrics set body = 'hacked' where song_id = song_a;
  get diagnostics n = row_count;
  assert n = 0, 'stranger must not edit lyrics';
  select count(*) into n from public.song_revisions where band_id = a;
  assert n = 0, 'stranger must not read history';
  select count(*) into n from public.band_users where band_id = a;
  assert n = 0, 'stranger must not read accounts';
  update public.songs set title = 'hacked' where id = song_a;
  get diagnostics n = row_count;
  assert n = 0, 'stranger must not edit songs';
  begin
    insert into public.songs (band_id, slug, title) values (a, 'spam', 'Spam');
    assert false, 'stranger must not add songs';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.band_users (band_id, user_id, access) values (a, stranger, 'owner');
    assert false, 'stranger must not add themselves to a band';
  exception when insufficient_privilege then null; end;

  -- band editor -----------------------------------------------------------
  perform set_config('request.jwt.claims', json_build_object('sub', editor_a, 'role', 'authenticated')::text, true);
  select count(*) into n from public.song_lyrics where band_id = a;
  assert n = 2, 'editor should read lyrics, of archived songs too';
  update public.songs set title = 'Two' where id = song_a and version = 1;
  get diagnostics n = row_count;
  assert n = 1, 'editor should edit songs';
  select version into v from public.songs where id = song_a;
  assert v = 2, 'saving should raise the version';
  update public.songs set title = 'Stale' where id = song_a and version = 1;
  get diagnostics n = row_count;
  assert n = 0, 'a save based on an old version must not land';
  select count(*) into n from public.song_revisions
    where song_id = song_a and snapshot ->> 'title' = 'One' and replaced_by = editor_a;
  assert n = 1, 'the previous version should be kept, with who replaced it';
  update public.song_lyrics set body = 'na na' where song_id = song_a;
  select count(*) into n from public.song_revisions where song_id = song_a and kind = 'lyrics';
  assert n = 1, 'previous lyrics should be kept';
  begin
    delete from public.songs where id = song_a;
    assert false, 'songs must be archived, not deleted';
  exception when insufficient_privilege then null; end;
  begin
    update public.band_users set access = 'owner' where user_id = editor_a;
    assert false, 'editor must not promote themselves';
  exception when insufficient_privilege then null; end;
  update public.bands set name = 'Mine now' where id = a;
  get diagnostics n = row_count;
  assert n = 0, 'editor must not change band settings';
  begin
    update public.songs set band_id = z where id = song_a;
    assert false, 'editor must not move a song to another band';
  exception when insufficient_privilege then null; end;

  insert into public.setlist_items (setlist_id, band_id, position, kind, song_id)
    values (list, a, 0, 'song', song_a) returning id into item;
  insert into public.setlist_lineup (item_id, role_id, member_id, band_id, position)
    values (item, sing, person, a, 0), (item, play, person, a, 0);
  select count(*) into n from public.setlist_lineup where item_id = item and member_id = person;
  assert n = 2, 'one person should be able to take two roles in a song';
  begin
    insert into public.setlist_items (setlist_id, band_id, position, kind, song_id)
      values (list, a, 1, 'song', song_z);
    assert false, 'a setlist must not reference another band''s song';
  exception when foreign_key_violation then null; end;


  -- adding a song in the app: the same steps as in src/features/adding/book.ts
  song_new := gen_random_uuid();
  insert into public.songs (id, band_id, slug, title, artist, meter, feel, style, count_in, tags, chart)
    values (song_new, a, 'blue-lamp', 'Blue Lamp', 'Nobody', '4/4', 'straight', 'pop', 1, '{unchecked}', '{"schema":1,"sections":[],"cues":[]}');
  insert into public.setlist_items (id, setlist_id, band_id, position, kind, song_id)
    values (gen_random_uuid(), list, a, 1, 'song', song_new);
  perform public.save_song(song_new, 1, '{"title":"Blue Lamp","artist":"Nobody","key":"Am","meter":"4/4","tempo":120,"feel":"straight","style":"disco","count_in":1,"chart":{"schema":1,"sections":[],"cues":[]}}', 'first words', null);
  update public.songs set links = '{"youtube":"https://youtu.be/x","starts":{"intro":0}}' where id = song_new;
  update public.songs set tags = '{}' where id = song_new;
  select count(*) into n from public.songs s join public.song_lyrics l on l.song_id = s.id
    where s.id = song_new and s.style = 'disco' and s.tags = '{}' and l.body = 'first words' and s.links ? 'starts';
  assert n = 1, 'a member should add a song with its words and its video';
  -- another order: the same steps as in src/features/setlist/reorder.ts
  update public.setlist_items set position = 1025 where song_id = song_new;
  update public.setlist_items set position = 2048, segue = false where id = item;
  get diagnostics n = row_count;
  assert n = 1, 'a member should move a song on the setlist';
  begin
    update public.setlist_items set position = 1025 where id = item;
    -- which is only looked at when a request is over
    set constraints all immediate;
    assert false, 'two songs must not have the same place';
  exception when unique_violation then null; end;
  begin
    update public.setlist_items set band_id = z where id = item;
    assert false, 'a member must not move a setlist entry to another band';
  exception when insufficient_privilege then null; end;
  -- taken back: off the setlist, and its address is free again
  delete from public.setlist_items where song_id = song_new;
  get diagnostics n = row_count;
  assert n = 1, 'a member should take a song off the setlist';
  update public.songs set archived_at = now(), slug = 'blue-lamp-gone' where id = song_new;
  insert into public.songs (band_id, slug, title) values (a, 'blue-lamp', 'Blue Lamp');
  -- the first song of an event that has no setlist yet
  insert into public.events (band_id, slug, title) values (a, 'next', 'Next') returning id into gig_new;
  insert into public.setlists (band_id, slug, title) values (a, 'next-1', 'Next') returning id into list_new;
  update public.events set setlist_id = list_new where id = gig_new;
  get diagnostics n = row_count;
  assert n = 1, 'a member should give an event its setlist';
  perform set_config('request.jwt.claims', json_build_object('sub', stranger, 'role', 'authenticated')::text, true);
  begin
    insert into public.setlist_items (setlist_id, band_id, position, kind, song_id) values (list, a, 9, 'song', song_a);
    assert false, 'stranger must not put songs on a setlist';
  exception when insufficient_privilege then null; end;
  update public.setlist_items set position = 5 where setlist_id = list;
  get diagnostics n = row_count;
  assert n = 0, 'stranger must not change the order of a setlist';
  delete from public.setlist_items where setlist_id = list;
  get diagnostics n = row_count;
  assert n = 0, 'stranger must not take songs off a setlist';
  perform set_config('request.jwt.claims', json_build_object('sub', editor_a, 'role', 'authenticated')::text, true);

  -- two songs with one name -----------------------------------------------
  insert into public.songs (band_id, title) values (a, 'Çılgın Öpücük!'), (a, 'Çılgın Öpücük!');
  select count(*) into n from public.songs
    where band_id = a and slug in ('cilgin-opucuk', 'cilgin-opucuk-2');
  assert n = 2, 'songs sharing a name should get their own addresses';

  -- saving a song with its lyrics -----------------------------------------
  perform public.save_song(song_a, 2, '{"title":"Three","meter":"4/4","feel":"straight","style":"pop","chart":{"schema":1,"sections":[],"cues":[]}}', 'new words', 2);
  select count(*) into n from public.songs s join public.song_lyrics l on l.song_id = s.id
    where s.id = song_a and s.title = 'Three' and l.body = 'new words';
  assert n = 1, 'save_song should save the song and its lyrics';
  -- the song page changes these two by themselves, and an app from before
  -- there was a count-in does not send one
  update public.songs set style = 'reggae', count_in = 2 where id = song_a;
  select version into n from public.songs where id = song_a and count_in = 2;
  perform public.save_song(song_a, n, '{"title":"Three","meter":"4/4","feel":"straight","style":"reggae","chart":{"schema":1,"sections":[],"cues":[]}}', 'new words', 3);
  select count(*) into n from public.songs where id = song_a and style = 'reggae' and count_in = 2;
  assert n = 1, 'save_song without a count-in should leave it as it is';
  begin
    perform public.save_song(song_a, 3, '{"title":"Half","meter":"4/4","feel":"straight","style":"pop","chart":{"schema":1,"sections":[],"cues":[]}}', 'old words', 1);
    assert false, 'save_song must refuse stale lyrics';
  exception when sqlstate 'PT409' then null; end;
  select count(*) into n from public.songs where id = song_a and title = 'Half';
  assert n = 0, 'a refused save must leave nothing behind';

  -- rsvp ------------------------------------------------------------------
  perform set_config('request.jwt.claims', json_build_object('sub', stranger, 'role', 'authenticated')::text, true);
  begin
    insert into public.event_rsvps (event_id, band_id, name, status) values (gig, a, 'Guest', 'going');
    assert false, 'guests must not RSVP while it is closed';
  exception when insufficient_privilege then null; end;
  begin
    perform public.save_song(song_a, 3, '{"title":"x","meter":"4/4","feel":"straight","style":"pop","chart":{"schema":1,"sections":[],"cues":[]}}');
    assert false, 'stranger must not save songs';
  exception when sqlstate 'PT409' then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', editor_a, 'role', 'authenticated')::text, true);
  update public.events set rsvp_open = true where id = gig;
  perform set_config('request.jwt.claims', json_build_object('sub', stranger, 'role', 'authenticated')::text, true);
  insert into public.event_rsvps (event_id, band_id, name, status, guests) values (gig, a, 'Guest', 'going', 2);
  begin
    insert into public.event_rsvps (event_id, user_id, band_id, name, status) values (gig, owner_a, a, 'Fake', 'going');
    assert false, 'guests must not answer for somebody else';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', editor_a, 'role', 'authenticated')::text, true);
  select count(*) into n from public.event_rsvps where event_id = gig;
  assert n = 1, 'the band should see who answered';
  set local role anon;
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  assert public.event_headcount(gig) = 3, 'everyone should see the headcount, guests included';
  begin
    perform 1 from public.event_rsvps;
    assert false, 'signed-out visitor must not see who is coming';
  exception when insufficient_privilege then null; end;

  -- invites ---------------------------------------------------------------
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', editor_a, 'role', 'authenticated')::text, true);
  begin
    perform public.create_invite(a, person);
    assert false, 'only the owner may invite';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', owner_a, 'role', 'authenticated')::text, true);
  token := public.create_invite(a, person);
  begin
    perform token_hash from public.band_invites;
    assert false, 'the stored hash must not be readable';
  exception when insufficient_privilege then null; end;
  set local role anon;
  info := public.peek_invite(token);
  assert info #>> '{member,name}' = 'P', 'the invite should say whose name it is';
  assert public.peek_invite('wrong') is null, 'a wrong token must show nothing';
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', stranger, 'role', 'authenticated')::text, true);
  perform public.accept_invite(token, first_name => ' Pat Lee ', last_name => ' ');
  select count(*) into n from public.band_users where user_id = stranger and member_id = person and access = 'editor';
  assert n = 1, 'accepting should link the account to the name';
  select count(*) into n from public.band_members where id = person and name = 'Pat Lee' and last_name is null;
  assert n = 1, 'accepting should correct the name, and a last name should be optional';
  update public.band_members set last_name = 'Newer' where id = person;
  select count(*) into n from public.band_members where id = person and name = 'Pat Lee Newer';
  assert n = 1, 'the whole name should follow the first and last name';
  begin
    update public.band_members set first_name = ' ' where id = person;
    assert false, 'a first name must not be empty';
  exception when check_violation then null; end;
  -- what the previous version of the app does
  insert into public.member_profiles (member_id, band_id, first_name, last_name) values (person, a, 'Pat', 'Older')
    on conflict (member_id) do update set member_id = excluded.member_id, band_id = excluded.band_id,
      first_name = excluded.first_name, last_name = excluded.last_name;
  select count(*) into n from public.band_members where id = person and name = 'Pat Older';
  assert n = 1, 'a name saved by an older app should reach the roster';
  set local role anon;
  select count(*) into n from public.band_members where id = person and first_name = 'Pat' and last_name = 'Older';
  assert n = 1, 'everybody should see the names in a public band';
  select count(*) into n from public.band_members where band_id = z;
  assert n = 0, 'nobody outside should see the names in a private band';
  begin
    update public.band_members set first_name = 'hacked' where id = person;
    assert false, 'signed-out visitor must not change names';
  exception when insufficient_privilege then null; end;
  set local role authenticated;
  begin
    perform public.accept_invite(token);
    assert false, 'an invite must not work twice';
  exception when raise_exception then null; end;

  perform set_config('request.jwt.claims', json_build_object('sub', owner_a, 'role', 'authenticated')::text, true);
  token := public.create_invite(a, null, 20);
  info := public.peek_invite(token);
  assert jsonb_array_length(info -> 'open_members') = 1, 'only free names should be on offer';
  perform set_config('request.jwt.claims', json_build_object('sub', editor_a, 'role', 'authenticated')::text, true);
  begin
    perform public.accept_invite(token, person);
    assert false, 'a taken name must not be taken again';
  exception when raise_exception then null; end;
  perform public.accept_invite(token, other, first_name => 'Ada Su', last_name => 'Example');
  select count(*) into n from public.band_members where id = other and first_name = 'Ada Su' and name = 'Ada Su Example';
  assert n = 1, 'joining should keep first and last name apart';
  select count(*) into n from public.band_users where user_id = editor_a and member_id = other;
  assert n = 1, 'an open invite should let people pick their name';

  perform set_config('request.jwt.claims', json_build_object('sub', owner_a, 'role', 'authenticated')::text, true);
  delete from public.band_users where user_id = stranger;
  perform public.create_invite(a, person, 1, upper(stranger || '@example.test'));
  perform set_config('request.jwt.claims', json_build_object('sub', stranger, 'role', 'authenticated')::text, true);
  assert public.claim_invites() = 0, 'an unconfirmed email address must not match an invite';
  reset role;
  update auth.users set email_confirmed_at = now() where id = stranger;
  set local role authenticated;
  assert public.claim_invites() = 1, 'a confirmed email address should match its invite';

  perform set_config('request.jwt.claims', json_build_object('sub', editor_a, 'role', 'authenticated')::text, true);

  -- archived songs --------------------------------------------------------
  update public.songs set archived_at = now() where id = song_a;
  set local role anon;
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  select count(*) into n from public.songs where id = song_a;
  assert n = 0, 'archived songs must be hidden from the public';

  -- owner -----------------------------------------------------------------
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', owner_a, 'role', 'authenticated')::text, true);
  update public.bands set name = 'Renamed' where id = a;
  get diagnostics n = row_count;
  assert n = 1, 'owner should change band settings';

  raise exception 'ALL ACCESS RULES HOLD';
end
$test$;
