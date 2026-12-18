-- Ballerfrens: Online-Bestenliste in Supabase – im SELBEN Projekt wie die anderen Gamefrens-Spiele.
-- Nutzt die vorhandene Tabelle public.players und die Funktion register_player aus Wrdfrens
-- (gleicher Spieler für alle Spiele). Kann gefahrlos mehrfach ausgeführt werden.
-- Einmal im Supabase-Dashboard unter "SQL Editor" einfügen und "Run" klicken.
--
-- Sicherheitskonzept wie bei den anderen Spielen: Tabelle für den Browser gesperrt, Zugriff nur
-- über die Funktionen unten. Eintragen nur mit der geheimen Spieler-ID.
-- Hinweis: Das Spiel läuft im Browser, der Server prüft Werte nur auf Plausibilität.

-- ---------- Tabelle ----------
-- kind 'race'   = Solo-Rennen, value = Zielzeit in ms (kleiner ist besser). Gewertet je Strecke und Fassung (rev);
--                 bots/skill nur zur Info.
-- kind 'battle' = Solo-Kampf (3 Minuten), value = Punkte (größer ist besser). Gewertet je Karte, Gegnerzahl und Stärke.
-- device 'mobile' (Touch-Steuerung) | 'pc' (Tastatur/Maus): gemeinsame Liste, aber je Spieler ein Eintrag pro Gerät.
create table if not exists public.baller_scores (
  id         bigint generated always as identity primary key,
  player_id  uuid not null references public.players (id) on delete cascade,
  kind       text not null check (kind in ('race', 'battle')),
  map        text not null check (map in ('park', 'crater', 'pillars', 'islands', 'skypath', 'tower', 'zigzag', 'waves', 'clockwork',
                                    'summit', 'downhill', 'tightrope', 'springs', 'serpent',
                                    'meadow', 'avenue', 'arches', 'hills', 'loop', 'needle', 'gears', 'ladder', 'chasm', 'gauntlet',
                                    'skijump', 'ridge', 'bunny', 'nosedive', 'stairs')),
  rev        smallint not null default 1 check (rev between 1 and 99),
  bots       smallint not null check (bots between 0 and 5),
  skill      text not null check (skill in ('easy', 'normal', 'hard')),
  value      int  not null check (value between -1000 and 1800000),
  device     text not null check (device in ('pc', 'mobile')),
  created_at timestamptz not null default now()
);
-- v14: Gerät nachgerüstet (alte Einträge ohne Gerät wurden vorher gelöscht)
alter table public.baller_scores add column if not exists device text not null default 'pc' check (device in ('pc', 'mobile'));
alter table public.baller_scores alter column device drop default;
-- Prüfung der Karte: immer nur die aktuelle Liste (das Skript wird bei jedem Update ganz ausgeführt – ältere Listen
-- würden an inzwischen eingetragenen Ergebnissen neuer Strecken scheitern). Neue Strecke: hier und in baller_min_ms
-- eintragen, ihre Namen in baller_track_upload.
-- v18/v32/v36: Rennstrecken, v47: eigene Strecken (u + 4–12 Zeichen), v48: vier Strecken mit Editor-Bausteinen,
-- v49: dreißigste Strecke (Bergwerk)
alter table public.baller_scores drop constraint if exists baller_scores_map_check;
alter table public.baller_scores add constraint baller_scores_map_check check (map in ('park', 'crater', 'pillars', 'islands',
  'skypath', 'tower', 'zigzag', 'waves', 'clockwork', 'summit', 'downhill', 'tightrope', 'springs', 'serpent',
  'meadow', 'avenue', 'arches', 'hills', 'loop', 'needle', 'gears', 'ladder', 'chasm', 'gauntlet',
  'skijump', 'ridge', 'bunny', 'nosedive', 'stairs', 'slide', 'canal', 'corkscrew', 'shaft', 'mine') or map ~ '^u[a-z0-9]{4,12}$');
alter table public.baller_scores drop constraint if exists baller_scores_rev_check;
alter table public.baller_scores add constraint baller_scores_rev_check check (rev between 1 and 9999);
create index if not exists baller_scores_board  on public.baller_scores (kind, map, rev, bots, skill, value);

