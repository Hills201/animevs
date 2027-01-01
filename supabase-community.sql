-- Additive migration. No access to the Versus tables or the player profile.
begin;
create schema if not exists animevs_counts;
revoke all on schema animevs_counts from public, anon, authenticated;
create table if not exists animevs_counts.daily (
  day date not null, mode text not null check (mode in ('spin','draft','daily','blind','auction')),
  sessions bigint default 0 not null, finishes bigint default 0 not null,
  seconds bigint default 0 not null, returning_sessions bigint default 0 not null,
  primary key (day,mode)
);
alter table animevs_counts.daily enable row level security;
revoke all on animevs_counts.daily from public, anon, authenticated;

create or replace function animevs_counts.avs_submit_play_v1(p_mode text,p_finish boolean,p_seconds integer,p_repeat boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare today date := (now() at time zone 'UTC')::date;
begin
  if p_mode is null or p_mode not in ('spin','draft','daily','blind','auction')
    or p_seconds is null or p_seconds not between 0 and 3600
    or p_finish is null or p_repeat is null then
    raise exception 'Invalid play summary';
  end if;
  insert into animevs_counts.daily as d (day,mode,sessions,finishes,seconds,returning_sessions)
  values (today,p_mode,1,p_finish::int,p_seconds,p_repeat::int)
  on conflict (day,mode) do update set sessions=d.sessions+1,finishes=d.finishes+excluded.finishes,
    seconds=d.seconds+excluded.seconds,returning_sessions=d.returning_sessions+excluded.returning_sessions;
  delete from animevs_counts.daily where day < today-30;
end;
$$;

-- Only publish completed UTC days, and suppress small groups.
create or replace function animevs_counts.avs_community_v1()
returns table(mode text,sessions bigint,finishes bigint,avg_seconds int,returning_pct int)
language sql stable security definer set search_path = '' as $$
  select d.mode,sum(d.sessions)::bigint,sum(d.finishes)::bigint,
    round(sum(d.seconds)/sum(d.sessions))::int,
    round(100*sum(d.returning_sessions)/sum(d.sessions))::int
  from animevs_counts.daily d
  where d.day between (now() at time zone 'UTC')::date-30 and (now() at time zone 'UTC')::date-1
  group by d.mode having sum(d.sessions)>=10 order by sum(d.sessions) desc,d.mode;
$$;

-- Keep privileged code outside the Data API. Both entry points are intentionally
-- anonymous and never rely on a caller-supplied identity or expose individual rows.
revoke all on function animevs_counts.avs_submit_play_v1(text,boolean,integer,boolean) from public;
revoke all on function animevs_counts.avs_community_v1() from public;
grant usage on schema animevs_counts to anon,authenticated;
grant execute on function animevs_counts.avs_submit_play_v1(text,boolean,integer,boolean) to anon,authenticated;
grant execute on function animevs_counts.avs_community_v1() to anon,authenticated;

create or replace function public.avs_submit_play_v1(p_mode text,p_finish boolean,p_seconds integer,p_repeat boolean)
returns void language sql security invoker set search_path = '' as $$
  select animevs_counts.avs_submit_play_v1(p_mode,p_finish,p_seconds,p_repeat);
$$;
create or replace function public.avs_community_v1()
returns table(mode text,sessions bigint,finishes bigint,avg_seconds int,returning_pct int)
language sql stable security invoker set search_path = '' as $$
  select * from animevs_counts.avs_community_v1();
$$;
revoke all on function public.avs_submit_play_v1(text,boolean,integer,boolean) from public;
revoke all on function public.avs_community_v1() from public;
grant execute on function public.avs_submit_play_v1(text,boolean,integer,boolean) to anon,authenticated;
grant execute on function public.avs_community_v1() to anon,authenticated;
commit;
