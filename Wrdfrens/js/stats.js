// Statistik: gespielte Spiele, Siege, aktuelle und längste Siegesfolge.
// Getrennt je Spieler (Gast oder angemeldeter Spieler) und je Sprache.
const Stats = (() => {
  const BASE_KEY = 'wordler.stats.v1';
  const EMPTY = { played: 0, wins: 0, currentStreak: 0, maxStreak: 0 };
  let key = BASE_KEY;

  /** playerId === null: Gast. Gast-Englisch nutzt den ursprünglichen Schlüssel weiter. */
  function setScope(playerId, lang) {
    if (playerId) key = `${BASE_KEY}.p.${playerId}.${lang}`;
    else key = lang === 'en' ? BASE_KEY : `${BASE_KEY}.${lang}`;
  }

  function get() {
    try {
      return { ...EMPTY, ...JSON.parse(localStorage.getItem(key)) };
    } catch (_) {
      return { ...EMPTY };
    }
  }

  function save(s) {
    localStorage.setItem(key, JSON.stringify(s));
    return s;
  }

  /** Übernimmt die Werte vom Server (Antwort von my_stats). */
  function setFromServer(row) {
    return save({
      played: Number(row.played), wins: Number(row.wins),
      currentStreak: Number(row.current_streak), maxStreak: Number(row.max_streak),
    });
  }

  function recordWin() {
    const s = get();
    s.played++;
    s.wins++;
    s.currentStreak++;
    s.maxStreak = Math.max(s.maxStreak, s.currentStreak);
    return save(s);
  }

  function recordLoss() {
    const s = get();
    s.played++;
    s.currentStreak = 0;
    return save(s);
  }

  const reset = () => save({ ...EMPTY });

  const winPct = s => (s.played ? Math.round((s.wins / s.played) * 100) : 0);

  return { setScope, get, setFromServer, recordWin, recordLoss, reset, winPct };
})();
