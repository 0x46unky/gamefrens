-- Wrdfrens – Update für v12: Verteilung der gebrauchten Versuche eines Spielers.
-- Einmal im Supabase-Dashboard unter "SQL Editor" einfügen und "Run" klicken.
-- Es werden keine Daten verändert, nur eine Funktion angelegt.

-- Anzahl Spiele je Ausgang: Stellen 1–6 = gewonnen mit 1–6 Versuchen, Stelle 7 = verloren.
create or replace function public.guess_dist(p_player uuid, p_lang text default null, p_len int default null)
returns int[]
language sql stable security definer set search_path = ''
as $$
  select array[
    count(*) filter (where won and guesses = 1),
    count(*) filter (where won and guesses = 2),
    count(*) filter (where won and guesses = 3),
    count(*) filter (where won and guesses = 4),
    count(*) filter (where won and guesses = 5),
    count(*) filter (where won and guesses = 6),
    count(*) filter (where not won)
  ]::int[]
  from public.games
  where player_id = p_player
    and (p_lang is null or lang = p_lang) and (p_len is null or len = p_len);
$$;
revoke all on function public.guess_dist(uuid, text, int) from public;
grant execute on function public.guess_dist(uuid, text, int) to anon;
