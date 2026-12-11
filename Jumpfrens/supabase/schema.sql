-- Jumpfrens: Datenbank in Supabase – im SELBEN Projekt wie die anderen Gamefrens-Spiele.
-- Nutzt die vorhandene Tabelle public.players und die Funktion register_player aus Wrdfrens
-- (gleicher Spieler-Code für alle Spiele).
-- Einmal im Supabase-Dashboard unter "SQL Editor" einfügen und "Run" klicken.
--
-- Sicherheitskonzept wie bei den anderen Spielen: Tabelle für den Browser gesperrt, Zugriff nur
-- über die Funktionen unten. Eintragen nur mit der geheimen Spieler-ID.
-- Hinweis: Das Spiel läuft im Browser, der Server prüft Ergebnisse nur auf Plausibilität.

-- ---------- Tabelle ----------
-- day = null: Endlos-Lauf (zufällige Strecke); sonst Tageslauf (Strecke aus dem Datum, Zeitzone Berlin).
-- inputs: Tastenwechsel des Tageslaufs (Schrittnummern, 120 je Sekunde) – daraus laufen die Geister.
create table if not exists public.jump_scores (
  id          bigint generated always as identity primary key,
  player_id   uuid not null references public.players (id) on delete cascade,
  score       int not null check (score between 0 and 10000000),
  distance    int not null check (distance between 0 and 1000000),
  coins       int not null check (coins between 0 and 100000),
  duration_ms int not null check (duration_ms >= 0),
  day         date,
  inputs      jsonb,
  created_at  timestamptz not null default now()
);
create index if not exists jump_scores_player on public.jump_scores (player_id, score desc);
create index if not exists jump_scores_endless on public.jump_scores (score desc) where day is null;
create index if not exists jump_scores_day on public.jump_scores (day, score desc) where day is not null;

alter table public.jump_scores enable row level security;
revoke all on public.jump_scores from anon, authenticated;

-- ---------- Funktionen ----------

