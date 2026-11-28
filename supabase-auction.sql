-- animeVS · live Versus rooms (Blind Draft and Auction)
--
-- This file describes the database as it is deployed (checked against the live
-- project on 28 November 2026). The live project already has all of it, so you
-- only need this to set up a NEW Supabase project, or to see what is there.
-- Run it in the Supabase SQL Editor (Dashboard → SQL Editor → New query).
-- Every statement is guarded, so running it again changes nothing.
--
-- The file keeps its original name because the README and an in-game error
-- message point to it. It now covers both room tables.

-- ─── 1. Tables ───────────────────────────────────────────────────────────────

-- Blind Draft: one row per room. While a player has locked but the other has not,
-- only the ready flag is set here; the team itself waits in room_seats (section 3)
-- and both teams are written to this row together.
create table if not exists public.rooms (
  code           text primary key,
  player_a_ready boolean default false,
  player_b_ready boolean default false,
  player_a_team  text,
  player_b_team  text,
  created_at     timestamptz default now()
);

-- Auction: one row per room. The whole auction lives in `state` (shaped by the
-- pure auction* functions in src/App.jsx). Every write is a compare-and-set on
-- `version`, so two players acting at once can't corrupt it.
create table if not exists public.auction_rooms (
  code       text primary key,
  state      jsonb       not null,
  version    integer     not null default 0,
  created_at timestamptz not null default now()
);

-- ─── 2. Access rules ─────────────────────────────────────────────────────────
-- The game has no accounts and players use the public key. Anyone who knows a
-- six-character room code may READ that room, which is what live updates need.
-- Nobody may insert, update or delete a room directly: there are no rules for
-- those, so the database refuses them. Every change goes through the functions
-- in section 3, which check the caller's seat key. Old rooms are removed by the
-- scheduled job in section 5.

alter table public.rooms         enable row level security;
alter table public.auction_rooms enable row level security;

-- earlier rules: first everything was allowed, then create/read/update
drop policy if exists "Anyone can read/write rooms"         on public.rooms;
drop policy if exists "Anyone can read/write auction rooms" on public.auction_rooms;
drop policy if exists rooms_public_insert on public.rooms;
drop policy if exists rooms_public_update on public.rooms;
drop policy if exists auction_rooms_public_insert on public.auction_rooms;
drop policy if exists auction_rooms_public_update on public.auction_rooms;

drop policy if exists rooms_public_select on public.rooms;
create policy rooms_public_select on public.rooms for select to anon, authenticated using (true);
drop policy if exists auction_rooms_public_select on public.auction_rooms;
create policy auction_rooms_public_select on public.auction_rooms for select to anon, authenticated using (true);

-- ─── 3. Seat keys: only the two players of a room can change it ──────────────
-- The game has no accounts. When a browser creates or joins a room it makes up a
-- random secret (a "seat key") and keeps it in that tab. The database stores only
-- a hash of it, in a table nobody can read. Every change to a room goes through
-- one of the functions below, which checks the key first. Reading a room stays
-- open to anyone who knows its code, which is what live updates need.
--
-- Teams are also kept private until BOTH players have locked in, so neither can
-- peek at the other's line-up through the database.

create table if not exists public.room_seats (
  kind       text not null check (kind in ('blind', 'auction')),
  code       text not null,
  seat       text not null check (seat in ('a', 'b')),
  token_hash text not null,
  team       text,                                   -- the locked team, private until both have locked
  created_at timestamptz not null default now(),
  primary key (kind, code, seat)
);
alter table public.room_seats enable row level security;   -- no policies on purpose: only the functions below can touch it
revoke all on public.room_seats from anon, authenticated;

create or replace function public._seat_hash(p_token text) returns text
language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
$$;

-- Which seat this key holds in a room, or null.
create or replace function public._seat_of(p_kind text, p_code text, p_token text) returns text
language sql stable security definer set search_path = '' as $$
  select s.seat from public.room_seats s
  where s.kind = p_kind and s.code = p_code and s.token_hash = public._seat_hash(p_token)
  limit 1
$$;
revoke execute on function public._seat_hash(text) from public, anon, authenticated;
revoke execute on function public._seat_of(text, text, text) from public, anon, authenticated;

-- ── Blind Draft ──

