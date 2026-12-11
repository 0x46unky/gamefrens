-- Bombfrens: Datenbank in Supabase – im SELBEN Projekt wie die anderen Gamefrens-Spiele.
-- Nutzt die vorhandene Tabelle public.players und die Funktion register_player aus Wrdfrens
-- (gleicher Spieler-Code für alle Spiele).
-- Einmal im Supabase-Dashboard unter "SQL Editor" einfügen und "Run" klicken.
--
-- Sicherheitskonzept wie bei den anderen Spielen: Tabellen für den Browser gesperrt, Zugriff nur
-- über die Funktionen unten. Eintragen nur mit der geheimen Spieler-ID.
-- Hinweis: Das Spiel läuft im Browser, der Server prüft Ergebnisse nur auf Plausibilität.

-- ---------- Tabellen ----------
create table if not exists public.bomb_scores (
  id          bigint generated always as identity primary key,
  player_id   uuid not null references public.players (id) on delete cascade,
  score       int not null check (score between 0 and 50000000),
  level       int not null check (level between 1 and 10000),
  duration_ms int not null check (duration_ms between 0 and 21600000),   -- höchstens 6 h
  created_at  timestamptz not null default now()
);
create index if not exists bomb_scores_player on public.bomb_scores (player_id, score desc);
create index if not exists bomb_scores_score on public.bomb_scores (score desc);

create table if not exists public.bomb_matches (
  player_id  uuid not null references public.players (id) on delete cascade,
  match_id   uuid not null,
  place      smallint not null check (place between 1 and 8),
  players    smallint not null check (players between 2 and 8 and place <= players),
  created_at timestamptz not null default now(),
  primary key (player_id, match_id)
);

alter table public.bomb_scores  enable row level security;
alter table public.bomb_matches enable row level security;
revoke all on public.bomb_scores, public.bomb_matches from anon, authenticated;

-- ---------- Funktionen ----------

-- Name zu einem Spieler-Code (Anmeldung auf einem anderen Gerät).
create or replace function public.bomb_player(p_player uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select name from public.players where id = p_player;
$$;

-- Solo-Ergebnis eintragen (höchstens eines alle 10 Sekunden je Spieler).
-- Regeln im Spiel: Kiste 10, Gegner 200, Levelbonus 300 + 100 × n + höchstens 450 für die Zeit; alles
-- Vielfache von 10. Je Versuch höchstens ~1900 für Kisten und 1400 für Gegner; mit 3 Leben gibt es höchstens
-- L + 2 Versuche bis Level L, also höchstens (L + 2) × (3400 + 100 × L). Ein Level dauert mindestens 4 s.
create or replace function public.bomb_submit_score(p_player uuid, p_score int, p_level int, p_duration_ms int)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.players where id = p_player) then
    raise exception 'unknown_player' using errcode = 'P0001';
  end if;
  if p_score is null or p_level is null or p_duration_ms is null
     or p_score < 0 or p_score % 10 <> 0 or p_level < 1 or p_duration_ms < 0 or p_duration_ms > 21600000
     or p_score > (p_level + 2)::bigint * (3400 + 100 * p_level)
     or p_level > 1 + p_duration_ms / 4000 then
    raise exception 'implausible' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.bomb_scores
             where player_id = p_player and created_at > now() - interval '10 seconds') then
    raise exception 'too_fast' using errcode = 'P0001';
  end if;
  insert into public.bomb_scores (player_id, score, level, duration_ms)
  values (p_player, p_score, p_level, p_duration_ms);
end;
$$;

-- Bestenliste Solo: bestes Ergebnis je Spieler.
create or replace function public.bomb_leaderboard(p_limit int default 20)
returns table (name text, score int, level int, games bigint)
language sql stable security definer set search_path = ''
as $$
  with best as (
    select distinct on (player_id) player_id, score, level
    from public.bomb_scores
    order by player_id, score desc, created_at
  ),
  cnt as (select player_id, count(*) as games from public.bomb_scores group by player_id)
  select p.name, b.score, b.level, c.games
  from best b
  join public.players p on p.id = b.player_id
  join cnt c on c.player_id = b.player_id
  order by b.score desc, b.level desc, p.name
  limit least(greatest(p_limit, 1), 100);
$$;

-- Eigene Bestwerte (Kopfzeile).
create or replace function public.bomb_my_best(p_player uuid)
returns table (name text, best int, games bigint, vs_wins bigint, vs_played bigint)
language sql stable security definer set search_path = ''
as $$
  select p.name,
         coalesce((select max(score) from public.bomb_scores where player_id = p.id), 0),
         (select count(*) from public.bomb_scores where player_id = p.id),
         (select count(*) from public.bomb_matches where player_id = p.id and place = 1),
         (select count(*) from public.bomb_matches where player_id = p.id)
  from public.players p
  where p.id = p_player;
$$;

-- Mehrspieler-Ergebnis eintragen (je Spieler und Runde genau einmal, höchstens eines je 10 s).
create or replace function public.bomb_record_match(p_player uuid, p_match uuid, p_place int, p_players int)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.players where id = p_player) then
    raise exception 'unknown_player' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.bomb_matches
             where player_id = p_player and created_at > now() - interval '10 seconds') then
    raise exception 'too_fast' using errcode = 'P0001';
  end if;
  insert into public.bomb_matches (player_id, match_id, place, players)
  values (p_player, p_match, p_place, p_players)
  on conflict do nothing;
end;
$$;

-- Bestenliste Mehrspieler: Siege, dann Siegquote.
create or replace function public.bomb_vs_leaderboard(p_limit int default 20)
returns table (name text, wins bigint, played bigint, win_pct int, avg_place numeric)
language sql stable security definer set search_path = ''
as $$
  select p.name,
         count(*) filter (where m.place = 1),
         count(*),
         round(100.0 * count(*) filter (where m.place = 1) / count(*))::int,
         round(avg(m.place), 1)
  from public.bomb_matches m
  join public.players p on p.id = m.player_id
  group by p.id, p.name
  order by 2 desc, 4 desc, 5 asc, p.name
  limit least(greatest(p_limit, 1), 100);
$$;

-- Postgres gibt neue Funktionen standardmäßig an PUBLIC frei – nur anon soll sie aufrufen.
revoke execute on function public.bomb_player(uuid)                       from public;
revoke execute on function public.bomb_submit_score(uuid, int, int, int)  from public;
revoke execute on function public.bomb_leaderboard(int)                   from public;
revoke execute on function public.bomb_my_best(uuid)                      from public;
revoke execute on function public.bomb_record_match(uuid, uuid, int, int) from public;
revoke execute on function public.bomb_vs_leaderboard(int)                from public;

grant execute on function public.bomb_player(uuid)                       to anon;
grant execute on function public.bomb_submit_score(uuid, int, int, int)  to anon;
grant execute on function public.bomb_leaderboard(int)                   to anon;
grant execute on function public.bomb_my_best(uuid)                      to anon;
grant execute on function public.bomb_record_match(uuid, uuid, int, int) to anon;
grant execute on function public.bomb_vs_leaderboard(int)                to anon;
