-- Focus Forest backend for Supabase. Paste into the SQL editor and run once. Safe to run again.
-- Every table is readable and writable only by its owner. Friends never read tables directly:
-- they get the few fields friends_list() returns, and only after a request was accepted.

create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
  invite_code text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
  visibility text not null default 'friends' check (visibility in ('private', 'friends')),
  share_progress boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.sessions (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  id text not null check (length(id) <= 80),
  run text not null check (length(run) <= 60),
  cat text not null check (cat in ('lecture', 'practice')),
  day date not null,
  start_ms bigint not null,
  end_ms bigint not null,
  seconds integer not null check (seconds between 1 and 90000),
  seq bigint generated always as identity,
  primary key (user_id, id),           -- the same session sent twice is stored once
  check (end_ms >= start_ms)
);
create index if not exists sessions_seq on public.sessions (user_id, seq);
create table if not exists public.todos (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  id text not null check (length(id) <= 60),
  text text not null check (length(text) <= 300),
  daily boolean not null default false,
  done text,
  created bigint not null,
  updated bigint not null,
  deleted boolean not null default false,
  primary key (user_id, id)
);
create table if not exists public.settings (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  targets jsonb not null, prefs jsonb not null, first_day date not null, seed integer not null, updated bigint not null
);
create table if not exists public.forests (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  seed integer not null, day date not null,
  lecture real not null check (lecture between 0 and 1), practice real not null check (practice between 0 and 1),
  completion real not null check (completion between 0 and 1),
  health real not null check (health between 0 and 1), hours real not null default 0 check (hours >= 0),
  streak integer not null, longest integer not null, updated_at timestamptz not null default now()
);
create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester uuid not null references public.profiles on delete cascade,
  addressee uuid not null references public.profiles on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  check (requester <> addressee)
);
create index if not exists friendships_requester on public.friendships (requester);
create index if not exists friendships_addressee on public.friendships (addressee);
create unique index if not exists friendships_pair on public.friendships (least(requester, addressee), greatest(requester, addressee));

alter table public.forests add column if not exists hours real not null default 0; -- for projects set up before the 3D land
alter table public.forests drop column if exists elders;

alter table public.profiles enable row level security;
alter table public.sessions enable row level security;
alter table public.todos enable row level security;
alter table public.settings enable row level security;
alter table public.forests enable row level security;
alter table public.friendships enable row level security;

do $$ declare t text; begin
  foreach t in array array['sessions', 'todos', 'settings', 'forests'] loop
    execute format('drop policy if exists own on public.%I', t);
    execute format('create policy own on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;
drop policy if exists own_read on public.profiles;
create policy own_read on public.profiles for select to authenticated using (id = (select auth.uid()));
drop policy if exists own_write on public.profiles;
create policy own_write on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (username, visibility, share_progress) on public.profiles to authenticated;
drop policy if exists mine_read on public.friendships;
create policy mine_read on public.friendships for select to authenticated using ((select auth.uid()) in (requester, addressee));
drop policy if exists mine_delete on public.friendships;
create policy mine_delete on public.friendships for delete to authenticated using ((select auth.uid()) in (requester, addressee));
revoke all on public.friendships from anon, authenticated;
grant select, delete on public.friendships to authenticated; -- inserts and accepts go through the functions below

create or replace function public.on_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
declare base text := lower(regexp_replace(coalesce(new.raw_user_meta_data ->> 'username', ''), '[^A-Za-z0-9_]', '', 'g')); name text;
begin
  if length(base) < 3 then base := 'keeper'; end if;
  name := left(base, 20);
  while exists (select 1 from public.profiles where username = name) loop
    name := left(base, 14) || '_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 5);
  end loop;
  insert into public.profiles (id, username) values (new.id, name);
  return new;
end $$;
drop trigger if exists focus_forest_new_user on auth.users;
create trigger focus_forest_new_user after insert on auth.users for each row execute function public.on_new_user();

-- Returns: sent, accepted, already, pending, self, not_found, too_many
create or replace function public.send_friend_request(handle text) returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); them uuid; f public.friendships; h text := trim(both from replace(handle, '@', ''));
begin
  if me is null then raise exception 'not signed in'; end if;
  -- private profiles can only be reached with their invitation code
  select id into them from public.profiles where invite_code = upper(h) or (username = lower(h) and visibility = 'friends') limit 1;
  if them is null then return 'not_found'; end if;
  if them = me then return 'self'; end if;
  select * into f from public.friendships where least(requester, addressee) = least(me, them) and greatest(requester, addressee) = greatest(me, them);
  if found then
    if f.status = 'accepted' then return 'already'; end if;
    if f.requester = me then return 'pending'; end if;
    update public.friendships set status = 'accepted' where id = f.id; return 'accepted';
  end if;
  if (select count(*) from public.friendships where requester = me and status = 'pending') >= 30 then return 'too_many'; end if;
  insert into public.friendships (requester, addressee) values (me, them);
  return 'sent';
end $$;

create or replace function public.accept_friend_request(request uuid) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.friendships set status = 'accepted' where id = request and addressee = auth.uid() and status = 'pending';
  return found;
end $$;

drop function if exists public.friends_list();
create function public.friends_list() returns table (
  friendship uuid, username text, state text, visible boolean, shares_progress boolean, seed integer, day date,
  lecture real, practice real, completion real, health real, hours real, streak integer, longest integer, updated_at timestamptz
) language sql stable security definer set search_path = '' as $$
  select f.id, p.username,
    case when f.status = 'accepted' then 'accepted' when f.addressee = auth.uid() then 'incoming' else 'outgoing' end,
    s.ok, p.share_progress,
    case when s.ok then w.seed end, case when s.ok then w.day end,
    -- without permission to see progress, growth is only given roughly
    case when s.ok then case when p.share_progress then w.lecture else (round(w.completion::numeric * 4) / 4)::real end end,
    case when s.ok then case when p.share_progress then w.practice else (round(w.completion::numeric * 4) / 4)::real end end,
    case when s.ok and p.share_progress then w.completion end,
    case when s.ok then w.health end, case when s.ok then case when p.share_progress then w.hours else (round(w.hours::numeric / 25) * 25)::real end end,
    case when s.ok and p.share_progress then w.streak end, case when s.ok and p.share_progress then w.longest end,
    case when s.ok then w.updated_at end
  from public.friendships f
  join public.profiles p on p.id = case when f.requester = auth.uid() then f.addressee else f.requester end
  cross join lateral (select f.status = 'accepted' and p.visibility = 'friends' as ok) s
  left join public.forests w on w.user_id = p.id
  where auth.uid() in (f.requester, f.addressee)
  order by f.status, p.username;
$$;

create or replace function public.delete_account() returns void language sql security definer set search_path = '' as $$
  delete from auth.users where id = auth.uid();
$$;
revoke execute on function public.on_new_user(), public.send_friend_request(text), public.accept_friend_request(uuid), public.friends_list(), public.delete_account() from public, anon, authenticated;
grant execute on function public.send_friend_request(text), public.accept_friend_request(uuid), public.friends_list(), public.delete_account() to authenticated;