-- Name zu einem Spieler-Code (Anmeldung auf einem anderen Gerät).
create or replace function public.jump_player(p_player uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select name from public.players where id = p_player;
$$;

-- Ergebnis eintragen (höchstens eines alle 3 Sekunden je Spieler).
-- Regeln im Spiel: Punkte = Meter + 10 × Münzen; höchstens 30 m/s; Tageslauf nur für gestern bis morgen.
create or replace function public.jump_submit_score(p_player uuid, p_score int, p_distance int, p_coins int,
                                                    p_duration_ms int, p_day date default null,
                                                    p_inputs jsonb default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  today date := (now() at time zone 'Europe/Berlin')::date;
begin
  if not exists (select 1 from public.players where id = p_player) then
    raise exception 'unknown_player' using errcode = 'P0001';
  end if;
  if p_distance < 0 or p_coins < 0 or p_duration_ms < 0
     or p_score <> p_distance + p_coins * 10
     or p_distance > p_duration_ms * 0.031 + 5
     or p_coins > p_distance / 2 + 10 then
    raise exception 'implausible' using errcode = 'P0001';
  end if;
  if p_day is not null and (p_day < today - 1 or p_day > today + 1) then
    raise exception 'bad_day' using errcode = 'P0001';
  end if;
  if p_inputs is not null and (p_day is null or jsonb_typeof(p_inputs) <> 'array'
                               or jsonb_array_length(p_inputs) > 6000) then
    raise exception 'implausible' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.jump_scores
             where player_id = p_player and created_at > now() - interval '3 seconds') then
    raise exception 'too_fast' using errcode = 'P0001';
  end if;
  insert into public.jump_scores (player_id, score, distance, coins, duration_ms, day, inputs)
  values (p_player, p_score, p_distance, p_coins, p_duration_ms, p_day, p_inputs);
end;
$$;

-- Bestenliste Endlos: bestes Ergebnis je Spieler.
create or replace function public.jump_leaderboard(p_limit int default 20)
returns table (name text, score int, distance int, coins int, games bigint)
language sql stable security definer set search_path = ''
as $$
  with best as (
    select distinct on (player_id) player_id, score, distance, coins
    from public.jump_scores
    where day is null
    order by player_id, score desc, created_at
  ),
  cnt as (select player_id, count(*) as games from public.jump_scores where day is null group by player_id)
  select p.name, b.score, b.distance, b.coins, c.games
  from best b
  join public.players p on p.id = b.player_id
  join cnt c on c.player_id = b.player_id
  order by b.score desc, b.distance desc, p.name
  limit least(greatest(p_limit, 1), 100);
$$;

-- Bestenliste eines Tageslaufs: bestes Ergebnis je Spieler an diesem Tag.
create or replace function public.jump_daily_leaderboard(p_day date, p_limit int default 20)
returns table (name text, score int, distance int, coins int, games bigint)
language sql stable security definer set search_path = ''
as $$
  with best as (
    select distinct on (player_id) player_id, score, distance, coins
    from public.jump_scores
    where day = p_day
    order by player_id, score desc, created_at
  ),
  cnt as (select player_id, count(*) as games from public.jump_scores where day = p_day group by player_id)
  select p.name, b.score, b.distance, b.coins, c.games
  from best b
  join public.players p on p.id = b.player_id
  join cnt c on c.player_id = b.player_id
  order by b.score desc, b.distance desc, p.name
  limit least(greatest(p_limit, 1), 100);
$$;

-- Geister: die besten Läufe des Tages (je Spieler einer) mit ihren Eingaben.
create or replace function public.jump_daily_ghosts(p_day date, p_limit int default 6)
returns table (name text, score int, distance int, inputs jsonb)
language sql stable security definer set search_path = ''
as $$
  with best as (
    select distinct on (player_id) player_id, score, distance, inputs
    from public.jump_scores
    where day = p_day and inputs is not null
    order by player_id, score desc, created_at
  )
  select p.name, b.score, b.distance, b.inputs
  from best b
  join public.players p on p.id = b.player_id
  order by b.score desc, p.name
  limit least(greatest(p_limit, 1), 10);
$$;

-- Eigene Bestwerte (Kopfzeile): Endlos-Bestwert, Spiele insgesamt, bester Tageslauf an p_day.
create or replace function public.jump_my_best(p_player uuid, p_day date)
returns table (name text, best int, games bigint, today int)
language sql stable security definer set search_path = ''
as $$
  select p.name,
         coalesce((select max(score) from public.jump_scores where player_id = p.id and day is null), 0),
         (select count(*) from public.jump_scores where player_id = p.id),
         coalesce((select max(score) from public.jump_scores where player_id = p.id and day = p_day), 0)
  from public.players p
  where p.id = p_player;
$$;

-- Postgres gibt neue Funktionen standardmäßig an PUBLIC frei – nur anon soll sie aufrufen.
revoke execute on function public.jump_player(uuid)                                    from public;
revoke execute on function public.jump_submit_score(uuid, int, int, int, int, date, jsonb) from public;
revoke execute on function public.jump_leaderboard(int)                                from public;
revoke execute on function public.jump_daily_leaderboard(date, int)                    from public;
revoke execute on function public.jump_daily_ghosts(date, int)                         from public;
revoke execute on function public.jump_my_best(uuid, date)                             from public;

grant execute on function public.jump_player(uuid)                                    to anon;
grant execute on function public.jump_submit_score(uuid, int, int, int, int, date, jsonb) to anon;
grant execute on function public.jump_leaderboard(int)                                to anon;
grant execute on function public.jump_daily_leaderboard(date, int)                    to anon;
grant execute on function public.jump_daily_ghosts(date, int)                         to anon;
grant execute on function public.jump_my_best(uuid, date)                             to anon;