-- Geister: beste Fahrt je Spieler, Strecke (mit Fassung) und Gerät, als JSON im Format von js/ghost.js (v1):
-- { v: 1, map: 'strecke.rN', time (s), dt: 0.1, gates: [s …], p: [x, y, z, blick, raus, …] } – 10 Proben je Sekunde.
create table if not exists public.baller_ghosts (
  id         bigint generated always as identity primary key,
  player_id  uuid not null references public.players (id) on delete cascade,
  map        text not null,
  rev        smallint not null check (rev between 1 and 9999),
  device     text not null check (device in ('pc', 'mobile')),
  time_ms    int  not null check (time_ms between 1000 and 300000),
  data       jsonb not null,
  updated_at timestamptz not null default now(),
  unique (player_id, map, rev, device)
);
create index if not exists baller_ghosts_board on public.baller_ghosts (map, rev, time_ms);
alter table public.baller_ghosts drop constraint if exists baller_ghosts_rev_check;
alter table public.baller_ghosts add constraint baller_ghosts_rev_check check (rev between 1 and 9999);

-- Eigene Strecken (Strecken-Editor, Format von js/custom.js): je Strecke die zuletzt hochgeladene Fassung.
-- id = ID der Strecke im Browser des Erstellers; rev = Fassung (Prüfsumme der Bausteine, 1000–9999);
-- author_ms = Zeit, mit der der Ersteller diese Fassung selbst ins Ziel gefahren ist (Bedingung fürs Hochladen).
create table if not exists public.baller_tracks (
  id         text primary key check (id ~ '^u[a-z0-9]{4,12}$'),
  player_id  uuid not null references public.players (id) on delete cascade,
  name       text not null check (char_length(name) between 2 and 24),
  steps      jsonb not null,
  rev        smallint not null check (rev between 1000 and 9999),
  author_ms  int  not null check (author_ms between 2000 and 300000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists baller_tracks_new on public.baller_tracks (updated_at desc);
create index if not exists baller_tracks_player on public.baller_tracks (player_id);
-- v48: Namen eindeutig (ohne Groß-/Kleinschreibung); die Namen der offiziellen Strecken sind ebenfalls vergeben
create unique index if not exists baller_tracks_name on public.baller_tracks (lower(name));
alter table public.baller_tracks enable row level security;
revoke all on public.baller_tracks from anon, authenticated;
alter table public.baller_ghosts enable row level security;
revoke all on public.baller_ghosts from anon, authenticated;

-- alte Fassungen der Funktionen (ohne Gerät) entfernen
drop function if exists public.baller_submit(uuid, text, text, int, int, text, int);
drop function if exists public.baller_leaderboard(text, text, int, int, text, int);
drop function if exists public.baller_my_rank(uuid, text, text, int, int, text);
create index if not exists baller_scores_player on public.baller_scores (player_id, created_at);

alter table public.baller_scores enable row level security;
revoke all on public.baller_scores from anon, authenticated;

-- ---------- Funktionen ----------

-- Mindestzeit eines Rennens in ms (Luftlinie durch alle Tore / 16 m/s), null = keine Rennstrecke.
-- Eigene Strecken: nur die hochgeladene Fassung, 2 s.
create or replace function public.baller_min_ms(p_map text, p_rev int)
returns int
language sql stable security definer set search_path = ''
as $$
  select case
    when p_map ~ '^u[a-z0-9]{4,12}$' then
      (select 2000 from public.baller_tracks t where t.id = p_map and t.rev = p_rev)
    when p_rev not between 1 and 99 then null
    else case p_map
      when 'skypath' then 14000 when 'tower' then 7000 when 'zigzag' then 11500
      when 'waves' then 13500 when 'clockwork' then 11500
      when 'summit' then 12000 when 'downhill' then 9000 when 'tightrope' then 13000
      when 'springs' then 9000 when 'serpent' then 12000
      when 'meadow' then 5000 when 'avenue' then 6000 when 'arches' then 6000 when 'hills' then 7000 when 'loop' then 5500
      when 'needle' then 6500 when 'gears' then 5500 when 'ladder' then 5000 when 'chasm' then 6000 when 'gauntlet' then 8500
      when 'skijump' then 18000 when 'ridge' then 15000 when 'bunny' then 22000
      when 'nosedive' then 15000 when 'stairs' then 18000
      when 'slide' then 6500 when 'canal' then 7500 when 'corkscrew' then 5500 when 'shaft' then 15000
      when 'mine' then 8000
    end
  end;
$$;

-- Name zu einem Spieler-Code (Anmeldung auf einem anderen Gerät).
create or replace function public.baller_player(p_player uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select name from public.players where id = p_player;
$$;

-- Ergebnis eintragen (höchstens eins je Spieler und Sekunde).
-- Rennen: Untergrenze = Luftlinie durch alle Tore / 16 m/s (schneller als volles Tempo mit Schwung am Stück),
--         Obergrenze 5 Minuten. Kampf: Karten ohne Fassung (rev 1), 1–5 Gegner, −90 bis 90 Punkte.
create or replace function public.baller_submit(p_player uuid, p_kind text, p_map text, p_rev int, p_bots int, p_skill text, p_value int, p_device text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  min_ms int := public.baller_min_ms(p_map, p_rev);
begin
  if not exists (select 1 from public.players where id = p_player) then
    raise exception 'unknown_player' using errcode = 'P0001';
  end if;
  if p_skill not in ('easy', 'normal', 'hard') or p_device is null or p_device not in ('pc', 'mobile') or p_rev not between 1 and 9999 or p_bots not between 0 and 5
     or (p_kind = 'race' and (min_ms is null or p_value not between min_ms and 300000))
     or (p_kind = 'battle' and (p_map not in ('park', 'crater', 'pillars', 'islands') or p_rev <> 1
                                or p_bots < 1 or p_value not between -90 and 90))
     or p_kind not in ('race', 'battle') then
    raise exception 'implausible' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.baller_scores
             where player_id = p_player and created_at > now() - interval '1 second') then
    raise exception 'too_fast' using errcode = 'P0001';
  end if;
  insert into public.baller_scores (player_id, kind, map, rev, bots, skill, value, device)
  values (p_player, p_kind, p_map, p_rev, p_bots, p_skill, p_value, p_device);
end;
$$;

-- Bestenliste: bestes Ergebnis je Spieler und Gerät (ein Spieler kann also zweimal auftauchen). Rennen: kleinste Zeit, bots/skill egal. Kampf: meiste Punkte je bots/skill.
-- Bei Gleichstand zählt, wer es zuerst geschafft hat.
create or replace function public.baller_leaderboard(p_kind text, p_map text, p_rev int, p_bots int, p_skill text, p_limit int default 20)
returns table (rank bigint, name text, value int, bots smallint, skill text, device text, at timestamptz, ghost_id bigint)
language sql stable security definer set search_path = ''
as $$
  with best as (
    select distinct on (s.player_id, s.device) s.player_id, s.device, s.value, s.bots, s.skill, s.created_at
    from public.baller_scores s
    where s.kind = p_kind and s.map = p_map and s.rev = p_rev
      and (p_kind = 'race' or (s.bots = p_bots and s.skill = p_skill))
    order by s.player_id, s.device, case when p_kind = 'race' then s.value else -s.value end, s.created_at
  )
  select rank() over (order by case when p_kind = 'race' then b.value else -b.value end),
         p.name, b.value, b.bots, b.skill, b.device, b.created_at, g.id
  from best b
  join public.players p on p.id = b.player_id
  left join public.baller_ghosts g
    on p_kind = 'race' and g.player_id = b.player_id and g.device = b.device and g.map = p_map and g.rev = p_rev
  order by case when p_kind = 'race' then b.value else -b.value end, b.created_at
  limit least(greatest(p_limit, 1), 100);
$$;

-- Eigene Platzierung je Gerät: bester Wert, Rang und Anzahl der Einträge (Spieler × Gerät).
create or replace function public.baller_my_rank(p_player uuid, p_kind text, p_map text, p_rev int, p_bots int, p_skill text)
returns table (device text, value int, rank bigint, total bigint)
language sql stable security definer set search_path = ''
as $$
  with best as (
    select s.player_id, s.device, case when p_kind = 'race' then min(s.value) else max(s.value) end as value
    from public.baller_scores s
    where s.kind = p_kind and s.map = p_map and s.rev = p_rev
      and (p_kind = 'race' or (s.bots = p_bots and s.skill = p_skill))
    group by s.player_id, s.device
  ),
  mine as (select device, value from best where player_id = p_player)
  select m.device, m.value,
         (select count(*) from best b
          where case when p_kind = 'race' then b.value < m.value else b.value > m.value end) + 1,
         (select count(*) from best)
  from mine m
  order by m.device;
$$;

-- Eigene Bestwerte je Gerät (Abgleich der Bestzeit im Menü wie myBest bei den anderen Spielen; das Spiel nimmt daraus
-- den besten über alle Geräte und meldet Bestwerte aus dem Browser nach, die dem Server für dieses Gerät fehlen):
-- je Rennstrecke und Fassung die kleinste Zeit, je Arena-Karte/Gegnerzahl/Stärke die meisten Punkte.
create or replace function public.baller_my_best(p_player uuid)
returns table (kind text, map text, rev smallint, bots smallint, skill text, value int, device text)
language sql stable security definer set search_path = ''
as $$
  select distinct on (s.kind, s.map, s.rev, case when s.kind = 'race' then 0 else s.bots end,
                      case when s.kind = 'race' then '' else s.skill end, s.device)
         s.kind, s.map, s.rev, s.bots, s.skill, s.value, s.device
  from public.baller_scores s
  where s.player_id = p_player
  order by s.kind, s.map, s.rev, case when s.kind = 'race' then 0 else s.bots end,
           case when s.kind = 'race' then '' else s.skill end, s.device,
           case when s.kind = 'race' then s.value else -s.value end, s.created_at;
$$;

-- ---------- Geister ----------

-- Bestfahrt hochladen; ersetzt die gespeicherte nur, wenn sie schneller ist. Prüft das Format grob:
-- Strecke und Fassung passen, Zeit plausibel (wie baller_submit), 10 Proben je Sekunde passend zur Zeit, Tore aufsteigend.
create or replace function public.baller_ghost_submit(p_player uuid, p_map text, p_rev int, p_device text, p_data jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  min_ms int := public.baller_min_ms(p_map, p_rev);
  t numeric; ms int; n int; g jsonb; prev numeric := 0; x jsonb;
begin
  if not exists (select 1 from public.players where id = p_player) then
    raise exception 'unknown_player' using errcode = 'P0001';
  end if;
  if min_ms is null or p_device is null or p_device not in ('pc', 'mobile')
     or jsonb_typeof(p_data) <> 'object' or octet_length(p_data::text) > 250000
     or p_data->>'v' <> '1' or p_data->>'map' <> p_map || '.r' || p_rev
     or jsonb_typeof(p_data->'time') <> 'number' or (p_data->>'dt')::numeric <> 0.1
     or jsonb_typeof(p_data->'p') <> 'array' or jsonb_typeof(p_data->'gates') <> 'array' then
    raise exception 'implausible' using errcode = 'P0001';
  end if;
  t := (p_data->>'time')::numeric;
  ms := round(t * 1000);
  n := jsonb_array_length(p_data->'p');
  g := p_data->'gates';
  if ms not between min_ms and 300000 or n % 5 <> 0 or n / 5 < floor(t * 10) - 3 or n / 5 > ceil(t * 10) + 5
     or jsonb_array_length(g) not between 1 and 30 then
    raise exception 'implausible' using errcode = 'P0001';
  end if;
  for x in select * from jsonb_array_elements(g) loop
    if jsonb_typeof(x) <> 'number' or x::text::numeric < prev or x::text::numeric > t then
      raise exception 'implausible' using errcode = 'P0001';
    end if;
    prev := x::text::numeric;
  end loop;
  if exists (select 1 from public.baller_ghosts
             where player_id = p_player and updated_at > now() - interval '1 second') then
    raise exception 'too_fast' using errcode = 'P0001';
  end if;
  insert into public.baller_ghosts as o (player_id, map, rev, device, time_ms, data)
  values (p_player, p_map, p_rev, p_device, ms,
          jsonb_build_object('v', 1, 'map', p_data->'map', 'time', p_data->'time', 'dt', 0.1, 'gates', g, 'p', p_data->'p'))
  on conflict (player_id, map, rev, device) do update
    set time_ms = excluded.time_ms, data = excluded.data, updated_at = now()
    where excluded.time_ms < o.time_ms;
end;
$$;

-- Fahrt eines Geists (die ID kommt aus der Bestenliste oder den Funktionen unten).
create or replace function public.baller_ghost_get(p_id bigint)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select data from public.baller_ghosts where id = p_id;
$$;

-- Schnellster Geist einer Strecke.
create or replace function public.baller_ghost_best(p_map text, p_rev int)
returns table (id bigint, name text, device text, time_ms int)
language sql stable security definer set search_path = ''
as $$
  select g.id, p.name, g.device, g.time_ms
  from public.baller_ghosts g join public.players p on p.id = g.player_id
  where g.map = p_map and g.rev = p_rev
  order by g.time_ms, g.updated_at
  limit 1;
$$;

-- Eigener schnellster Geist einer Strecke (von welchem Gerät auch immer).
create or replace function public.baller_ghost_mine(p_player uuid, p_map text, p_rev int)
returns table (id bigint, device text, time_ms int)
language sql stable security definer set search_path = ''
as $$
  select g.id, g.device, g.time_ms
  from public.baller_ghosts g
  where g.player_id = p_player and g.map = p_map and g.rev = p_rev
  order by g.time_ms
  limit 1;
$$;

-- ---------- Eigene Strecken ----------

-- Strecke hochladen oder ersetzen (nur der Ersteller). Prüft das Format grob wie js/custom.js: 1–120 Bausteine,
-- jeder ein Array aus bekanntem Typ und bis zu 7 Zahlen. Name eindeutig (auch gegenüber den offiziellen Strecken). Neue Fassung: alte Ergebnisse und Geister der Strecke weg.
-- Höchstens 30 Strecken je Spieler, eine Änderung je 5 Sekunden.
create or replace function public.baller_track_upload(p_player uuid, p_id text, p_name text, p_steps jsonb, p_rev int, p_time_ms int)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  nm text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  owner uuid; x jsonb; y jsonb; k int;
begin
  if not exists (select 1 from public.players where id = p_player) then
    raise exception 'unknown_player' using errcode = 'P0001';
  end if;
  if p_id is null or p_id !~ '^u[a-z0-9]{4,12}$' or char_length(nm) not between 2 and 24
     or p_rev not between 1000 and 9999 or p_time_ms not between 2000 and 300000
     or jsonb_typeof(p_steps) <> 'array' or jsonb_array_length(p_steps) not between 1 and 120
     or octet_length(p_steps::text) > 12000 then
    raise exception 'implausible' using errcode = 'P0001';
  end if;
  for x in select * from jsonb_array_elements(p_steps) loop
    if jsonb_typeof(x) <> 'array' or jsonb_array_length(x) not between 1 and 8
       or jsonb_typeof(x->0) <> 'string'
       or x->>0 not in ('plat', 'gap', 'beam', 'ramp', 'turn', 'stones', 'steps', 'hurdles', 'posts', 'pad', 'ferry',
                        'lift', 'slider', 'diag', 'shift', 'gate', 'tube', 'halfpipe', 'sticky') then
      raise exception 'implausible' using errcode = 'P0001';
    end if;
    for k in 1 .. jsonb_array_length(x) - 1 loop
      y := x->k;
      if jsonb_typeof(y) <> 'number' or abs(y::text::numeric) > 1000 then
        raise exception 'implausible' using errcode = 'P0001';
      end if;
    end loop;
  end loop;
  -- Name schon vergeben (offizielle Strecke oder andere hochgeladene Strecke)?
  if lower(nm) in (
    'wolkenpark', 'cloud park', 'kraterring', 'crater ring', 'säulenwald', 'pillar forest', 'inselreich',
    'island realm', 'sonnenwiese', 'sunny meadow', 'wolkenallee', 'cloud avenue', 'brückenbogen', 'bridge arches',
    'hügelland', 'rolling hills', 'rundkurs', 'easy loop', 'rutschpartie', 'slip slide', 'himmelspfad', 'sky path',
    'turmlauf', 'tower run', 'zickzack', 'zigzag', 'wellenbahn', 'wave track', 'uhrwerk', 'clockwork', 'gipfelsturm',
    'summit rush', 'talfahrt', 'downhill', 'seiltanz', 'tightrope', 'federweg', 'springway', 'schlangenpfad',
    'serpentine', 'kanalfahrt', 'canal run', 'nadelöhr', 'needle’s eye', 'zahnrad', 'gearworks', 'himmelsleiter',
    'sky ladder', 'abgrund', 'chasm', 'feuerprobe', 'gauntlet', 'korkenzieher', 'corkscrew', 'schanzenflug',
    'ski jump', 'gratwanderung', 'ridge walk', 'hasensprung', 'bunny hop', 'sturzflug', 'nosedive', 'wolkenstiege',
    'cloud stairs', 'fallschacht', 'drop shaft', 'testgelände', 'test ground',
    'bergwerk', 'mine run')
     or exists (select 1 from public.baller_tracks where lower(name) = lower(nm) and id <> p_id) then
    raise exception 'name_taken' using errcode = 'P0001';
  end if;
  select player_id into owner from public.baller_tracks where id = p_id;
  if owner is not null and owner <> p_player then
    raise exception 'taken' using errcode = 'P0001';
  end if;
  if owner is null and (select count(*) from public.baller_tracks where player_id = p_player) >= 30 then
    raise exception 'too_many' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.baller_tracks
             where player_id = p_player and updated_at > now() - interval '5 seconds') then
    raise exception 'too_fast' using errcode = 'P0001';
  end if;
  delete from public.baller_scores s using public.baller_tracks t
    where t.id = p_id and s.map = p_id and s.rev <> p_rev;
  delete from public.baller_ghosts g using public.baller_tracks t
    where t.id = p_id and g.map = p_id and g.rev <> p_rev;
  insert into public.baller_tracks as o (id, player_id, name, steps, rev, author_ms)
  values (p_id, p_player, nm, p_steps, p_rev, p_time_ms)
  on conflict (id) do update
    set name = excluded.name, steps = excluded.steps, rev = excluded.rev, author_ms = excluded.author_ms,
        updated_at = now();
end;
$$;

-- Eigene Strecke online löschen (mit Ergebnissen und Geistern).
create or replace function public.baller_track_delete(p_player uuid, p_id text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.baller_tracks where id = p_id and player_id = p_player) then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  delete from public.baller_scores where map = p_id;
  delete from public.baller_ghosts where map = p_id;
  delete from public.baller_tracks where id = p_id;
end;
$$;

-- Streckenpool: neueste zuerst, mit Ersteller, Bausteinen und Anzahl der Fahrer in der Bestenliste.
create or replace function public.baller_track_list(p_limit int default 100)
returns table (id text, name text, author text, steps jsonb, rev smallint, author_ms int, updated_at timestamptz, drivers bigint)
language sql stable security definer set search_path = ''
as $$
  select t.id, t.name, p.name, t.steps, t.rev, t.author_ms, t.updated_at,
         (select count(distinct s.player_id) from public.baller_scores s where s.kind = 'race' and s.map = t.id and s.rev = t.rev)
  from public.baller_tracks t join public.players p on p.id = t.player_id
  order by t.updated_at desc
  limit least(greatest(p_limit, 1), 200);
$$;

-- Postgres gibt neue Funktionen standardmäßig an PUBLIC frei – nur anon soll sie aufrufen.
revoke execute on function public.baller_min_ms(text, int)                               from public, anon, authenticated;
revoke execute on function public.baller_track_upload(uuid, text, text, jsonb, int, int)   from public;
revoke execute on function public.baller_track_delete(uuid, text)                         from public;
revoke execute on function public.baller_track_list(int)                                  from public;
revoke execute on function public.baller_player(uuid)                                   from public;
revoke execute on function public.baller_submit(uuid, text, text, int, int, text, int, text) from public;
revoke execute on function public.baller_leaderboard(text, text, int, int, text, int)   from public;
revoke execute on function public.baller_my_rank(uuid, text, text, int, int, text)      from public;
revoke execute on function public.baller_my_best(uuid)                                   from public;
revoke execute on function public.baller_ghost_submit(uuid, text, int, text, jsonb)      from public;
revoke execute on function public.baller_ghost_get(bigint)                                from public;
revoke execute on function public.baller_ghost_best(text, int)                            from public;
revoke execute on function public.baller_ghost_mine(uuid, text, int)                      from public;

grant execute on function public.baller_player(uuid)                                   to anon;
grant execute on function public.baller_submit(uuid, text, text, int, int, text, int, text) to anon;
grant execute on function public.baller_leaderboard(text, text, int, int, text, int)   to anon;
grant execute on function public.baller_my_rank(uuid, text, text, int, int, text)      to anon;
grant execute on function public.baller_my_best(uuid)                                   to anon;
grant execute on function public.baller_ghost_submit(uuid, text, int, text, jsonb)      to anon;
grant execute on function public.baller_ghost_get(bigint)                                to anon;
grant execute on function public.baller_ghost_best(text, int)                            to anon;
grant execute on function public.baller_ghost_mine(uuid, text, int)                      to anon;
grant execute on function public.baller_track_upload(uuid, text, text, jsonb, int, int)   to anon;
grant execute on function public.baller_track_delete(uuid, text)                         to anon;
grant execute on function public.baller_track_list(int)                                   to anon;
