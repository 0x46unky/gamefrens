-- Gamefrens-Hauptmenü: globale Bestenliste über alle Spiele (im gemeinsamen Supabase-Projekt).
-- Voraussetzung: die Tabellen der Spiele (<Spiel>/supabase/schema.sql). Kann gefahrlos mehrfach ausgeführt werden.
--
-- Die Punkte der Spiele sind nicht vergleichbar (ein Lied in Drumfrens 80.000, eine Runde Snekfrens 2.000).
-- Deshalb wird alles in Gamefrens-Punkte umgerechnet, Richtwert: rund 25 Punkte je Minute guten Spiels.
-- Die Umrechnung ist fest: was andere spielen, ändert die eigenen Punkte nicht.
--
-- 1. Rundenspiele – jede Runde zählt (die Spiele melden jede Runde):
--    Solo          100 × Wurzel(Punkte / Richtwert), höchstens 250. Wurzel, weil die Punkte je Minute mit dem Level steigen.
--                  Der Richtwert ist die Punktzahl für 100 Gamefrens-Punkte. Jumpfrens (Meter + Münzen) und Curvefrens
--                  (Dauer) wachsen gleichmäßig mit der Zeit und werden deshalb einfach geteilt.
--    Wrdfrens      Sieg nach Versuchen: 100, 60, 45, 35, 25, 15. Niederlage 0.
--    Mehrspieler   Sieg 50, je weiterem Gegner 10 mehr (8 Spieler: 110). Andere Plätze 0.
--    Je Spiel und Tag zählen die ersten 10 Runden voll, alle weiteren zu einem Fünftel. Runden ohne Punkte zählen nicht mit.
-- 2. Strecken, Lieder und Arenen – nur das beste Ergebnis zählt, einmal je Strecke usw., egal wie viele Geräte
--    (die Spiele melden ohnehin nur Verbesserungen, und zwar je Gerät):
--    Ballerfrens   Rennen 50 + bis zu 50 fürs Tempo; eigene Strecken anderer Spieler 25, die selbst gebauten 0.
--                  Arena je Karte und Stärke: 5 je Punkt × 1 / 1,5 / 2, höchstens 150.
--    Turbofrens    Zeitfahren 50 + bis zu 50, beste Runde 20 + bis zu 20 fürs Tempo.
--    Downhillfrens 100 im Ziel, je Sturz 10 weniger, mindestens 50.
--    Drumfrens     Trefferquote in % × 1 / 1,5 / 2 (leicht / mittel / schwer).
-- Nicht dabei: Benchfrens (Messwert des Geräts).

-- Mehrspieler-Ergebnisse der Spiele ohne eigene Tabelle (gemeldet über shared/matches.js).
-- place: 1 = gewonnen. Boardfrens meldet sonst immer 2 (nicht gewonnen) und Unentschieden gar nicht.
create table if not exists public.frens_matches (
  player_id  uuid not null references public.players (id) on delete cascade,
  game       text not null check (game in ('board', 'baller', 'turbo')),
  match_id   uuid not null,
  place      smallint not null check (place between 1 and 8),
  players    smallint not null check (players between 2 and 8 and place <= players),
  created_at timestamptz not null default now(),
  primary key (player_id, match_id)
);
alter table public.frens_matches enable row level security;
revoke all on public.frens_matches from anon, authenticated;

-- Eintragen: je Spieler und Partie einmal, je Spiel höchstens eines alle 10 s.
create or replace function public.frens_record_match(p_player uuid, p_game text, p_match uuid, p_place int, p_players int)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.players where id = p_player) then
    raise exception 'unknown_player' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.frens_matches
             where player_id = p_player and game = p_game and created_at > now() - interval '10 seconds') then
    raise exception 'too_fast' using errcode = 'P0001';
  end if;
  insert into public.frens_matches (player_id, game, match_id, place, players)
  values (p_player, p_game, p_match, p_place, p_players)
  on conflict do nothing;
end;
$$;