-- Create a room and take seat A. Returns {seat, room}, or null if the code is taken.
create or replace function public.blind_create(p_code text, p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.rooms;
begin
  if p_code !~ '^[A-Z2-9]{6}$' or length(coalesce(p_token, '')) not between 16 and 128 then return null; end if;
  insert into public.rooms (code, player_a_ready, player_b_ready, player_a_team, player_b_team)
    values (p_code, false, false, null, null)
    on conflict (code) do nothing returning * into r;
  if r.code is null then return null; end if;
  insert into public.room_seats (kind, code, seat, token_hash) values ('blind', p_code, 'a', public._seat_hash(p_token));
  return jsonb_build_object('seat', 'a', 'room', to_jsonb(r));
end $$;

-- Take seat B, or come back to a seat this key already holds. Null if the room is full, gone or expired.
create or replace function public.blind_join(p_code text, p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.rooms; v_seat text;
begin
  if length(coalesce(p_token, '')) not between 16 and 128 then return null; end if;
  select * into r from public.rooms where code = p_code for update;
  if not found or r.created_at < now() - interval '2 hours' then return null; end if;
  v_seat := public._seat_of('blind', p_code, p_token);
  if v_seat is not null then return jsonb_build_object('seat', v_seat, 'room', to_jsonb(r)); end if;
  if r.player_b_team is not null or exists (select 1 from public.room_seats where kind = 'blind' and code = p_code and seat = 'b') then return null; end if;
  -- a room made before seat keys existed has no seat A on record and cannot be joined
  if not exists (select 1 from public.room_seats where kind = 'blind' and code = p_code and seat = 'a') then return null; end if;
  insert into public.room_seats (kind, code, seat, token_hash) values ('blind', p_code, 'b', public._seat_hash(p_token));
  update public.rooms set player_b_team = '__JOINED__', player_b_ready = false where code = p_code returning * into r;
  return jsonb_build_object('seat', 'b', 'room', to_jsonb(r));
end $$;

-- Lock in a team. It stays private; only the "ready" flag is public until both have locked,
-- and then both teams are published together.
create or replace function public.blind_lock(p_code text, p_token text, p_team text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.rooms; v_seat text; ta text; tb text;
begin
  if p_team is null or p_team !~ '^V2[A-Za-z0-9_-]{8,48}$' then return null; end if;
  select * into r from public.rooms where code = p_code for update;
  if not found then return null; end if;
  v_seat := public._seat_of('blind', p_code, p_token);
  if v_seat is null then return null; end if;
  update public.room_seats set team = p_team where kind = 'blind' and code = p_code and seat = v_seat and team is null;   -- the first lock stands
  select team into ta from public.room_seats where kind = 'blind' and code = p_code and seat = 'a';
  select team into tb from public.room_seats where kind = 'blind' and code = p_code and seat = 'b';
  update public.rooms set
      player_a_ready = (ta is not null),
      player_b_ready = (tb is not null),
      player_a_team  = case when ta is not null and tb is not null then ta else player_a_team end,
      player_b_team  = case when ta is not null and tb is not null then tb else player_b_team end
    where code = p_code returning * into r;
  return jsonb_build_object('seat', v_seat, 'room', to_jsonb(r));
end $$;

-- ── Auction ──

create or replace function public.auction_create(p_code text, p_token text, p_state jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.auction_rooms;
begin
  if p_code !~ '^[A-Z2-9]{6}$' or length(coalesce(p_token, '')) not between 16 and 128 or p_state is null or pg_column_size(p_state) > 20000 then return null; end if;
  insert into public.auction_rooms (code, state, version) values (p_code, p_state, 0)
    on conflict (code) do nothing returning * into r;
  if r.code is null then return null; end if;
  insert into public.room_seats (kind, code, seat, token_hash) values ('auction', p_code, 'a', public._seat_hash(p_token));
  return jsonb_build_object('seat', 'a', 'room', to_jsonb(r));
end $$;

-- Take seat B with the lobby state the game computed, or come back to a held seat.
-- {stale:true, room} means the room changed since the caller read it: read again and retry.
create or replace function public.auction_join(p_code text, p_token text, p_version integer, p_state jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.auction_rooms; v_seat text;
begin
  if length(coalesce(p_token, '')) not between 16 and 128 then return null; end if;
  select * into r from public.auction_rooms where code = p_code for update;
  if not found or r.created_at < now() - interval '2 hours' then return null; end if;
  v_seat := public._seat_of('auction', p_code, p_token);
  if v_seat is not null then return jsonb_build_object('seat', v_seat, 'room', to_jsonb(r)); end if;
  if exists (select 1 from public.room_seats where kind = 'auction' and code = p_code and seat = 'b') then return null; end if;
  if not exists (select 1 from public.room_seats where kind = 'auction' and code = p_code and seat = 'a') then return null; end if;
  if r.state->>'phase' <> 'lobby' then return null; end if;
  if r.version <> p_version then return jsonb_build_object('stale', true, 'room', to_jsonb(r)); end if;
  if p_state is null or pg_column_size(p_state) > 20000 then return null; end if;
  insert into public.room_seats (kind, code, seat, token_hash) values ('auction', p_code, 'b', public._seat_hash(p_token));
  update public.auction_rooms set state = p_state, version = r.version + 1 where code = p_code returning * into r;
  return jsonb_build_object('seat', 'b', 'room', to_jsonb(r));
end $$;

-- Advance the auction (a bid, a pass, a clock running out). Only a seated player may, and
-- only from the exact version they saw. The locked teams cannot be changed this way.
create or replace function public.auction_commit(p_code text, p_token text, p_version integer, p_state jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.auction_rooms; v_seat text; v_state jsonb;
begin
  select * into r from public.auction_rooms where code = p_code for update;
  if not found then return null; end if;
  v_seat := public._seat_of('auction', p_code, p_token);
  if v_seat is null then return null; end if;
  if r.version <> p_version then return jsonb_build_object('stale', true, 'room', to_jsonb(r)); end if;
  if p_state is null or pg_column_size(p_state) > 20000 then return null; end if;
  v_state := p_state || jsonb_build_object('teams', coalesce(r.state->'teams', '{"a":null,"b":null}'::jsonb), 'locked', coalesce(r.state->'locked', '{}'::jsonb));
  if r.state->>'phase' = 'done' then return jsonb_build_object('stale', true, 'room', to_jsonb(r)); end if;   -- a finished auction is final
  update public.auction_rooms set state = v_state, version = r.version + 1 where code = p_code returning * into r;
  return jsonb_build_object('room', to_jsonb(r));
end $$;

-- Lock in a team once the bidding is over. Private until both have locked, then both are
-- published together and the auction is marked done.
create or replace function public.auction_lock(p_code text, p_token text, p_team text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.auction_rooms; v_seat text; ta text; tb text; v_state jsonb;
begin
  if p_team is null or p_team !~ '^V2[A-Za-z0-9_-]{8,48}$' then return null; end if;
  select * into r from public.auction_rooms where code = p_code for update;
  if not found then return null; end if;
  v_seat := public._seat_of('auction', p_code, p_token);
  if v_seat is null or r.state->>'phase' <> 'lock' then return null; end if;
  update public.room_seats set team = p_team where kind = 'auction' and code = p_code and seat = v_seat and team is null;
  select team into ta from public.room_seats where kind = 'auction' and code = p_code and seat = 'a';
  select team into tb from public.room_seats where kind = 'auction' and code = p_code and seat = 'b';
  v_state := r.state || jsonb_build_object(
    'locked', jsonb_build_object('a', ta is not null, 'b', tb is not null),
    'seq', coalesce((r.state->>'seq')::int, 0) + 1);
  if ta is not null and tb is not null then
    v_state := v_state || jsonb_build_object('teams', jsonb_build_object('a', ta, 'b', tb), 'phase', 'done');
  end if;
  update public.auction_rooms set state = v_state, version = r.version + 1 where code = p_code returning * into r;
  return jsonb_build_object('seat', v_seat, 'room', to_jsonb(r));
end $$;

grant execute on function public.blind_create(text, text), public.blind_join(text, text), public.blind_lock(text, text, text),
  public.auction_create(text, text, jsonb), public.auction_join(text, text, integer, jsonb),
  public.auction_commit(text, text, integer, jsonb), public.auction_lock(text, text, text) to anon, authenticated;

-- Known limit: the auction's rules run in the players' browsers. A seated player
-- with a modified game could write an auction state the rules would not allow
-- (extra money, say). Only the two players can do that, and only to their own room.

-- ─── 4. Live updates ─────────────────────────────────────────────────────────
-- Each player's browser subscribes to changes on its own room row.
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'rooms') then
    alter publication supabase_realtime add table public.rooms;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'auction_rooms') then
    alter publication supabase_realtime add table public.auction_rooms;
  end if;
end $$;

-- ─── 5. Daily clean-up ───────────────────────────────────────────────────────
-- The game refuses rooms more than two hours old, so a room older than a day can
-- no longer be played. A scheduled job removes them every day at 04:17 UTC.
-- This is what makes the Privacy page's "rooms are removed periodically" true.
create extension if not exists pg_cron with schema pg_catalog;

select cron.unschedule(jobid) from cron.job where jobname = 'animevs-delete-old-rooms';

select cron.schedule(
  'animevs-delete-old-rooms',
  '17 4 * * *',
  $job$
    delete from public.rooms where created_at < now() - interval '1 day';
    delete from public.auction_rooms where created_at < now() - interval '1 day';
    delete from public.room_seats where created_at < now() - interval '1 day';
  $job$
);

-- To check the job:      select jobname, schedule, active from cron.job;
-- To see its last runs:  select status, return_message, start_time from cron.job_run_details order by start_time desc limit 5;
