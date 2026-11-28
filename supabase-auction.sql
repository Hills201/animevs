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

-- Auction: one row per room. The whole auction lives in `state`. Only the rules
-- in section 4 change it. `version` goes up by one on every change.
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
-- in sections 3 and 4, which check the caller's seat key. Old rooms are removed by the
-- scheduled job in section 6.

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

-- Creating a room, joining it and every move are in section 4, with the rules.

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
  public.auction_lock(text, text, text) to anon, authenticated;

-- the first seat-key version let the browser send the auction's next state
drop function if exists public.auction_create(text, text, jsonb);
drop function if exists public.auction_join(text, text, integer, jsonb);
drop function if exists public.auction_commit(text, text, integer, jsonb);

-- ─── 4. Auction rules ────────────────────────────────────────────────────────
-- The players' browsers no longer send the auction's next state. They send an
-- ACTION ("bid 7", "pass", "the clock ran out") and the database works out what
-- happens, using the same rules as the auction* functions in src/App.jsx.
--
-- The order the fighters come up in is drawn here and kept in a table nobody can
-- read, so neither player can look ahead. The clocks are checked here too, so a
-- lot cannot be closed before its time is up.

create table if not exists public.auction_secrets (
  code       text primary key,
  ord        text[] not null,        -- every fighter id, in the order they come up
  costs      jsonb  not null,        -- id -> cost, used only to auto-fill empty slots
  created_at timestamptz not null default now()
);
alter table public.auction_secrets enable row level security;   -- no policies on purpose
revoke all on public.auction_secrets from anon, authenticated;

alter table public.auction_rooms add column if not exists clock_at timestamptz;   -- when the current clock started

-- The most this seat may bid: $1 stays back for every slot still to fill after this one.
create or replace function public._auction_max_bid(s jsonb, who text) returns integer
language sql immutable set search_path = '' as $$
  select case when jsonb_array_length(s->who->'won') >= 7 then 0
              else (s->who->>'money')::int - (7 - jsonb_array_length(s->who->'won') - 1) end
$$;

