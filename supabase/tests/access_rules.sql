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
  newcomer uuid := gen_random_uuid(); outsider uuid := gen_random_uuid(); address text; book uuid;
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

  -- profiles: invite only --------------------------------------------------
  reset role;
  insert into auth.users (id, email) values (newcomer, newcomer || '@example.test'), (outsider, outsider || '@example.test');
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', outsider, 'role', 'authenticated')::text, true);
  assert not public.am_i_invited(), 'an account by itself is not an invite';
  begin
    perform public.create_profile('Sneaky', '{guitar}');
    assert false, 'nobody gets a profile without an invite';
  exception when raise_exception then null; end;
  begin
    insert into public.profiles (user_id, slug, first_name, instruments) values (outsider, 'sneaky', 'Sneaky', '{guitar}');
    assert false, 'a profile must not be made past the check';
  exception when insufficient_privilege then null; end;
  begin
    perform public.invite_somebody();
    assert false, 'only somebody with a profile may invite';
  exception when insufficient_privilege then null; end;
  begin
    perform public.create_band('Sneaky', '[{"slug":"keys","label":"Keys"}]');
    assert false, 'only somebody with a profile may make a band';
  exception when insufficient_privilege then null; end;
  begin
    insert into storage.objects (bucket_id, name) values ('photos', outsider || '/' || gen_random_uuid() || '.webp');
    assert false, 'nobody stores pictures without an invite';
  exception when insufficient_privilege then null; end;

  -- somebody who is in a band already is let in by that
  perform set_config('request.jwt.claims', json_build_object('sub', owner_a, 'role', 'authenticated')::text, true);
  assert public.am_i_invited(), 'being in a band is being invited';
  begin
    perform public.create_profile('Kid', '{drums}', born_on => (current_date - interval '12 years')::date);
    assert false, 'nobody under 13';
  exception when raise_exception then null; end;
  address := public.create_profile('Öykü', '{drums,vocals}', 'Çelik', genres => '{rock}', born_on => '1990-05-17', reasons => '{band}');
  assert address like 'oyku-celik%', 'the address should be made from the name';
  assert public.create_profile('Again', '{bass}') = address, 'sending the welcome twice must change nothing';
  select count(*) into n from public.profile_details where born_on = '1990-05-17';
  assert n = 1, 'a person should read their own date of birth';

  -- one person invites another, and it works once
  token := public.invite_somebody();
  begin
    perform 1 from public.invites;
    assert false, 'the stored invites must not be readable';
  exception when insufficient_privilege then null; end;
  set local role anon;
  assert public.peek_personal_invite(token) ->> 'from' = 'Öykü Çelik', 'the invite should say who sent it';
  assert public.peek_personal_invite('wrong') is null, 'a wrong secret must show nothing';
  begin
    perform 1 from public.profiles;
    assert false, 'signed-out visitor must not see people';
  exception when insufficient_privilege then null; end;
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', newcomer, 'role', 'authenticated')::text, true);
  select count(*) into n from public.profiles;
  assert n = 0, 'an account without a profile must not see people';
  perform public.accept_personal_invite(token);
  perform public.create_profile('Öykü', '{violin}', 'Çelik');
  select count(*) into n from public.profiles where user_id in (owner_a, newcomer);
  assert n = 2, 'people with a profile should see each other, also with the same name';
  select count(*) into n from public.profile_details;
  assert n = 1, 'nobody reads the date of birth of somebody else';
  perform set_config('request.jwt.claims', json_build_object('sub', outsider, 'role', 'authenticated')::text, true);
  begin
    perform public.accept_personal_invite(token);
    assert false, 'a personal invite must not work twice';
  exception when raise_exception then null; end;

  -- only one's own
  perform set_config('request.jwt.claims', json_build_object('sub', newcomer, 'role', 'authenticated')::text, true);
  update public.profiles set about = 'hacked' where user_id = owner_a;
  get diagnostics n = row_count;
  assert n = 0, 'nobody changes the profile of somebody else';
  begin
    update public.profiles set followers = 1000 where user_id = newcomer;
    assert false, 'nobody counts their own followers';
  exception when insufficient_privilege then null; end;
  begin
    update public.profiles set photo = 'https://example.test/who-is-looking.gif' where user_id = newcomer;
    assert false, 'a picture must not be somewhere else';
  exception when check_violation then null; end;
  begin
    insert into storage.objects (bucket_id, name) values ('photos', owner_a || '/' || gen_random_uuid() || '.webp');
    assert false, 'nobody puts pictures in the folder of somebody else';
  exception when insufficient_privilege then null; end;
  insert into storage.objects (bucket_id, name) values ('photos', newcomer || '/' || gen_random_uuid() || '.webp');

  -- one name per person, also in the band
  perform set_config('request.jwt.claims', json_build_object('sub', editor_a, 'role', 'authenticated')::text, true);
  perform public.create_profile('Ada', '{bass}', 'Example');
  update public.profiles set first_name = 'Adile' where user_id = editor_a;
  select count(*) into n from public.band_members where id = other and name = 'Adile Example';
  assert n = 1, 'a new name should reach the roster';
  select count(*) into n from public.band_people(a) where member_id = other and instruments = '{bass}';
  assert n = 1, 'a roster should know whose profile belongs to a name';

  -- following
  perform set_config('request.jwt.claims', json_build_object('sub', newcomer, 'role', 'authenticated')::text, true);
  insert into public.profile_follows (followed) values (owner_a);
  insert into public.band_follows (band_id) values (a);
  select followers into n from public.profiles where user_id = owner_a;
  assert n = 1, 'followers should be counted';
  select followers into n from public.bands where id = a;
  assert n = 1, 'followers of a band should be counted';
  select following into n from public.profiles where user_id = newcomer;
  assert n = 2, 'people and bands should both count as followed';
  begin
    insert into public.band_follows (band_id) values (z);
    assert false, 'nobody follows a band that they cannot see';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.profile_follows (follower, followed) values (editor_a, owner_a);
    assert false, 'nobody follows for somebody else';
  exception when insufficient_privilege then null; end;
  delete from public.band_follows where band_id = a;
  select followers into n from public.bands where id = a;
  assert n = 0, 'unfollowing should be counted too';

  -- somebody's own songs are there for whoever sees the person
  reset role;
  select id into book from public.bands where personal_of = owner_a;
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', owner_a, 'role', 'authenticated')::text, true);
  insert into public.songs (band_id, title) values (book, 'Mine');
  begin
    update public.bands set visibility = 'public' where id = book;
    assert false, 'a songbook goes by the person, and not by itself';
  exception when check_violation then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', newcomer, 'role', 'authenticated')::text, true);
  select count(*) into n from public.songs where band_id = book;
  assert n = 1, 'the songs of a public person should be seen';
  begin
    insert into public.band_follows (band_id) values (book);
    assert false, 'a songbook is not a band to follow';
  exception when insufficient_privilege then null; end;
  select count(*) into n from public.profile_bands(owner_a) p where p.id = book;
  assert n = 0, 'a songbook is not one of the bands of a person';
  select count(*) into n from public.profile_bands(owner_a) p where p.id = a;
  assert n = 1, 'a person should show the bands they play in';
  set local role anon;
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  select count(*) into n from public.songs where band_id = book;
  assert n = 0, 'signed-out visitor must not see the songs of a person';

  -- private: only for the people in the same band
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', owner_a, 'role', 'authenticated')::text, true);
  update public.profiles set visibility = 'private' where user_id = owner_a;
  perform set_config('request.jwt.claims', json_build_object('sub', newcomer, 'role', 'authenticated')::text, true);
  select count(*) into n from public.profiles where user_id = owner_a;
  assert n = 0, 'a private profile must be hidden';
  select count(*) into n from public.songs where band_id = book;
  assert n = 0, 'and so must their songs';
  select count(*) into n from public.band_people(a) where user_id = owner_a;
  assert n = 0, 'and the link from the roster';
  select count(*) into n from public.profile_bands(owner_a);
  assert n = 0, 'and the bands they play in';
  perform set_config('request.jwt.claims', json_build_object('sub', editor_a, 'role', 'authenticated')::text, true);
  select count(*) into n from public.profiles where user_id = owner_a;
  assert n = 1, 'the people in the band still see a private profile';

  -- a new band
  perform set_config('request.jwt.claims', json_build_object('sub', newcomer, 'role', 'authenticated')::text, true);
  address := public.create_band('String Things', '[{"slug":"violin","label":"Violin","slots":2,"mine":true},{"slug":"cello","label":"Cello"}]');
  select count(*) into n from public.bands b join public.band_users u on u.band_id = b.id join public.member_roles r on r.member_id = u.member_id
    where b.slug = address and b.visibility = 'private' and u.user_id = newcomer and u.access = 'owner';
  assert n = 1, 'whoever makes a band should own it, and play what they said';
  assert public.create_band('String Things', '[{"slug":"violin","label":"Violin"}]') <> address, 'two bands may have one name';
  insert into public.events (band_id, slug, title) select id, 'first', 'First' from public.bands where slug = address;
  perform set_config('request.jwt.claims', json_build_object('sub', editor_a, 'role', 'authenticated')::text, true);
  select count(*) into n from public.bands where slug = address;
  assert n = 0, 'a new band is private';

  -- addresses: people and bands share one list -------------------------------
  perform set_config('request.jwt.claims', json_build_object('sub', newcomer, 'role', 'authenticated')::text, true);
  begin
    perform 1 from public.addresses;
    assert false, 'the list itself is not to be read';
  exception when insufficient_privilege then null; end;
  begin
    update public.profiles set slug = 'past-the-check' where user_id = newcomer;
    assert false, 'an address must not be changed past the check';
  exception when insufficient_privilege then null; end;
  select slug into address from public.profiles where user_id = newcomer;
  assert (select array_agg(c.state order by c.address) from public.check_addresses(array['a-free-one', 'discover', address, 'No Good', 'x']) c)
    is not distinct from (select array_agg(v.state order by v.address) from (values ('a-free-one', 'free'), ('discover', 'taken'), (address, 'yours'), ('No Good', 'taken'), ('x', 'taken')) v (address, state)),
    'what is free, taken and their own';
  assert public.choose_address('first-violin') = 'first-violin', 'a person may choose an address';
  select count(*) into n from public.bands where personal_of = newcomer and slug = 'first-violin';
  assert n = 1, 'their songs go along';
  assert (select f.slug from public.find_address(address) f) = 'first-violin', 'the old address leads to the new one';
  assert (select f.kind from public.find_address('First-Violin') f) = 'person', 'capitals do not matter';
  foreach address in array array['discover', 'x', 'no--good', 'Capital', 'far-too-long-for-anybody-to-type-it'] loop
    begin
      perform public.choose_address(address);
      assert false, 'nobody can have the address ' || address;
    exception when raise_exception then null; end;
  end loop;

  -- of a band: only by its owner, and never one that a person has
  begin
    perform public.choose_address('not-yours', a);
    assert false, 'only an owner chooses the address of a band';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', owner_a, 'role', 'authenticated')::text, true);
  begin
    perform public.choose_address('first-violin', a);
    assert false, 'a band must not take the address of a person';
  exception when unique_violation then null; end;
  assert (select state from public.check_addresses(array['first-violin'], a)) = 'taken', 'and it should say so before';
  perform public.choose_address('the-a-band', a);
  begin
    perform public.create_band('Copy', '[{"slug":"keys","label":"Keys"}]', address => 'the-a-band');
    assert false, 'a new band must not take an address either';
  exception when raise_exception then null; end;
  assert public.create_band('Discover', '[{"slug":"keys","label":"Keys"}]') = 'discover-2', 'the app keeps its own addresses';
  assert public.create_band('Кино', '[{"slug":"keys","label":"Keys"}]') ~ '^band-[0-9]+$', 'a name in other letters gets a number';
  for n in 1..7 loop perform public.choose_address('the-a-band-' || n, a); end loop;
  assert not exists (select 1 from public.find_address('the-a-band-1')), 'only five old addresses are kept';
  assert exists (select 1 from public.find_address('the-a-band-2')), 'five of them are';

  -- signed out: a public band is found, and a person is not
  set local role anon;
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  assert (select f.slug from public.find_address('the-a-band-3') f) = 'the-a-band-7', 'an old link to a band works for anybody';
  assert not exists (select 1 from public.find_address('first-violin')), 'nobody signed out learns who is here';
  begin
    perform 1 from public.check_addresses(array['anything']);
    assert false, 'only somebody who was invited looks for an address';
  exception when insufficient_privilege then null; end;
  set local role authenticated;

  -- a place is a city and a country, and people are found by it
  perform set_config('request.jwt.claims', json_build_object('sub', newcomer, 'role', 'authenticated')::text, true);
  update public.profiles set city = 'İstanbul', country = 'TR' where user_id = newcomer;
  select count(*) into n from public.profiles where user_id = newcomer and search like '%istanbul-tr%' and search like '%first-violin%';
  assert n = 1, 'found by address and by city, without accents';
  begin
    update public.profiles set country = null where user_id = newcomer;
    assert false, 'no city without its country';
  exception when check_violation then null; end;

  -- and so is a band, once its owner has said where it is from
  perform set_config('request.jwt.claims', json_build_object('sub', owner_a, 'role', 'authenticated')::text, true);
  address := public.create_band('Fogbound', '[{"slug":"keys","label":"Keys"}]', genres => '{funk}', city => 'London', country => 'GB');
  select count(*) into n from public.bands where slug = address and search like '%london-uk%' and genres @> '{funk}';
  assert n = 1, 'a band is found by its city';
  update public.bands set city = 'İzmir', country = 'TR' where slug = address;
  select count(*) into n from public.bands where slug = address and search like '%izmir-tr%';
  assert n = 1, 'and by another one after it has moved';

  -- numbers: everything has one, nobody chooses it, and it leads only to what somebody may see
  select count(*) - count(distinct x.number) into n from (
    select number from public.events union all select number from public.setlists union all select number from public.songs) x;
  assert n = 0, 'two things must not have the same number';
  select count(*) into n from public.songs where number not between 1000000 and 9999999;
  assert n = 0, 'a number has seven digits';
  begin
    insert into public.songs (band_id, title, number) values (a, 'Mine', 1234567);
    assert false, 'nobody chooses a number';
  exception when insufficient_privilege then null; end;
  begin
    update public.songs set number = 1234567 where id = song_a;
    assert false, 'nor changes one';
  exception when insufficient_privilege then null; end;
  begin
    perform nextval('public.numbers');
    assert false, 'or uses them up';
  exception when insufficient_privilege then null; end;
  update public.bands set visibility = 'public' where id = a;
  select number into n from public.songs where id = song_a;
  assert (select f.kind from public.find_number(n) f) = 'song', 'a number says what it is';
  assert (select f.band from public.find_number(n) f) = 'the-a-band-7', 'and whose, wherever they have moved';
  set local role anon;
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  assert not exists (select 1 from public.find_number(n)), 'a song that was put away leads nowhere';
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', owner_a, 'role', 'authenticated')::text, true);
  update public.songs set archived_at = null where id = song_a;
  set local role anon;
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  assert exists (select 1 from public.find_number(n)), 'a song of a public band can be sent to anybody';
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', owner_a, 'role', 'authenticated')::text, true);
  update public.bands set visibility = 'private' where id = a;
  set local role anon;
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  assert not exists (select 1 from public.find_number(n)), 'and one of a private band cannot';
  set local role authenticated;

  -- a setlist that the band keeps to itself: the event stays, what is played there does not
  perform set_config('request.jwt.claims', json_build_object('sub', editor_a, 'role', 'authenticated')::text, true);
  update public.setlists set visibility = 'private' where id = list;
  get diagnostics n = row_count;
  assert n = 1, 'a member should make a setlist private';
  select (select count(*) from public.setlist_items where setlist_id = list) + (select count(*) from public.setlists where id = list) into n;
  assert n > 1, 'and still see it';
  perform set_config('request.jwt.claims', json_build_object('sub', owner_a, 'role', 'authenticated')::text, true);
  update public.bands set visibility = 'public' where id = a;
  select number into n from public.setlists where id = list;
  set local role anon;
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  assert exists (select 1 from public.events where id = gig and setlist_id = list), 'guests should still see the event';
  assert not exists (select 1 from public.setlists where id = list), 'guests must not see a private setlist';
  assert not exists (select 1 from public.setlist_items where setlist_id = list), 'nor what is on it';
  assert not exists (select 1 from public.setlist_lineup where item_id = item), 'nor who plays it';
  assert not exists (select 1 from public.find_number(n)), 'and its number leads nowhere';
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', newcomer, 'role', 'authenticated')::text, true);
  assert not exists (select 1 from public.setlists where id = list), 'somebody of another band must not see it either';
  assert not exists (select 1 from public.setlist_items where setlist_id = list), 'nor what is on it';
  update public.setlists set visibility = 'public' where id = list;
  get diagnostics n = row_count;
  assert n = 0, 'and must not open it';
  perform set_config('request.jwt.claims', json_build_object('sub', editor_a, 'role', 'authenticated')::text, true);
  begin
    update public.setlists set visibility = 'friends' where id = list;
    assert false, 'there are two kinds';
  exception when check_violation then null; end;
  update public.setlists set visibility = 'public' where id = list;
  select number into n from public.setlists where id = list;
  set local role anon;
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  assert exists (select 1 from public.setlist_items where setlist_id = list), 'everybody sees it again once it is public';
  assert exists (select 1 from public.find_number(n)), 'and finds it by its number';
  set local role authenticated;

  -- a song that is deleted: gone for guests, and put back with everything it was on. As in src/features/band/delete.ts
  perform set_config('request.jwt.claims', json_build_object('sub', editor_a, 'role', 'authenticated')::text, true);
  select slug into address from public.songs where id = song_a;
  update public.songs set archived_at = now(), slug = address || '-gone' where id = song_a;
  get diagnostics n = row_count;
  assert n = 1, 'a member should delete a song';
  set local role anon;
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  assert not exists (select 1 from public.songs where id = song_a), 'guests must not see a deleted song';
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', newcomer, 'role', 'authenticated')::text, true);
  update public.songs set archived_at = null where id = song_a;
  get diagnostics n = row_count;
  assert n = 0, 'nobody else brings it back';
  perform set_config('request.jwt.claims', json_build_object('sub', editor_a, 'role', 'authenticated')::text, true);
  update public.songs set archived_at = null, slug = address where id = song_a;
  select count(*) into n from public.setlist_items i join public.songs s on s.id = i.song_id where i.id = item and s.archived_at is null;
  assert n = 1, 'a song that is put back is on its setlist again';

  -- an address that a band has invited may sign in, any other may not
  set local role anon;
  assert not public.is_address_invited('nobody@example.test'), 'an address nobody has invited';
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', owner_a, 'role', 'authenticated')::text, true);
  perform public.create_invite(a, null, 1, 'Soon@Example.test');
  set local role anon;
  assert public.is_address_invited(' soon@example.test'), 'an address that a band has invited';

  raise exception 'ALL ACCESS RULES HOLD';
end
$test$;
