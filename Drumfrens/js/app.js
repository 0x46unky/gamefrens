// Oberfläche und Ablauf: Start → Intro-Video → Menü → Spiel → Ergebnis.
(() => {
  const APP_VERSION = 19; // bei jeder Veröffentlichung erhöhen (auch ?v= in index.html)
  const $ = id => document.getElementById(id);
  const LANG_KEY = 'frens.lang', SET_KEY = 'drum.settings', BEST_KEY = 'drum.best';
  let lang = localStorage.getItem(LANG_KEY) || ((navigator.language || '').toLowerCase().startsWith('de') ? 'de' : 'en');
  const t = (key, vars = {}) => (I18N[lang][key] ?? I18N.en[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
  const LOOK = { slow: 2.0, normal: 1.6, fast: 1.25 };

  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (_) { return d; } };
  const set = Object.assign({ song: 'spotlight', diff: 'easy', speed: 'normal', offset: 0 }, load(SET_KEY, {}));
  const best = load(BEST_KEY, {});
  const saveSet = () => localStorage.setItem(SET_KEY, JSON.stringify(set));

  const field = $('field'), glc = $('gl'), ovc = $('ov'), hwc = $('hw');
  let state = 'start', game = null, raf = 0, touch = false, lastHits = [];

  // ---------- Sprache ----------
  function applyLang() {
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
    document.querySelectorAll('[data-i18n-title]').forEach(el => { el.title = t(el.dataset.i18nTitle); });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(el => { el.placeholder = t(el.dataset.i18nPlaceholder); });
    document.querySelectorAll('[data-lang]').forEach(b => b.classList.toggle('active', b.dataset.lang === lang));
    Highway.labels = {
      perfect: t('perfectPop'), good: t('goodPop'), ok: t('okPop'), miss: t('missPop'), lanes: t('lanes').split('|'),
      keys: ['A · ←', 'S · ↓', 'D · →', 'W', 'E'], combo: t('combo'), score: t('score'), groove: t('groove'), locale: lang === 'de' ? 'de-DE' : 'en-US',
    };
    renderSongs();
    if (state === 'result' && $('ov-board').classList.contains('hidden')) showResult(lastResult);
    if (!$('ov-board').classList.contains('hidden')) loadBoard();
    renderAccount();
  }
  document.querySelectorAll('[data-lang]').forEach(b => b.addEventListener('click', () => {
    lang = b.dataset.lang; localStorage.setItem(LANG_KEY, lang); applyLang();
  }));

  // ---------- Ton, Vollbild ----------
  const muteIcon = () => { $('btn-mute').textContent = Sound.muted ? '🔇' : '🔊'; };
  $('btn-mute').addEventListener('click', () => { Sound.toggle(); muteIcon(); });
  const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
  const canFs = !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
  if (canFs) $('btn-full').classList.remove('hidden');
  $('btn-full').addEventListener('click', () => {
    if (fsEl()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    else { const el = document.documentElement; (el.requestFullscreen || el.webkitRequestFullscreen).call(el); }
  });

  // ---------- Qualität (passt sich an langsame Geräte an) ----------
  // 2 = alles, 1 = ohne Weichzeichner-Schatten und Pixeldichte ≤ 1,5, 0 = Pixeldichte 1, schlichte Bühne, Intro 180 Zeilen.
  // Wird es zu langsam, geht es eine Stufe runter; die Stufe wird gespeichert.
  const Q_KEY = 'drum.quality';
  let quality = +(localStorage.getItem(Q_KEY) ?? (matchMedia('(pointer: coarse)').matches ? 1 : 2));
  if (!(quality >= 0 && quality <= 2)) quality = 1;
  function applyQuality() { Highway.quality = quality; Intro.quality(quality); }
  function lower() {
    if (quality <= 0) return;
    quality--; localStorage.setItem(Q_KEY, quality);
    applyQuality(); resize();
  }
  /** Misst Abstände gezeichneter Bilder; ist der Schnitt über limit ms, eine Stufe runter. */
  function meter(limit, n) {
    let last = 0, sum = 0, cnt = 0;
    return {
      reset() { last = 0; sum = 0; cnt = 0; },
      tick(ms) {
        const d = last ? ms - last : 0; last = ms;
        if (!d || d > 250) return;   // Pause, Tabwechsel
        sum += d; cnt++;
        if (cnt >= n) { if (sum / cnt > limit) lower(); sum = 0; cnt = 0; }
      },
    };
  }
  const playMeter = meter(24, 90), introMeter = meter(48, 45);
  Intro.onFrame = ms => introMeter.tick(ms);

  // ---------- Größe ----------
  function resize() {
    const r = field.getBoundingClientRect();
    Highway.resize(r.width, r.height, Math.min(2, window.devicePixelRatio || 1));
    Intro.resize(r.width, r.height);
  }
  window.addEventListener('resize', resize);
  document.addEventListener('fullscreenchange', () => setTimeout(resize, 120));

  // ---------- Ansichten ----------
  const OVS = ['ov-start', 'ov-menu', 'ov-pause', 'ov-result', 'intro-bar', 'ov-board'];
  function show(id) { OVS.forEach(o => $(o).classList.toggle('hidden', o !== id)); }
  function showRetro(on) { glc.classList.toggle('hidden', !on); ovc.classList.toggle('hidden', !on); hwc.classList.toggle('hidden', on); }

  function playIntro() {
    Sound.unlock();
    if (!Intro.ok) { showMenu(); return; }
    state = 'intro';
    showRetro(true); show('intro-bar');
    $('btn-pause').classList.add('hidden');
    const okPlay = Intro.play(SONGS.get('spotlight'), { presents: t('presents'), tagline: t('introTag'), ready: t('ready') }, showMenu);
    if (!okPlay) showMenu();
  }
  function showMenu() {
    stopGame();
    state = 'menu';
    showRetro(true);
    show('ov-menu');
    $('btn-pause').classList.add('hidden');
    Intro.menu();
    renderSongs();
  }

  // ---------- Menü ----------
  const revOf = id => SONGS.get(id).rev || 1;
  const gradeOf = acc => acc >= 0.95 ? 'S' : acc >= 0.85 ? 'A' : acc >= 0.7 ? 'B' : acc >= 0.55 ? 'C' : 'D';
  const devMark = d => d && d !== Online.device ? `<span class="dev">${d === 'mobile' ? '📱' : '🖥️'}</span>` : '';
  /** Bestwert aus diesem Browser, nur wenn er zur aktuellen Fassung des Lieds gehört. */
  function localBest(id, diff) { const b = best[id] && best[id][diff]; return b && (b.rev || 1) === revOf(id) ? b : null; }
  /** Bestwert lokal oder vom Server (andere Geräte), der höhere zählt. */
  function bestOf(id, diff) {
    const loc = localBest(id, diff), on = Online.bestAll(id, diff, revOf(id));
    if (on && (!loc || on.score > loc.score)) return { score: on.score, grade: gradeOf(on.acc / 1000), d: on.d };
    return loc || null;
  }
  const fmt = n => n.toLocaleString(lang === 'de' ? 'de-DE' : 'en-US');
  function renderSongs() {
    const list = $('song-list');
    list.innerHTML = '';
    for (const s of SONGS.LIST) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'song' + (s.id === set.song ? ' active' : '');
      b.setAttribute('role', 'option'); b.setAttribute('aria-selected', s.id === set.song);
      const rec = bestOf(s.id, set.diff);
      const mins = Math.floor(SONGS.length(s) / 60), secs = String(Math.round(SONGS.length(s) % 60)).padStart(2, '0');
      b.innerHTML = `<b></b><span class="best">${rec ? `<strong>${rec.grade}</strong>${fmt(rec.score)}${devMark(rec.d)}` : t('noBest')}</span>` +
        `<span class="meta"></span>`;
      b.querySelector('b').textContent = s.title[lang] || s.title.en;
      b.querySelector('.meta').textContent = `${s.style[lang] || s.style.en} · ${s.bpm} BPM · ${mins}:${secs}` + (Engine.laneCount(s) > 3 ? ` · ${t('nLanes', { n: Engine.laneCount(s) })}` : '');
      b.addEventListener('click', () => { set.song = s.id; saveSet(); renderSongs(); });
      b.addEventListener('dblclick', () => startGame());
      list.appendChild(b);
    }
    document.querySelectorAll('[data-diff]').forEach(x => x.classList.toggle('active', x.dataset.diff === set.diff));
    document.querySelectorAll('[data-speed]').forEach(x => x.classList.toggle('active', x.dataset.speed === set.speed));
    $('offset-val').textContent = (set.offset > 0 ? '+' : '') + set.offset + ' ms';
  }
  document.querySelectorAll('[data-diff]').forEach(x => x.addEventListener('click', () => { set.diff = x.dataset.diff; saveSet(); renderSongs(); }));
  document.querySelectorAll('[data-speed]').forEach(x => x.addEventListener('click', () => { set.speed = x.dataset.speed; saveSet(); renderSongs(); }));
  document.querySelectorAll('[data-offset]').forEach(x => x.addEventListener('click', () => {
    set.offset = Math.max(-150, Math.min(300, set.offset + +x.dataset.offset)); saveSet(); renderSongs();
  }));

  $('btn-start').addEventListener('click', playIntro);
  $('btn-skip-start').addEventListener('click', () => { Sound.unlock(); showMenu(); });
  $('btn-skip').addEventListener('click', showMenu);
  $('btn-intro').addEventListener('click', playIntro);
  $('btn-play').addEventListener('click', () => startGame());

  // ---------- Spiel ----------
  function startGame() {
    Sound.unlock();
    Intro.stop();
    Music.stop();
    Sound.resume();
    const song = SONGS.get(set.song);
    game = Engine.create(song, set.diff);
    game.look = LOOK[set.speed] || 1.6;
    game.len = SONGS.length(song);
    lastHits = [];
    Highway.reset();
    Highway.lanes = Engine.laneCount(song);
    state = 'play';
    showRetro(false); show(null);
    $('btn-pause').classList.remove('hidden');
    resize();
    if (Music.start(song, { countIn: true, lead: 0.6 }) == null) { alert(t('noAudio')); showMenu(); return; }
    cancelAnimationFrame(raf);
    playMeter.reset(); lastDraw = 0;
    raf = requestAnimationFrame(loop);
  }
  function stopGame() {
    cancelAnimationFrame(raf);
    if (state === 'play' || state === 'pause') Music.stop();
    if (state === 'pause') Sound.resume();
    game = null;
  }
  const songTime = () => Music.time() - set.offset / 1000;

  function drain() {
    const now = performance.now() / 1000;
    for (const e of game.events) {
      Highway.event(e, now);
      if (e.type === 'hit') lastHits.push(e.dt);
    }
    game.events.length = 0;
  }
  let lastDraw = 0;
  function loop(ms) {
    if (state !== 'play' || !game) return;
    raf = requestAnimationFrame(loop);
    if (ms - lastDraw < 12.5) return;   // höchstens ~60 Bilder/s, auch auf 90/120-Hz-Bildschirmen
    lastDraw = ms;
    playMeter.tick(ms);
    const T = songTime();
    Engine.update(game, T);
    drain();
    Highway.draw({ game, t: T, look: game.look, now: performance.now() / 1000, touch, len: game.len });
    if (game.done && T > game.len + 0.4) finish();
  }

  function strike(lane, stamp) {
    if (state !== 'play' || !game || lane >= game.lanes.length) return;
    const T = Sound.atPerf(stamp) - Music.t0 - set.offset / 1000;
    const ev = Engine.hit(game, lane, T);
    Sound.play(lane > 2 ? 1 : lane, ev.type === 'hit' ? ev.note.kind : lane === 3 ? 't' : lane === 4 ? 'f' : 'x');
    Highway.press(lane, performance.now() / 1000);
    drain();
  }

  // Tastatur
  const KEYS = { KeyA: 0, KeyJ: 0, ArrowLeft: 0, KeyS: 1, KeyK: 1, ArrowDown: 1, Space: 1, KeyD: 2, KeyL: 2, ArrowRight: 2,
    KeyW: 3, KeyI: 3, KeyE: 4, KeyO: 4 };   // 3 Tom, 4 Stand-Tom: liegen wie auf der Bahn zwischen A, S und D (bzw. J, K und L)
  window.addEventListener('keydown', e => {
    if (e.target && e.target.tagName === 'INPUT') return;
    if ($('dlg-player').open) return;
    if (!$('ov-board').classList.contains('hidden')) {
      if (e.code === 'Escape') { e.preventDefault(); $('btn-board-back').click(); }
      return;
    }
    if (state === 'play') {
      if (e.code in KEYS) { e.preventDefault(); if (!e.repeat) strike(KEYS[e.code], e.timeStamp); return; }
      if (e.code === 'Escape' || e.code === 'KeyP') { e.preventDefault(); pause(); }
      return;
    }
    if (state === 'pause' && (e.code === 'Escape' || e.code === 'KeyP')) { e.preventDefault(); resume(); return; }
    if (state === 'intro' && ['Escape', 'Enter', 'Space'].includes(e.code)) { e.preventDefault(); showMenu(); return; }
    if (state === 'start' && e.code === 'Enter') { e.preventDefault(); playIntro(); return; }
    if (state === 'menu' && e.code === 'Enter' && !(e.target && e.target.tagName === 'BUTTON')) { e.preventDefault(); startGame(); return; }
    if (state === 'menu' && (e.code === 'ArrowUp' || e.code === 'ArrowDown')) {
      e.preventDefault();
      const i = SONGS.LIST.findIndex(s => s.id === set.song), n = SONGS.LIST.length;
      set.song = SONGS.LIST[(i + (e.code === 'ArrowDown' ? 1 : n - 1)) % n].id; saveSet(); renderSongs();
    }
    if (state === 'result' && e.code === 'Enter') { e.preventDefault(); startGame(); }
  });
  // Tippen: Drittel (bzw. Fünftel) der Bahn
  field.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'mouse') { touch = true; document.body.classList.add('touch'); }
    if (state !== 'play' || e.target.closest('button')) return;
    e.preventDefault();
    const r = field.getBoundingClientRect();
    strike(Highway.laneAt(e.clientX - r.left), e.timeStamp);
  });
  if (matchMedia('(pointer: coarse)').matches) { touch = true; document.body.classList.add('touch'); }

  // Pause
  async function pause() {
    if (state !== 'play') return;
    state = 'pause';
    await Sound.suspend();
    show('ov-pause');
  }
  async function resume() {
    if (state !== 'pause') return;
    show(null);
    // kurz einzählen, dann läuft die Audio-Uhr weiter
    const c = $('count');
    c.classList.remove('hidden');
    for (const n of ['3', '2', '1']) { c.textContent = n; await new Promise(r => setTimeout(r, 450)); if (state !== 'pause') break; }
    c.classList.add('hidden');
    if (state !== 'pause') return;
    await Sound.resume();
    state = 'play';
    raf = requestAnimationFrame(loop);
  }
  $('btn-pause').addEventListener('click', pause);
  $('btn-resume').addEventListener('click', resume);
  $('btn-restart').addEventListener('click', () => { Sound.resume(); state = 'menu'; startGame(); });
  $('btn-quit').addEventListener('click', () => { Sound.resume(); state = 'pause'; showMenu(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

  // ---------- Ergebnis ----------
  let lastResult = null;
  function finish() {
    const r = Engine.result(game), s = game.song, d = game.diff;
    Music.stop();
    cancelAnimationFrame(raf);
    const prev = localBest(s.id, d);
    r.newBest = !prev || r.score > prev.score;
    if (r.newBest) {
      best[s.id] = best[s.id] || {};
      best[s.id][d] = { score: r.score, acc: Math.round(r.acc * 1000) / 10, grade: r.grade, combo: r.maxCombo, notes: r.notes, rev: revOf(s.id), at: Date.now() };
      localStorage.setItem(BEST_KEY, JSON.stringify(best));
    }
    // Timing-Auswertung
    if (lastHits.length >= 10) {
      const avg = lastHits.reduce((a, b) => a + b, 0) / lastHits.length;
      r.avgMs = Math.round(avg * 1000);
    }
    r.song = s; r.diff = d; r.online = '';
    lastResult = r;
    game = null;
    state = 'result';
    showResult(r);
    reportOnline(r);
  }
  function showResult(r) {
    if (!r) return;
    $('res-song').textContent = `${r.song.title[lang] || r.song.title.en} · ${t(r.diff)}`;
    const g = $('res-grade');
    g.textContent = r.grade; g.className = 'grade g-' + r.grade;
    $('res-stars').innerHTML = '★'.repeat(r.stars) + `<span class="off">${'★'.repeat(5 - r.stars)}</span>`;
    $('res-score').textContent = fmt(r.score);
    $('res-best').classList.toggle('hidden', !r.newBest);
    $('res-acc').textContent = (r.acc * 100).toFixed(1).replace('.', lang === 'de' ? ',' : '.') + ' %';
    $('res-combo').textContent = r.maxCombo + ' / ' + r.notes;
    for (const k of ['perfect', 'good', 'ok', 'miss', 'extra']) $('res-' + k).textContent = r.counts[k];
    let tm = '';
    if (r.avgMs != null) {
      const a = Math.abs(r.avgMs);
      tm = a <= 12 ? t('timingSpot', { ms: Math.max(1, a) }) : t(r.avgMs < 0 ? 'timingEarly' : 'timingLate', { ms: a });
      if (a > 25) tm += t('timingTip', { v: (set.offset + r.avgMs > 0 ? '+' : '') + Math.round((set.offset + r.avgMs) / 10) * 10 });
    }
    $('res-timing').textContent = tm;
    $('res-online').textContent = r.online || '';
    show('ov-result');
    showRetro(false);
    $('btn-pause').classList.add('hidden');
  }
  $('btn-again').addEventListener('click', () => startGame());
  $('btn-menu').addEventListener('click', showMenu);

  // ---------- Online-Bestenliste (Supabase, siehe js/online.js) ----------
  /** Punkte melden und den Platz im Ergebnis zeigen. */
  async function reportOnline(r) {
    const refresh = () => { if (lastResult === r) $('res-online').textContent = r.online; };
    if (!Online.getPlayer()) { r.online = t('onlineNo'); refresh(); return; }
    Online.submit(r.song.id, r.diff, revOf(r.song.id), r);
    const ok = await Online.flush().catch(() => false);
    if (!ok) { r.online = t('onlineOff'); refresh(); return; }
    try {
      const me = await Online.myRank(r.song.id, r.diff, revOf(r.song.id));
      if (me) r.online = t('onlineRank', { r: me.rank, n: me.total }) + (me.score > r.score ? ' · ' + t('onlineHigher', { score: fmt(me.score) }) : '');
    } catch (_) { r.online = t('onlineOff'); }
    refresh();
    Online.syncBest().catch(() => {});
  }
  /** Bestwerte aus dem Browser nachmelden, die dem Server fehlen (z. B. als Gast gespielt). */
  function submitLocalBests() {
    for (const s of SONGS.LIST) for (const d of Engine.DIFFS) {
      const b = localBest(s.id, d);
      if (b && b.notes) Online.submit(s.id, d, revOf(s.id), { score: b.score, acc: b.acc / 100, maxCombo: b.combo, notes: b.notes });
    }
    Online.flush().catch(() => {});
  }
  function syncBest() {
    if (!Online.getPlayer()) return;
    Online.syncBest().then(ch => { submitLocalBests(); if (ch && state === 'menu') renderSongs(); }).catch(() => {});
  }

  const board = { song: set.song, diff: set.diff, from: 'ov-menu' };
  function openBoard() {
    if (state === 'intro') showMenu();
    if (state === 'play') { state = 'pause'; Sound.suspend(); }
    board.from = ['ov-menu', 'ov-pause', 'ov-result', 'ov-start'].find(o => !$(o).classList.contains('hidden')) || (state === 'pause' ? 'ov-pause' : 'ov-menu');
    if (state === 'result' && lastResult) { board.song = lastResult.song.id; board.diff = lastResult.diff; }
    else if (game) { board.song = game.song.id; board.diff = game.diff; }
    else { board.song = set.song; board.diff = set.diff; }
    show('ov-board');
    loadBoard();
  }
  let boardReq = 0;
  async function loadBoard() {
    const s = SONGS.get(board.song), rev = revOf(s.id), req = ++boardReq;
    $('board-song').textContent = `${SONGS.LIST.indexOf(s) + 1}. ${s.title[lang] || s.title.en}`;
    $('board-style').textContent = `${s.style[lang] || s.style.en} · ${s.bpm} BPM`;
    document.querySelectorAll('[data-board-diff]').forEach(x => x.classList.toggle('active', x.dataset.boardDiff === board.diff));
    const list = $('board-list');
    list.innerHTML = `<li class="info">${t('boardLoading')}</li>`;
    $('board-me').textContent = '';
    try {
      const [rows, me] = await Promise.all([Online.leaderboard(s.id, board.diff, rev, 30), Online.myRank(s.id, board.diff, rev).catch(() => null)]);
      if (req !== boardReq) return;
      list.innerHTML = '';
      if (!rows || !rows.length) list.innerHTML = `<li class="info">${t('boardEmpty')}</li>`;
      const myName = (Online.getPlayer() || {}).name;
      const pct = a => (a / 10).toFixed(1).replace('.', lang === 'de' ? ',' : '.') + ' %';
      (rows || []).forEach((r, i) => {
        const li = document.createElement('li');
        if (r.name === myName) li.className = 'me';
        li.innerHTML = '<span class="pl"></span><span class="dev"></span><span class="nm"></span><span class="sub"></span><span class="sc"></span>';
        li.querySelector('.pl').textContent = `${i + 1}.`;
        li.querySelector('.dev').textContent = r.device === 'mobile' ? '📱' : '🖥️';
        li.querySelector('.dev').title = t(r.device === 'mobile' ? 'devMobile' : 'devPc');
        li.querySelector('.nm').textContent = r.name;
        li.querySelector('.sub').textContent = `${gradeOf(r.acc / 1000)} · ${pct(r.acc)}`;
        li.querySelector('.sc').textContent = fmt(r.score);
        list.appendChild(li);
      });
      $('board-me').textContent = Online.getPlayer() ? (me ? t('myRank', { r: me.rank, n: me.total, score: fmt(me.score) }) : t('myNone')) : '';
    } catch (_) {
      if (req === boardReq) list.innerHTML = `<li class="info">${t('boardErr')}</li>`;
    }
  }
  function closeBoard() {
    show(board.from);
    if (board.from === 'ov-result') showResult(lastResult);
    if (board.from === 'ov-menu') renderSongs();
  }
  $('btn-board').addEventListener('click', openBoard);
  $('btn-board-top').addEventListener('click', openBoard);
  $('btn-res-board').addEventListener('click', openBoard);
  $('btn-board-back').addEventListener('click', closeBoard);
  document.querySelectorAll('[data-board-step]').forEach(b => b.addEventListener('click', () => {
    const n = SONGS.LIST.length, k = SONGS.LIST.findIndex(x => x.id === board.song);
    board.song = SONGS.LIST[(k + Number(b.dataset.boardStep) + n) % n].id;
    loadBoard();
  }));
  document.querySelectorAll('[data-board-diff]').forEach(b => b.addEventListener('click', () => { board.diff = b.dataset.boardDiff; loadBoard(); }));

  // ---------- Spieler (Vorlage Snekfrens; ein Profil für alle Gamefrens-Spiele) ----------
  let toastTimer = 0;
  function toast(msg, kind = '') {
    const el = $('toast');
    el.textContent = msg; el.className = `toast show ${kind}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.className = 'toast'; }, 1800);
  }
  function renderAccount() {
    const p = Online.getPlayer();
    $('player-name').textContent = p ? p.name : t('guest');
    $('board-account').textContent = p ? '' : t('boardGuest');
  }
  function accountChanged() {
    renderAccount();
    if (!$('ov-board').classList.contains('hidden')) loadBoard();
    if (state === 'menu') renderSongs();
  }
  const dlgPlayer = $('dlg-player');
  function openPlayerDialog() {
    if (state === 'play') pause();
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

  // ---------- Start ----------
  $('footer').textContent = `MO's Drumfrens v${APP_VERSION}`;
  Highway.init(hwc);
  Intro.init(glc, ovc);
  applyQuality();
  resize();
  applyLang();
  muteIcon();
  show('ov-start');
  if (Intro.ok) Intro.menu();
  state = 'start';
  Online.flush().catch(() => {});
  syncBest();
})();
