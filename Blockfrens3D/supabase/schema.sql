-- Blockfrens3D: Datenbank in Supabase – im SELBEN Projekt wie Wrdfrens und Blockfrens.
-- Nutzt die vorhandene Tabelle public.players (gleicher Spieler-Code für alle Spiele).
-- Einmal im Supabase-Dashboard unter "SQL Editor" einfügen und "Run" klicken.
--
-- Sicherheitskonzept wie bei Wrdfrens: Tabellen für den Browser gesperrt, Zugriff nur über
-- die Funktionen unten. Eintragen nur mit der geheimen Spieler-ID.
-- Hinweis: Das Spiel läuft im Browser, der Server prüft Ergebnisse nur auf Plausibilität.

-- ---------- Tabellen ----------
create table if not exists public.fren3d_scores (
  id          bigint generated always as identity primary key,
  player_id   uuid not null references public.players (id) on delete cascade,
  score       int not null check (score between 0 and 50000000),
  layers      int not null check (layers between 0 and 100000),
  level       int not null check (level between 1 and 20001),
  duration_ms int not null check (duration_ms >= 0),
  created_at  timestamptz not null default now()
);
create index if not exists fren3d_scores_player on public.fren3d_scores (player_id, score desc);
create index if not exists fren3d_scores_score on public.fren3d_scores (score desc);

alter table public.fren3d_scores enable row level security;
revoke all on public.fren3d_scores from anon, authenticated;

-- ---------- Funktionen ----------

-- Name zu einem Spieler-Code (Anmeldung auf einem anderen Gerät).
create or replace function public.fren3d_player(p_player uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select name from public.players where id = p_player;
$$;

-- Solo-Ergebnis eintragen (höchstens eines alle 10 Sekunden je Spieler).
create or replace function public.fren3d_submit_score(p_player uuid, p_score int, p_layers int,
                                                      p_level int, p_duration_ms int)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.players where id = p_player) then
    raise exception 'unknown_player' using errcode = 'P0001';
  end if;
  -- Plausibilität: Level passt zu Ebenen (5 je Level), Punkte zu Ebenen × Level, Zeit zu Ebenen.
  -- Je Ebene höchstens 625 (4 auf einmal) + 400 Kombo + 2000 leerer Schacht, alles × Level;
  -- dazu Fallpunkte (großzügig).
  if p_score < 0 or p_layers < 0 or p_duration_ms < 0
     or p_level <> 1 + p_layers / 5
     or p_score > p_layers::bigint * 3100 * p_level + p_layers::bigint * 400 + 10000
     or p_duration_ms < p_layers * 500 then
    raise exception 'implausible' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.fren3d_scores
             where player_id = p_player and created_at > now() - interval '10 seconds') then
    raise exception 'too_fast' using errcode = 'P0001';
  end if;
  insert into public.fren3d_scores (player_id, score, layers, level, duration_ms)
  values (p_player, p_score, p_layers, p_level, p_duration_ms);
end;
$$;

-- Bestenliste: bestes Ergebnis je Spieler.
create or replace function public.fren3d_leaderboard(p_limit int default 20)
returns table (name text, score int, layers int, level int, games bigint)
language sql stable security definer set search_path = ''
as $$
  with best as (
    select distinct on (player_id) player_id, score, layers, level
    from public.fren3d_scores
    order by player_id, score desc, created_at
  ),
  cnt as (select player_id, count(*) as games from public.fren3d_scores group by player_id)
  select p.name, b.score, b.layers, b.level, c.games
  from best b
  join public.players p on p.id = b.player_id
  join cnt c on c.player_id = b.player_id
  order by b.score desc, b.layers desc, p.name
  limit least(greatest(p_limit, 1), 100);
$$;

-- Eigene Bestwerte (Kopfzeile).
create or replace function public.fren3d_my_best(p_player uuid)
returns table (name text, best int, games bigint)
language sql stable security definer set search_path = ''
as $$
  select p.name,
         coalesce((select max(score) from public.fren3d_scores where player_id = p.id), 0),
         (select count(*) from public.fren3d_scores where player_id = p.id)
  from public.players p
  where p.id = p_player;
$$;

grant execute on function public.fren3d_player(uuid)                          to anon;
grant execute on function public.fren3d_submit_score(uuid, int, int, int, int) to anon;
grant execute on function public.fren3d_leaderboard(int)                      to anon;
grant execute on function public.fren3d_my_best(uuid)                         to anon;
