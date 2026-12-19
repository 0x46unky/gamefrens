// Verbindet alles: Menü mit Demo-Fahrt, Streckenwahl, Countdown, Spielschleife, Anzeigen, Ergebnis.
(() => {
  const APP_VERSION = 5; // bei jeder Veröffentlichung erhöhen (auch ?v= in index.html)
  const $ = id => document.getElementById(id);
  const LANG_KEY = 'frens.lang';
  const BEST_KEY = 'downhill.best2';    // { 'strecke.rN': { t: Sekunden, splits: [...], crashes } } – je Fassung der Strecke
  const SETUP_KEY = 'downhill.setup';

  // ---------- Sprache ----------
  let lang = localStorage.getItem(LANG_KEY) || ((navigator.language || '').toLowerCase().startsWith('de') ? 'de' : 'en');
  const t = (key, vars = {}) => (I18N[lang][key] || I18N.en[key] || key).replace(/\{(\w+)\}/g, (_, k) => vars[k] != null ? vars[k] : '');
  const trackName = def => def.name[lang] || def.name.en;
  function applyLang() {
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
    document.querySelectorAll('[data-i18n-title]').forEach(el => { el.title = t(el.dataset.i18nTitle); });
    document.querySelectorAll('[data-lang]').forEach(b => b.classList.toggle('active', b.dataset.lang === lang));
    showSetup();
    if (!$('ov-tracks').classList.contains('hidden')) renderTracks();
    if (resultShown) renderResult();
    if (!$('ov-board').classList.contains('hidden')) loadBoard();
    renderAccount();
    showMusic();
  }
  document.querySelectorAll('[data-lang]').forEach(b => b.addEventListener('click', () => {
    lang = b.dataset.lang;
    localStorage.setItem(LANG_KEY, lang);
    applyLang();
  }));

  // ---------- Gerät ----------
  const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  document.body.classList.toggle('touch', isTouch);
  const portrait = () => window.innerHeight > window.innerWidth;

  // ---------- Einstellungen und Bestzeiten ----------
  let setup = { track: TRACKS.DEFS[0].id };
  try { setup = { ...setup, ...(JSON.parse(localStorage.getItem(SETUP_KEY)) || {}) }; } catch (_) { /* Standard */ }
  if (!TRACKS.DEFS.some(d => d.id === setup.track)) setup.track = TRACKS.DEFS[0].id;
  const saveSetup = () => localStorage.setItem(SETUP_KEY, JSON.stringify(setup));
  const readBest = () => { try { return JSON.parse(localStorage.getItem(BEST_KEY)) || {}; } catch (_) { return {}; } };
  const revOf = id => TRACKS.byId(id).rev || 1;
  const bkey = id => `${id}.r${revOf(id)}`;
  /** Bestfahrt auf diesem Gerät (mit Zwischenzeiten). */
  const bestOf = id => readBest()[bkey(id)] || null;
  /** Angezeigte Bestzeit: beste aus diesem Browser und vom Server (andere Geräte, mit 📱/🖥️ dahinter). */
  function shownBest(id) {
    const loc = bestOf(id), on = Online.bestAll(id, revOf(id));
    if (on && (!loc || on.ms / 1000 < loc.t - 0.005)) return { t: on.ms / 1000, d: on.d };
    return loc ? { t: loc.t } : null;
  }
  const fmtBest = b => fmtTime(b.t) + (b.d && b.d !== Online.device ? (b.d === 'mobile' ? ' 📱' : ' 🖥️') : '');

  function fmtTime(sec) {
    const m = Math.floor(sec / 60), r = Math.floor((sec - m * 60) * 100) / 100;
    const txt = `${m}:${r.toFixed(2).padStart(5, '0')}`;
    return lang === 'de' ? txt.replace('.', ',') : txt;
  }
  const fmtDelta = d => (d >= 0 ? '+' : '−') + (lang === 'de' ? Math.abs(d).toFixed(2).replace('.', ',') : Math.abs(d).toFixed(2));
  const levelName = lv => t('levels').split('|')[lv - 1] || '';

  function showSetup() {
    const def = TRACKS.byId(setup.track), b = shownBest(def.id);
    $('track-name').textContent = trackName(def);
    $('menu-best').textContent = b ? fmtBest(b) : '–';
  }

  // ---------- Overlays ----------
  const overlays = ['ov-menu', 'ov-tracks', 'ov-pause', 'ov-over', 'ov-board', 'ov-demo'];
  function show(id) { overlays.forEach(o => $(o).classList.toggle('hidden', o !== id)); }
  let toastTimer = 0;
  function toast(msg, kind = '') {
    const el = $('toast');
    el.textContent = msg;
    el.className = `toast show ${kind}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.className = 'toast'; }, 1800);
  }

  // ---------- Musik an/aus (Menü und Pause) ----------
  const showMusic = () => document.querySelectorAll('[data-music]').forEach(b => b.classList.toggle('active', (b.dataset.music === 'on') === Music.enabled));
  document.querySelectorAll('[data-music]').forEach(b => b.addEventListener('click', () => {
    Music.enabled = b.dataset.music === 'on';
    showMusic();
    // im laufenden Rennen sofort an (pausiert, bis es weitergeht) bzw. aus
    if (Music.enabled && game && !demo && game.phase === 'play' && !resultShown) { Music.start(game.trackId); Music.pause(paused); }
  }));

  // ---------- Darstellung ----------
  const field = $('field');
  const glOk = Render.init($('gl'), $('hud'));
  if (!glOk) { $('menu-error').textContent = t('noWebgl'); $('btn-play').disabled = true; }
  function resize() {
    const r = field.getBoundingClientRect();
    Render.resize(Math.max(1, Math.round(r.width)), Math.max(1, Math.round(r.height)), window.devicePixelRatio || 1);
    checkRotate();
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 200));
  function setSky(track) {
    const s = track.theme.sky;
    field.style.background = `linear-gradient(180deg, ${s[0]} 0%, ${s[1]} 70%, ${track.theme.fog} 100%)`;
  }

  // ---------- Spiel ----------
  let game = null, demo = true, paused = false, resultShown = false, lastT = 0, demoEnd = 0;

  function newDemo() {
    game = Engine.create({ trackId: setup.track, demo: true });
    demo = true; demoEnd = 0;
    if (glOk) { Render.setTrack(game.track); Render.snap(); }
    setSky(game.track);
  }

  function startGame(trackId = setup.track) {
    if (!glOk) return;
    Sound.unlock();
    Music.stop();
    setup.track = trackId; saveSetup();
    game = Engine.create({ trackId });
    Render.setTrack(game.track); Render.snap();
    setSky(game.track);
    demo = false; paused = false; resultShown = false;
    Input.reset();
    show(null);
    $('hud-bar').classList.remove('hidden');
    $('count').classList.add('hidden');
    $('hud-delta').classList.add('hidden');
    document.body.classList.add('playing');
    if (isTouch) goFullscreen();
    setTimeout(resize, 50);
  }

  function toMenu() {
    paused = false; resultShown = false;
    document.body.classList.remove('playing');
    $('hud-bar').classList.add('hidden');
    $('count').classList.add('hidden');
    $('hud-delta').classList.add('hidden');
    Sound.setRoll(0, false, false);
    Music.stop();
    leaveGameScreen();
    showSetup();
    show('ov-menu');
    newDemo();
    setTimeout(resize, 50);
  }

  function setPause(on) {
    if (demo || !game || resultShown) return;
    paused = on;
    Music.pause(on);
    show(on ? 'ov-pause' : null);
    Input.reset();
    if (on) Sound.setRoll(0, false, false);
  }
  let rotatePaused = false;
  function checkRotate() {
    const need = isTouch && portrait() && !demo && !resultShown;
    $('ov-rotate').classList.toggle('hidden', !need);
    if (need && !paused) { paused = true; rotatePaused = true; Input.reset(); Music.pause(true); }
    if (!need && rotatePaused) { rotatePaused = false; if ($('ov-pause').classList.contains('hidden')) { paused = false; Music.pause(false); } }
  }

  // ---------- Vollbild (wie Ballerfrens) ----------
  const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
  const fsRequest = () => {
    const el = document.documentElement, req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!req) return Promise.resolve();
    try { return Promise.resolve(req.call(el, { navigationUI: 'hide' })).catch(() => {}); } catch (_) { return Promise.resolve(); }
  };
  const fsExit = () => {
    const ex = document.exitFullscreen || document.webkitExitFullscreen;
    if (ex) try { Promise.resolve(ex.call(document)).catch(() => {}); } catch (_) { /* egal */ }
  };
  let wakeLock = null;
  async function goFullscreen() {
    if (!fsEl()) await fsRequest();
    try { if (screen.orientation && screen.orientation.lock) await screen.orientation.lock('landscape'); } catch (_) { /* nicht möglich */ }
    try { if (navigator.wakeLock && !wakeLock) wakeLock = await navigator.wakeLock.request('screen'); } catch (_) { /* egal */ }
    setTimeout(resize, 300);
  }
  function leaveGameScreen() {
    try { if (wakeLock) wakeLock.release(); } catch (_) { /* egal */ }
    wakeLock = null;
    try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (_) { /* egal */ }
  }
  function showFsButton() {
    const can = !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
    $('btn-full').classList.toggle('hidden', !can);
    $('btn-full').textContent = fsEl() ? '🗗' : '⛶';
  }
  $('btn-full').addEventListener('click', () => { if (fsEl()) fsExit(); else fsRequest(); });
  document.addEventListener('fullscreenchange', () => { showFsButton(); setTimeout(resize, 150); });
  document.addEventListener('webkitfullscreenchange', () => { showFsButton(); setTimeout(resize, 150); });

  // ---------- Ereignisse ----------
  let deltaTimer = 0;
  function showDelta(d) {
    const el = $('hud-delta');
    el.textContent = fmtDelta(d);
    el.className = `hud-delta ${d <= 0 ? 'good' : 'bad'}`;
    clearTimeout(deltaTimer);
    deltaTimer = setTimeout(() => el.classList.add('hidden'), 2200);
  }
  function handleEvents(events) {
    if (glOk) Render.onEvents(game, events);
    for (const e of events) {
      if (e.type === 'land' && !demo) Sound.play.land(e.v);
      if (demo) continue;
      if (e.type === 'count') {
        const el = $('count');
        el.textContent = String(e.n);
        el.classList.toggle('hidden', e.n <= 0);
        if (e.n > 0) Sound.play.count(false);
      } else if (e.type === 'go') {
        const el = $('count');
        el.textContent = t('go'); el.classList.remove('hidden');
        Sound.play.count(true);
        Music.start(game.trackId);
        setTimeout(() => { if (game && game.phase !== 'count') el.classList.add('hidden'); }, 700);
      } else if (e.type === 'hop') Sound.play.hop();
      else if (e.type === 'crash') {
        Sound.play.crash();
        toast(t({ fall: 'crashFall', flip: 'crashFlip', edge: 'crashEdge' }[e.kind] || 'crashHead'), 'bad');
      } else if (e.type === 'cp') {
        Sound.play.cp();
        toast(t('cpToast', { n: e.n, time: fmtTime(e.time) }), 'good');
        const b = bestOf(game.trackId);
        if (b && b.splits && b.splits[e.n - 1] != null) showDelta(e.time - b.splits[e.n - 1]);
      } else if (e.type === 'finish') finish();
    }
  }

  let lastResult = null;
  function finish() {
    Sound.play.finish();
    Music.finish();
    const all = readBest(), k = bkey(game.trackId), oldLoc = all[k], shown = shownBest(game.trackId);
    if (!oldLoc || game.finish < oldLoc.t) {
      all[k] = { t: game.finish, splits: game.splits.slice(), crashes: game.crashes };
      localStorage.setItem(BEST_KEY, JSON.stringify(all));
    }
    const isBest = !shown || game.finish < shown.t;
    if (isBest && shown) Sound.play.best();
    if (shown) showDelta(game.finish - shown.t);
    lastResult = { track: game.trackId, time: game.finish, crashes: game.crashes, isBest, old: shown ? shown.t : null, online: '' };
    reportOnline(lastResult);
    resultShown = true;
    setTimeout(() => {
      if (!resultShown || demo) return;
      renderResult();
      show('ov-over');
      Sound.setRoll(0, false, false);
    }, 1400);
  }
  function renderResult() {
    if (!lastResult) return;
    const r = lastResult, def = TRACKS.byId(r.track);
    $('over-track').textContent = trackName(def);
    $('over-time').textContent = fmtTime(r.time);
    $('over-best').classList.toggle('hidden', !r.isBest);
    $('over-line').textContent = r.old != null && !r.isBest ? t('bestTime', { time: fmtTime(r.old) }) : '';
    $('over-crashes').textContent = r.crashes === 0 ? t('crashes0') : r.crashes === 1 ? t('crashes1') : t('crashesN', { n: r.crashes });
    $('over-online').textContent = r.online;
    const lv = Portrait.level(r.crashes);
    $('over-diag').textContent = t('diag').split('|')[lv];
    requestAnimationFrame(() => Portrait.show($('over-portrait'), r.crashes, TRACKS.get(r.track).theme));
    const k = TRACKS.DEFS.findIndex(d => d.id === r.track);
    $('btn-next').classList.toggle('hidden', k >= TRACKS.DEFS.length - 1);
  }

  // ---------- Anzeigen ----------
  function updateHud() {
    if (demo || !game) return;
    $('hud-time').textContent = fmtTime(game.finish != null ? game.finish : game.time);
    $('hud-cp').textContent = `${game.cp}/${game.track.cps.length - 1}`;
    const b = game.bike;
    $('hud-speed').textContent = String(Math.round(Math.hypot(b.vx, b.vy) * 3.6));
  }

  // ---------- Schleife ----------
  function loop(now) {
    const dt = Math.min(0.05, (now - (lastT || now)) / 1000);
    lastT = now;
    if (game) {
      const inp = demo ? Engine.autopilot(game) : Input.read();
      if (!paused) {
        // nach dem Ziel rollt das Rad bremsend aus
        const use = !demo && game.phase === 'done' ? { brake: true, lean: 0 } : inp;
        Engine.update(game, use, dt);
        handleEvents(game.events);
        game.events.length = 0;
        if (demo) {
          if (!demoEnd && (game.phase === 'done' || game.crashes > 5 || game.time > 200)) demoEnd = now + 2500;
          if (demoEnd && now > demoEnd) newDemo();
        }
      }
      if (glOk) Render.frame(game, { dt: paused ? 0 : dt, time: now / 1000 });
      updateHud();
      const b = game.bike;
      if (!demo && !paused) Sound.setRoll(Math.hypot(b.vx, b.vy), b.cR || b.cF, b.brake);
    }
    requestAnimationFrame(loop);
  }

  // ---------- Streckenwahl ----------
  function renderTracks() {
    const list = $('track-list');
    list.innerHTML = '';
    TRACKS.DEFS.forEach((def, k) => {
      const tr = TRACKS.get(def.id), th = tr.theme;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'track-card' + (def.id === setup.track ? ' chosen' : '');
      const view = document.createElement('div');
      view.className = 'tc-view';
      view.style.background = `linear-gradient(180deg, ${th.sky[0]}, ${th.sky[1]})`;
      const cv = document.createElement('canvas');
      cv.width = 600; cv.height = 120;
      const cx = cv.getContext('2d');
      // Berge im Hintergrund und Profil der Strecke in den Farben der Landschaft
      cx.fillStyle = th.far[1];
      cx.beginPath(); cx.moveTo(0, 120);
      for (let x = 0; x <= 600; x += 20) cx.lineTo(x, 40 + 25 * Math.abs(Math.sin(x * 0.013 + k) + 0.4 * Math.sin(x * 0.041)));
      cx.lineTo(600, 120); cx.fill();
      const prof = Render.buildProfile(tr), pc = prof.getContext('2d');
      pc.globalCompositeOperation = 'source-in';
      pc.fillStyle = th.grass; pc.fillRect(0, 0, prof.width, prof.height);
      cx.drawImage(prof, 0, 30, 600, 90);
      view.appendChild(cv);
      const info = document.createElement('div');
      info.className = 'tc-info';
      info.innerHTML = `<span class="tc-num">${k + 1}</span><b class="tc-name"></b>` +
        `<span class="tc-lvl lvl${def.level}"></span><span class="tc-meta"></span><span class="tc-best"></span>`;
      info.querySelector('.tc-name').textContent = trackName(def);
      info.querySelector('.tc-lvl').textContent = levelName(def.level);
      info.querySelector('.tc-meta').textContent = `${t('len', { n: Math.round(tr.finishX - tr.startX) })} · ${t('drop', { n: Math.round(tr.maxY - tr.minY) })}`;
      const sb = shownBest(def.id);
      info.querySelector('.tc-best').textContent = sb ? '⏱ ' + fmtBest(sb) : t('noBest');
      card.append(view, info);
      card.addEventListener('click', () => {
        setup.track = def.id; saveSetup();
        showSetup();
        newDemo();
        show('ov-menu');
      });
      list.appendChild(card);
    });
  }

  // ---------- Knöpfe ----------
  $('btn-play').addEventListener('click', () => startGame());
  $('btn-track').addEventListener('click', () => { renderTracks(); show('ov-tracks'); });
  $('btn-tracks-back').addEventListener('click', () => show('ov-menu'));
  $('btn-again').addEventListener('click', () => startGame(lastResult ? lastResult.track : setup.track));
  $('btn-next').addEventListener('click', () => {
    const k = TRACKS.DEFS.findIndex(d => d.id === (lastResult ? lastResult.track : setup.track));
    startGame(TRACKS.DEFS[Math.min(TRACKS.DEFS.length - 1, k + 1)].id);
  });
  $('btn-menu').addEventListener('click', toMenu);
  $('btn-quit').addEventListener('click', toMenu);
  $('btn-resume').addEventListener('click', () => { if (!(isTouch && portrait())) setPause(false); });
  $('btn-pause').addEventListener('click', () => setPause(true));
  const restart = () => { if (!demo && game) startGame(game.trackId); };
  $('btn-restart').addEventListener('click', restart);
  $('btn-restart-pause').addEventListener('click', restart);
  $('btn-rotate-quit').addEventListener('click', () => { rotatePaused = false; $('ov-rotate').classList.add('hidden'); toMenu(); });
  window.addEventListener('keydown', e => {
    if (e.code === 'KeyR' && !e.repeat && document.body.classList.contains('playing')) restart();
  });
  $('btn-mute').addEventListener('click', () => { $('btn-mute').textContent = Sound.toggle() ? '🔇' : '🔊'; });
  // Teile, die beim Sturz aufschlagen, machen „klonk“
  Render.hooks.bounce = (v, kind) => { if (!demo) Sound.play.clonk(v, kind); };
  $('btn-mute').textContent = Sound.muted ? '🔇' : '🔊';
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { setPause(true); Sound.setRoll(0, false, false); Music.pause(true); }
  });

  Input.init({
    padL: $('pad-left'), padR: $('pad-right'),
    buttons: { back: $('btn-back'), fwd: $('btn-fwd'), pedal: $('btn-pedal'), hop: $('btn-hop') },
  }, () => { if (paused) { if (!(isTouch && portrait())) setPause(false); } else setPause(true); });

  // für Tests im Browser (nur lesen)
  // ---------- Grußvideo ----------
  $('btn-demo').addEventListener('click', () => {
    Sound.unlock();
    show('ov-demo');
    Demo.start($('demo-canvas'), {
      title: t('demoTitle'), downhill: t('demoDownhill'), edition: 'EDITION 40', presents: t('demoPresents'), scroll: t('demoScroll'),
    }, () => { demoFs(false); show('ov-menu'); });
    demoFsIcon();
  });
  $('btn-demo-close').addEventListener('click', () => Demo.stop());
  // Vollbild nur fürs Video: echtes Vollbild für die Video-Fläche, sonst (iPhone) über die ganze Seite gelegt
  const demoOv = () => $('ov-demo');
  const demoIsFs = () => fsEl() === demoOv() || demoOv().classList.contains('pseudo-fs');
  function demoFsIcon() { $('btn-demo-full').textContent = demoIsFs() ? '🗗' : '⛶'; }
  function demoFs(on) {
    const el = demoOv(), req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (on) {
      if (req) {
        if (fsEl()) { fsExit(); setTimeout(() => demoFs(true), 200); return; }   // erst das Spiel-Vollbild verlassen
        Promise.resolve(req.call(el, { navigationUI: 'hide' })).catch(() => el.classList.add('pseudo-fs')).finally(demoFsIcon);
      } else el.classList.add('pseudo-fs');
    } else {
      if (fsEl() === el) fsExit();
      el.classList.remove('pseudo-fs');
    }
    demoFsIcon();
  }
  $('btn-demo-full').addEventListener('click', () => demoFs(!demoIsFs()));
  document.addEventListener('fullscreenchange', demoFsIcon);
  document.addEventListener('webkitfullscreenchange', demoFsIcon);
  $('ov-demo').addEventListener('click', e => { if (e.target === $('demo-canvas')) Demo.stop(); });
  window.addEventListener('keydown', e => {
    if (Demo.open && (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); e.stopImmediatePropagation(); Demo.stop(); }
  }, true);

  window.Downhillfrens = { get game() { return game; }, get demo() { return demo; } };

  // ---------- Online-Bestenliste (Supabase, siehe js/online.js) ----------
  /** Zielzeit melden und den Platz im Ergebnis zeigen. */
  async function reportOnline(r) {
    if (!Online.getPlayer()) { r.online = t('onlineNo'); renderResult(); return; }
    Online.submit(r.track, revOf(r.track), r.time, r.crashes);
    const ok = await Online.flush().catch(() => false);
    if (!ok) { r.online = t('onlineOff'); if (lastResult === r) renderResult(); return; }
    try {
      const me = await Online.myRank(r.track, revOf(r.track));
      if (me) r.online = t('onlineRank', { r: me.rank, n: me.total }) + (me.time_ms / 1000 < r.time - 0.005 ? ' · ' + t('onlineSlower', { time: fmtTime(me.time_ms / 1000) }) : '');
    } catch (_) { r.online = t('onlineOff'); }
    Online.syncBest().then(ch => { if (ch) showSetup(); }).catch(() => {});
    if (lastResult === r && resultShown) renderResult();
  }
  /** Bestfahrten aus dem Browser nachmelden, die dem Server fehlen (z. B. als Gast gefahren). */
  function submitLocalBests() {
    const all = readBest();
    for (const def of TRACKS.DEFS) { const b = all[bkey(def.id)]; if (b) Online.submit(def.id, revOf(def.id), b.t, b.crashes || 0); }
    Online.flush().catch(() => {});
  }
  function syncBest() {
    if (!Online.getPlayer()) return;
    Online.syncBest().then(ch => { submitLocalBests(); if (ch) showSetup(); }).catch(() => {});
  }

  const board = { track: setup.track, from: 'ov-menu' };
  function openBoard() {
    if (!demo && !paused && !resultShown) setPause(true);
    board.from = ['ov-menu', 'ov-pause', 'ov-over', 'ov-tracks'].find(o => !$(o).classList.contains('hidden')) || 'ov-menu';
    board.track = game && !demo ? game.trackId : setup.track;
    show('ov-board');
    loadBoard();
  }
  let boardReq = 0;
  async function loadBoard() {
    const def = TRACKS.byId(board.track), rev = revOf(def.id), req = ++boardReq;
    $('board-track').textContent = `${TRACKS.DEFS.indexOf(def) + 1}. ${trackName(def)}`;
    $('board-level').textContent = levelName(def.level);
    const list = $('board-list');
    list.innerHTML = `<li class="info">${t('boardLoading')}</li>`;
    $('board-me').textContent = '';
    try {
      const [rows, me] = await Promise.all([Online.leaderboard(def.id, rev, 30), Online.myRank(def.id, rev).catch(() => null)]);
      if (req !== boardReq) return;
      list.innerHTML = '';
      if (!rows || !rows.length) list.innerHTML = `<li class="info">${t('boardEmpty')}</li>`;
      const myName = (Online.getPlayer() || {}).name;
      (rows || []).forEach((r, i) => {
        const li = document.createElement('li');
        if (r.name === myName) li.className = 'me';
        li.innerHTML = '<span class="pl"></span><span class="dev"></span><span class="nm"></span><span class="sub"></span><span class="tm"></span>';
        li.querySelector('.pl').textContent = `${i + 1}.`;
        li.querySelector('.dev').textContent = r.device === 'mobile' ? '📱' : '🖥️';
        li.querySelector('.dev').title = t(r.device === 'mobile' ? 'devMobile' : 'devPc');
        li.querySelector('.nm').textContent = r.name;
        li.querySelector('.sub').textContent = r.crashes ? t('crashShort', { n: r.crashes }) : '';
        li.querySelector('.tm').textContent = fmtTime(r.time_ms / 1000);
        list.appendChild(li);
      });
      $('board-me').textContent = Online.getPlayer() ? (me ? t('myRank', { r: me.rank, n: me.total, time: fmtTime(me.time_ms / 1000) }) : t('myNone')) : '';
    } catch (_) {
      if (req === boardReq) list.innerHTML = `<li class="info">${t('boardErr')}</li>`;
    }
  }
  function closeBoard() { show(board.from); }
  $('btn-board').addEventListener('click', openBoard);
  $('btn-board-top').addEventListener('click', openBoard);
  $('btn-board-back').addEventListener('click', closeBoard);
  document.querySelectorAll('[data-board-step]').forEach(b => b.addEventListener('click', () => {
    const n = TRACKS.DEFS.length, k = TRACKS.DEFS.findIndex(d => d.id === board.track);
    board.track = TRACKS.DEFS[(k + Number(b.dataset.boardStep) + n) % n].id;
    loadBoard();
  }));

  // ---------- Spieler (Vorlage Snekfrens; ein Profil für alle Gamefrens-Spiele) ----------
  function renderAccount() {
    const p = Online.getPlayer();
    $('player-name').textContent = p ? p.name : t('guest');
    $('board-account').textContent = p ? '' : t('boardGuest');
  }
  function accountChanged() {
    renderAccount();
    if (!$('ov-board').classList.contains('hidden')) loadBoard();
    showSetup();
  }
  const dlgPlayer = $('dlg-player');
  function openPlayerDialog() {
    if (!demo && !paused && !resultShown) setPause(true);
    const p = Online.getPlayer();
    $('player-error').textContent = '';
    $('player-current').classList.toggle('hidden', !p);
    if (p) { $('player-current-name').textContent = p.name; $('player-code').value = p.id; }
    $('input-player-name').value = '';
    $('input-code').value = '';
    dlgPlayer.showModal();
  }
  function errorText(err) {
    if (/name_taken|duplicate/i.test(err.message)) return t('errTaken');
    if (/players_name_check|check constraint/i.test(err.message)) return t('errName');
    if (/unknown_code|invalid input syntax/i.test(err.message)) return t('errCode');
    return t('errNetwork');
  }
  function loggedIn(p) {
    dlgPlayer.close();
    syncBest();
    accountChanged();
    toast(t('welcome') + p.name, 'good');
  }
  $('btn-player').addEventListener('click', openPlayerDialog);
  $('form-register').addEventListener('submit', async e => {
    e.preventDefault();
    const name = $('input-player-name').value.trim();
    if (name.length < 2 || name.length > 20) { $('player-error').textContent = t('errName'); return; }
    try { loggedIn(await Online.register(name)); } catch (err) { $('player-error').textContent = errorText(err); }
  });
  $('form-login').addEventListener('submit', async e => {
    e.preventDefault();
    const code = $('input-code').value.trim();
    if (!code) return;
    try { loggedIn(await Online.login(code)); } catch (err) { $('player-error').textContent = errorText(err); }
  });
  $('btn-logout').addEventListener('click', () => { Online.clearPlayer(); dlgPlayer.close(); accountChanged(); });
  $('btn-copy-code').addEventListener('click', async () => {
    const p = Online.getPlayer();
    try { await navigator.clipboard.writeText(p.id); $('btn-copy-code').textContent = t('codeCopied'); } catch (_) { $('player-code').select(); }
    setTimeout(() => { $('btn-copy-code').textContent = t('copy'); }, 1500);
  });
  // in einem anderen Tab (anderes Spiel) an- oder abgemeldet
  window.addEventListener('storage', e => { if (e.key === 'frens.player') { syncBest(); accountChanged(); } });

  $('footer').textContent = `Schmidtis Downhillfrens v${APP_VERSION}`;
  showFsButton();
  applyLang();
  newDemo();
  resize();
  Online.flush().catch(() => {});
  syncBest();
  requestAnimationFrame(loop);
})();
