-- Run with psql against an empty local Postgres. Stubs the parts Supabase provides, then attacks the schema.
\set ON_ERROR_STOP on
create role anon; create role authenticated; create schema auth; grant usage on schema auth, public to anon, authenticated;
create table auth.users (id uuid primary key, raw_user_meta_data jsonb);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
grant execute on function auth.uid() to anon, authenticated;
\ir schema.sql
\ir schema.sql
create function ok(c boolean, m text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FAILED: %', m; end if; raise notice 'ok: %', m; end $$;
create function denied(q text, m text) returns void language plpgsql as $$ begin begin execute q; exception when insufficient_privilege then raise notice 'ok: %', m; return; end; raise exception 'FAILED: %', m; end $$;
insert into auth.users values ('00000000-0000-0000-0000-00000000000a', '{"username":"asha"}'), ('00000000-0000-0000-0000-00000000000b', '{"username":"Bilal!"}'), ('00000000-0000-0000-0000-00000000000c', '{"username":"asha"}');
select ok((select count(*) = 3 from public.profiles) and exists (select 1 from public.profiles where username = 'bilal'), 'profiles are created, duplicate names made unique');
set role authenticated;
set request.uid = '00000000-0000-0000-0000-00000000000a';
insert into public.sessions (id, run, cat, day, start_ms, end_ms, seconds) values ('r1:2026-01-01', 'r1', 'lecture', '2026-01-01', 1, 2, 60);
insert into public.sessions (id, run, cat, day, start_ms, end_ms, seconds) values ('r1:2026-01-01', 'r1', 'lecture', '2026-01-01', 1, 2, 60) on conflict do nothing;
select ok((select count(*) = 1 from public.sessions), 'a session sent twice is stored once');
insert into public.forests (seed, day, lecture, practice, completion, health, hours, streak, longest) values (7, '2026-01-01', 0.6, 0.2, 0.45, 0.9, 132, 3, 5);
insert into public.todos (id, text, created, updated) values ('t1', 'secret', 1, 1);
select ok(public.send_friend_request('bilal') = 'sent', 'request sent'); select ok(public.send_friend_request('@BILAL') = 'pending', 'second request does not duplicate');
select ok(public.send_friend_request('asha') = 'self', 'cannot befriend yourself'); select ok(public.send_friend_request('nobody') = 'not_found', 'unknown name');
select ok(not public.accept_friend_request((select id from public.friendships)), 'sender cannot accept their own request');
select denied('update public.friendships set status = ''accepted''', 'cannot accept by writing the table');
select denied('insert into public.friendships (requester, addressee, status) values (auth.uid(), ''00000000-0000-0000-0000-00000000000c'', ''accepted'')', 'cannot force a friendship');
select denied('insert into public.sessions (user_id, id, run, cat, day, start_ms, end_ms, seconds) values (''00000000-0000-0000-0000-00000000000b'', ''x'', ''x'', ''lecture'', ''2026-01-01'', 1, 2, 5)', 'cannot write records for someone else');
set request.uid = '00000000-0000-0000-0000-00000000000b';
select ok((select count(*) = 0 from public.sessions) and (select count(*) = 0 from public.todos) and (select count(*) = 0 from public.forests), 'cannot read another user''s sessions, to-dos or forest');
select ok((select count(*) = 1 from public.profiles), 'cannot browse other profiles');
select ok((select state = 'incoming' and not visible and health is null and lecture is null from public.friends_list()), 'a pending request reveals nothing');
select ok(public.accept_friend_request((select friendship from public.friends_list())), 'receiver accepts');
select ok((select state = 'accepted' and health = 0.9::real and completion = 0.45::real and streak = 3 from public.friends_list()), 'accepted friend sees the forest');
set request.uid = '00000000-0000-0000-0000-00000000000a'; update public.profiles set share_progress = false;
set request.uid = '00000000-0000-0000-0000-00000000000b';
select ok((select completion is null and streak is null and lecture = 0.5 and practice = 0.5 and hours = 125 from public.friends_list()), 'hidden progress gives only rough growth');
set request.uid = '00000000-0000-0000-0000-00000000000a'; update public.profiles set visibility = 'private';
set request.uid = '00000000-0000-0000-0000-00000000000b';
select ok((select not visible and health is null and seed is null from public.friends_list()), 'a private profile hides its forest from friends');
set request.uid = '00000000-0000-0000-0000-00000000000c';
select ok(public.send_friend_request('asha') = 'not_found', 'a private profile cannot be found by name'); select ok((select count(*) = 0 from public.friends_list()), 'strangers see no friendships');
delete from public.friendships; set request.uid = '00000000-0000-0000-0000-00000000000b'; select ok((select count(*) = 1 from public.friendships), 'strangers cannot delete a friendship');
delete from public.friendships; select ok((select count(*) = 0 from public.friends_list()), 'a friend can be removed');
set request.uid = ''; set role anon;
select denied('select * from public.sessions', 'signed-out visitors cannot read'); select denied('select * from public.friends_list()', 'signed-out visitors cannot call functions');
set role authenticated; set request.uid = '00000000-0000-0000-0000-00000000000a'; select public.delete_account(); reset role;
select ok((select count(*) = 0 from public.sessions) and not exists (select 1 from public.profiles where username = 'asha'), 'deleting the account removes its data');
