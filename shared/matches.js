// Mehrspieler-Ergebnisse für die globale Bestenliste melden (Boardfrens, Ballerfrens, Turbofrens).
// Funktion frens_record_match, siehe ../supabase/schema.sql. Braucht SUPABASE_PROJECT und SUPABASE_KEY aus js/config.js.
// Offene Ergebnisse warten im Browser (gemeinsam für alle drei Spiele), falls das Netz fehlt.
const Matches = (() => {
  const KEY = 'frens.matches';
  const RETRY_DELAY = 10500;               // Server erlaubt je Spiel ein Ergebnis alle 10 Sekunden
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (_) { return []; } };
  const write = list => { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (_) { /* Speicher voll */ } };
  const same = (a, b) => a.match === b.match && a.player === b.player;

  async function send(e) {
    const res = await fetch(`https://${SUPABASE_PROJECT}.supabase.co/rest/v1/rpc/frens_record_match`, {
      method: 'POST',
      keepalive: true,                     // auch wenn die Seite gleich geschlossen wird
      headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_player: e.player, p_game: e.game, p_match: e.match, p_place: e.place, p_players: e.players }),
    });
    if (res.ok) return;
    let msg = `http_${res.status}`;
    try { msg = (await res.json()).message || msg; } catch (_) { /* kein JSON */ }
    throw new Error(msg);
  }

  async function sendQueue() {
    for (let e; (e = read()[0]);) {
      try {
        await send(e);
      } catch (err) {
        if (err.message === 'too_fast') { await new Promise(r => setTimeout(r, RETRY_DELAY)); continue; }
        if (!/implausible|unknown_player|foreign key|violates|invalid input/i.test(err.message)) return false; // offline o. Ä.: später erneut
        console.warn('Gamefrens: result discarded', err.message);
      }
      write(read().filter(x => !same(x, e)));
    }
    return true;
  }

  let flushing = null;
  /** Überträgt alle offenen Ergebnisse. */
  function flush() {
    if (!flushing) flushing = sendQueue().finally(() => { flushing = null; });
    return flushing;
  }

  /**
   * Ergebnis einer Online-Partie melden (jeder meldet nur sein eigenes, je Partie einmal).
   * @param {string} game     'board' | 'baller' | 'turbo'
   * @param {{id: string}|null} player  angemeldeter Spieler; Gäste zählen nicht
   * @param {number} place    1 = gewonnen
   * @param {number} players  Teilnehmer mit Computer-Gegnern
   */
  function record(game, player, match, place, players) {
    if (!player || !match) return;
    const e = { game, player: player.id, match, place, players };
    if (!read().some(x => same(x, e))) write([...read(), e]);
    flush();
  }

  flush();
  window.addEventListener('online', flush);
  return { record, flush };
})();
