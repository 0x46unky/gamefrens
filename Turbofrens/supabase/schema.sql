-- Turbofrens: Online-Bestenliste in Supabase – im SELBEN Projekt wie die anderen Gamefrens-Spiele.
-- Nutzt die vorhandene Tabelle public.players und die Funktion register_player aus Wrdfrens
-- (gleicher Spieler für alle Spiele). Kann gefahrlos mehrfach ausgeführt werden.
-- Einmal im Supabase-Dashboard unter "SQL Editor" einfügen und "Run" klicken.
--
-- Sicherheitskonzept wie bei den anderen Spielen: Tabelle für den Browser gesperrt, Zugriff nur
-- über die Funktionen unten. Eintragen nur mit der geheimen Spieler-ID.
-- Hinweis: Das Spiel läuft im Browser, der Server prüft Zeiten nur auf Plausibilität.

-- ---------- Tabelle ----------
-- mode 'tt'  = Zeitfahren, Gesamtzeit über 3 Runden
-- mode 'lap' = schnellste Runde (aus Solo-Rennen und Zeitfahren)
create table if not exists public.turbo_times (
  id         bigint generated always as identity primary key,
  player_id  uuid not null references public.players (id) on delete cascade,
  track      text not null check (track in ('neon', 'duenen', 'frost', 'orbit', 'stahl', 'dschungel', 'rotstaub', 'sternen')),
  mode       text not null check (mode in ('tt', 'lap')),
  time_ms    int  not null check (time_ms between 1000 and 1800000),
  craft      smallint not null check (craft between 0 and 5),
  created_at timestamptz not null default now()
);
create index if not exists turbo_times_board  on public.turbo_times (track, mode, time_ms);
create index if not exists turbo_times_player on public.turbo_times (player_id, created_at);

alter table public.turbo_times enable row level security;
revoke all on public.turbo_times from anon, authenticated;

-- ---------- Funktionen ----------

-- Name zu einem Spieler-Code (Anmeldung auf einem anderen Gerät).
create or replace function public.turbo_player(p_player uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select name from public.players where id = p_player;
$$;

-- Zeit eintragen (höchstens eine je Spieler und Sekunde).
-- Untergrenze je Runde: Streckenlänge / 1000 Einheiten pro Sekunde (schneller als Boost am Stück);
-- Zeitfahren hat 3 Runden.
create or replace function public.turbo_submit(p_player uuid, p_track text, p_mode text, p_time_ms int, p_craft int)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  min_lap int := case p_track
    when 'neon' then 12725 when 'duenen' then 13858 when 'frost' then 11611 when 'orbit' then 11026
    when 'stahl' then 13917 when 'dschungel' then 13295 when 'rotstaub' then 14361 when 'sternen' then 12527
  end;
begin
  if not exists (select 1 from public.players where id = p_player) then
    raise exception 'unknown_player' using errcode = 'P0001';
  end if;
  if min_lap is null or p_mode not in ('tt', 'lap') or p_craft not between 0 and 5
     or p_time_ms < min_lap * (case when p_mode = 'tt' then 3 else 1 end)
     or p_time_ms > (case when p_mode = 'tt' then 1800000 else 600000 end) then
    raise exception 'implausible' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.turbo_times
             where player_id = p_player and created_at > now() - interval '1 second') then
    raise exception 'too_fast' using errcode = 'P0001';
  end if;
  insert into public.turbo_times (player_id, track, mode, time_ms, craft)
  values (p_player, p_track, p_mode, p_time_ms, p_craft);
end;
$$;

-- Bestenliste einer Strecke und eines Modus: beste Zeit je Spieler.
create or replace function public.turbo_leaderboard(p_track text, p_mode text, p_limit int default 20)
returns table (rank bigint, name text, time_ms int, craft smallint, at timestamptz)
language sql stable security definer set search_path = ''
as $$
  with best as (
    select distinct on (player_id) player_id, time_ms, craft, created_at
    from public.turbo_times
    where track = p_track and mode = p_mode
    order by player_id, time_ms, created_at
  )
  select rank() over (order by b.time_ms), p.name, b.time_ms, b.craft, b.created_at
  from best b
  join public.players p on p.id = b.player_id
  order by b.time_ms, b.created_at
  limit least(greatest(p_limit, 1), 100);
$$;

-- Eigene Platzierung: beste Zeit, Rang und Anzahl der Fahrer.
create or replace function public.turbo_my_rank(p_player uuid, p_track text, p_mode text)
returns table (time_ms int, rank bigint, total bigint)
language sql stable security definer set search_path = ''
as $$
  with best as (
    select player_id, min(time_ms) as time_ms
    from public.turbo_times
    where track = p_track and mode = p_mode
    group by player_id
  ),
  mine as (select time_ms from best where player_id = p_player)
  select m.time_ms,
         (select count(*) from best b where b.time_ms < m.time_ms) + 1,
         (select count(*) from best)
  from mine m;
$$;

-- Postgres gibt neue Funktionen standardmäßig an PUBLIC frei – nur anon soll sie aufrufen.
revoke execute on function public.turbo_player(uuid)                       from public;
revoke execute on function public.turbo_submit(uuid, text, text, int, int) from public;
revoke execute on function public.turbo_leaderboard(text, text, int)       from public;
revoke execute on function public.turbo_my_rank(uuid, text, text)          from public;

grant execute on function public.turbo_player(uuid)                       to anon;
grant execute on function public.turbo_submit(uuid, text, text, int, int) to anon;
grant execute on function public.turbo_leaderboard(text, text, int)       to anon;
grant execute on function public.turbo_my_rank(uuid, text, text)          to anon;
