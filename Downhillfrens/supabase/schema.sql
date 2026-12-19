-- Schmidtis Downhillfrens: Bestenliste in Supabase – im SELBEN Projekt wie die anderen Gamefrens-Spiele.
-- Nutzt die vorhandene Tabelle public.players und die Funktion register_player aus Wrdfrens
-- (gleicher Spieler-Code für alle Spiele).
--
-- Sicherheitskonzept wie bei den anderen Spielen: Tabelle für den Browser gesperrt, Zugriff nur über die
-- Funktionen unten. Eintragen nur mit der geheimen Spieler-ID. Das Spiel läuft im Browser, der Server prüft
-- Zeiten nur auf Plausibilität.

-- ---------- Tabelle ----------
create table if not exists public.downhill_times (
  id         bigint generated always as identity primary key,
  player_id  uuid not null references public.players (id) on delete cascade,
  track      text not null check (track ~ '^[a-z]{2,20}$'),
  rev        int not null check (rev between 1 and 1000),          -- Fassung der Strecke (Änderung = neue Liste)
  time_ms    int not null check (time_ms between 10000 and 3600000),
  crashes    int not null check (crashes between 0 and 1000),
  device     text not null check (device in ('mobile', 'pc')),
  created_at timestamptz not null default now()
);
create index if not exists downhill_times_track on public.downhill_times (track, rev, time_ms);
create index if not exists downhill_times_player on public.downhill_times (player_id, track, rev, time_ms);

alter table public.downhill_times enable row level security;
revoke all on public.downhill_times from anon, authenticated;

-- ---------- Funktionen ----------

-- Name zu einem Spieler-Code (Anmeldung auf einem anderen Gerät).
create or replace function public.downhill_player(p_player uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select name from public.players where id = p_player;
$$;

-- Zeit eintragen (höchstens eine je 2 Sekunden und Spieler).
-- Plausibel: jede Strecke ist über 400 m lang, schneller als ~30 m/s fährt niemand → mindestens 15 s;
-- jeder Sturz kostet über 2 s.
create or replace function public.downhill_submit(p_player uuid, p_track text, p_rev int, p_time_ms int, p_crashes int, p_device text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.players where id = p_player) then
    raise exception 'unknown_player' using errcode = 'P0001';
  end if;
  if p_track is null or p_track !~ '^[a-z]{2,20}$' or p_rev is null or p_rev < 1 or p_rev > 1000
     or p_time_ms is null or p_crashes is null or p_crashes < 0 or p_crashes > 1000
     or p_time_ms < 15000 + p_crashes * 2000 or p_time_ms > 3600000
     or p_device is null or p_device not in ('mobile', 'pc') then
    raise exception 'implausible' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.downhill_times
             where player_id = p_player and created_at > now() - interval '2 seconds') then
    raise exception 'too_fast' using errcode = 'P0001';
  end if;
  insert into public.downhill_times (player_id, track, rev, time_ms, crashes, device)
  values (p_player, p_track, p_rev, p_time_ms, p_crashes, p_device);
end;
$$;

-- Bestenliste einer Strecke: beste Zeit je Spieler (mit Gerät und Stürzen dieser Fahrt) und Zahl seiner Fahrten.
create or replace function public.downhill_leaderboard(p_track text, p_rev int, p_limit int default 20)
returns table (name text, time_ms int, crashes int, device text, runs bigint)
language sql stable security definer set search_path = ''
as $$
  with best as (
    select distinct on (player_id) player_id, time_ms, crashes, device
    from public.downhill_times
    where track = p_track and rev = p_rev
    order by player_id, time_ms, created_at
  ),
  cnt as (
    select player_id, count(*) as runs from public.downhill_times
    where track = p_track and rev = p_rev group by player_id
  )
  select p.name, b.time_ms, b.crashes, b.device, c.runs
  from best b
  join public.players p on p.id = b.player_id
  join cnt c on c.player_id = b.player_id
  order by b.time_ms, p.name
  limit least(greatest(p_limit, 1), 100);
$$;

-- Eigener Platz auf einer Strecke.
create or replace function public.downhill_my_rank(p_player uuid, p_track text, p_rev int)
returns table (time_ms int, rank bigint, total bigint)
language sql stable security definer set search_path = ''
as $$
  with best as (
    select player_id, min(time_ms) as t from public.downhill_times
    where track = p_track and rev = p_rev group by player_id
  )
  select m.t, (select count(*) from best o where o.t < m.t) + 1, (select count(*) from best)
  from best m where m.player_id = p_player;
$$;

-- Eigene Bestzeiten aller Strecken (von allen Geräten) – für die Anzeige im Spiel.
create or replace function public.downhill_my_best(p_player uuid)
returns table (track text, rev int, time_ms int, device text)
language sql stable security definer set search_path = ''
as $$
  select distinct on (track, rev) track, rev, time_ms, device
  from public.downhill_times
  where player_id = p_player
  order by track, rev, time_ms, created_at;
$$;

-- Postgres gibt neue Funktionen standardmäßig an PUBLIC frei – nur anon soll sie aufrufen.
revoke execute on function public.downhill_player(uuid)                                  from public;
revoke execute on function public.downhill_submit(uuid, text, int, int, int, text)       from public;
revoke execute on function public.downhill_leaderboard(text, int, int)                   from public;
revoke execute on function public.downhill_my_rank(uuid, text, int)                      from public;
revoke execute on function public.downhill_my_best(uuid)                                 from public;

grant execute on function public.downhill_player(uuid)                                  to anon;
grant execute on function public.downhill_submit(uuid, text, int, int, int, text)       to anon;
grant execute on function public.downhill_leaderboard(text, int, int)                   to anon;
grant execute on function public.downhill_my_rank(uuid, text, int)                      to anon;
grant execute on function public.downhill_my_best(uuid)                                 to anon;
