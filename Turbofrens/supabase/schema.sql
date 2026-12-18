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

-- Geister: beste Zeitfahrt (3 Runden) je Spieler und Strecke, als JSON im Format des Spiels (v1):
-- { v: 1, t (s), craft, color, laps: [s, s, s], s: [x, y, h·1000, z, Fortschritt, Lenkung·100, …] } – 10 Proben je Sekunde.
create table if not exists public.turbo_ghosts (
  id         bigint generated always as identity primary key,
  player_id  uuid not null references public.players (id) on delete cascade,
  track      text not null,
  time_ms    int  not null check (time_ms between 1000 and 1800000),
  craft      smallint not null check (craft between 0 and 5),
  data       jsonb not null,
  updated_at timestamptz not null default now(),
  unique (player_id, track)
);
create index if not exists turbo_ghosts_board on public.turbo_ghosts (track, time_ms);
alter table public.turbo_ghosts enable row level security;
revoke all on public.turbo_ghosts from anon, authenticated;

-- v26: Bestenliste liefert die Geist-ID mit (neuer Rückgabetyp)
drop function if exists public.turbo_leaderboard(text, text, int);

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
returns table (rank bigint, name text, time_ms int, craft smallint, at timestamptz, ghost_id bigint)
language sql stable security definer set search_path = ''
as $$
  with best as (
    select distinct on (player_id) player_id, time_ms, craft, created_at
    from public.turbo_times
    where track = p_track and mode = p_mode
    order by player_id, time_ms, created_at
  )
  select rank() over (order by b.time_ms), p.name, b.time_ms, b.craft, b.created_at, g.id
  from best b
  join public.players p on p.id = b.player_id
  left join public.turbo_ghosts g on p_mode = 'tt' and g.player_id = b.player_id and g.track = p_track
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

