-- Wordler: Bestenliste in Supabase (vollständiger Stand, inkl. Update 002)
-- Für ein NEUES Projekt. Bestehendes Projekt: nur die Update-Dateien (002_…) ausführen.
-- Einmal im Supabase-Dashboard unter "SQL Editor" einfügen und "Run" klicken.
--
-- Sicherheitskonzept: Die Tabellen sind für den Browser komplett gesperrt.
-- Zugriff nur über die Funktionen unten. Jeder Spieler erhält beim Anlegen
-- eine geheime ID (bleibt in seinem Browser) – nur damit lassen sich Spiele
-- eintragen oder die eigene Statistik zurücksetzen.

-- ---------- Tabellen ----------
create table public.players (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 2 and 20 and name = btrim(name)),
  created_at timestamptz not null default now()
);
create unique index players_name_unique on public.players (lower(name));

create table public.games (
  id         bigint generated always as identity primary key,
  player_id  uuid not null references public.players (id) on delete cascade,
  lang       text not null check (lang in ('en', 'de')),
  won        boolean not null,
  guesses    smallint not null check (guesses between 1 and 6),
  created_at timestamptz not null default now()
);
create index games_player_time on public.games (player_id, created_at, id);

alter table public.players enable row level security;
alter table public.games   enable row level security;
-- Keine Policies => kein direkter Lese-/Schreibzugriff über die API.
revoke all on public.players, public.games from anon, authenticated;

-- ---------- Funktionen ----------

-- Spieler anlegen. Gibt die geheime Spieler-ID zurück.
create or replace function public.register_player(p_name text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into public.players (name) values (btrim(p_name)) returning id into v_id;
  return v_id;
exception when unique_violation then
  raise exception 'name_taken' using errcode = 'P0001';
end;
$$;

-- Spielergebnis eintragen (höchstens ein Spiel alle 5 Sekunden je Spieler).
create or replace function public.record_game(p_player uuid, p_lang text, p_won boolean, p_guesses int)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if exists (select 1 from public.games
             where player_id = p_player and created_at > now() - interval '5 seconds') then
    raise exception 'too_fast' using errcode = 'P0001';
  end if;
  insert into public.games (player_id, lang, won, guesses)
  values (p_player, p_lang, p_won, p_guesses);
end;
$$;

-- Eigene Statistik zurücksetzen. p_lang = null: alle Sprachen.
create function public.reset_player(p_player uuid, p_lang text default null)
returns void
language sql security definer set search_path = ''
as $$
  delete from public.games
  where player_id = p_player and (p_lang is null or lang = p_lang);
$$;

-- Statistik aller Spieler für eine Sprache (p_lang = null: alle Sprachen).
create function public.player_summary(p_lang text default null)
returns table (player_id uuid, name text, played bigint, wins bigint,
               win_pct int, max_streak bigint, current_streak bigint)
language sql stable security definer set search_path = ''
as $$
  with g as (
    -- Jede Niederlage beginnt eine neue Gruppe; Siege in einer Gruppe = Serie
    select player_id, won,
           count(*) filter (where not won)
             over (partition by player_id order by created_at, id) as grp
    from public.games
    where p_lang is null or lang = p_lang
  ),
  streaks as (
    select player_id, grp, count(*) filter (where won) as s
    from g group by player_id, grp
  ),
  agg as (
    select player_id, count(*) as played, count(*) filter (where won) as wins,
           max(grp) as last_grp
    from g group by player_id
  )
  select p.id, p.name, a.played, a.wins,
         round(100.0 * a.wins / a.played)::int,
         (select max(s.s) from streaks s where s.player_id = a.player_id),
         (select s.s from streaks s where s.player_id = a.player_id and s.grp = a.last_grp)
  from agg a join public.players p on p.id = a.player_id;
$$;
revoke all on function public.player_summary(text) from public, anon, authenticated;

-- Öffentliche Bestenliste einer Sprache (ohne Spieler-IDs).
create function public.leaderboard(p_lang text default null, p_limit int default 20)
returns table (name text, played bigint, wins bigint, win_pct int, max_streak bigint)
language sql stable security definer set search_path = ''
as $$
  select name, played, wins, win_pct, max_streak
  from public.player_summary(p_lang)
  order by wins desc, win_pct desc, max_streak desc, played asc, name
  limit least(greatest(p_limit, 1), 100);
$$;

-- Statistik eines Spielers für eine Sprache (Kopfzeile, Anmeldung per Code).
create function public.my_stats(p_player uuid, p_lang text default null)
returns table (name text, played bigint, wins bigint, win_pct int, max_streak bigint, current_streak bigint)
language sql stable security definer set search_path = ''
as $$
  select p.name, coalesce(s.played, 0), coalesce(s.wins, 0), coalesce(s.win_pct, 0),
         coalesce(s.max_streak, 0), coalesce(s.current_streak, 0)
  from public.players p
  left join public.player_summary(p_lang) s on s.player_id = p.id
  where p.id = p_player;
$$;

grant execute on function public.register_player(text)                 to anon;
grant execute on function public.record_game(uuid, text, boolean, int) to anon;
grant execute on function public.reset_player(uuid, text) to anon;
grant execute on function public.leaderboard(text, int)   to anon;
grant execute on function public.my_stats(uuid, text)     to anon;