-- Einzelne Wertungen. Nur intern: player_id ist der geheime Spieler-Code!
create or replace function public.frens_points()
returns table (player_id uuid, game text, points numeric)
language sql stable security definer set search_path = ''
as $$
  with solo (player_id, game, at, points) as (
              select player_id, 'block',   created_at, 100 * sqrt(greatest(score, 0) / 20000.0) from public.fren_scores
    union all select player_id, 'block3d', created_at, 100 * sqrt(greatest(score, 0) / 20000.0) from public.fren3d_scores
    union all select player_id, 'snek',    created_at, 100 * sqrt(greatest(score, 0) / 10000.0) from public.snek_scores
    union all select player_id, 'space',   created_at, 100 * sqrt(greatest(score, 0) / 50000.0) from public.space_scores
    union all select player_id, 'bomb',    created_at, 100 * sqrt(greatest(score, 0) / 5000.0)  from public.bomb_scores
    union all select player_id, 'tank',    created_at, 100 * sqrt(greatest(score, 0) / 5000.0)  from public.tank_scores
    union all select player_id, 'billard', created_at, 100 * sqrt(greatest(score, 0) / 1000.0)  from public.billard_scores
    union all select player_id, 'jump',    created_at, greatest(score, 0) / 100.0 from public.jump_scores
    union all select player_id, 'curve',   created_at, duration_ms / 2000.0       from public.curve_scores
  ),
  matches (player_id, game, at, place, players) as (
              select player_id, 'block',   created_at, place, players from public.fren_matches
    union all select player_id, 'snek',    created_at, place, players from public.snek_matches
    union all select player_id, 'space',   created_at, place, players from public.space_matches
    union all select player_id, 'bomb',    created_at, place, players from public.bomb_matches
    union all select player_id, 'tank',    created_at, place, players from public.tank_matches
    union all select player_id, 'billard', created_at, place, players from public.billard_matches
    union all select player_id, 'curve',   created_at, place, players from public.curve_matches
    union all select player_id, game,      created_at, place, players from public.frens_matches
  ),
  rounds (player_id, game, at, points) as (
              select player_id, game, at, least(round(points::numeric), 250) from solo
    union all select player_id, game, at, 50 + 10 * (players - 2) from matches where place = 1
    union all select player_id, 'wrd', created_at,
                     case guesses when 1 then 100 when 2 then 60 when 3 then 45 when 4 then 35 when 5 then 25 else 15 end
              from public.games where won
  ),
  ranked as (
    select player_id, game, points,
           row_number() over (partition by player_id, game, (at at time zone 'Europe/Berlin')::date order by at) as nr
    from rounds
    where points > 0
  ),
  -- schnellste je Strecke plausible Runde (wie in turbo_submit)
  turbo (track, min_lap) as (
    values ('neon', 12725), ('duenen', 13858), ('frost', 11611), ('orbit', 11026),
           ('stahl', 13917), ('dschungel', 13295), ('rotstaub', 14361), ('sternen', 12527)
  ),
  courses (player_id, game, course, points) as (
    select s.player_id, 'baller', s.map, 50 + 50 * least(1, public.baller_min_ms(s.map, 1)::numeric / s.value)
    from public.baller_scores s
    where s.kind = 'race' and s.map !~ '^u[a-z0-9]{4,12}$'
    union all
    select s.player_id, 'baller', s.map, 25
    from public.baller_scores s
    join public.baller_tracks t on t.id = s.map and t.player_id <> s.player_id
    where s.kind = 'race'
    union all
    select player_id, 'baller', map || '-' || skill,
           least(150, value * 5 * case skill when 'hard' then 2 when 'normal' then 1.5 else 1 end)
    from public.baller_scores
    where kind = 'battle'
    union all
    select s.player_id, 'turbo', s.track || '-' || s.mode,
           case s.mode when 'tt' then 50 + 50 * least(1, t.min_lap * 3.0 / s.time_ms)
                       else 20 + 20 * least(1, t.min_lap::numeric / s.time_ms) end
    from public.turbo_times s
    join turbo t on t.track = s.track
    union all
    select player_id, 'downhill', track, greatest(50, 100 - 10 * crashes) from public.downhill_times
    union all
    select player_id, 'drum', song || '-' || diff,
           acc / 10.0 * case diff when 'hard' then 2 when 'medium' then 1.5 else 1 end
    from public.drum_scores
  )
  select player_id, game, case when nr <= 10 then points else points / 5.0 end from ranked
  union all
  select player_id, game, round(max(points)) from courses group by player_id, game, course having max(points) > 0;
$$;

create or replace function public.frens_leaderboard(p_limit int default 100)
returns table (name text, points bigint, games bigint)
language sql stable security definer set search_path = ''
as $$
  select p.name, round(sum(s.points))::bigint, count(*)
  from public.frens_points() s
  join public.players p on p.id = s.player_id
  group by p.id, p.name
  order by 2 desc, p.name
  limit least(greatest(p_limit, 1), 100);
$$;

revoke execute on function public.frens_points()         from public, anon, authenticated;
revoke execute on function public.frens_leaderboard(int) from public;
grant  execute on function public.frens_leaderboard(int) to anon;
revoke execute on function public.frens_record_match(uuid, text, uuid, int, int) from public;
grant  execute on function public.frens_record_match(uuid, text, uuid, int, int) to anon;
