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
  map        text not null check (map in ('park', 'crater', 'pillars', 'islands', 'skypath', 'tower', 'zigzag', 'waves', 'clockwork')),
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
create index if not exists baller_scores_board  on public.baller_scores (kind, map, rev, bots, skill, value);

-- alte Fassungen der Funktionen (ohne Gerät) entfernen
drop function if exists public.baller_submit(uuid, text, text, int, int, text, int);
drop function if exists public.baller_leaderboard(text, text, int, int, text, int);
drop function if exists public.baller_my_rank(uuid, text, text, int, int, text);
create index if not exists baller_scores_player on public.baller_scores (player_id, created_at);

alter table public.baller_scores enable row level security;
revoke all on public.baller_scores from anon, authenticated;

-- ---------- Funktionen ----------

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
  min_ms int := case p_map
    when 'skypath' then 14000 when 'tower' then 7000 when 'zigzag' then 11500
    when 'waves' then 13500 when 'clockwork' then 11500
  end;
begin
  if not exists (select 1 from public.players where id = p_player) then
    raise exception 'unknown_player' using errcode = 'P0001';
  end if;
  if p_skill not in ('easy', 'normal', 'hard') or p_device is null or p_device not in ('pc', 'mobile') or p_rev not between 1 and 99 or p_bots not between 0 and 5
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
returns table (rank bigint, name text, value int, bots smallint, skill text, device text, at timestamptz)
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
         p.name, b.value, b.bots, b.skill, b.device, b.created_at
  from best b
  join public.players p on p.id = b.player_id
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

-- Postgres gibt neue Funktionen standardmäßig an PUBLIC frei – nur anon soll sie aufrufen.
revoke execute on function public.baller_player(uuid)                                   from public;
revoke execute on function public.baller_submit(uuid, text, text, int, int, text, int, text) from public;
revoke execute on function public.baller_leaderboard(text, text, int, int, text, int)   from public;
revoke execute on function public.baller_my_rank(uuid, text, text, int, int, text)      from public;

grant execute on function public.baller_player(uuid)                                   to anon;
grant execute on function public.baller_submit(uuid, text, text, int, int, text, int, text) to anon;
grant execute on function public.baller_leaderboard(text, text, int, int, text, int)   to anon;
grant execute on function public.baller_my_rank(uuid, text, text, int, int, text)      to anon;
