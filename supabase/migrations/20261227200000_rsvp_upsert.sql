-- The API's insert-or-update writes every column it was sent, the keys
-- included, so changing an answer needs update on those too. The policies
-- still pin the row to its owner and to an event that is open for RSVPs.
grant update (event_id, band_id) on public.event_rsvps to authenticated;
