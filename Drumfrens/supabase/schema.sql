-- MO's Drumfrens: Bestenliste in Supabase – im SELBEN Projekt wie die anderen Gamefrens-Spiele.
-- Nutzt die vorhandene Tabelle public.players und die Funktion register_player aus Wrdfrens
-- (gleicher Spieler-Code für alle Spiele).
--
-- Sicherheitskonzept wie bei den anderen Spielen: Tabelle für den Browser gesperrt, Zugriff nur über die
-- Funktionen unten. Eintragen nur mit der geheimen Spieler-ID. Das Spiel läuft im Browser, der Server prüft
-- Punkte nur auf Plausibilität.

-- ---------- Tabelle ----------
create table if not exists public.drum_scores (
  id         bigint generated always as identity primary key,
  player_id  uuid not null references public.players (id) on delete cascade,
  song       text not null check (song ~ '^[a-z]{2,20}$'),
  diff       text not null check (diff in ('easy', 'medium', 'hard')),
  rev        int not null check (rev between 1 and 1000),          -- Fassung des Lieds (Änderung = neue Liste)
  score      int not null check (score between 0 and 2000000),
  acc        int not null check (acc between 0 and 1000),          -- Trefferquote in Promille
  max_combo  int not null check (max_combo between 0 and 5000),
  notes      int not null check (notes between 10 and 5000),
  device     text not null check (device in ('mobile', 'pc')),
  created_at timestamptz not null default now()
);
create index if not exists drum_scores_song on public.drum_scores (song, diff, rev, score desc);
create index if not exists drum_scores_player on public.drum_scores (player_id, song, diff, rev, score desc);

alter table public.drum_scores enable row level security;
revoke all on public.drum_scores from anon, authenticated;

-- ---------- Funktionen ----------

-- Name zu einem Spieler-Code (Anmeldung auf einem anderen Gerät).
create or replace function public.drum_player(p_player uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select name from public.players where id = p_player;
$$;

-- Ergebnis eintragen (höchstens eins je 2 Sekunden und Spieler).
-- Plausibel: je Note höchstens 100 Punkte × 4, Serie nicht länger als die Notenzahl.
create or replace function public.drum_submit(p_player uuid, p_song text, p_diff text, p_rev int, p_score int,
                                              p_acc int, p_combo int, p_notes int, p_device text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.players where id = p_player) then
    raise exception 'unknown_player' using errcode = 'P0001';
  end if;
  if p_song is null or p_song !~ '^[a-z]{2,20}$' or p_diff is null or p_diff not in ('easy', 'medium', 'hard')
     or p_rev is null or p_rev < 1 or p_rev > 1000
     or p_notes is null or p_notes < 10 or p_notes > 5000
     or p_score is null or p_score < 1 or p_score > p_notes * 400
     or p_acc is null or p_acc < 0 or p_acc > 1000
     or p_combo is null or p_combo < 0 or p_combo > p_notes
     or p_device is null or p_device not in ('mobile', 'pc') then
    raise exception 'implausible' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.drum_scores
             where player_id = p_player and created_at > now() - interval '2 seconds') then
    raise exception 'too_fast' using errcode = 'P0001';
  end if;
  insert into public.drum_scores (player_id, song, diff, rev, score, acc, max_combo, notes, device)
  values (p_player, p_song, p_diff, p_rev, p_score, p_acc, p_combo, p_notes, p_device);
end;
$$;

-- Bestenliste eines Lieds und einer Stufe: beste Punktzahl je Spieler (mit Gerät und Trefferquote) und Zahl seiner Runden.
create or replace function public.drum_leaderboard(p_song text, p_diff text, p_rev int, p_limit int default 20)
returns table (name text, score int, acc int, device text, plays bigint)
language sql stable security definer set search_path = ''
as $$
  with best as (
    select distinct on (player_id) player_id, score, acc, device
    from public.drum_scores
    where song = p_song and diff = p_diff and rev = p_rev
    order by player_id, score desc, created_at
  ),
  cnt as (
    select player_id, count(*) as plays from public.drum_scores
    where song = p_song and diff = p_diff and rev = p_rev group by player_id
  )
  select p.name, b.score, b.acc, b.device, c.plays
  from best b
  join public.players p on p.id = b.player_id
  join cnt c on c.player_id = b.player_id
  order by b.score desc, p.name
  limit least(greatest(p_limit, 1), 100);
$$;

-- Eigener Platz in einer Liste.
create or replace function public.drum_my_rank(p_player uuid, p_song text, p_diff text, p_rev int)
returns table (score int, rank bigint, total bigint)
language sql stable security definer set search_path = ''
as $$
  with best as (
    select player_id, max(score) as s from public.drum_scores
    where song = p_song and diff = p_diff and rev = p_rev group by player_id
  )
  select m.s, (select count(*) from best o where o.s > m.s) + 1, (select count(*) from best)
  from best m where m.player_id = p_player;
$$;

-- Eigene Bestwerte aller Listen (von allen Geräten) – für die Anzeige im Spiel.
create or replace function public.drum_my_best(p_player uuid)
returns table (song text, diff text, rev int, score int, acc int, device text)
language sql stable security definer set search_path = ''
as $$
  select distinct on (song, diff, rev) song, diff, rev, score, acc, device
  from public.drum_scores
  where player_id = p_player
  order by song, diff, rev, score desc, created_at;
$$;

-- Postgres gibt neue Funktionen standardmäßig an PUBLIC frei – nur anon soll sie aufrufen.
revoke execute on function public.drum_player(uuid)                                              from public;
revoke execute on function public.drum_submit(uuid, text, text, int, int, int, int, int, text)    from public;
revoke execute on function public.drum_leaderboard(text, text, int, int)                         from public;
revoke execute on function public.drum_my_rank(uuid, text, text, int)                            from public;
revoke execute on function public.drum_my_best(uuid)                                             from public;

grant execute on function public.drum_player(uuid)                                              to anon;
grant execute on function public.drum_submit(uuid, text, text, int, int, int, int, int, text)    to anon;
grant execute on function public.drum_leaderboard(text, text, int, int)                         to anon;
grant execute on function public.drum_my_rank(uuid, text, text, int)                            to anon;
grant execute on function public.drum_my_best(uuid)                                             to anon;