-- The lot is over. Sold to the leading bidder, or unsold if nobody bid.
create or replace function public._auction_close(s jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare who text := s->>'hiBy'; hi int := (s->>'hi')::int;
begin
  if who is null then
    return s || jsonb_build_object('phase', 'sold', 'seq', (s->>'seq')::int + 1, 'dry', (s->>'dry')::int + 1,
      'last', jsonb_build_object('lot', s->'lot', 'id', s->'lotId', 'by', null, 'price', 0));
  end if;
  return s || jsonb_build_object('phase', 'sold', 'seq', (s->>'seq')::int + 1, 'dry', 0,
    who, jsonb_build_object('money', (s->who->>'money')::int - hi,
                            'won', (s->who->'won') || jsonb_build_array(jsonb_build_object('id', s->'lotId', 'price', hi))),
    'last', jsonb_build_object('lot', s->'lot', 'id', s->'lotId', 'by', who, 'price', hi));
end $$;

-- One move. Returns the next state, or null if the move is not allowed.
-- act: start | open | bid | fold | expire | next
create or replace function public._auction_step(s jsonb, ord text[], costs jsonb, act text, who text, amount integer) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  phase text := s->>'phase'; hi_by text := s->>'hiBy'; rival text := case when who = 'a' then 'b' else 'a' end;
  n jsonb; lot int := (s->>'lot')::int; pool text[]; i int; w text; na int; nb int;
begin
  if act = 'start' then
    if phase <> 'lobby' or not (s->'joined'->>'b')::boolean then return null; end if;
    return s || jsonb_build_object('phase', 'spin', 'lot', 0, 'lotId', ord[1], 'seq', (s->>'seq')::int + 1);

  elsif act = 'open' then
    if phase <> 'spin' then return null; end if;
    return s || jsonb_build_object('phase', 'bid', 'seq', (s->>'seq')::int + 1);

  elsif act = 'bid' then
    if phase <> 'bid' or who not in ('a', 'b') or amount is null or amount < 1 then return null; end if;
    if hi_by = who then return null; end if;                                  -- already leading
    if amount < (s->>'hi')::int + 1 then return null; end if;                 -- must beat the current bid
    if amount > public._auction_max_bid(s, who) then return null; end if;
    n := s || jsonb_build_object('hi', amount, 'hiBy', who, 'folded', null, 'seq', (s->>'seq')::int + 1);
    -- if the rival cannot raise (full, or out of spendable money) the lot is sold now
    if public._auction_max_bid(n, rival) < amount + 1 then return public._auction_close(n); end if;
    return n;

  elsif act = 'fold' then
    if phase <> 'bid' or who not in ('a', 'b') or hi_by = who then return null; end if;
    if hi_by is not null then return public._auction_close(s); end if;        -- concede to the leader
    if s->>'folded' = rival or public._auction_max_bid(s, rival) < 1 then return public._auction_close(s); end if;
    return s || jsonb_build_object('folded', who);                            -- a pass; the rival may still open

  elsif act = 'expire' then
    if phase <> 'bid' then return null; end if;
    return public._auction_close(s);

  elsif act = 'next' then
    if phase <> 'sold' then return null; end if;
    na := jsonb_array_length(s->'a'->'won'); nb := jsonb_array_length(s->'b'->'won');
    if na >= 7 and nb >= 7 then
      return s || jsonb_build_object('phase', 'lock', 'seq', (s->>'seq')::int + 1);
    end if;
    if (s->>'dry')::int >= 4 or lot + 1 >= cardinality(ord) then
      -- Top up anyone short with the cheapest unclaimed fighters already seen, then the
      -- ones not yet seen in their order, alternating so neither player gets first pick.
      select coalesce(array_agg(x.id order by x.seen desc, case when x.seen then (costs->>x.id)::numeric end, case when x.seen then x.id collate "C" end, x.pos), '{}')
        into pool
        from (select o.id, o.pos, (o.pos <= lot + 1) as seen from unnest(ord) with ordinality as o(id, pos)) x
        where not exists (select 1 from jsonb_array_elements((s->'a'->'won') || (s->'b'->'won')) e where e->>'id' = x.id);
      n := s; i := 1;
      while (na < 7 or nb < 7) and i <= cardinality(pool) loop
        foreach w in array array['a', 'b'] loop
          if jsonb_array_length(n->w->'won') < 7 and i <= cardinality(pool) then
            n := jsonb_set(n, array[w, 'won'], (n->w->'won') || jsonb_build_array(jsonb_build_object('id', pool[i], 'price', 0, 'auto', true)));
            i := i + 1;
          end if;
        end loop;
        na := jsonb_array_length(n->'a'->'won'); nb := jsonb_array_length(n->'b'->'won');
      end loop;
      return n || jsonb_build_object('phase', 'lock', 'seq', (s->>'seq')::int + 1);
    end if;
    return s || jsonb_build_object('phase', 'spin', 'lot', lot + 1, 'lotId', ord[lot + 2], 'hi', 0, 'hiBy', null, 'folded', null, 'seq', (s->>'seq')::int + 1);
  end if;
  return null;
end $$;

revoke execute on function public._auction_max_bid(jsonb, text), public._auction_close(jsonb),
  public._auction_step(jsonb, text[], jsonb, text, text, integer) from public, anon, authenticated;

-- Create a room and take seat A. p_roster is the game's fighter list, [{id, cost}, …].
-- The database draws the order itself and publishes only a fingerprint of the list, so
-- the second player's game can check both are playing with the same fighters.
create or replace function public.auction_new(p_code text, p_token text, p_roster jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.auction_rooms; v_ord text[]; v_costs jsonb; v_sig text; v_n int; v_distinct int; v_state jsonb;
begin
  if p_code !~ '^[A-Z2-9]{6}$' or length(coalesce(p_token, '')) not between 16 and 128 then return null; end if;
  if p_roster is null or jsonb_typeof(p_roster) <> 'array' or pg_column_size(p_roster) > 60000 then return null; end if;
  if exists (select 1 from jsonb_array_elements(p_roster) e
             where jsonb_typeof(e->'id') is distinct from 'string' or e->>'id' !~ '^[a-z0-9-]{1,80}$' or jsonb_typeof(e->'cost') is distinct from 'number') then return null; end if;
  select count(*), count(distinct e->>'id'),
         array_agg(e->>'id' order by random()),
         jsonb_object_agg(e->>'id', e->'cost'),
         encode(sha256(convert_to(string_agg((e->>'id') || ':' || (e->>'cost'), ',' order by (e->>'id') collate "C"), 'UTF8')), 'hex')
    into v_n, v_distinct, v_ord, v_costs, v_sig
    from jsonb_array_elements(p_roster) e;
  if v_n not between 14 and 400 or v_distinct <> v_n then return null; end if;
  v_state := jsonb_build_object('v', 2, 'roster', v_sig, 'phase', 'lobby', 'joined', jsonb_build_object('a', true, 'b', false),
    'lot', 0, 'lotId', null, 'seq', 0, 'hi', 0, 'hiBy', null, 'folded', null,
    'a', jsonb_build_object('money', 50, 'won', '[]'::jsonb), 'b', jsonb_build_object('money', 50, 'won', '[]'::jsonb),
    'dry', 0, 'last', null, 'teams', jsonb_build_object('a', null, 'b', null));
  insert into public.auction_rooms (code, state, version) values (p_code, v_state, 0)
    on conflict (code) do nothing returning * into r;
  if r.code is null then return null; end if;
  insert into public.auction_secrets (code, ord, costs) values (p_code, v_ord, v_costs)
    on conflict (code) do update set ord = excluded.ord, costs = excluded.costs, created_at = now();
  insert into public.room_seats (kind, code, seat, token_hash) values ('auction', p_code, 'a', public._seat_hash(p_token));
  return jsonb_build_object('seat', 'a', 'room', to_jsonb(r));
end $$;

-- Take seat B while the lobby has one free, or come back to a seat this key already holds.
create or replace function public.auction_sit(p_code text, p_token text) returns jsonb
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
  if r.state->>'phase' <> 'lobby' or (r.state->>'v') is distinct from '2' then return null; end if;
  insert into public.room_seats (kind, code, seat, token_hash) values ('auction', p_code, 'b', public._seat_hash(p_token));
  update public.auction_rooms set state = jsonb_set(state, '{joined,b}', 'true'::jsonb), version = r.version + 1
    where code = p_code returning * into r;
  return jsonb_build_object('seat', 'b', 'room', to_jsonb(r));
end $$;

-- Make a move. p_key is the "phase:lot:seq" the caller was looking at, so a move made on
-- an out-of-date screen does nothing.
--   start          host only, once the guest is in
--   bid / fold     the caller's own seat only
--   open / expire / next   either player, but only once the clock for that step has run out
-- Returns {room}, or {stale, room} (the room has moved on), {early, room} (the clock has
-- that many milliseconds left), {refused, room} (against the rules), or null (no seat).
create or replace function public.auction_act(p_code text, p_token text, p_key text, p_action text, p_amount integer default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.auction_rooms; x public.auction_secrets; v_seat text; s jsonb; n jsonb; v_ms int; v_left numeric;
begin
  select * into r from public.auction_rooms where code = p_code for update;
  if not found then return null; end if;
  v_seat := public._seat_of('auction', p_code, p_token);
  if v_seat is null then return null; end if;
  s := r.state;
  if (s->>'v') is distinct from '2' then return null; end if;
  if p_key is distinct from ((s->>'phase') || ':' || (s->>'lot') || ':' || (s->>'seq')) then
    return jsonb_build_object('stale', true, 'room', to_jsonb(r));
  end if;
  if p_action = 'start' and v_seat <> 'a' then return jsonb_build_object('refused', true, 'room', to_jsonb(r)); end if;
  if p_action in ('open', 'expire', 'next') then
    v_ms := case s->>'phase' when 'spin' then 1800 when 'sold' then 4200
                             when 'bid' then case when s->>'hiBy' is null then 12000 else 7000 end end;
    v_left := v_ms - extract(epoch from (clock_timestamp() - coalesce(r.clock_at, r.created_at))) * 1000;
    if v_left > 0 then return jsonb_build_object('early', ceil(v_left), 'room', to_jsonb(r)); end if;
  end if;
  select * into x from public.auction_secrets where code = p_code;
  if not found then return null; end if;
  n := public._auction_step(s, x.ord, x.costs, p_action, v_seat, p_amount);
  if n is null then return jsonb_build_object('refused', true, 'room', to_jsonb(r)); end if;
  update public.auction_rooms set state = n, version = r.version + 1,
      clock_at = case when n->>'seq' <> s->>'seq' then clock_timestamp() else clock_at end
    where code = p_code returning * into r;
  return jsonb_build_object('room', to_jsonb(r));
end $$;

grant execute on function public.auction_new(text, text, jsonb), public.auction_sit(text, text),
  public.auction_act(text, text, text, text, integer) to anon, authenticated;
revoke execute on function public.auction_new(text, text, jsonb), public.auction_sit(text, text),
  public.auction_act(text, text, text, text, integer) from public;

-- What is still decided in the browser: which seat each fighter is placed in (that is
-- the player's own choice) and the final score, which both browsers work out from the
-- two published teams. A locked line-up that is not the seven fighters that player won
-- is thrown out by the rival's game and the match is awarded to the rival.

-- ─── 5. Live updates ─────────────────────────────────────────────────────────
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

-- ─── 6. Daily clean-up ───────────────────────────────────────────────────────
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
    delete from public.auction_secrets where created_at < now() - interval '1 day';
  $job$
);

-- To check the job:      select jobname, schedule, active from cron.job;
-- To see its last runs:  select status, return_message, start_time from cron.job_run_details order by start_time desc limit 5;
