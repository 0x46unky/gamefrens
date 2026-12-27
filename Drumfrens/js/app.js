// Oberfläche und Ablauf: Start → Intro-Video → Menü → Spiel → Ergebnis.
(() => {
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
    document.querySelectorAll('[data-lang]').forEach(b => b.classList.toggle('active', b.dataset.lang === lang));
    Highway.labels = {
      perfect: t('perfectPop'), good: t('goodPop'), ok: t('okPop'), miss: t('missPop'), lanes: t('lanes').split('|'),
      keys: ['A · ←', 'S · ↓', 'D · →'], combo: t('combo'), score: t('score'), groove: t('groove'), locale: lang === 'de' ? 'de-DE' : 'en-US',
    };
    renderSongs();
    if (state === 'result') showResult(lastResult);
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

  // ---------- Größe ----------
  function resize() {
    const r = field.getBoundingClientRect();
    Highway.resize(r.width, r.height, Math.min(2, window.devicePixelRatio || 1));
    Intro.resize(r.width, r.height);
  }
  window.addEventListener('resize', resize);
  document.addEventListener('fullscreenchange', () => setTimeout(resize, 120));

  // ---------- Ansichten ----------
  const OVS = ['ov-start', 'ov-menu', 'ov-pause', 'ov-result', 'intro-bar'];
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
  const fmt = n => n.toLocaleString(lang === 'de' ? 'de-DE' : 'en-US');
  function renderSongs() {
    const list = $('song-list');
    list.innerHTML = '';
    for (const s of SONGS.LIST) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'song' + (s.id === set.song ? ' active' : '');
      b.setAttribute('role', 'option'); b.setAttribute('aria-selected', s.id === set.song);
      const rec = best[s.id] && best[s.id][set.diff];
      const mins = Math.floor(SONGS.length(s) / 60), secs = String(Math.round(SONGS.length(s) % 60)).padStart(2, '0');
      b.innerHTML = `<b></b><span class="best">${rec ? `<strong>${rec.grade}</strong>${fmt(rec.score)}` : t('noBest')}</span>` +
        `<span class="meta"></span>`;
      b.querySelector('b').textContent = s.title[lang] || s.title.en;
      b.querySelector('.meta').textContent = `${s.style[lang] || s.style.en} · ${s.bpm} BPM · ${mins}:${secs}`;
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
    state = 'play';
    showRetro(false); show(null);
    $('btn-pause').classList.remove('hidden');
    resize();
    if (Music.start(song, { countIn: true, lead: 0.6 }) == null) { alert(t('noAudio')); showMenu(); return; }
    cancelAnimationFrame(raf);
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
  function loop() {
    if (state !== 'play' || !game) return;
    raf = requestAnimationFrame(loop);
    const T = songTime();
    Engine.update(game, T);
    drain();
    Highway.draw({ game, t: T, look: game.look, now: performance.now() / 1000, touch, len: game.len });
    if (game.done && T > game.len + 0.4) finish();
  }

  function strike(lane, stamp) {
    if (state !== 'play' || !game) return;
    const T = Sound.atPerf(stamp) - Music.t0 - set.offset / 1000;
    const ev = Engine.hit(game, lane, T);
    Sound.play(lane, ev.type === 'hit' ? ev.note.kind : 'x');
    Highway.press(lane, performance.now() / 1000);
    drain();
  }

  // Tastatur
  const KEYS = { KeyA: 0, KeyJ: 0, ArrowLeft: 0, KeyS: 1, KeyK: 1, ArrowDown: 1, Space: 1, KeyD: 2, KeyL: 2, ArrowRight: 2 };
  window.addEventListener('keydown', e => {
    if (e.target && e.target.tagName === 'INPUT') return;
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
  // Tippen: Drittel der Bahn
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
    const prev = best[s.id] && best[s.id][d];
    r.newBest = !prev || r.score > prev.score;
    if (r.newBest) {
      best[s.id] = best[s.id] || {};
      best[s.id][d] = { score: r.score, acc: Math.round(r.acc * 1000) / 10, grade: r.grade, combo: r.maxCombo, at: Date.now() };
      localStorage.setItem(BEST_KEY, JSON.stringify(best));
    }
    // Timing-Auswertung
    if (lastHits.length >= 10) {
      const avg = lastHits.reduce((a, b) => a + b, 0) / lastHits.length;
      r.avgMs = Math.round(avg * 1000);
    }
    r.song = s; r.diff = d;
    lastResult = r;
    game = null;
    state = 'result';
    showResult(r);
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
    show('ov-result');
    showRetro(false);
    $('btn-pause').classList.add('hidden');
  }
  $('btn-again').addEventListener('click', () => startGame());
  $('btn-menu').addEventListener('click', showMenu);

  // ---------- Start ----------
  Highway.init(hwc);
  Intro.init(glc, ovc);
  resize();
  applyLang();
  muteIcon();
  show('ov-start');
  if (Intro.ok) Intro.menu();
  state = 'start';
})();
