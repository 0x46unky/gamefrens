// Oberfläche: verbindet Lauf, Zeichnen, Eingabe, Geister und Bestenliste.
(() => {
  const APP_VERSION = 1; // bei jeder Veröffentlichung erhöhen (auch ?v= in index.html)
  const LANG_KEY = 'jump.lang';
  const LOCAL_KEY = 'jump.local';       // + .<spieler|guest>
  const GHOSTS_KEY = 'jump.ghosts';     // Geister zeigen an/aus
  const STEP_MS = 1000 / RULES.TPS;
  const DYING_MS = 750;

  const $ = id => document.getElementById(id);
  const canvas = $('board');

  const storedLang = localStorage.getItem(LANG_KEY);
  let lang = storedLang ? (storedLang === 'de' ? 'de' : 'en')
    : ((navigator.language || '').toLowerCase().startsWith('de') ? 'de' : 'en');
  let player = Online.getPlayer();      // { id, name } oder null (Gast)

  // mode: menu | ready | play | paused | dying | over
  let mode = 'menu';
  let kind = 'daily';                   // daily | endless
  let runDay = null;                    // Datum des laufenden Tageslaufs
  let run = null;
  let ghosts = [];                      // { run, name, color, passed }
  let ghostCache = { day: null, list: [] };
  let acc = 0;
  let squash = 0;
  let dyingSince = 0;
  let lastMeter = 0;
  let toastTimer = null;
  let boardTab = 'daily';
  let idleRun = new Run(seedFrom('jumpfrens-menu'));

  const t = (key, vars = {}) => String(I18N[lang][key] ?? key).replace(/\{(\w+)\}/g, (_, v) => vars[v] ?? '');
  const fmt = n => Number(n || 0).toLocaleString(lang === 'de' ? 'de-DE' : 'en-GB');
  const randomSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];

  /** Heutiges Datum in Berlin als JJJJ-MM-TT (gleiche Strecke für alle, egal wo). */
  function today() {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(new Date());
    const get = type => parts.find(p => p.type === type).value;
    return `${get('year')}-${get('month')}-${get('day')}`;
  }
  const dailySeed = day => seedFrom('jumpfrens-' + day);

  // ---------- Lokale Statistik ----------
  const localKey = () => `${LOCAL_KEY}.${player ? player.id : 'guest'}`;
  function getLocal() {
    const base = { best: 0, bestDist: 0, games: 0, day: null, dayBest: 0, dayBestDist: 0, ghost: null };
    try { return { ...base, ...JSON.parse(localStorage.getItem(localKey())) }; } catch (_) { return base; }
  }
  const saveLocal = s => localStorage.setItem(localKey(), JSON.stringify(s));
  /** Tageswerte nur, wenn sie von heute sind. */
  function dayStats(s, day) {
    return s.day === day ? { best: s.dayBest, dist: s.dayBestDist } : { best: 0, dist: 0 };
  }

  function renderStats() {
    const s = getLocal();
    $('stat-today').textContent = fmt(dayStats(s, today()).best);
    $('stat-best').textContent = fmt(s.best);
    $('stat-games').textContent = fmt(s.games);
  }

  async function syncStats() {
    if (!player) return;
    const id = player.id;
    const day = today();
    try {
      await Online.flush();
      const row = await Online.myBest(id, day);
      if (!row || !player || player.id !== id) return;
      const s = getLocal();
      s.best = Math.max(s.best, Number(row.best));
      s.games = Math.max(s.games, Number(row.games));
      if (s.day !== day) { s.day = day; s.dayBest = 0; s.dayBestDist = 0; }
      s.dayBest = Math.max(s.dayBest, Number(row.today));
      saveLocal(s);
      renderStats();
    } catch (err) {
      console.warn('Jumpfrens: stats sync failed', err);
    }
  }

  // ---------- Geister ----------
  async function loadGhosts() {
    const day = today();
    try {
      const list = await Online.ghosts(day, 6);
      ghostCache = { day, list: Array.isArray(list) ? list : [] };
    } catch (err) {
      console.warn('Jumpfrens: ghosts failed', err);
      if (ghostCache.day !== day) ghostCache = { day, list: [] };
    }
    renderGhostInfo();
  }

  /** Geister für den Tageslauf: beste Läufe des Tages, dazu der eigene beste (auch als Gast). */
  function ghostList(day) {
    const list = ghostCache.day === day ? ghostCache.list.map(g => ({ ...g })) : [];
    const own = getLocal().ghost;
    const myName = player ? player.name : null;
    const mine = list.find(g => g.name === myName);
    if (own && own.day === day && Array.isArray(own.inputs)) {
      if (mine) { if (own.score > mine.score) { mine.inputs = own.inputs; mine.score = own.score; } }
      else list.push({ name: myName || t('you'), score: own.score, distance: own.distance, inputs: own.inputs, own: true });
    }
    for (const g of list) if (g.name === myName) g.own = true;
    return list.sort((a, b) => b.score - a.score).slice(0, 7);
  }

  function renderGhostInfo() {
    const n = ghostList(today()).length;
    $('ghost-info').textContent = n ? `(${t('ghostsLoaded', { n })})` : `(${t('ghostsNone')})`;
  }

  // ---------- Texte ----------
  function applyTexts() {
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
    document.querySelectorAll('[data-i18n-title]').forEach(el => { el.title = t(el.dataset.i18nTitle); });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(el => { el.placeholder = t(el.dataset.i18nPlaceholder); });
    $('player-name').textContent = player ? player.name : t('guest');
    document.querySelectorAll('.lang-switch button').forEach(b => b.classList.toggle('active', b.dataset.lang === lang));
    const d = new Date(today() + 'T12:00:00');
    $('daily-date').textContent = d.toLocaleDateString(lang === 'de' ? 'de-DE' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
    renderGhostInfo();
    if (mode === 'ready') readyBanner();
  }

  function toast(text, bad = false) {
    const el = $('toast');
    el.textContent = text;
    el.classList.toggle('bad', bad);
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 1600);
  }

  function banner(text) {
    const el = $('ov-banner');
    el.textContent = text || '';
    el.classList.toggle('hidden', !text);
  }
  const readyBanner = () => banner(`${t('ready')}\n${t('readyHint')}`);

  const OVERLAYS = ['ov-menu', 'ov-pause', 'ov-over'];
  function showOverlay(id) {
    for (const o of OVERLAYS) $(o).classList.toggle('hidden', o !== id);
    if (!id && document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }

  // ---------- Größe ----------
  function layout() {
    const top = document.querySelector('.topbar').offsetHeight;
    const hud = document.querySelector('.hud').offsetHeight;
    const touch = document.querySelector('.touch');
    const touchH = getComputedStyle(touch).display === 'none' ? 0 : touch.offsetHeight + 10;
    const availH = window.innerHeight - top - hud - touchH - 70;
    const availW = Math.min(1100, window.innerWidth - 20);
    let h = Math.max(170, Math.min(availH, availW / 1.33, 540));
    let w = Math.min(availW, h * 2.1);
    h = Math.min(h, w / 1.33);
    // freie Höhe (vor allem im Hochformat) wird Himmel über der Strecke – dort ist auch Platz fürs Menü
    const total = Math.max(h, Math.min(availH, w * 1.5, h + 220));
    Render.setup(canvas, Math.floor(w), Math.floor(total), Math.floor(h));
    draw(0);
  }

  // ---------- Zeichnen ----------
  function draw(dt) {
    const r = run || idleRun;
    const s = getLocal();
    const best = kind === 'daily' ? dayStats(s, runDay || today()).dist : s.bestDist;
    Render.draw(r, run ? ghosts : [], {
      now: performance.now(), dt, best: run ? best : 0, bestLabel: t('bestLabel'),
      squash, labelGhosts: true, hidePlayer: !run, blink: mode === 'ready' && (performance.now() % 3000) < 140,
    });
    $('val-score').textContent = fmt(r === run ? run.score : 0);
    $('val-meters').textContent = fmt(r === run ? run.distance : 0);
    $('val-coins').textContent = fmt(r === run ? run.coins : 0);
    $('val-speed').textContent = r === run ? `${Math.round(run.speed / RULES.UNIT_PER_M * 3.6)} km/h` : '–';
  }

  // ---------- Ablauf ----------
  function newRun(k) {
    kind = k;
    runDay = k === 'daily' ? today() : null;
    run = new Run(k === 'daily' ? dailySeed(runDay) : randomSeed());
    ghosts = [];
    if (k === 'daily' && $('chk-ghosts').checked) {
      ghostList(runDay).forEach((g, i) => {
        ghosts.push({
          run: new Run(run.seed, g.inputs.map(Number)), name: g.own ? t('you') : g.name,
          color: PLAYER_COLORS[1 + (i % (PLAYER_COLORS.length - 1))], own: !!g.own, passed: false,
        });
      });
    }
    acc = 0;
    squash = 0;
    lastMeter = 0;
    mode = 'ready';
    showOverlay(null);
    readyBanner();
    Input.enable(true);
    draw(0);
  }

  function begin() {
    run.start();
    for (const g of ghosts) g.run.start();
    mode = 'play';
    banner('');
    Sound.play.go();
  }

  function togglePause() {
    if (mode === 'play') {
      mode = 'paused';
      if (run.held) run.release();
      Input.enable(false);
      showOverlay('ov-pause');
    } else if (mode === 'paused') {
      mode = 'play';
      acc = 0;
      showOverlay(null);
      Input.enable(true);
    }
  }

  function toMenu() {
    mode = 'menu';
    run = null;
    ghosts = [];
    Input.enable(false);
    banner('');
    showOverlay('ov-menu');
    renderGhostInfo();
    draw(0);
  }

  function handleEvents() {
    for (const e of run.events) {
      switch (e.type) {
        case 'jump': Sound.play.jump(); squash = -0.6; break;
        case 'djump':
          Sound.play.djump(); squash = -0.7;
          Render.burst(run.x + RULES.SIZE / 2, run.p.y, '#e6dcf7', 6, 0.7);
          break;
        case 'land':
          Sound.play.land(); squash = 0.7;
          Render.burst(run.x + 4, run.p.y, 'rgba(167,123,243,.8)', 4, 0.5);
          break;
        case 'coin': Sound.play.coin(); Render.burst(run.x + RULES.SIZE, run.p.y - 10, '#f4b942', 5, 0.6); break;
        case 'die': break;
      }
    }
    run.events.length = 0;
    for (const g of ghosts) g.run.events.length = 0;
  }

  function stepAll() {
    run.step();
    for (const g of ghosts) {
      g.run.step();
      if (!g.passed && g.run.status === 'dead' && run.status === 'playing' && run.x > g.run.x + RULES.SIZE) {
        g.passed = true;
        if (!g.own) { toast(t('passed', { name: g.name })); Sound.play.pass(); }
      }
    }
    handleEvents();
    const m = Math.floor(run.distance / 100);
    if (m > lastMeter) { lastMeter = m; Sound.play.meter(); }
  }

  function onDeath() {
    mode = 'dying';
    dyingSince = performance.now();
    Input.enable(false);
    Sound.play.die();
    Render.burst(run.x + RULES.SIZE / 2, Math.min(run.p.y, RULES.H) - 10, '#7bd389', 14, 1.2);
  }

  function gameOver() {
    mode = 'over';
    const s = getLocal();
    const score = run.score;
    let isBest = false;
    s.games++;
    if (kind === 'daily') {
      if (s.day !== runDay) { s.day = runDay; s.dayBest = 0; s.dayBestDist = 0; }
      isBest = score > s.dayBest;
      if (isBest) {
        s.dayBest = score;
        s.dayBestDist = run.distance;
        s.ghost = { day: runDay, inputs: run.inputs.slice(), score, distance: run.distance };
      }
    } else {
      isBest = score > s.best;
      if (isBest) { s.best = score; s.bestDist = run.distance; }
    }
    saveLocal(s);
    renderStats();

    const causes = { wall: 'causeWall', spike: 'causeSpike', fall: 'causeFall' };
    $('final-cause').textContent = t(causes[run.cause] || 'gameOver');
    $('final-score').textContent = fmt(score);
    $('final-best').textContent = t(kind === 'daily' ? 'newDayBest' : 'newBest');
    $('final-best').classList.toggle('hidden', !isBest || score === 0);
    $('final-info').textContent = `${fmt(run.distance)} m · ${fmt(run.coins)} ${t('coins')}`;
    if (isBest && score > 0) Sound.play.best();

    // Tageslauf: Platz unter den Geistern
    const list = $('final-ghosts');
    list.innerHTML = '';
    const others = ghosts.filter(g => !g.own);
    list.classList.toggle('hidden', !others.length);
    if (others.length) {
      const rows = others.map(g => ({ name: g.name, dist: g.run.distance, score: g.run.score, color: g.color }));
      rows.push({ name: t('you'), dist: run.distance, score, color: PLAYER_COLORS[0], me: true });
      rows.sort((a, b) => b.score - a.score);
      for (const r of rows) {
        const li = document.createElement('li');
        li.style.setProperty('--c', r.color);
        if (r.me) li.className = 'me';
        const dot = document.createElement('span');
        dot.className = 'dot';
        li.append(dot, document.createTextNode(`${r.name} · ${fmt(r.score)}`));
        list.appendChild(li);
      }
    }

    showOverlay('ov-over');
    setTimeout(() => { if (mode === 'over') $('btn-again').focus(); }, 900);

    if (player && score > 0) {
      const id = player.id;
      const day = runDay;
      Online.submitScore(id, {
        score, distance: run.distance, coins: run.coins, time: run.timeMs,
        day, inputs: day ? run.inputs.slice() : null,
      }).then(ok => {
        $('final-info').textContent += ' · ' + t(ok ? 'scoreSaved' : 'scoreQueued');
        if (ok) { syncStats(); if (day) loadGhosts(); }
      });
    }
  }

  // ---------- Spielschleife ----------
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(100, now - last);
    last = now;
    if (mode === 'play') {
      acc += dt;
      let n = 0;
      while (acc >= STEP_MS && n < 40 && run.status === 'playing') { stepAll(); acc -= STEP_MS; n++; }
      if (run.status === 'dead') onDeath();
    } else if (mode === 'dying' && now - dyingSince > DYING_MS) {
      gameOver();
    } else if (mode === 'menu') {
      // Hintergrund im Menü: läuft langsam vor sich hin
      idleRun.x += dt * 0.06;
      idleRun.generate();
    }
    squash *= Math.pow(0.86, dt / 16);
    draw(dt);
    requestAnimationFrame(frame);
  }

  Input.setHandlers({
    press: () => {
      if (mode === 'ready') begin();
      else if (mode === 'play') run.press();
    },
    release: () => { if (mode === 'play') run.release(); },
    pause: () => togglePause(),
  });
  Input.bindPad($('well'));

  // ---------- Bedienelemente ----------
  $('btn-daily').addEventListener('click', () => newRun('daily'));
  $('btn-endless').addEventListener('click', () => newRun('endless'));
  $('btn-again').addEventListener('click', () => newRun(kind));
  $('btn-menu').addEventListener('click', toMenu);
  $('btn-resume').addEventListener('click', togglePause);
  $('btn-quit').addEventListener('click', toMenu);
  $('btn-touch-pause').addEventListener('click', () => togglePause());
  // Klicks auf Knöpfe im Overlay sollen keinen Sprung auslösen
  document.querySelectorAll('.overlay').forEach(o => o.addEventListener('pointerdown', e => e.stopPropagation()));

  $('chk-ghosts').checked = localStorage.getItem(GHOSTS_KEY) !== '0';
  $('chk-ghosts').addEventListener('change', () => localStorage.setItem(GHOSTS_KEY, $('chk-ghosts').checked ? '1' : '0'));

  $('btn-mute').addEventListener('click', () => {
    Sound.toggle();
    $('btn-mute').textContent = Sound.muted ? '🔇' : '🔊';
  });
  $('btn-mute').textContent = Sound.muted ? '🔇' : '🔊';
  document.addEventListener('pointerdown', () => Sound.unlock(), { once: true });
  document.addEventListener('keydown', () => Sound.unlock(), { once: true });

  document.querySelectorAll('.lang-switch button').forEach(b => b.addEventListener('click', () => {
    lang = b.dataset.lang;
    localStorage.setItem(LANG_KEY, lang);
    applyTexts();
    renderStats();
  }));

  document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'play') togglePause(); });
  window.addEventListener('resize', layout);
  window.addEventListener('online', () => Online.flush());

  // ---------- Spieler ----------
  const dlgPlayer = $('dlg-player');
  function openPlayerDialog() {
    $('player-error').textContent = '';
    $('player-current').classList.toggle('hidden', !player);
    if (player) {
      $('player-current-name').textContent = player.name;
      $('player-code').value = player.id;
    }
    $('input-name').value = '';
    $('input-code').value = '';
    dlgPlayer.showModal();
  }

  function setPlayer(p) {
    player = p;
    applyTexts();
    renderStats();
    syncStats();
  }

  function errorText(err) {
    if (/name_taken|duplicate/i.test(err.message)) return t('errTaken');
    if (/players_name_check|check constraint/i.test(err.message)) return t('errName');
    if (/unknown_code|invalid input syntax/i.test(err.message)) return t('errCode');
    return t('errNetwork');
  }

  $('btn-player').addEventListener('click', openPlayerDialog);
  $('form-register').addEventListener('submit', async e => {
    e.preventDefault();
    const name = $('input-name').value.trim();
    if (name.length < 2 || name.length > 20) { $('player-error').textContent = t('errName'); return; }
    try {
      const p = await Online.register(name);
      dlgPlayer.close();
      setPlayer(p);
      toast(t('welcome') + p.name);
    } catch (err) {
      $('player-error').textContent = errorText(err);
    }
  });
  $('form-login').addEventListener('submit', async e => {
    e.preventDefault();
    const code = $('input-code').value.trim();
    if (!code) return;
    try {
      const p = await Online.login(code);
      dlgPlayer.close();
      setPlayer(p);
      toast(t('welcome') + p.name);
    } catch (err) {
      $('player-error').textContent = errorText(err);
    }
  });
  $('btn-logout').addEventListener('click', () => {
    Online.clearPlayer();
    dlgPlayer.close();
    setPlayer(null);
  });
  $('btn-copy-code').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(player.id); $('btn-copy-code').textContent = t('copied'); }
    catch (_) { $('player-code').select(); }
    setTimeout(() => { $('btn-copy-code').textContent = t('copy'); }, 1500);
  });

  // ---------- Bestenliste ----------
  const dlgBoard = $('dlg-board');
  async function loadBoard() {
    document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === boardTab));
    const head = $('board-head');
    const body = $('board-body');
    const status = $('board-status');
    const cols = ['#', t('name'), t('score'), t('meters'), t('coins'), t('runs')];
    head.innerHTML = '<tr>' + cols.map(() => '<th></th>').join('') + '</tr>';
    [...head.querySelectorAll('th')].forEach((th, i) => { th.textContent = cols[i]; });
    body.innerHTML = '';
    status.textContent = t('boardLoading');
    const tab = boardTab;
    try {
      const rows = tab === 'daily' ? await Online.dailyLeaderboard(today()) : await Online.leaderboard();
      if (tab !== boardTab) return;
      status.textContent = rows.length ? (player ? '' : t('boardGuest')) : t('boardEmpty');
      rows.forEach((r, i) => {
        const tr = document.createElement('tr');
        if (player && r.name === player.name) tr.className = 'me';
        for (const v of [i + 1, r.name, fmt(r.score), fmt(r.distance), fmt(r.coins), fmt(r.games)]) {
          const td = document.createElement('td');
          td.textContent = v;
          tr.appendChild(td);
        }
        body.appendChild(tr);
      });
    } catch (err) {
      console.warn('Jumpfrens: leaderboard failed', err);
      if (tab === boardTab) status.textContent = t('errNetwork');
    }
  }
  $('btn-board').addEventListener('click', () => { dlgBoard.showModal(); loadBoard(); });
  document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => {
    boardTab = b.dataset.tab;
    loadBoard();
  }));

  // Pause, wenn ein Dialog aufgeht
  $('btn-player').addEventListener('click', () => { if (mode === 'play') togglePause(); });
  $('btn-board').addEventListener('click', () => { if (mode === 'play') togglePause(); });

  // ---------- Start ----------
  $('footer').textContent = `Jumpfrens v${APP_VERSION}`;
  applyTexts();
  renderStats();
  showOverlay('ov-menu');
  layout();
  syncStats();
  loadGhosts();
  requestAnimationFrame(frame);
})();
