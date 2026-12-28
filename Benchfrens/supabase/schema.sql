-- Benchfrens: Datenbank in Supabase – im SELBEN Projekt wie die Gamefrens-Spiele.
-- Nutzt die vorhandene Tabelle public.players und die Funktion register_player aus Wrdfrens.
-- Das Skript lässt sich gefahrlos mehrfach ausführen.
--
-- Sicherheitskonzept wie bei den Spielen: Tabelle für den Browser gesperrt, Zugriff nur über die Funktionen unten.
-- Hinweis: Gemessen wird im Browser, der Server prüft Ergebnisse nur auf Plausibilität.

create table if not exists public.bench_scores (
  id         bigint generated always as identity primary key,
  player_id  uuid not null references public.players (id) on delete cascade,
  rev        smallint not null check (rev between 1 and 100),              -- Fassung der Aufgaben
  device     text not null check (device in ('mobile', 'pc')),
  label      text not null check (char_length(label) between 1 and 30),     -- Gerätename, vom Spieler gewählt
  browser    text not null check (char_length(browser) between 1 and 30),
  threads    smallint not null check (threads between 1 and 64),
  single     int not null check (single between 1 and 20000),
  multi      int not null check (multi between 1 and 500000),
  total      int not null generated always as (round(sqrt(single::numeric * multi))::int) stored,
  created_at timestamptz not null default now()
);
create index if not exists bench_scores_board on public.bench_scores (rev, device, total desc);
create index if not exists bench_scores_player on public.bench_scores (player_id, created_at desc);

alter table public.bench_scores enable row level security;
revoke all on public.bench_scores from anon, authenticated;

-- Name zu einem Spieler-Code (Anmeldung auf einem anderen Gerät).
create or replace function public.bench_player(p_player uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select name from public.players where id = p_player;
$$;

-- Ergebnis eintragen (höchstens eines alle 10 Sekunden je Spieler; ein Lauf dauert länger).
create or replace function public.bench_submit(p_player uuid, p_rev int, p_device text, p_label text, p_browser text,
                                               p_threads int, p_single int, p_multi int)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_label text := left(btrim(regexp_replace(coalesce(p_label, ''), '[[:cntrl:][:space:]]+', ' ', 'g')), 30);
begin
  if not exists (select 1 from public.players where id = p_player) then
    raise exception 'unknown_player' using errcode = 'P0001';
  end if;
  -- alle Kerne zusammen schaffen höchstens so viel wie jeder einzeln (mit Spielraum für Messfehler)
  if v_label = '' or p_single is null or p_multi is null or p_threads is null
     or p_multi::numeric > p_single::numeric * p_threads * 1.5 then
    raise exception 'implausible' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.bench_scores
             where player_id = p_player and created_at > now() - interval '10 seconds') then
    raise exception 'too_fast' using errcode = 'P0001';
  end if;
  insert into public.bench_scores (player_id, rev, device, label, browser, threads, single, multi)
  values (p_player, p_rev, p_device, v_label, p_browser, p_threads, p_single, p_multi);
end;
$$;

-- Bestenliste je Geräteart: bester Lauf je Spieler und Gerätename.
create or replace function public.bench_leaderboard(p_rev int, p_device text, p_limit int default 50)
returns table (name text, label text, browser text, threads smallint, single int, multi int, total int)
language sql stable security definer set search_path = ''
as $$
  select p.name, b.label, b.browser, b.threads, b.single, b.multi, b.total
  from (
    select distinct on (player_id, lower(label)) *
    from public.bench_scores
    where rev = p_rev and device = p_device
    order by player_id, lower(label), total desc, created_at
  ) b
  join public.players p on p.id = b.player_id
  order by b.total desc, b.created_at
  limit least(greatest(p_limit, 1), 100);
$$;

-- Postgres gibt neue Funktionen standardmäßig an PUBLIC frei – nur anon soll sie aufrufen.
revoke execute on function public.bench_player(uuid) from public;
revoke execute on function public.bench_submit(uuid, int, text, text, text, int, int, int) from public;
revoke execute on function public.bench_leaderboard(int, text, int) from public;

grant execute on function public.bench_player(uuid) to anon;
grant execute on function public.bench_submit(uuid, int, text, text, text, int, int, int) to anon;
grant execute on function public.bench_leaderboard(int, text, int) to anon;
