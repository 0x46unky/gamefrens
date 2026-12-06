// Statistik: gespielte Spiele, Siege, aktuelle und längste Siegesfolge.
const Stats = (() => {
  const KEY = 'wordler.stats.v1';
  const EMPTY = { played: 0, wins: 0, currentStreak: 0, maxStreak: 0 };

  function get() {
    try {
      return { ...EMPTY, ...JSON.parse(localStorage.getItem(KEY)) };
    } catch (_) {
      return { ...EMPTY };
    }
  }

  function save(s) {
    localStorage.setItem(KEY, JSON.stringify(s));
    return s;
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

  return { get, recordWin, recordLoss, reset, winPct };
})();
