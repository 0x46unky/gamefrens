// Verbindet alles: Start, Fortschritt, Ergebnis, letzte Läufe, Spieler und Bestenliste.
(() => {
  const APP_VERSION = 4;               // bei jeder Veröffentlichung erhöhen (auch ?v= in index.html)
  const LANG_KEY = 'frens.lang', HISTORY_KEY = 'bench.history', BEST_KEY = 'bench.best', LABEL_KEY = 'bench.label';
  const $ = id => document.getElementById(id);

  let lang = localStorage.getItem(LANG_KEY) || ((navigator.language || '').toLowerCase().startsWith('de') ? 'de' : 'en');
  const t = (key, vars = {}) => (I18N[lang][key] || I18N.en[key] || key).replace(/\{(\w+)\}/g, (_, k) => (vars[k] != null ? vars[k] : ''));
  const num = (n, digits = 0) => Number(n).toLocaleString(lang, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const readJSON = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch (_) { return fallback; } };

  let player = Online.getPlayer();
  let run = null, now = null;          // laufende Messung, gerade gerechnete Aufgabe
  let result = null, newBest = false;  // letztes Ergebnis
  let cells = {};                      // { id: { single: { ms, points }, multi: … } }
  let status = null;                   // Meldung zum Eintragen: [Text, Werte]
  let problem = null;
  let boardTab = Device.kind;

  // ---------- Anzeige ----------
  function show(view) { for (const v of ['start', 'run', 'result']) $('view-' + v).classList.toggle('hidden', v !== view); }

  function el(tag, text, cls) { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; }

  function renderTasks() {
    $('tasks').replaceChildren(...Tests.LIST.map(test => {
      const tr = el('tr', null, now && now.id === test.id ? 'run' : ''), name = el('td');
      name.append(el('b', t('t_' + test.id)), el('small', t('d_' + test.id)));
      tr.append(name);
      for (const mode of ['single', 'multi']) {
        const c = cells[test.id] && cells[test.id][mode], td = el('td');
        if (c) td.append(el('b', `${num(c.ms, c.ms < 100 ? 1 : 0)} ms`), el('small', `${num(c.points)} ${t('points')}`));
        else td.append(el('b', now && now.id === test.id && now.mode === mode ? '…' : '–'));
        tr.append(td);
      }
      return tr;
    }));
  }

  function renderRun() {
    if (!now) return;
    $('run-text').textContent = t(now.mode === 'single' ? 'running1' : 'runningN', { n: Device.threads, task: t('t_' + now.id) });
    $('run-bar').style.width = `${now.step / now.steps * 100}%`;
  }

  function renderResult() {
    if (!result) return;
    $('res-total').textContent = num(result.total);
    for (const k of ['single', 'multi', 'int', 'float']) $('res-' + k).textContent = num(result[k]);
    $('res-multi-label').textContent = t('multiN', { n: result.threads });
    $('res-best').textContent = newBest ? t('bestNew') : t('bestOld', { n: num(best()) });
    // Handys wechseln ständig Takt und Kern, da ist mehr Schwankung normal
    const phone = result.device === 'mobile';
    $('res-noisy').classList.toggle('hidden', result.spread <= (phone ? 30 : 12));
    $('res-noisy').textContent = t(phone ? 'noisyPhone' : 'noisyPc', { n: result.spread });
    $('form-submit').classList.toggle('hidden', !player || result.sent === true);
    $('submit-status').textContent = status ? t(status[0], status[1]) : player ? '' : t('needPlayer');
  }

  /** Bestwert dieses Geräts für die aktuelle Fassung der Aufgaben. */
  function best() { const b = readJSON(BEST_KEY, null); return b && b.rev === Tests.REV ? b.total : 0; }

  function renderHistory() {
    const list = readJSON(HISTORY_KEY, []).filter(r => r.rev === Tests.REV);
    $('history-box').classList.toggle('hidden', !list.length);
    $('history').replaceChildren(...list.map(r => {
      const tr = el('tr');
      tr.append(el('td', new Date(r.at).toLocaleString(lang, { dateStyle: 'short', timeStyle: 'short' })),
        el('td', num(r.total), 'num'), el('td', num(r.single), 'num'), el('td', num(r.multi), 'num'));
      return tr;
    }));
  }

  function applyTexts() {
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-i18n]').forEach(e => { e.textContent = t(e.dataset.i18n); });
    document.querySelectorAll('[data-i18n-title]').forEach(e => { e.title = t(e.dataset.i18nTitle); });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(e => { e.placeholder = t(e.dataset.i18nPlaceholder); });
    document.querySelectorAll('[data-lang]').forEach(b => b.classList.toggle('active', b.dataset.lang === lang));
    $('player-name').textContent = player ? player.name : t('guest');
    $('device').textContent = `${Device.kind === 'mobile' ? '📱' : '🖥️'} ${t(Device.kind)} · ${Device.threads === 1 ? t('cores1') : t('coresN', { n: Device.threads })} · ${Device.browser}`;
    $('run-error').textContent = problem ? t(problem[0], { ...problem[1], task: problem[1] && problem[1].id ? t('t_' + problem[1].id) : '' }) : '';
    renderTasks(); renderRun(); renderResult(); renderHistory();
    if ($('dlg-board').open) loadBoard();
  }
  document.querySelectorAll('[data-lang]').forEach(b => b.addEventListener('click', () => {
    lang = b.dataset.lang;
    localStorage.setItem(LANG_KEY, lang);
    applyTexts();
  }));

  // ---------- Messung ----------
  async function start() {
    if (run) return;
    cells = {}; now = null; status = null; problem = null; result = null;
    $('run-bar').style.width = '0';
    $('run-text').textContent = '';
    $('run-error').textContent = '';
    show('run');
    let lock = null;
    try {
      run = Bench.start({
        threads: Device.threads, url: `js/worker.js?v=${APP_VERSION}`,
        onStep(s) {
          if (!run) return;
          now = s;
          if (s.state === 'done') (cells[s.id] = cells[s.id] || {})[s.mode] = { ms: s.ms, points: s.points };
          renderTasks(); renderRun();
        },
      });
      const mine = run;
      if (navigator.wakeLock) navigator.wakeLock.request('screen').then(l => { if (run === mine) lock = l; else l.release(); }).catch(() => { /* nicht erlaubt */ });
      const r = await run.done;
      result = { ...r, device: Device.kind, browser: Device.browser };
      newBest = r.total > best();
      if (newBest) localStorage.setItem(BEST_KEY, JSON.stringify({ rev: r.rev, total: r.total }));
      const { rev, total, single, multi } = r;
      localStorage.setItem(HISTORY_KEY, JSON.stringify([{ at: Date.now(), rev, total, single, multi }, ...readJSON(HISTORY_KEY, [])].slice(0, 8)));
      show('result');
    } catch (err) {
      cells = {};
      const wrong = /checksum (\w+)/.exec(err.message);
      problem = err.message === 'cancel' ? null : err.message === 'hidden' ? ['errHidden'] : wrong ? ['errSum', { id: wrong[1] }] : ['errRun', { msg: err.message }];
      if (problem && problem[0] !== 'errHidden') console.warn('Benchfrens:', err);
      show('start');
    } finally {
      run = null; now = null;
      if (lock) lock.release();
      applyTexts();
    }
  }
  $('btn-start').addEventListener('click', start);
  $('btn-again').addEventListener('click', start);
  $('btn-cancel').addEventListener('click', () => run && run.cancel('cancel'));
  // im Hintergrund bremst der Browser – das Ergebnis wäre falsch
  document.addEventListener('visibilitychange', () => { if (document.hidden && run) run.cancel('hidden'); });

  // ---------- Eintragen ----------
  $('form-submit').addEventListener('submit', async e => {
    e.preventDefault();
    const r = result, label = $('input-label').value.trim();
    if (!r || !player || !label) return;
    localStorage.setItem(LABEL_KEY, label);
    $('btn-submit').disabled = true;
    status = ['submitting']; renderResult();
    let next;
    try {
      await Online.submit(player.id, { ...r, label });
      r.sent = true;
      next = ['submittedPlain'];
      try {
        const rows = await Online.leaderboard(r.rev, r.device);
        const i = rows.findIndex(x => x.name === player.name && x.label.toLowerCase() === label.toLowerCase());
        if (i >= 0) next = ['submitted', { rank: i + 1, total: rows.length, kind: t(r.device) }];
      } catch (_) { /* eingetragen, nur der Platz fehlt */ }
    } catch (err) {
      console.warn('Benchfrens: submit failed', err);
      next = [/too_fast/.test(err.message) ? 'tooFast' : /implausible|check constraint|violates/.test(err.message) ? 'implausible' : 'errNetwork'];
    }
    $('btn-submit').disabled = false;
    if (result === r) { status = next; renderResult(); }   // inzwischen kann ein neuer Lauf begonnen haben
  });

  // ---------- Spieler ----------
  const dlgPlayer = $('dlg-player');
  function setPlayer(p) { player = p; status = null; applyTexts(); }
  function errorText(err) {
    if (/name_taken|duplicate/i.test(err.message)) return t('errTaken');
    if (/players_name_check|check constraint/i.test(err.message)) return t('errName');
    if (/unknown_code|invalid input syntax/i.test(err.message)) return t('errCode');
    return t('errNetwork');
  }
  $('btn-player').addEventListener('click', () => {
    $('player-error').textContent = '';
    $('player-current').classList.toggle('hidden', !player);
    if (player) { $('player-current-name').textContent = player.name; $('player-code').value = player.id; }
    $('input-name').value = '';
    $('input-code').value = '';
    dlgPlayer.showModal();
  });
  async function enter(promise) {
    try { const p = await promise; dlgPlayer.close(); setPlayer(p); } catch (err) { $('player-error').textContent = errorText(err); }
  }
  $('form-register').addEventListener('submit', e => {
    e.preventDefault();
    const name = $('input-name').value.trim();
    if (name.length < 2 || name.length > 20) { $('player-error').textContent = t('errName'); return; }
    enter(Online.register(name));
  });
  $('form-login').addEventListener('submit', e => {
    e.preventDefault();
    const code = $('input-code').value.trim();
    if (code) enter(Online.login(code));
  });
  $('btn-logout').addEventListener('click', () => { Online.clearPlayer(); dlgPlayer.close(); setPlayer(null); });
  $('btn-copy-code').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(player.id); $('btn-copy-code').textContent = t('copied'); } catch (_) { $('player-code').select(); }
    setTimeout(() => { $('btn-copy-code').textContent = t('copy'); }, 1500);
  });
  window.addEventListener('storage', e => { if (e.key === Online.FRENS_KEY) setPlayer(Online.getPlayer()); });

  // ---------- Bestenliste ----------
  async function loadBoard() {
    const tab = boardTab;
    document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    $('board-body').replaceChildren();
    $('board-status').textContent = t('boardLoading');
    try {
      const rows = await Online.leaderboard(Tests.REV, tab);
      if (tab !== boardTab) return;
      $('board-status').textContent = rows.length ? (player ? '' : t('boardGuest')) : t('boardEmpty');
      $('board-body').replaceChildren(...rows.map((r, i) => {
        const tr = el('tr', null, player && r.name === player.name ? 'me' : ''), who = el('td', r.name);
        const system = `${r.browser} · ${r.threads === 1 ? t('cores1') : t('coresN', { n: r.threads })}`;
        // schmale Handys: Gerät unter dem Namen, Werte für einen und alle Kerne unter den Punkten statt in eigenen Spalten
        who.append(el('small', r.label, 'narrow'), el('small', system, 'narrow'));
        const device = el('td', r.label, 'wide left');
        device.append(el('small', system));
        const total = el('td', null, 'num');
        total.append(el('b', num(r.total)), el('small', `${t('oneCore')}: ${num(r.single)}`, 'narrow'), el('small', `${t('allCores')}: ${num(r.multi)}`, 'narrow'));
        tr.append(el('td', i + 1), who, device, total, el('td', num(r.single), 'num wide'), el('td', num(r.multi), 'num wide'));
        return tr;
      }));
    } catch (err) {
      console.warn('Benchfrens: leaderboard failed', err);
      if (tab === boardTab) $('board-status').textContent = t('errNetwork');
    }
  }
  $('btn-board').addEventListener('click', () => { $('dlg-board').showModal(); loadBoard(); });
  document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => { boardTab = b.dataset.tab; loadBoard(); }));

  // ---------- Start ----------
  $('input-label').value = localStorage.getItem(LABEL_KEY) || '';
  if (!$('input-label').value) Device.label().then(l => { if (!$('input-label').value) $('input-label').value = l; });
  $('footer').textContent = `Benchfrens v${APP_VERSION}`;
  applyTexts();
})();
