-- A band can keep a setlist to itself: a surprise, or one that is not settled
-- yet. The event stays as open as the band is, with its date, its venue and its
-- guests. Every setlist that there is stays public, and so is a new one.

alter table public.setlists
  add column visibility text not null default 'public' check (visibility in ('public', 'private'));
comment on column public.setlists.visibility is
  'public: whoever can see the band can see what is played. private: only the people in the band, also when the event is public.';
grant insert (visibility), update (visibility) on public.setlists to authenticated;

alter policy "read" on public.setlists using (
  private.can_edit_band(band_id)
  or (archived_at is null and visibility = 'public' and private.can_read_band(band_id))
);

-- The songs on it and who plays them ask this one.
create or replace function private.can_read_setlist(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.setlists s
    where s.id = target
      and (private.can_edit_band(s.band_id)
           or (s.archived_at is null and s.visibility = 'public' and private.can_read_band(s.band_id)))
  )
$$;
