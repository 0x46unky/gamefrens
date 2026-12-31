-- Gamefrens-Hauptmenü: globale Bestenliste über alle Spiele (im gemeinsamen Supabase-Projekt).
-- Voraussetzung: die Tabellen der Spiele (<Spiel>/supabase/schema.sql). Kann gefahrlos mehrfach ausgeführt werden.
--
-- Addiert alle je eingetragenen Punkte eines Spielers, unabhängig vom Gerät.
-- Nicht dabei: Benchfrens (Messwert des Geräts) sowie Zeiten, Siege und Wrdfrens-Ergebnisse – dort gibt es keine Punkte.
-- Neues Spiel mit Punkten: hier eine Zeile ergänzen und das Skript erneut ausführen.
create or replace function public.frens_leaderboard(p_limit int default 100)
returns table (name text, points bigint, games bigint)
language sql stable security definer set search_path = ''
as $$
  with s (player_id, points) as (
              select player_id, score from public.fren_scores
    union all select player_id, score from public.fren3d_scores
    union all select player_id, score from public.snek_scores
    union all select player_id, score from public.space_scores
    union all select player_id, score from public.jump_scores
    union all select player_id, score from public.bomb_scores
    union all select player_id, score from public.tank_scores
    union all select player_id, score from public.billard_scores
    union all select player_id, score from public.drum_scores
    union all select player_id, value from public.baller_scores where kind = 'battle'
  )
  select p.name, sum(s.points)::bigint, count(*)
  from s
  join public.players p on p.id = s.player_id
  group by p.id, p.name
  order by 2 desc, p.name
  limit least(greatest(p_limit, 1), 100);
$$;

revoke execute on function public.frens_leaderboard(int) from public;
grant  execute on function public.frens_leaderboard(int) to anon;
