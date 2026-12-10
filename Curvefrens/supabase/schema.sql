-- Curvefrens: Datenbank in Supabase – im SELBEN Projekt wie Wrdfrens, Blockfrens und Snekfrens.
-- Nutzt die vorhandene Tabelle public.players und die Funktion register_player aus Wrdfrens
-- (gleicher Spieler-Code für alle Spiele).
-- Einmal im Supabase-Dashboard unter "SQL Editor" einfügen und "Run" klicken.
--
-- Sicherheitskonzept wie bei den anderen Spielen: Tabellen für den Browser gesperrt, Zugriff nur
-- über die Funktionen unten. Eintragen nur mit der geheimen Spieler-ID.
-- Hinweis: Das Spiel läuft im Browser, der Server prüft Ergebnisse nur auf Plausibilität.

-- ---------- Tabellen ----------
create table if not exists public.curve_scores (
  id          bigint generated always as identity primary key,
  player_id   uuid not null references public.players (id) on delete cascade,
  duration_ms int not null check (duration_ms between 0 and 10800000),   -- Überlebenszeit, höchstens 3 h
  created_at  timestamptz not null default now()
);
create index if not exists curve_scores_player on public.curve_scores (player_id, duration_ms desc);
create index if not exists curve_scores_best on public.curve_scores (duration_ms desc);

create table if not exists public.curve_matches (
  player_id  uuid not null references public.players (id) on delete cascade,
  match_id   uuid not null,
  place      smallint not null check (place between 1 and 8),
  players    smallint not null check (players between 2 and 8 and place <= players),
  created_at timestamptz not null default now(),
  primary key (player_id, match_id)
);

alter table public.curve_scores  enable row level security;
alter table public.curve_matches enable row level security;
revoke all on public.curve_scores, public.curve_matches from anon, authenticated;

-- ---------- Funktionen ----------

-- Name zu einem Spieler-Code (Anmeldung auf einem anderen Gerät).
create or replace function public.curve_player(p_player uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select name from public.players where id = p_player;
$$;

-- Solo-Ergebnis eintragen (höchstens eines alle 10 Sekunden je Spieler).
-- Geprüft wird nur der Wertebereich (0 bis 3 Stunden).
create or replace function public.curve_submit_score(p_player uuid, p_duration_ms int)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.players where id = p_player) then
    raise exception 'unknown_player' using errcode = 'P0001';
  end if;
  if p_duration_ms is null or p_duration_ms < 0 or p_duration_ms > 10800000 then
    raise exception 'implausible' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.curve_scores
             where player_id = p_player and created_at > now() - interval '10 seconds') then
    raise exception 'too_fast' using errcode = 'P0001';
  end if;
  insert into public.curve_scores (player_id, duration_ms) values (p_player, p_duration_ms);
end;
$$;

-- Bestenliste Solo: längste Überlebenszeit je Spieler.
create or replace function public.curve_leaderboard(p_limit int default 20)
returns table (name text, best_ms int, games bigint)
language sql stable security definer set search_path = ''
as $$
  select p.name, max(s.duration_ms), count(*)
  from public.curve_scores s
  join public.players p on p.id = s.player_id
  group by p.id, p.name
  order by 2 desc, p.name
  limit least(greatest(p_limit, 1), 100);
$$;

-- Eigene Bestwerte (Kopfzeile).
create or replace function public.curve_my_best(p_player uuid)
returns table (name text, best_ms int, games bigint, vs_wins bigint, vs_played bigint)
language sql stable security definer set search_path = ''
as $$
  select p.name,
         coalesce((select max(duration_ms) from public.curve_scores where player_id = p.id), 0),
         (select count(*) from public.curve_scores where player_id = p.id),
         (select count(*) from public.curve_matches where player_id = p.id and place = 1),
         (select count(*) from public.curve_matches where player_id = p.id)
  from public.players p
  where p.id = p_player;
$$;

-- Mehrspieler-Ergebnis eintragen (je Spieler und Runde genau einmal, höchstens eines je 10 s).
create or replace function public.curve_record_match(p_player uuid, p_match uuid, p_place int, p_players int)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.players where id = p_player) then
    raise exception 'unknown_player' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.curve_matches
             where player_id = p_player and created_at > now() - interval '10 seconds') then
    raise exception 'too_fast' using errcode = 'P0001';
  end if;
  insert into public.curve_matches (player_id, match_id, place, players)
  values (p_player, p_match, p_place, p_players)
  on conflict do nothing;
end;
$$;

-- Bestenliste Mehrspieler: Siege, dann Siegquote.
create or replace function public.curve_vs_leaderboard(p_limit int default 20)
returns table (name text, wins bigint, played bigint, win_pct int, avg_place numeric)
language sql stable security definer set search_path = ''
as $$
  select p.name,
         count(*) filter (where m.place = 1),
         count(*),
         round(100.0 * count(*) filter (where m.place = 1) / count(*))::int,
         round(avg(m.place), 1)
  from public.curve_matches m
  join public.players p on p.id = m.player_id
  group by p.id, p.name
  order by 2 desc, 4 desc, 5 asc, p.name
  limit least(greatest(p_limit, 1), 100);
$$;

-- Postgres gibt neue Funktionen standardmäßig an PUBLIC frei – nur anon soll sie aufrufen.
revoke execute on function public.curve_player(uuid)                       from public;
revoke execute on function public.curve_submit_score(uuid, int)            from public;
revoke execute on function public.curve_leaderboard(int)                   from public;
revoke execute on function public.curve_my_best(uuid)                      from public;
revoke execute on function public.curve_record_match(uuid, uuid, int, int) from public;
revoke execute on function public.curve_vs_leaderboard(int)                from public;

grant execute on function public.curve_player(uuid)                       to anon;
grant execute on function public.curve_submit_score(uuid, int)            to anon;
grant execute on function public.curve_leaderboard(int)                   to anon;
grant execute on function public.curve_my_best(uuid)                      to anon;
grant execute on function public.curve_record_match(uuid, uuid, int, int) to anon;
grant execute on function public.curve_vs_leaderboard(int)                to anon;