-- Eigene Bestzeiten aller Strecken (Abgleich wie myBest bei den anderen Spielen, ohne Trennung nach Gerät):
-- je Strecke und Modus die schnellste Zeit mit Fahrzeug und Datum.
create or replace function public.turbo_my_best(p_player uuid)
returns table (track text, mode text, time_ms int, craft smallint, at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select distinct on (t.track, t.mode) t.track, t.mode, t.time_ms, t.craft, t.created_at
  from public.turbo_times t
  where t.player_id = p_player
  order by t.track, t.mode, t.time_ms, t.created_at;
$$;

-- ---------- Geister ----------

-- Beste Zeitfahrt hochladen; ersetzt die gespeicherte nur, wenn sie schneller ist. Prüft das Format grob: Strecke,
-- Zeit (wie turbo_submit 'tt'), 10 Proben je Sekunde passend zur Zeit, Rundenzeiten positiv und zusammen nicht länger.
create or replace function public.turbo_ghost_submit(p_player uuid, p_track text, p_data jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  min_lap int := case p_track
    when 'neon' then 12725 when 'duenen' then 13858 when 'frost' then 11611 when 'orbit' then 11026
    when 'stahl' then 13917 when 'dschungel' then 13295 when 'rotstaub' then 14361 when 'sternen' then 12527
  end;
  t numeric; ms int; n int; cr int; col text; x jsonb; lsum numeric := 0;
begin
  if not exists (select 1 from public.players where id = p_player) then
    raise exception 'unknown_player' using errcode = 'P0001';
  end if;
  if min_lap is null or jsonb_typeof(p_data) <> 'object' or octet_length(p_data::text) > 400000
     or p_data->>'v' <> '1' or jsonb_typeof(p_data->'t') <> 'number' or jsonb_typeof(p_data->'craft') <> 'number'
     or jsonb_typeof(p_data->'s') <> 'array' or jsonb_typeof(p_data->'laps') <> 'array' then
    raise exception 'implausible' using errcode = 'P0001';
  end if;
  t := (p_data->>'t')::numeric;
  ms := round(t * 1000);
  n := jsonb_array_length(p_data->'s');
  cr := (p_data->>'craft')::numeric;
  if ms not between min_lap * 3 and 1800000 or cr not between 0 and 5 or n % 6 <> 0
     or n / 6 < floor(t * 10) - 3 or n / 6 > ceil(t * 10) + 5
     or jsonb_array_length(p_data->'laps') not between 1 and 10 then
    raise exception 'implausible' using errcode = 'P0001';
  end if;
  for x in select * from jsonb_array_elements(p_data->'laps') loop
    if jsonb_typeof(x) <> 'number' or x::text::numeric <= 0 then raise exception 'implausible' using errcode = 'P0001'; end if;
    lsum := lsum + x::text::numeric;
  end loop;
  if lsum > t + 0.05 then raise exception 'implausible' using errcode = 'P0001'; end if;
  col := case when p_data->>'color' ~ '^#[0-9a-fA-F]{6}$' then p_data->>'color' else '#e6dcf7' end;
  if exists (select 1 from public.turbo_ghosts
             where player_id = p_player and updated_at > now() - interval '1 second') then
    raise exception 'too_fast' using errcode = 'P0001';
  end if;
  insert into public.turbo_ghosts as o (player_id, track, time_ms, craft, data)
  values (p_player, p_track, ms, cr,
          jsonb_build_object('v', 1, 't', p_data->'t', 'craft', cr, 'color', col, 'laps', p_data->'laps', 's', p_data->'s'))
  on conflict (player_id, track) do update
    set time_ms = excluded.time_ms, craft = excluded.craft, data = excluded.data, updated_at = now()
    where excluded.time_ms < o.time_ms;
end;
$$;

-- Fahrt eines Geists (die ID kommt aus der Bestenliste oder den Funktionen unten).
create or replace function public.turbo_ghost_get(p_id bigint)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select data from public.turbo_ghosts where id = p_id;
$$;

-- Schnellster Geist einer Strecke.
create or replace function public.turbo_ghost_best(p_track text)
returns table (id bigint, name text, time_ms int, craft smallint)
language sql stable security definer set search_path = ''
as $$
  select g.id, p.name, g.time_ms, g.craft
  from public.turbo_ghosts g join public.players p on p.id = g.player_id
  where g.track = p_track
  order by g.time_ms, g.updated_at
  limit 1;
$$;

-- Eigener Geist einer Strecke.
create or replace function public.turbo_ghost_mine(p_player uuid, p_track text)
returns table (id bigint, time_ms int, craft smallint)
language sql stable security definer set search_path = ''
as $$
  select g.id, g.time_ms, g.craft from public.turbo_ghosts g where g.player_id = p_player and g.track = p_track;
$$;

-- Postgres gibt neue Funktionen standardmäßig an PUBLIC frei – nur anon soll sie aufrufen.
revoke execute on function public.turbo_player(uuid)                       from public;
revoke execute on function public.turbo_submit(uuid, text, text, int, int) from public;
revoke execute on function public.turbo_leaderboard(text, text, int)       from public;
revoke execute on function public.turbo_my_rank(uuid, text, text)          from public;
revoke execute on function public.turbo_my_best(uuid)                      from public;
revoke execute on function public.turbo_ghost_submit(uuid, text, jsonb)    from public;
revoke execute on function public.turbo_ghost_get(bigint)                  from public;
revoke execute on function public.turbo_ghost_best(text)                   from public;
revoke execute on function public.turbo_ghost_mine(uuid, text)             from public;

grant execute on function public.turbo_player(uuid)                       to anon;
grant execute on function public.turbo_submit(uuid, text, text, int, int) to anon;
grant execute on function public.turbo_leaderboard(text, text, int)       to anon;
grant execute on function public.turbo_my_rank(uuid, text, text)          to anon;
grant execute on function public.turbo_my_best(uuid)                      to anon;
grant execute on function public.turbo_ghost_submit(uuid, text, jsonb)    to anon;
grant execute on function public.turbo_ghost_get(bigint)                  to anon;
grant execute on function public.turbo_ghost_best(text)                   to anon;
grant execute on function public.turbo_ghost_mine(uuid, text)             to anon;
