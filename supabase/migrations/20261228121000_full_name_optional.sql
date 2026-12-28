-- The trigger writes full_name whenever first_name is there, so nobody has to
-- send it. Without either one the row is still refused, by the length checks.
alter table public.member_profiles alter column full_name set default '';
