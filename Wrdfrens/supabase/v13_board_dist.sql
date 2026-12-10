-- Wrdfrens – Update für v13: Verteilung der Versuche in der Bestenliste.
-- Einmal im Supabase-Dashboard unter "SQL Editor" einfügen und "Run" klicken.
-- Es werden keine Daten verändert, nur die Bestenliste um die Spalte dist ergänzt
-- (gleicher Aufbau wie bei guess_dist: 1–6 Versuche gewonnen, dann verloren).

drop function if exists public.leaderboard(text, int, int);

create function public.leaderboard(p_lang text default null, p_len int default null, p_limit int default 20)
returns table (name text, played bigint, wins bigint, win_pct int, max_streak bigint, avg_guesses numeric,
               dist int[])
language sql stable security definer set search_path = ''
as $$
  select s.name, s.played, s.wins, s.win_pct, s.max_streak, s.avg_guesses,
         public.guess_dist(s.player_id, p_lang, p_len)
  from public.player_summary(p_lang, p_len) s
  order by s.wins desc, s.win_pct desc, s.avg_guesses asc nulls last, s.max_streak desc, s.played asc, s.name
  limit least(greatest(p_limit, 1), 100);
$$;

grant execute on function public.leaderboard(text, int, int) to anon;
