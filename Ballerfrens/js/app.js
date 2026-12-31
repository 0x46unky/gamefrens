// Verbindet alles: Menü, Countdown, Spielschleife, Kamera, Anzeigen, Ergebnis.
(() => {
  const APP_VERSION = 60; // bei jeder Veröffentlichung erhöhen (auch ?v= in index.html)
  const $ = id => document.getElementById(id);
  const LANG_KEY = 'frens.lang';
  const BEST_KEY = 'baller.best';
  const SETUP_KEY = 'baller.setup';
  const BOT_NAMES = ['Murmel', 'Flummi', 'Knödel', 'Bommel', 'Klicker', 'Pompom', 'Kugelblitz'];
  let ME = 'me';                 // eigene Ball-ID (im Mehrspieler die Sitzungs-ID)
  const NAME_KEY = 'baller.name';

  // ---------- Sprache ----------
  let lang = localStorage.getItem(LANG_KEY) || ((navigator.language || '').toLowerCase().startsWith('de') ? 'de' : 'en');
  const t = (key, vars = {}) => (I18N[lang][key] || I18N.en[key] || key).replace(/\{(\w+)\}/g, (_, k) => vars[k] != null ? vars[k] : '');
  function applyLang() {
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
    document.querySelectorAll('[data-i18n-title]').forEach(el => { el.title = t(el.dataset.i18nTitle); });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(el => { el.placeholder = t(el.dataset.i18nPlaceholder); });
    if (game && resultShown) renderResult();
    if (typeof syncSens === 'function' && document.querySelector('.sens-val')) try { syncSens(); } catch (_) { /* vor dem Start */ }
    if (setupReady) { showSetup(); updateBest(); }
    if (Versus.room) renderLobby();
    if (!$('ov-board').classList.contains('hidden')) loadBoard();
    renderAccount();
    document.querySelectorAll('[data-lang]').forEach(b => b.classList.toggle('active', b.dataset.lang === lang));
  }
  document.querySelectorAll('[data-lang]').forEach(b => b.addEventListener('click', () => {
    lang = b.dataset.lang;
    localStorage.setItem(LANG_KEY, lang);
    applyLang();
  }));

  // ---------- Gerät ----------
  const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  // Probefahrt im Editor: das Spiel läuft eingebettet in dessen Vollbild-Ebene (Vollbild, Querformat, Bildschirm-an macht der Editor)
  const EMBED = window.parent !== window && new URLSearchParams(location.search).has('embed');
  if (EMBED) document.documentElement.classList.add('embed');
  document.body.classList.toggle('touch', isTouch);
  // auf dem Handy auch im Querformat nur Touch; mit Maus am PC keine Felder
  const portrait = () => window.innerHeight > window.innerWidth;

  /** Name des Gamefrens-Profils (gemeinsam für alle Spiele, siehe online.js); null = Gast. */
  function playerName() {
    const p = Online.getPlayer();
    return p ? p.name : null;
  }

  // ---------- Einstellungen im Menü ----------
  // gm: Spielart (race = Rennen, Standard; battle = Arena; custom = Eigenbau: Rennen auf Strecken aus dem Editor);
  // map je Spielart; bots im Kampf 1–5, im Rennen 0–5
  // Streckenpool: eigene Strecken aus dem Strecken-Editor (js/custom.js) und zuletzt geladene Online-Strecken eintragen
  Custom.sync();
  Custom.syncOnline(Online.cachedTracks());
  let setup = { gm: 'race', map: { battle: 'park', race: 'meadow', custom: null }, bots: 3, raceBots: 0, skill: 'normal', mpBots: 0, mpGm: 'race', mpMap: { battle: 'park', race: 'meadow', custom: null } };
  try {
    const saved = JSON.parse(localStorage.getItem(SETUP_KEY)) || {};
    setup = { ...setup, ...saved, map: { ...setup.map, ...(saved.map || {}) }, mpMap: { ...setup.mpMap, ...(saved.mpMap || {}) } };
  } catch (_) { /* Standard */ }
  // v26: Rennen ist der Standardmodus – gespeicherte Auswahl einmalig darauf umstellen
  if (!setup.raceDefault) { setup.gm = 'race'; setup.mpGm = 'race'; setup.raceDefault = 1; }
  // Geist im Solo-Rennen: 'me' (eigene Bestfahrt, auch von anderen Geräten), 'top' (schnellste online), 'pick' (aus der
  // Bestenliste gewählt, je Strecke in ghostPick), 'off'. Früher true/false.
  if (setup.ghost === true || setup.ghost == null) setup.ghost = 'me';
  else if (setup.ghost === false) setup.ghost = 'off';
  setup.ghostPick = setup.ghostPick || {};
  const saveSetup = () => localStorage.setItem(SETUP_KEY, JSON.stringify(setup));
  /** Gewählte Karte; im Eigenbau null, wenn der Streckenpool leer ist. */
  const menuMap = () => setup.map[setup.gm] || null;
  /** Rennen oder Eigenbau (beides Rennen auf einer Strecke). */
  const raceGm = (gm = setup.gm) => gm !== 'battle';
  // Extrem-Strecken nur solo und ohne Computer-Bälle (die schaffen Sprünge mit Anlauf oder Hüpf-Tempo nicht)
  const isExtreme = id => !!MAPS.byId(id).extreme;
  if (isExtreme(setup.mpMap.race)) setup.mpMap.race = 'skypath';
  // bis v46 standen eigene Strecken bei den Rennen: gewählte eigene Strecke in den Eigenbau übernehmen
  for (const s of [setup.map, setup.mpMap]) {
    if (/^u[a-z0-9]{4,12}$/.test(s.race || '')) { if (!s.custom) s.custom = s.race; s.race = 'meadow'; }
  }
  if (!MAPS.forMode('race').some(d => d.id === setup.map.race)) setup.map.race = MAPS.forMode('race')[0].id;
  if (!MAPS.forMode('race', false).some(d => d.id === setup.mpMap.race)) setup.mpMap.race = MAPS.forMode('race')[0].id;
  /** Gewählte Eigenbau-Strecke gelöscht oder nicht mehr online? Dann die erste im Pool (oder keine). */
  function fixCustom() {
    const pool = MAPS.pool();
    for (const s of [setup.map, setup.mpMap]) if (!pool.some(d => d.id === s.custom)) s.custom = pool[0] ? pool[0].id : null;
  }
  fixCustom();
  /**
   * Nicht in der Online-Bestenliste: Testgelände und Eigenbau-Strecken, die (in dieser Fassung) nicht online stehen
   * (Geist und Bestzeit nur im Browser).
   */
  const offline = d => !!(d.test || (d.custom && !Custom.live(d)));
  const menuBots = () => (raceGm() ? (isExtreme(menuMap()) ? 0 : setup.raceBots) : setup.bots);

  let setupReady = false;
  const mapName = id => { if (!id) return t('noTracks'); const m = MAPS.byId(id); return m.name[lang] || m.name.en; };

  function showSetup() {
    document.body.classList.toggle('race', raceGm());
    document.body.classList.toggle('extreme', raceGm() && isExtreme(menuMap()));
    // custom: eigene Strecke (im Browser) gewählt – „Zurück zum Editor“ möglich
    document.body.classList.toggle('custom', setup.gm === 'custom' && !!menuMap() && !!MAPS.byId(menuMap()).own);
    document.querySelectorAll('[data-gm]').forEach(b => b.classList.toggle('active', b.dataset.gm === setup.gm));
    $('map-name').textContent = mapName(menuMap());
    $('btn-play').disabled = !menuMap() || !Render.ok;
    $('pool-hint').classList.toggle('hidden', setup.gm !== 'custom');
    $('pool-hint').textContent = t(menuMap() ? 'poolHint' : 'poolEmpty');
    setupReady = true;
    document.querySelectorAll('[data-bots]').forEach(b => b.classList.toggle('active', +b.dataset.bots === menuBots()));
    document.querySelectorAll('[data-skill]').forEach(b => b.classList.toggle('active', b.dataset.skill === setup.skill));
    const pk = setup.ghostPick[raceKey(menuMap())];
    $('ghost-pick').classList.toggle('hidden', !pk);
    $('ghost-pick').textContent = pk ? `👻 ${pk.name}` : '';
    document.querySelectorAll('[data-ghost]').forEach(b => b.classList.toggle('active', b.dataset.ghost === ghostMode()));
    if (raceGm()) prepGhost();
    showGhostInfo();
  }
  // ---------- Musik an/aus (Menü und Pause) ----------
  const showMusic = () => document.querySelectorAll('[data-music]').forEach(b => b.classList.toggle('active', (b.dataset.music === 'on') === Music.enabled));
  document.querySelectorAll('[data-music]').forEach(b => b.addEventListener('click', () => {
    Music.enabled = b.dataset.music === 'on';
    // mitten im Spiel eingeschaltet: gleich loslegen (pausiert bleibt sie still bis „Weiter“)
    if (Music.enabled && !Music.playing && game && !demo && !resultShown && game.phase === 'play' && !myDoneRace()) {
      startMusic();
      if (paused) Music.pause(true);
    }
    showMusic();
  }));
  showMusic();
  /** Musik der Karte starten (Rennen ruhig, Arena tanzbar; Tonart/Tempo je Karte). */
  function startMusic() { Music.start(musicKind(game), mapIndex(game)); }
  /** Musikstil: sehr schwere und Extrem-Strecken haben eigene, schnellere Stücke. */
  const musicKind = g => (g.map.def.level === 'hard' || g.map.def.level === 'extreme' ? g.map.def.level : g.mode);
  /** Index der Karte in MAPS.forMode (wählt Tonart und Tempo). */
  function mapIndex(g) {
    const d = g.map.def, kind = musicKind(g);
    const group = d.custom ? MAPS.pool() : MAPS.forMode(g.mode).filter(m => kind === g.mode ? m.level !== 'hard' && m.level !== 'extreme' : m.level === kind);
    return Math.max(0, group.findIndex(m => m.id === d.id));
  }
  /** Eigener Ball im Rennen schon im Ziel. */
  const myDoneRace = () => { const b = myBall(); return game.mode === 'race' && !!b && b.finish != null; };

  document.querySelectorAll('[data-ghost]').forEach(b => b.addEventListener('click', () => {
    setup.ghost = b.dataset.ghost; saveSetup(); showSetup();
  }));

  // ---------- Geist wählen und laden (im Browser und über Supabase) ----------
  /** Gewählte Art; 'pick' ohne gewählten Geist auf dieser Strecke gilt als 'me'. */
  const ghostMode = () => (setup.ghost === 'pick' && !setup.ghostPick[raceKey(menuMap())] ? 'me' : setup.ghost);
  const isMyName = n => { const p = Online.getPlayer(); return !!p && p.name === n; };
  let ghostPrep = null;   // { sig, promise, result: { data, name, device, fallback } | undefined }
  /** Geist für die Strecke im Menü schon im Menü laden, damit der Start nicht warten muss. */
  function prepGhost() {
    const key = raceKey(menuMap()), mode_ = ghostMode();
    if (!raceGm() || mode_ === 'off' || !menuMap()) { ghostPrep = null; return null; }
    const sig = `${key}|${mode_}|${(setup.ghostPick[key] || {}).id || ''}`;
    if (ghostPrep && ghostPrep.sig === sig) return ghostPrep;
    const d = MAPS.byId(menuMap()), prep = { sig, result: undefined };
    prep.promise = resolveGhost(mode_, key, d.id, d.rev || 1)
      .catch(err => { console.warn('Ballerfrens: Geist nicht geladen', err); return { data: Ghost.load(key), name: null, fallback: mode_ !== 'me' }; })
      .then(r => { prep.result = r; if (ghostPrep === prep) showGhostInfo(); return r; });
    ghostPrep = prep;
    return prep;
  }
  async function resolveGhost(mode_, key, map, rev) {
    const local = Ghost.load(key);
    if (offline(MAPS.byId(map))) return { data: local, name: null };   // Testgelände, eigene Strecken: nur im Browser
    const ok = d => (d && Ghost.valid(d) && d.map === key ? d : null);
    if (mode_ === 'me') {
      const m = await Online.myGhost(map, rev).catch(() => null);
      if (m && (!local || m.time_ms < Math.round(local.time * 1000))) {
        const d = ok(await Online.getGhost(m.id));
        if (d) return { data: d, name: null };
      }
      return { data: local, name: null };
    }
    const g = mode_ === 'top' ? await Online.bestGhost(map, rev) : setup.ghostPick[key];
    if (g) {
      const d = ok(await Online.getGhost(g.id));
      if (d) return { data: d, name: isMyName(g.name) ? null : g.name, device: g.device };
    }
    return { data: local, name: null, fallback: true };
  }
  function showGhostInfo() {
    const el = $('ghost-info');
    if (!raceGm() || ghostMode() === 'off' || !menuMap()) { el.textContent = ''; return; }
    const r = ghostPrep && ghostPrep.result;
    if (r === undefined || !ghostPrep) { el.textContent = t('ghostLoading'); return; }
    if (!r.data) el.textContent = t('ghostNone');
    else if (r.fallback) el.textContent = `${t('ghostNoneOnline')} ${fmtTime(r.data.time)}`;
    else if (r.name) el.textContent = t('ghostInfoOf', { name: r.name, time: fmtTime(r.data.time) }) + (r.device ? ` ${r.device === 'mobile' ? '📱' : '🖥️'}` : '');
    else el.textContent = t('ghostHas', { time: fmtTime(r.data.time) });
  }

  /** Abstand zum Geist kurz unter der Zeit anzeigen (grün = schneller). */
  let deltaTimer = 0;
  function showDelta(d) {
    const el = $('hud-delta');
    el.textContent = (d < 0 ? '−' : '+') + fmtDelta(Math.abs(d));
    el.className = 'hud-delta ' + (d < 0 ? 'good' : 'bad');
    clearTimeout(deltaTimer);
    deltaTimer = setTimeout(() => el.classList.add('hidden'), 2500);
  }
  const fmtDelta = d => { const s = d.toFixed(2) + ' s'; return lang === 'de' ? s.replace('.', ',') : s; };
  document.querySelectorAll('[data-gm]').forEach(b => b.addEventListener('click', () => {
    setup.gm = b.dataset.gm; saveSetup(); showSetup(); updateBest(); newDemo();
  }));
  document.querySelectorAll('[data-bots]').forEach(b => b.addEventListener('click', () => {
    if (raceGm()) setup.raceBots = +b.dataset.bots; else setup.bots = Math.max(1, +b.dataset.bots);
    saveSetup(); showSetup(); updateBest();
  }));
  document.querySelectorAll('[data-skill]').forEach(b => b.addEventListener('click', () => {
    setup.skill = b.dataset.skill; saveSetup(); showSetup(); updateBest();
  }));
  // Bestwert: im Kampf Punkte je Karte/Gegner/Stärke, im Rennen die Bestzeit je Strecke
  // Rennstrecken haben eine Fassung (rev): wird eine Strecke umgebaut, gelten alte Bestzeiten und Geister nicht mehr
  const raceKey = id => `${id}.r${MAPS.byId(id).rev || 1}`;
  const bestKey = () => (raceGm() ? `race-${raceKey(menuMap())}` : `${menuMap()}-${setup.bots}-${setup.skill}`);
  function getBest() {
    try { return JSON.parse(localStorage.getItem(BEST_KEY)) || {}; } catch (_) { return {}; }
  }
  /**
   * Bestwert zum Anzeigen: der bessere aus diesem Browser und den eigenen Online-Bestwerten aller Geräte
   * (Online.syncBest). { v, d (Gerät) } oder null. getBest() bleibt nur dieses Gerät (fürs Nachmelden).
   */
  function shownBest(key) {
    const own = getBest()[key], all = Online.bestAll()[key];
    const mine = own == null ? null : { v: own, d: Online.device };
    if (!all || !Number.isFinite(all.v)) return mine;
    if (!mine) return all;
    return (key.startsWith('race-') ? all.v < mine.v - 1e-6 : all.v > mine.v) ? all : mine;
  }
  /** Bestwert als Text, mit 📱/🖥️ wenn er von einem anderen Gerät stammt. */
  const fmtBest = (b, race) => (race ? fmtTime(b.v) : String(b.v)) + (b.d && b.d !== Online.device ? ` ${b.d === 'mobile' ? '📱' : '🖥️'}` : '');
  function updateBest() {
    const b = menuMap() ? shownBest(bestKey()) : null;
    $('menu-best-label').textContent = t(raceGm() ? 'bestTime' : 'best');
    $('menu-best').textContent = b == null ? '–' : fmtBest(b, raceGm());
    // eigene Bestfahrt als Replay ansehen (Geist im Browser oder online von einem Gerät)
    const d = menuMap() && MAPS.byId(menuMap());
    $('btn-replay').classList.toggle('hidden', !(raceGm() && d && !Versus.room
      && (Ghost.load(raceKey(d.id)) || (!offline(d) && Online.bestAll()[bestKey()]))));
  }
  /**
   * Abgleich mit dem Server (beim Start und wenn ein Spieler dazukommt): Offenes melden, eigene Bestwerte aller Geräte
   * holen, dann Bestwerte aus dem Browser nachmelden, die dem Server für dieses Gerät fehlen (z. B. als Gast gefahren).
   */
  function syncBest() {
    if (!Online.getPlayer()) return;
    Online.flush().then(() => Online.syncBest())
      .then(changed => { submitLocalBests(); if (changed && !$('ov-menu').classList.contains('hidden')) updateBest(); })
      .catch(err => console.warn('Ballerfrens: Bestwerte nicht abgeglichen', err));
  }
  /** Zeit als 0:31,42 (de) bzw. 0:31.42 (en). */
  function fmtTime(sec) {
    const m = Math.floor(sec / 60), r = Math.floor((sec - m * 60) * 100) / 100;
    const txt = `${m}:${r.toFixed(2).padStart(5, '0')}`;
    return lang === 'de' ? txt.replace('.', ',') : txt;
  }

  // ---------- Overlays ----------
  const overlays = ['ov-menu', 'ov-pause', 'ov-over', 'ov-lobby', 'ov-maps', 'ov-board'];
  function show(id) { overlays.forEach(o => $(o).classList.toggle('hidden', o !== id)); }

  let toastTimer = 0;
  function toast(msg, kind = '') {
    const el = $('toast');
    el.textContent = msg;
    el.className = `toast show ${kind}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.className = 'toast'; }, 2200);
  }

  // ---------- Darstellung ----------
  const field = $('field');
  Render.ok = Render.init($('gl'), $('hud'));
  if (!Render.ok) {
    $('menu-error').textContent = t('noWebgl');
    $('btn-play').disabled = true;
  }
  let fieldW = 1, fieldH = 1;
  function resize() {
    const r = field.getBoundingClientRect();
    fieldW = Math.max(1, Math.round(r.width)); fieldH = Math.max(1, Math.round(r.height));
    Render.resize(fieldW, fieldH, window.devicePixelRatio || 1);
    checkRotate();
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 200));

  // ---------- Spiel ----------
  let game = null, paused = false, lastT = 0, demo = true;
  let mode = 'solo', net = null, resultShown = false;
  let inputs = {};
  // Geist der Bestzeit (nur Solo-Rennen): Aufzeichnung der laufenden Fahrt und gespeicherte Bestfahrt
  let ghostRec = null, ghostData = null, ghostName = null;   // ghostName: null = eigener Geist
  const cam = { yaw: 0, pitch: 0.36, dist: 7.2, at: [0, 1, 0], manual: 0, eye: [0, 5, 10] };
  let lastCount = 4;

  function newDemo(mapId) {
    // Im Menü rollen ein paar Computer-Bälle auf der gewählten Karte im Hintergrund
    if (!mapId) mapId = mode === 'mp' && Versus.room ? setup.mpMap[setup.mpGm] : menuMap();
    game = Engine.create({
      mapId,
      players: [0, 1, 2, 3].map(i => ({ id: 'd' + i, name: BOT_NAMES[i], bot: 'normal' })),
      seed: (Math.random() * 1e9) | 0, duration: 1e9,
    });
    game.phase = 'play'; game.countdown = 0;
    if (game.mode === 'race') cam.yaw = game.balls[0].face;
    Render.setMap(game.map);
    demo = true;
    cam.at = [0, 1, 0];
  }

  let starting = false;
  async function startGame() {
    if (starting || !menuMap()) return;
    // Geist für das Solo-Rennen: meist schon im Menü geladen, sonst höchstens 2,5 s warten
    let gr = null;
    if (raceGm() && ghostMode() !== 'off') {
      const p = prepGhost();
      if (p && p.result !== undefined) gr = p.result;
      else if (p) {
        starting = true; $('btn-play').disabled = true;
        gr = await Promise.race([p.promise, new Promise(r => setTimeout(() => r(null), 2500))]);
        starting = false; $('btn-play').disabled = false;
      }
      if (!gr) gr = { data: Ghost.load(raceKey(menuMap())), name: null };
    }
    if (Versus.room) { leaveRoom(); }
    ME = 'me';
    const players = [{ id: ME, name: playerName() || t('you') }];
    const names = BOT_NAMES.slice().sort(() => Math.random() - 0.5);
    for (let i = 0; i < menuBots(); i++) players.push({ id: 'b' + i, name: names[i], bot: setup.skill });
    mode = 'solo'; net = null;
    const race = raceGm();
    ghostRec = race ? Ghost.recorder(raceKey(menuMap())) : null;
    ghostData = race && gr ? gr.data : null;
    ghostName = race && gr ? gr.name : null;
    begin(Engine.create({ mapId: menuMap(), players, seed: (Math.random() * 1e9) | 0, duration: race ? Engine.RULES.raceDuration : Engine.RULES.duration }));
  }

  /** Spiel anzeigen und Steuerung starten (solo und Mehrspieler). */
  function begin(g) {
    Sound.unlock();
    // Neustart derselben Karte: Musik läuft durch, sonst aus bis „LOS!“
    if (!Music.has(musicKind(g), mapIndex(g))) Music.stop(0.3);
    game = g;
    inputs = ME ? { [ME]: { mx: 0, mz: 0, jump: false, fire: false } } : {};
    Render.setMap(game.map);
    demo = false;
    paused = false;
    resultShown = false;
    lastCount = 4;
    const me = myBall() || game.balls[0] || replayBall();
    cam.yaw = me.face; cam.at = [me.p[0], me.p[1] + 0.6, me.p[2]]; cam.manual = 0;
    document.body.classList.toggle('mp', mode === 'mp');
    document.body.classList.toggle('race', game.mode === 'race');
    document.body.classList.toggle('custom', !!game.map.def.own);
    $('btn-upload').classList.add('hidden');
    specId = null;
    setWatching(mode === 'mp' && !ME);   // Zuschauer ohne Ball schauen von Anfang an zu
    Input.reset();
    show(null);
    $('hud-bar').classList.remove('hidden');
    document.body.classList.add('playing');
    if (isTouch && !EMBED) goFullscreen();
    setTimeout(resize, 50);
  }

  // ---------- Vollbild (wie Turbofrens) ----------
  // Beim Spielstart auf Touch-Geräten: Vollbild, Querformat sperren, Bildschirm anlassen.
  // Zurück im Menü bleibt das Vollbild an; der ⛶-Knopf schaltet es von Hand.
  const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
  const fsRequest = () => {
    const el = document.documentElement;
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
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
    try { if (screen.orientation && screen.orientation.lock) await screen.orientation.lock('landscape'); } catch (_) { /* nicht möglich (z. B. iPhone) */ }
    try { if (navigator.wakeLock && !wakeLock) wakeLock = await navigator.wakeLock.request('screen'); } catch (_) { /* egal */ }
    setTimeout(resize, 300);
  }
  function leaveGameScreen() {
    try { if (wakeLock) wakeLock.release(); } catch (_) { /* egal */ }
    wakeLock = null;
    // Querformat-Sperre lösen, damit das Menü auch hochkant geht
    try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (_) { /* egal */ }
  }
  function showFsButton() {
    const can = !EMBED && !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
    $('btn-full').classList.toggle('hidden', !can);
    $('btn-full').textContent = fsEl() ? '🗗' : '⛶';
  }
  $('btn-full').addEventListener('click', () => { if (fsEl()) fsExit(); else fsRequest(); });
  document.addEventListener('fullscreenchange', () => { showFsButton(); setTimeout(resize, 150); });
  document.addEventListener('webkitfullscreenchange', () => { showFsButton(); setTimeout(resize, 150); });

  const myBall = () => game && game.balls.find(b => b.id === ME && !b.gone);

  // ---------- Zuschauen im Mehrspieler ----------
  // Nach dem eigenen Ziel im Rennen (oder als Zuschauer ohne Ball) folgt die Kamera einem anderen Ball; ◀ ▶ wechselt.
  let watching = false, specId = null;
  const specBall = () => game && game.balls.find(b => b.id === specId && !b.gone);
  /** Wen man beobachten kann: im Rennen nur, wer noch fährt (nach Platz), sonst alle. */
  const specCands = () => Engine.ranking(game).filter(b => b.id !== ME && !b.gone && (game.mode !== 'race' || b.finish == null));
  function setWatching(on) {
    watching = !!on && mode === 'mp' && !!game && !demo && !resultShown;
    $('spec-bar').classList.toggle('hidden', !watching);
    document.body.classList.toggle('watching', watching);
    if (watching) { Input.reset(); checkSpec(); }
  }
  /** Beobachteter Ball im Ziel oder weg: zum Bestplatzierten, der noch fährt. */
  function checkSpec() {
    const b = specBall();
    if (!b || (game.mode === 'race' && b.finish != null)) {
      const next = specCands()[0] || (!b && Engine.ranking(game).find(o => o.id !== ME && !o.gone));
      if (next) specId = next.id;
    }
    const s = specBall();
    $('spec-name').textContent = !s ? '–' : game.mode !== 'race' ? s.name
      : `${s.name} · ${s.finish != null ? t('specDone') : t('specGate', { n: Math.min(s.gate, game.gates.length), m: game.gates.length })}`;
  }
  function stepSpec(d) {
    const list = specCands().length ? specCands() : Engine.ranking(game).filter(b => b.id !== ME && !b.gone);
    if (!list.length) return;
    const k = list.findIndex(b => b.id === specId);
    specId = list[(k < 0 ? 0 : k + d + list.length) % list.length].id;
    checkSpec();
  }
  document.querySelectorAll('[data-spec]').forEach(b => b.addEventListener('click', () => stepSpec(Number(b.dataset.spec))));
  document.addEventListener('keydown', e => {
    if (!watching || e.repeat || e.target.tagName === 'INPUT') return;
    if (e.code === 'ArrowLeft') stepSpec(-1);
    if (e.code === 'ArrowRight') stepSpec(1);
  });

  function toMenu() {
    if (replay && replay.prev) { backToResult(); return; }
    const replayBack = replay && replay.back;
    replay = null;
    document.body.classList.remove('replay');
    setWatching(false);
    Music.stop(0.5);
    mode = 'solo'; net = null; ghostRec = null; ghostData = null; ghostName = null;
    document.body.classList.remove('playing', 'mp');
    showSetup();
    $('hud-bar').classList.add('hidden');
    $('count').classList.add('hidden');
    show('ov-menu');
    updateBest();
    newDemo();
    leaveGameScreen();
    setTimeout(resize, 50);
    // Replay aus der Bestenliste: dorthin zurück
    if (replayBack === 'ov-board') { board.back = 'ov-menu'; show('ov-board'); }
  }

  // ---------- Replay: gespeicherte Fahrt (Geist) ansehen ----------
  // Die Strecke läuft ohne eigenen Ball, die Kamera folgt dem Geist; danach zurück ins Menü bzw. zur Bestenliste.
  let replay = null;   // { map, data, name, back, gate, done }
  /** Spielzeit, zu der der Geist gezeigt wird (gleicher Zeitpunkt wie die überblendeten Bälle). */
  const ghostTime = () => (game.phase === 'count' ? 0 : Math.max(0, game.time - Engine.RULES.dt + (game.acc || 0)));
  function replayBall() {
    if (!replay) return null;
    const s = Ghost.sample(replay.data, ghostTime());
    return { p: s.p, v: s.v, face: s.face, out: s.out ? 1 : 0 };
  }
  function startReplay(mapId, data, name, back) {
    if (!mapId || !Ghost.valid(data) || !Render.ok || Versus.room) return;
    // aus dem Ergebnis: das beendete Rennen aufheben, danach steht das Ergebnis wieder da
    const prev = back === 'ov-over' && game && !demo && resultShown
      ? { game, ME, ghostRec, ghostData, ghostName, upload: !$('btn-upload').classList.contains('hidden') } : (back === 'ov-over' && replay && replay.prev) || null;
    ME = null;
    mode = 'solo'; net = null;
    ghostRec = null; ghostData = data; ghostName = name;
    replay = { map: mapId, data, name, back, gate: 0, done: false, prev };
    begin(Engine.create({ mapId, players: [], seed: 1, duration: data.time + 5 }));
    document.body.classList.add('replay');
    toast(t('replayOf', { name: name || t('you'), time: fmtTime(data.time) }));
  }
  /** Replay aus dem Ergebnis beendet: zurück zum Ergebnis des Rennens davor. */
  function backToResult() {
    const p = replay.prev;
    replay = null;
    document.body.classList.remove('replay', 'playing');
    Music.stop(0.5);
    game = p.game; ME = p.ME; ghostRec = p.ghostRec; ghostData = p.ghostData; ghostName = p.ghostName;
    mode = 'solo'; net = null; demo = false; paused = false; resultShown = true;
    inputs = { [ME]: { mx: 0, mz: 0, jump: false, fire: false } };
    Render.setMap(game.map);
    const me = myBall() || game.balls[0];
    cam.yaw = me.face; cam.at = [me.p[0], me.p[1] + 0.6, me.p[2]]; cam.manual = 0;
    $('btn-upload').classList.toggle('hidden', !p.upload);
    $('hud-bar').classList.add('hidden');
    $('count').classList.add('hidden');
    show('ov-over');
    leaveGameScreen();
    setTimeout(resize, 50);
  }
  /** Tore und Ziel des Geists mit Ton begleiten, nach dem Ziel kurz ausrollen und beenden. */
  function stepReplay() {
    const r = replay, tm = game.time;
    if (game.phase !== 'play') return;
    while (r.gate < r.data.gates.length && r.data.gates[r.gate] <= tm) { r.gate++; if (r.gate < game.gates.length) Sound.play.gate(); }
    if (!r.done && tm >= r.data.time) {
      r.done = true;
      r.gate = game.gates.length;   // das Ziel ist das letzte Tor
      Sound.play.finish(); Music.finish();
      toast(t('finishOther', { name: r.name || t('you'), time: fmtTime(r.data.time) }), 'good');
    }
    if (tm >= r.data.time + 2.5) toMenu();
  }

  function setPause(on) {
    if (demo || !game || resultShown) return;
    if (!$('ov-board').classList.contains('hidden')) return;   // Bestenliste offen: Spiel bleibt angehalten
    // im Mehrspieler läuft das Spiel weiter, nur das Menü erscheint
    paused = on && mode === 'solo';
    $('btn-quit').textContent = t(mode === 'mp' ? 'leaveMatch' : 'quit');
    $('btn-rotate-quit').textContent = t(mode === 'mp' ? 'leaveMatch' : 'quit');
    $('btn-resume').classList.toggle('hidden', false);
    show(on ? 'ov-pause' : null);
    Input.reset();
  }

  // Hochkant am Handy: nur Menü und Lobby. Im Spiel erscheint der Hinweis „quer halten“; solo hält das Spiel
  // an (auch den Countdown) und läuft quer von selbst weiter.
  let rotatePaused = false;
  function checkRotate() {
    const need = isTouch && portrait() && !demo && !resultShown;
    $('ov-rotate').classList.toggle('hidden', !need);
    document.body.classList.toggle('portrait-block', need);
    if (need && !paused && mode === 'solo') { paused = true; rotatePaused = true; Input.reset(); }
    if (!need && rotatePaused) { rotatePaused = false; if ($('ov-pause').classList.contains('hidden')) paused = false; }
  }

  // ---------- Ereignisse ----------
  const nameOf = id => { const b = game.balls.find(o => o.id === id); return b ? b.name : '?'; };
  function handleEvents(events) {
    Render.onEvents(game, events);
    if (demo) return;
    for (const e of events) {
      const mine = e.id === ME;
      switch (e.t) {
        case 'shot': Sound.play.shot(mine); break;
        case 'hit': Sound.play.hit(mine, e.by === ME); if (mine && navigator.vibrate) navigator.vibrate(30); break;
        case 'jump': Sound.play.jump(mine); break;
        case 'pad': Sound.play.pad(mine); break;
        case 'land': if (mine) Sound.play.land(e.s); break;
        case 'bump': Sound.play.bump(); break;
        case 'shield': Sound.play.shield(); break;
        case 'go': startMusic(); Sound.play.count(true); $('count').textContent = t('go'); setTimeout(() => $('count').classList.add('hidden'), 600); break;
        case 'fall':
          Sound.play.fall(mine);
          if (e.by === ME && !mine) { Sound.play.ko(); toast(t('koYou', { name: nameOf(e.id) }), 'good'); }
          else if (mine && e.by) toast(t('koMe', { by: nameOf(e.by) }), 'bad');
          else if (mine) toast(game.mode === 'race' ? t('fallRace') : t('fallMe'), 'bad');
          else if (e.by) toast(t('koByOther', { by: nameOf(e.by), name: nameOf(e.id) }));
          else toast(t('fallOther', { name: nameOf(e.id) }));
          break;
        case 'gate':
          if (!mine) break;
          Sound.play.gate();
          if (ghostRec) ghostRec.gates.push(game.time);
          if (ghostData && ghostData.gates[e.n - 1] != null) showDelta(game.time - ghostData.gates[e.n - 1]);
          break;
        case 'spawn': if (mine && myBall()) { cam.yaw = myBall().face; cam.manual = 0; } break;
        case 'finish':
          if (mine) {
            Sound.play.finish(); Music.finish();
            toast(t('finishMe', { time: fmtTime(e.time) }), 'good');
            if (ghostData) showDelta(e.time - ghostData.time);
            // Mehrspieler: den anderen zuschauen, solange sie noch fahren
            if (mode === 'mp') setTimeout(() => { if (mode === 'mp' && !resultShown && specCands().length) setWatching(true); }, 1500);
          }
          else toast(t('finishOther', { name: nameOf(e.id), time: fmtTime(e.time) }));
          break;
        case 'over': if (replay) toMenu(); else finish(); break;
      }
    }
  }

  function finish() {
    Sound.play.over(); Music.finish();
    resultShown = true;
    setWatching(false);
    if (mode === 'mp') { Versus.endMatch(); reportMatch(game, Versus.match, ME); }
    renderResult();
    const me = myBall();
    if (mode === 'solo' && game.mode === 'race') {
      const best = getBest(), shown = shownBest(bestKey());
      const prev = ghostData ? ghostData.time : shown && shown.v;
      // „Neue Bestzeit“ gegen alle Geräte; im Browser zählt die Bestzeit dieses Geräts
      const isBest = me.finish != null && (shown == null || me.finish < shown.v);
      if (me.finish != null && (best[bestKey()] == null || me.finish < best[bestKey()])) {
        best[bestKey()] = Math.round(me.finish * 1000) / 1000; localStorage.setItem(BEST_KEY, JSON.stringify(best));
      }
      // Neue Bestzeit: diese Fahrt wird der Geist für das nächste Mal (im Browser und online, wenn angemeldet)
      if (me.finish != null && ghostRec) {
        const run = Ghost.finish(ghostRec, me.finish), old = Ghost.load(ghostRec.map);
        if (!old || me.finish < old.time) Ghost.save(run);
        // „Replay“ hinter der eigenen Zeit im Ergebnis: diese Fahrt ansehen
        const li = $('over-list').querySelector('li.me');
        if (li) {
          const rb = document.createElement('button');
          rb.type = 'button'; rb.className = 'rplay'; rb.textContent = t('replay'); rb.title = t('replayTitle');
          rb.addEventListener('click', () => startReplay(game.map.def.id, run, null, 'ov-over'));
          li.appendChild(rb);
        }
        if (!offline(game.map.def)) Online.submitGhost(run);   // nimmt nur Fahrten, die schneller sind als die schon hochgeladene
        ghostPrep = null;          // im Menü neu bestimmen
      }
      $('over-best').classList.toggle('hidden', !isBest);
      const dd = me.finish != null && prev != null ? fmtDelta(Math.abs(me.finish - prev)) : null;
      $('over-ghost').textContent = dd == null ? '' : ghostData && ghostName
        ? t(me.finish < prev ? 'fasterThan' : 'slowerThan', { d: dd, name: ghostName }) : t(me.finish < prev ? 'fasterBy' : 'slowerBy', { d: dd });
    } else if (mode === 'solo') {
      const best = getBest(), shown = shownBest(bestKey());
      const isBest = shown == null || me.score > shown.v;
      if (best[bestKey()] == null || me.score > best[bestKey()]) { best[bestKey()] = me.score; localStorage.setItem(BEST_KEY, JSON.stringify(best)); }
      $('over-best').classList.toggle('hidden', !isBest);
    } else {
      $('over-best').classList.add('hidden');
    }
    if (!(mode === 'solo' && game.mode === 'race')) $('over-ghost').textContent = '';
    $('over-online').textContent = '';
    if (mode === 'solo' && me) {
      const race = game.mode === 'race';
      const def = game.map.def;
      if (offline(def)) $('over-online').textContent = t(!def.custom ? 'onlineTest' : def.own ? (def.online ? 'onlineChanged' : 'onlineCustom') : 'onlineOld');
      else if (!race || me.finish != null) reportOnline(soloEntry(), race ? me.finish : me.score);
      // eigene Strecke ins Ziel gefahren: jetzt darf sie (in dieser Fassung) in den Streckenpool
      $('btn-upload').classList.toggle('hidden', !(def.own && me.finish != null && !Custom.live(def)));
      $('btn-upload').textContent = t(def.online ? 'uploadNew' : 'upload');
    }
    setTimeout(() => {
      if (!resultShown) return;
      show('ov-over');
      // Ergebnis ohne Joystick/Schusstaste, auch hochkant lesbar
      document.body.classList.remove('playing');
      $('hud-bar').classList.add('hidden');
      leaveGameScreen();
      resize();
    }, 700);
  }

  /** Mehrspieler-Ergebnis für die globale Bestenliste – erst, wenn der Endstand des Gastgebers sicher da ist. */
  function reportMatch(g, match, id) {
    if (!match || match.spectator) return;
    setTimeout(() => {
      const rank = shownRanking(g), place = rank.findIndex(b => b.id === id) + 1, b = rank[place - 1], next = rank[1];
      if (!b) return;
      if (place === 1) {
        // kein Sieger: niemand im Ziel bzw. Gleichstand an der Spitze
        if (g.mode === 'race' ? b.finish == null : next && next.score === b.score && next.kos === b.kos && next.falls === b.falls) return;
      }
      Matches.record('baller', Online.getPlayer(), match.id, place, g.balls.length);
    }, 2500);
  }

  const shownRanking = g => Engine.ranking(g).filter(b => !b.gone || b.score || b.kos);
  function renderResult() {
    const rank = shownRanking(game);
    const me = myBall();
    const list = $('over-list');
    list.innerHTML = '';
    rank.forEach((b, i) => {
      const li = document.createElement('li');
      if (b.id === ME) li.className = 'me';
      li.innerHTML = `<span>${i + 1}.</span><span class="dot"></span><span class="nm"></span><span class="sub"></span><span class="pts"></span>`;
      li.querySelector('.dot').style.background = b.color;
      li.querySelector('.nm').textContent = b.name;
      const race = game.mode === 'race';
      li.querySelector('.sub').textContent = race ? (b.finish != null ? '' : t('dnf', { n: b.gate, m: game.gates.length })) : `${b.kos}↓ ${b.falls}✕`;
      li.querySelector('.pts').textContent = race ? (b.finish != null ? fmtTime(b.finish) : '–') : b.score;
      list.appendChild(li);
    });
    $('ov-over').querySelector('.ov-title').textContent = t(game.mode === 'race' ? 'raceOver' : 'over');
    $('over-line').textContent = !me ? '' : game.mode !== 'race' ? t('resultLine', { score: me.score, kos: me.kos, falls: me.falls })
      : me.finish != null ? t('yourTime', { time: fmtTime(me.finish) }) : t('yourGate', { n: me.gate, m: game.gates.length });
    const mp = mode === 'mp';
    $('over-wait').classList.toggle('hidden', !mp || !!(net && net.final) || Versus.isHost());
    $('btn-again').classList.toggle('hidden', mp && !Versus.isHost());
    $('btn-again').textContent = t(mp ? 'rematch' : 'again');
    $('btn-menu').textContent = t(mp ? 'backLobby' : 'menu');
  }

  // ---------- Kamera ----------
  const CAM_COMP = 0.17;  // bis zu diesem Joystick-Winkel (≈10°) lenkt die nachschwenkende Kamera nicht mit
  const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };

  function updateCamera(dt, inp) {
    let focus;
    if (demo && game.mode === 'race') {
      // Rennen im Menü: dem Führenden hinterher
      const lead = Engine.ranking(game).find(b => !b.out) || game.balls[0];
      focus = [lead.p[0], lead.p[1] + 0.6, lead.p[2]];
      cam.dist = 11; cam.pitch = 0.45;
      const sp = Math.hypot(lead.v[0], lead.v[2]);
      if (sp > 1.5) cam.yaw += angDiff(cam.yaw, Math.atan2(lead.v[0], lead.v[2])) * Math.min(1, dt * 0.8);
    } else if (demo) {
      cam.yaw += dt * 0.12;
      focus = [0, 2, 0];
      cam.dist = 26; cam.pitch = 0.42;
    } else {
      const me = (watching && specBall()) || myBall() || replayBall() || game.balls.find(b => !b.out && !b.gone) || game.balls[0];
      cam.dist = portrait() ? 8.5 : 7.2;
      cam.pitch = 0.36;
      focus = me.out > 0 ? cam.at : [me.p[0], me.p[1] + 0.6, me.p[2]];
      // von Hand drehen
      if (inp.camDX || inp.camKey) {
        cam.yaw -= inp.camDX * 0.0085 - inp.camKey * dt * 2.4;
        cam.manual = 1.2;
      }
      if (inp.camDY) cam.pitchOff = Math.max(-0.25, Math.min(0.5, (cam.pitchOff || 0) + inp.camDY * 0.004));
      cam.pitch += cam.pitchOff || 0;
      cam.manual -= dt;
      // langsam in Fahrtrichtung drehen
      const sp = Math.hypot(me.v[0], me.v[2]);
      const moving = watching || !!replay || Math.hypot(inp.jx, inp.jy) > 0.3;   // beim Zuschauen immer mitdrehen
      // Kamera schwenkt hinter den Ball, der Joystick gilt immer relativ zur Kamera (schwenkt sie, muss man nachführen).
      // Kleine Daumen-Schrägen bis ±10° gleicht sie aus (Ziel = Fahrtrichtung + Joystick-Winkel), damit sie nicht im
      // Kreis lenken; größere Ausschläge lassen sie mitschwenken (90°-Knick). Joystick nach hinten (bremsen,
      // zurückrollen) dreht sie nicht.
      const stickA = watching || replay ? 0 : Math.atan2(inp.jx, inp.jy);
      const comp = Math.max(-CAM_COMP, Math.min(CAM_COMP, stickA));
      if (cam.manual <= 0 && moving && sp > 1.5 && me.out <= 0 && Math.abs(stickA) < 2.1) {
        const d = angDiff(cam.yaw, Math.atan2(me.v[0], me.v[2]) + comp);
        // bei kleiner Schräge nie entgegen der Lenkung drehen (der Ball hängt beim Einlenken etwas nach)
        if (Math.abs(d) < 2.2 && !(Math.abs(stickA) < CAM_COMP && d * stickA > 0)) cam.yaw += d * Math.min(1, dt * 2.6 * Math.min(1, sp / 5));
      }
    }
    const k = 1 - Math.exp(-dt * (demo && game.mode !== 'race' ? 2 : demo ? 4 : 9));
    cam.at = cam.at.map((v, i) => v + (focus[i] - v) * k);
    const fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw);
    const cp = Math.cos(cam.pitch), spp = Math.sin(cam.pitch);
    let eye = [cam.at[0] - fx * cp * cam.dist, cam.at[1] + spp * cam.dist, cam.at[2] - fz * cp * cam.dist];
    // Kamera nicht hinter Plattformen verstecken
    if (!demo || game.mode === 'race') {
      const dx = eye[0] - cam.at[0], dy = eye[1] - cam.at[1], dz = eye[2] - cam.at[2];
      const l = Math.hypot(dx, dy, dz);
      const hit = Engine.raycast(game.map, cam.at, [dx / l, dy / l, dz / l], l);
      if (hit) {
        const tt = Math.max(1.2, hit.t - 0.3);
        eye = [cam.at[0] + dx / l * tt, cam.at[1] + dy / l * tt, cam.at[2] + dz / l * tt];
      }
    }
    cam.eye = eye;
    Render.setCamera(eye, cam.at, fieldW, fieldH);
  }

  // ---------- Anzeigen ----------
  function updateHud() {
    if (demo) return;
    const me = myBall();
    if (game.phase === 'count') {
      const n = Math.ceil(game.countdown);
      if (n !== lastCount && n > 0) {
        lastCount = n;
        $('count').textContent = n;
        $('count').classList.remove('hidden');
        Sound.play.count(false);
      }
    }
    if (game.mode === 'race') {
      // Rennen: Zeit läuft hoch, im Ziel steht die Zielzeit
      $('hud-time').textContent = fmtTime(me && me.finish != null ? me.finish : replay ? Math.min(game.time, replay.data.time) : game.time);
      if (replay) $('hud-gate').textContent = `${Math.min(replay.gate, game.gates.length)}/${game.gates.length}`;
      if (me) $('hud-gate').textContent = `${Math.min(me.gate, game.gates.length)}/${game.gates.length}`;
    } else {
      const left = Math.max(0, game.duration - game.time);
      $('hud-time').textContent = `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`;
    }
    if (!me) return;
    $('hud-score').textContent = me.score;
    $('hud-wumms').textContent = `${me.wumms}%`;
    $('hud-wumms').style.color = me.wumms > 80 ? '#ff7a7a' : me.wumms > 40 ? '#ffd84a' : '#fff';
    const rank = Engine.ranking(game).filter(b => !b.gone);
    $('hud-place').textContent = `${rank.indexOf(me) + 1}/${rank.length}`;
  }

  // ---------- Schleife ----------
  function loop(now) {
    const dt = Math.min(0.05, (now - (lastT || now)) / 1000);
    lastT = now;
    const inp = Input.read();
    if (game && !paused) {
      if (!demo && inputs[ME] && watching) Object.assign(inputs[ME], { mx: 0, mz: 0, jump: false, fire: false });
      else if (!demo && inputs[ME]) {
        // Joystick relativ zur Kamera: vor = Blickrichtung, rechts = rechts im Bild
        const fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw);
        const i = inputs[ME];
        i.mx = fx * inp.jy - fz * inp.jx;
        i.mz = fz * inp.jy + fx * inp.jx;
        if (inp.jump) i.jump = true;
        i.fire = inp.fire;
      }
      if (net) net.smooth(dt, now);
      Engine.update(game, inputs, dt);
      if (ghostRec && !demo && game.phase === 'play') {
        const me = myBall();
        if (me && me.finish == null) Ghost.record(ghostRec, me, game.time);
      }
      handleEvents(game.events);
      if (replay && !demo) stepReplay();
      if (net) { net.afterStep(game.events); net.update(dt); }
      game.events.length = 0;
      if (demo && (game.time > 300 || (game.mode === 'race' && game.balls.every(b => b.finish != null) && game.time > game.balls.reduce((m, b) => Math.max(m, b.finish), 0) + 4))) newDemo();
    }
    if (game) {
      Engine.blend(game, true);   // Anzeige zwischen den festen Schritten überblenden (ruckelfrei bei 90/120 Hz)
      updateCamera(paused ? 0 : dt, inp);
      if (watching) checkSpec();
      const meB = !demo && ((watching && specBall()) || myBall());
      let ghost = null;
      if (ghostData && !demo && mode === 'solo') {
        const s = Ghost.sample(ghostData, ghostTime());   // gleicher Zeitpunkt wie der überblendete Ball
        if (!s.out) ghost = { ...s, label: ghostName ? t('ghostOf', { name: ghostName, time: fmtTime(ghostData.time) }) : t('ghostLabel', { time: fmtTime(ghostData.time) }) };
      }
      try {
        Render.frame(game, { dt: paused ? 0 : dt, time: now / 1000, meId: demo ? null : ME, nextGate: meB ? meB.gate : 0, gateFor: meB ? meB.id : null, ghost });
      } finally { Engine.blend(game, false); }
      updateHud();
      if (!demo) {
        Music.pause(paused);
        if (game.mode === 'battle' && game.phase === 'play' && game.duration - game.time <= 15) Music.final();
      }
    }
    animatePicker(now);
    requestAnimationFrame(loop);
  }

  // ---------- Knöpfe ----------
  $('btn-play').addEventListener('click', startGame);
  // schnellste eigene Fahrt: aus dem Browser oder online (von einem anderen Gerät)
  $('btn-replay').addEventListener('click', async () => {
    const btn = $('btn-replay'), d = MAPS.byId(menuMap()), key = raceKey(d.id);
    btn.disabled = true;
    try {
      const r = await resolveGhost('me', key, d.id, d.rev || 1).catch(() => ({ data: Ghost.load(key) }));
      if (!r.data) { toast(t('boardErr'), 'bad'); return; }
      if (!$('ov-menu').classList.contains('hidden') && menuMap() === d.id) startReplay(d.id, r.data, null, 'ov-menu');
    } finally { btn.disabled = false; }
  });
  $('btn-again').addEventListener('click', () => { if (mode === 'mp') startMatch(); else startGame(); });
  $('btn-menu').addEventListener('click', () => { if (mode === 'mp') toLobby(); else toMenu(); });
  $('btn-quit').addEventListener('click', () => {
    paused = false;
    if (mode === 'mp') { Versus.send('quit', {}); Versus.endMatch(); toLobby(); } else toMenu();
  });
  $('btn-resume').addEventListener('click', () => { if (!(isTouch && portrait())) setPause(false); });
  $('btn-pause').addEventListener('click', () => setPause(true));
  // Rennen solo neu starten (↻ oben links, im Pausenmenü oder Taste R)
  function restartRace() {
    if (replay && !demo && $('ov-board').classList.contains('hidden')) { const r = replay; paused = false; startReplay(r.map, r.data, r.name, r.back); return; }
    if (demo || !game || mode !== 'solo' || game.mode !== 'race' || !$('ov-board').classList.contains('hidden')) return;
    // angehalten, bis das neue Rennen steht (der Geist wird evtl. noch geladen); begin() lässt es wieder laufen
    paused = true; rotatePaused = false;
    startGame();
  }
  $('btn-restart').addEventListener('click', restartRace);
  $('btn-restart-pause').addEventListener('click', restartRace);
  window.addEventListener('keydown', e => {
    if (e.code === 'KeyR' && !e.repeat && !(e.target.closest && e.target.closest('input')) && document.body.classList.contains('playing')) restartRace();
  });
  $('btn-mute').addEventListener('click', () => { $('btn-mute').textContent = Sound.toggle() ? '🔇' : '🔊'; });
  $('btn-mute').textContent = Sound.muted ? '🔇' : '🔊';
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) setPause(true);
    Music.pause(document.hidden || paused);   // im Hintergrund (auch Mehrspieler) still, sonst stockt sie
  });
  $('btn-rotate-quit').addEventListener('click', () => {
    rotatePaused = false; paused = false;
    $('ov-rotate').classList.add('hidden');
    if (mode === 'mp') { Versus.send('quit', {}); Versus.endMatch(); toLobby(); } else toMenu();
  });

  Input.init({ stickEl: $('stick'), knobEl: $('stick-knob'), fireEl: $('fire'), jumpEl: $('jump'), fieldEl: field }, () => {
    if (paused) { if (!(isTouch && portrait())) setPause(false); } else setPause(true);
  });

  // ---------- Mehrspieler ----------
  function myName() {
    return (playerName() || $('input-name').value.trim()).slice(0, 20);
  }

  async function enterRoom(code) {
    $('menu-error').textContent = '';
    const name = myName();
    if (name.length < 2) {
      $('menu-error').textContent = t('errName');
      $('name-field').classList.remove('hidden');
      $('input-name').focus();
      return;
    }
    if (!playerName()) localStorage.setItem(NAME_KEY, name);
    Sound.unlock();
    $('btn-create-room').disabled = true;
    try {
      const room = await Versus.join(code, name);
      const q = new URLSearchParams(location.search);
      q.set('raum', room);
      history.replaceState(null, '', `${location.pathname}?${q}`);
      toLobby();
    } catch (err) {
      console.warn(err);
      $('menu-error').textContent = t('connErr');
      await Versus.leave();
    } finally {
      $('btn-create-room').disabled = false;
    }
  }

  function leaveRoom() {
    Versus.leave();
    history.replaceState(null, '', location.pathname);
  }

  function toLobby() {
    setWatching(false);
    if (!Versus.room) { toMenu(); return; }
    mode = 'mp'; net = null; resultShown = false;
    document.body.classList.remove('playing');
    $('hud-bar').classList.add('hidden');
    $('count').classList.add('hidden');
    if (!demo) newDemo();
    show('ov-lobby');
    renderLobby();
    leaveGameScreen();
    setTimeout(resize, 50);
  }

  function renderLobby() {
    if (!Versus.room) return;
    $('lobby-code').textContent = Versus.room;
    const ul = $('lobby-players');
    ul.innerHTML = '';
    const mem = Versus.members();
    mem.forEach((m, i) => {
      const li = document.createElement('li');
      if (m.id === Versus.me.id) li.className = 'me';
      const dot = document.createElement('span');
      dot.className = 'dot';
      dot.style.background = i < Versus.MAX_PLAYERS ? Engine.COLORS[i % Engine.COLORS.length] : 'transparent';
      const nm = document.createElement('span');
      nm.className = 'nm';
      nm.textContent = (i === 0 ? '★ ' : '') + m.name + (m.id === Versus.me.id ? ` (${t('you')})` : '');
      const tag = document.createElement('span');
      tag.className = 'sub';
      tag.textContent = i >= Versus.MAX_PLAYERS ? t('spectator') : m.matchId ? t('playing') : '';
      li.append(dot, nm, tag);
      ul.appendChild(li);
    });
    const host = Versus.isHost();
    const humans = Math.min(Versus.MAX_PLAYERS, mem.length);
    const maxBots = Versus.MAX_PLAYERS - humans;
    document.querySelectorAll('[data-mpbots]').forEach(b => {
      b.classList.toggle('active', +b.dataset.mpbots === Math.min(setup.mpBots, maxBots));
      b.disabled = +b.dataset.mpbots > maxBots;
    });
    document.querySelectorAll('[data-mpskill]').forEach(b => b.classList.toggle('active', b.dataset.mpskill === setup.skill));
    document.querySelectorAll('[data-mpgm]').forEach(b => b.classList.toggle('active', b.dataset.mpgm === setup.mpGm));
    $('mpmap-name').textContent = mapName(setup.mpMap[setup.mpGm]);
    $('lobby-host').classList.toggle('hidden', !host);
    $('btn-start').classList.toggle('hidden', !host || mem.length < 2 || Versus.busy);
    $('lobby-info').textContent = Versus.busy ? t('busy')
      : mem.length < 2 ? t('needTwo') : host ? '' : t('waitHost', { name: mem[0].name });
  }

  function startMatch() {
    if (!Versus.isHost()) return;
    const maxBots = Versus.MAX_PLAYERS - Math.min(Versus.MAX_PLAYERS, Versus.members().length);
    // Rundendauer: 3 Minuten (zum Ausprobieren per ?dauer=Sekunden kürzer)
    const race = raceGm(setup.mpGm);
    if (!setup.mpMap[setup.mpGm]) { toast(t('noTracks'), 'bad'); return; }
    const opts = {
      bots: Math.min(setup.mpBots, maxBots), skill: setup.skill, map: setup.mpMap[setup.mpGm],
      // eigene Strecke: Bausteine mitschicken, die anderen bauen sie damit nach
      track: MAPS.byId(setup.mpMap[setup.mpGm]).custom ? MAPS.byId(setup.mpMap[setup.mpGm]).track : undefined,
      duration: +new URLSearchParams(location.search).get('dauer') || (race ? Engine.RULES.raceDuration : Engine.RULES.duration),
    };
    if (!Versus.start(opts)) {
      // Mitspieler noch in der alten Runde: kurz warten
      setTimeout(() => { if (Versus.isHost() && !Versus.busy) Versus.start(opts); }, 1500);
    }
  }

  function startMp(m) {
    const host = m.host === Versus.me.id;
    const players = m.players.map(p => ({ id: p.id, name: p.name, remote: p.id !== Versus.me.id }));
    // Computer-Bälle: Namen aus dem Seed, damit alle dieselben sehen
    for (let i = 0; i < m.bots; i++) {
      players.push({ id: 'b' + i, name: BOT_NAMES[(m.seed + i) % BOT_NAMES.length], bot: m.skill, remote: !host });
    }
    ME = m.spectator ? null : Versus.me.id;
    mode = 'mp';
    ghostRec = null; ghostData = null;
    const g = Engine.create({ mapId: m.map, players, seed: m.seed, authority: host, duration: m.duration });
    net = Net.create(g, { meId: ME, hostId: m.host, isHost: host, send: (ev, payload) => Versus.send(ev, payload) });
    begin(g);
  }

  document.querySelectorAll('[data-mpgm]').forEach(b => b.addEventListener('click', () => {
    setup.mpGm = b.dataset.mpgm; saveSetup(); renderLobby(); newDemo();
  }));
  document.querySelectorAll('[data-mpbots]').forEach(b => b.addEventListener('click', () => {
    setup.mpBots = +b.dataset.mpbots; localStorage.setItem(SETUP_KEY, JSON.stringify(setup)); renderLobby();
  }));
  document.querySelectorAll('[data-mpskill]').forEach(b => b.addEventListener('click', () => {
    setup.skill = b.dataset.mpskill; localStorage.setItem(SETUP_KEY, JSON.stringify(setup)); renderLobby(); showSetup();
  }));
  $('btn-create-room').addEventListener('click', () => enterRoom(''));
  $('form-join').addEventListener('submit', e => {
    e.preventDefault();
    const code = Versus.normalizeCode($('input-room').value);
    if (code.length >= 4) enterRoom(code);
  });
  $('btn-start').addEventListener('click', startMatch);
  $('btn-leave').addEventListener('click', () => { leaveRoom(); toMenu(); });
  $('btn-copy-link').addEventListener('click', async () => {
    const url = `${location.origin}${location.pathname}?raum=${Versus.room}`;
    try {
      if (navigator.share && isTouch) await navigator.share({ title: 'Ballerfrens', url });
      else { await navigator.clipboard.writeText(url); toast(t('copied'), 'good'); }
    } catch (_) { /* abgebrochen */ }
  });

  Versus.on('change', () => { if (!$('ov-lobby').classList.contains('hidden')) renderLobby(); });
  Versus.on('status', s => {
    if (s === 'reconnecting') toast(t('reconnecting'));
    if (s === 'error') toast(t('connErr'), 'bad');
  });
  Versus.on('start', m => startMp(m));
  Versus.on('game', ({ event, data }) => {
    if (mode !== 'mp' || !net || !game) return;
    if (event === 'quit') { net.gone(data.id); return; }
    const r = net.receive(event, data, performance.now());
    if (r === 'final' && resultShown) renderResult();
  });
  Versus.on('gone', id => {
    if (mode !== 'mp' || !net || !game) return;
    net.gone(id);
    const m = Versus.match;
    if (m && id === m.host && !resultShown) {
      toast(t('hostLeft'), 'bad');
      Versus.endMatch();
      setTimeout(toLobby, 1500);
    }
  });
  window.addEventListener('beforeunload', () => { if (Versus.room) Versus.leave(); });

  // ---------- Joystick-Stufe (1 = voll am Kreisrand … 5 = voll bei 60 %) ----------
  const LEVEL_KEY = 'baller.joy';
  {
    const saved = Number(localStorage.getItem(LEVEL_KEY));
    if (saved) Input.level = saved;
    else {
      // bis v28: Empfindlichkeit in % (voll bei 78 % / Empfindlichkeit) → nächstgelegene Stufe
      const old = Number(localStorage.getItem('baller.sens'));
      Input.level = old ? 1 + Math.round((1 - Math.min(1, 0.78 / old)) / 0.1) : 3;
    }
  }
  function syncSens() {
    document.querySelectorAll('.sens-range').forEach(r => { r.value = Input.level; });
    document.querySelectorAll('.sens-val').forEach(el => {
      el.textContent = `${t('level')} ${Input.level} · ${t('fullAt', { p: Math.round(Input.fullAt * 100) })}`;
    });
  }
  document.querySelectorAll('.sens-range').forEach(r => r.addEventListener('input', () => {
    Input.level = Number(r.value);
    localStorage.setItem(LEVEL_KEY, String(Input.level));
    syncSens();
  }));
  syncSens();

  // ---------- Kartenauswahl mit Vorschau (wie die Streckenwahl bei Turbofrens) ----------
  // Karten untereinander (hochkant) bzw. nebeneinander (quer); die mittlere ist hervorgehoben und zeigt ihre
  // beweglichen Plattformen in Bewegung. Antippen der hervorgehobenen Karte wählt sie.
  let picker = null;    // { ctx: 'menu' | 'lobby', gm, cards, focus, back }
  function openMaps(ctx, opts = {}) {
    const gm = ctx === 'lobby' ? setup.mpGm : setup.gm;
    const chosen = ctx === 'lobby' ? setup.mpMap[gm] : setup.map[gm];
    const list = $('map-list');
    list.innerHTML = '';
    const defs = gm === 'custom' ? MAPS.pool() : MAPS.forMode(gm, ctx !== 'lobby');
    if (gm === 'custom' && !opts.fresh) refreshPool(ctx);
    if (!defs.length) list.innerHTML = `<p class="muted map-empty">${esc(t('poolEmpty'))}</p>`;
    // ready: erst nach dem Hinscrollen zur gewählten Karte folgt der Fokus dem Scrollen (beim Neuaufbau der Liste
    // meldet der Browser ein Scroll-Ereignis an Position 0 – sonst wäre beim ersten Öffnen immer Karte 1 aktiv)
    picker = { ctx, gm, focus: Math.max(0, defs.findIndex(d => d.id === chosen)), back: ctx === 'lobby' ? 'ov-lobby' : 'ov-menu', ready: false };
    picker.cards = defs.map((d, k) => {
      const el = document.createElement('div');
      el.className = 'map-card';
      el.setAttribute('role', 'button');
      el.tabIndex = 0;
      el.innerHTML = '<div class="mc-title"><span class="mc-num"></span><span class="mc-name"></span><span class="mc-pick"></span></div>'
        + '<div class="mc-view"><canvas></canvas><span class="mc-hint"></span></div><div class="mc-info"></div>';
      el.querySelector('.mc-num').textContent = k + 1;
      el.querySelector('.mc-name').textContent = d.name[lang] || d.name.en;
      if (d.extreme) el.classList.add('extreme');
      el.querySelector('.mc-pick').textContent = d.id === chosen ? '✓ ' + t('picked') : '';
      el.classList.toggle('chosen', d.id === chosen);
      el.querySelector('.mc-hint').textContent = t('tapToPick');
      fillInfo(el.querySelector('.mc-info'), d);
      el.addEventListener('click', () => { if (picker && picker.focus === k) pickMap(d.id); else if (picker) scrollToCard(k, true); });
      el.addEventListener('keydown', e => { if (e.key === 'Enter') pickMap(d.id); });
      list.appendChild(el);
      return { def: d, el, cv: el.querySelector('canvas') };
    });
    $('maps-title').textContent = t(gm === 'custom' ? 'pickCustom' : gm === 'race' ? 'pickTrack' : 'pickArena');
    show('ov-maps');
    requestAnimationFrame(() => {
      if (!picker || !picker.cards.length) return;
      layoutCards();
      picker.cards.forEach(c => Preview.draw(c.cv, c.def, 0));
      scrollToCard(picker.focus, false);
      setFocus(picker.focus);
      picker.ready = true;
    });
  }

  function fillInfo(info, d) {
    const f = Preview.features(d);
    const tags = [];
    if (d.extreme) tags.push(t('soloOnly'));
    if (d.level) {
      const sp = document.createElement('span');
      sp.className = 'mc-lvl-' + d.level;
      // Eigenbau: eigene Strecke oder Ersteller
      sp.textContent = d.custom && !d.own ? t('byAuthor', { name: d.online ? d.online.author : '?' })
        : t({ easy: 'lvlEasy', hard: 'lvlHard', extreme: 'lvlExtreme', custom: 'lvlCustom' }[d.level]);
      info.appendChild(sp);
    }
    if (d.custom && d.own) tags.push(t(Custom.live(d) ? 'stOnline' : d.online ? 'stChanged' : 'stLocal'));
    if (d.custom && d.online && Custom.live(d)) {
      tags.push(t('authorTime', { time: fmtTime(d.online.authorMs / 1000) }));
      if (d.online.drivers) tags.push(t('nDrivers', { n: d.online.drivers }));
    }
    if (d.mode === 'race') tags.push(`≈ ${Math.round(f.length / 10) * 10} m`, t('nGates', { n: f.gates }));
    else tags.push(t('nSpawns', { n: f.spawns }));
    if (f.ferries) tags.push(t('fMovers', { n: f.ferries }));
    if (f.lifts) tags.push(t('fLifts', { n: f.lifts }));
    if (f.pads) tags.push(t('fPads', { n: f.pads }));
    for (const x of tags) { const sp = document.createElement('span'); sp.textContent = x; info.appendChild(sp); }
    // eigener Bestwert (nur im Menü, nicht in der Lobby)
    if (picker && picker.ctx === 'lobby') return;
    const b = shownBest(d.mode === 'race' ? `race-${raceKey(d.id)}` : `${d.id}-${setup.bots}-${setup.skill}`);
    if (b != null) {
      const sp = document.createElement('span');
      sp.className = 'mc-best';
      sp.textContent = `${t(d.mode === 'race' ? 'bestTime' : 'best')} ${fmtBest(b, d.mode === 'race')}`;
      info.appendChild(sp);
    }
  }

  /** Kartengröße so wählen, dass eine Karte samt Titel ganz in die Liste passt. */
  function layoutCards() {
    if (!picker) return;
    if (!picker.cards.length) return;
    const list = $('map-list'), c = picker.cards[0].el;
    const extra = c.offsetHeight - c.querySelector('.mc-view').offsetHeight;
    const w = horizList()
      ? Math.min(list.clientWidth * 0.72, (list.clientHeight - extra - 16) * 16 / 9)
      : Math.min(list.clientWidth - 32, 640, (list.clientHeight - extra - 40) * 16 / 9);
    list.style.setProperty('--mcw', Math.max(200, Math.floor(w)) + 'px');
  }
  const horizList = () => getComputedStyle($('map-list')).flexDirection === 'row';

  function scrollToCard(k, smooth) {
    const list = $('map-list'), el = picker.cards[k].el, lr = list.getBoundingClientRect(), r = el.getBoundingClientRect();
    const behavior = smooth ? 'smooth' : 'auto';
    if (horizList()) list.scrollTo({ left: list.scrollLeft + r.left + r.width / 2 - (lr.left + list.clientWidth / 2), behavior });
    else list.scrollTo({ top: list.scrollTop + r.top + r.height / 2 - (lr.top + list.clientHeight / 2), behavior });
  }
  function setFocus(k) {
    picker.focus = k;
    picker.cards.forEach((c, i) => c.el.classList.toggle('focus', i === k));
  }
  $('map-list').addEventListener('scroll', () => {
    if (!picker || !picker.ready || !picker.cards.length) return;
    const list = $('map-list'), lr = list.getBoundingClientRect(), h = horizList();
    const mid = h ? lr.left + list.clientWidth / 2 : lr.top + list.clientHeight / 2;
    let best = 0, bd = Infinity;
    picker.cards.forEach((c, k) => {
      const r = c.el.getBoundingClientRect(), d = Math.abs(h ? r.left + r.width / 2 - mid : r.top + r.height / 2 - mid);
      if (d < bd) { bd = d; best = k; }
    });
    if (best !== picker.focus) { Preview.draw(picker.cards[picker.focus].cv, picker.cards[picker.focus].def, 0); setFocus(best); }
  }, { passive: true });

  function pickMap(id) {
    if (!picker) return;
    if (picker.ctx === 'lobby') setup.mpMap[picker.gm] = id; else setup.map[picker.gm] = id;
    saveSetup();
    closeMaps();
    showSetup(); updateBest();
    if (Versus.room) renderLobby();
    newDemo();
  }
  function closeMaps() {
    if (!picker) return;
    const back = picker.back;
    picker = null;
    show(back);
  }
  // ---------- Streckenpool (Eigenbau) online ----------
  const sigOf = () => MAPS.pool().map(d => `${d.id}.${d.rev}.${d.online ? d.online.rev + '.' + d.online.drivers : ''}`).join();
  /** Online-Strecken neu laden; ist die Kartenauswahl des Eigenbaus offen und hat sich etwas geändert, neu aufbauen. */
  async function refreshPool(ctx) {
    let rows;
    try { rows = await Online.trackList(); } catch (err) { console.warn('Ballerfrens: Streckenpool nicht geladen', err); return false; }
    if (game && !demo && !resultShown) return false;   // nicht mitten im Spiel umbauen
    const before = sigOf();
    Custom.syncOnline(rows);
    fixCustom();
    if (sigOf() === before) return true;
    saveSetup();
    if (picker && picker.gm === 'custom' && (!ctx || picker.ctx === ctx)) openMaps(picker.ctx, { fresh: true });
    else if (!$('ov-menu').classList.contains('hidden')) { showSetup(); updateBest(); }
    if (Versus.room) renderLobby();
    return true;
  }

  /** Eigene Strecke nach der Zielankunft hochladen (Bestzeit dieser Fassung als Zeit des Erstellers). */
  async function uploadOwn(def) {
    const best = getBest()[`race-${raceKey(def.id)}`], tr = Custom.get(def.id);
    if (best == null || !tr) { toast(t('upNeedFinish'), 'bad'); return; }
    if (!Online.getPlayer()) { toast(t('upLogin')); openBoard(); return; }
    if (tr.name.trim().length < 2) { toast(t('upName'), 'bad'); return; }
    if (Custom.nameTaken(tr.name, tr.id, Online.cachedTracks())) { toast(t('upNameTaken'), 'bad'); return; }
    const btn = $('btn-upload');
    btn.disabled = true;
    try {
      await Online.uploadTrack(tr, def.rev, best);
    } catch (err) {
      const m = /name_taken|baller_tracks_name|taken|too_many|too_fast|implausible|unknown_player/.exec(err.message);
      toast(t(m ? { name_taken: 'upNameTaken', baller_tracks_name: 'upNameTaken', taken: 'upTaken', too_many: 'upTooMany', too_fast: 'upTooFast', implausible: 'upBad', unknown_player: 'upLogin' }[m[0]] : 'onlineOff'), 'bad');
      return;
    } finally { btn.disabled = false; }
    // jetzt online: Online-Angaben setzen (auch wenn das Neuladen des Pools scheitert), Bestzeit und Geist melden
    def.online = { rev: def.rev, author: Online.getPlayer().name, authorMs: Math.round(best * 1000), drivers: 0 };
    btn.classList.add('hidden');
    toast(t('uploaded', { name: tr.name }), 'good');
    const g = Ghost.load(raceKey(def.id));
    if (g) Online.submitGhost(g);
    await reportOnline(entryFor(def.id, 0, 'normal'), best);
    refreshPool();
  }
  $('btn-upload').addEventListener('click', () => { if (game && game.map.def.own) uploadOwn(game.map.def); });

  /** Hervorgehobene Vorschau bewegt sich (bewegliche Plattformen). */
  function animatePicker(now) {
    if (!picker) return;
    const c = picker.cards[picker.focus];
    if (c && c.def.boxes.some(b => b.move)) Preview.draw(c.cv, c.def, now / 1000);
  }
  $('btn-map').addEventListener('click', () => openMaps('menu'));
  $('btn-mpmap').addEventListener('click', () => openMaps('lobby'));
  $('btn-maps-back').addEventListener('click', closeMaps);
  window.addEventListener('resize', () => {
    if (!picker || !picker.cards.length) return;
    layoutCards();
    picker.cards.forEach(c => Preview.draw(c.cv, c.def, 0));
    scrollToCard(picker.focus, false);
  });

  // ---------- Online-Bestenliste (Supabase, siehe js/online.js) ----------
  // Rennen: Bestzeit je Strecke und Fassung; Kampf: Bestpunkte je Karte, Gegnerzahl und Stärke (wie die Bestwerte im Browser)
  const entryFor = (mapId, bots, skill) => {
    const d = MAPS.byId(mapId);
    return { kind: d.mode === 'race' ? 'race' : 'battle', map: d.id, rev: d.mode === 'race' ? d.rev || 1 : 1, bots, skill };
  };
  const soloEntry = () => entryFor(menuMap(), menuBots(), setup.skill);
  const devIcon = d => d === 'mobile' ? '📱' : '🖥️';
  const devName = d => t(d === 'mobile' ? 'devMobile' : 'devPc');
  const fmtValue = (e, v) => e.kind === 'race' ? fmtTime(v / 1000) : t('pts', { n: v });
  const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /** Nach einer Solo-Runde: Ergebnis melden und die Platzierung im Ergebnis zeigen. */
  async function reportOnline(e, value) {
    const el = $('over-online');
    if (!Online.getPlayer()) { el.textContent = t('onlineNo'); return; }
    Online.submit(e, value);
    const ok = await Online.flush();
    if (!ok) { el.textContent = t('onlineOff'); return; }
    try {
      const r = await Online.myRank(e);
      el.textContent = r ? `${t('onlineRank', { r: r.rank, n: r.total })} ${devIcon(Online.device)}` : '';
    } catch (_) { el.textContent = t('onlineOff'); }
  }

  /** Nach dem Anmelden: Bestwerte aus dem Browser nachmelden (der Server nimmt nur plausible Werte). */
  function submitLocalBests() {
    for (const [k, v] of Object.entries(getBest())) {
      let m = /^race-(\w+)\.r(\d+)$/.exec(k);
      if (m) {
        const d = MAPS.list.find(x => x.id === m[1] && x.mode === 'race' && !offline(x));
        if (d && (d.rev || 1) === +m[2]) Online.submit(entryFor(d.id, 0, 'normal'), v);
        continue;
      }
      m = /^(\w+)-([1-5])-(easy|normal|hard)$/.exec(k);
      const d = m && MAPS.list.find(x => x.id === m[1] && x.mode === 'battle');
      if (d) Online.submit(entryFor(d.id, +m[2], m[3]), v);
    }
    // Geister aus dem Browser (je Strecke in der aktuellen Fassung)
    for (const d of MAPS.list.filter(x => x.mode === 'race')) { const g = !offline(d) && Ghost.load(raceKey(d.id)); if (g) Online.submitGhost(g); }
    Online.flush();
  }

  const board = { map: 'park', bots: 3, skill: 'normal', seq: 0, codeShown: false, back: 'ov-menu' };
  /** Bestenliste öffnen – aus dem Menü oder über 🏆 in der Titelzeile von überall (Solo-Spiel wird angehalten). */
  function openBoard() {
    if (!$('ov-board').classList.contains('hidden')) { closeBoard(); return; }
    if (picker) closeMaps();
    if (!demo && mode === 'solo' && !paused && !resultShown) setPause(true);
    board.back = overlays.find(o => !$(o).classList.contains('hidden')) || null;
    board.map = mode === 'mp' && Versus.room ? setup.mpMap[setup.mpGm] : menuMap();
    if (!board.map || offline(MAPS.byId(board.map))) board.map = boardMaps()[0].id;
    board.bots = setup.bots;
    board.skill = setup.skill;
    show('ov-board');
    renderAccount();
    loadBoard();
  }
  function closeBoard() {
    show(board.back);
    if (board.back === 'ov-menu') { showSetup(); updateBest(); }
    if (board.back === 'ov-lobby') renderLobby();
  }

  /** Karten der Bestenliste (ohne Testgelände) */
  // Reihenfolge und Nummern wie in der Kartenauswahl: erst die Rennstrecken, dann die Arenen, dann der Eigenbau
  const boardMaps = () => [...MAPS.forMode('race'), ...MAPS.forMode('battle'), ...MAPS.pool()].filter(d => !offline(d) && !d.guest);
  const pickerNum = d => (d.custom ? MAPS.pool() : MAPS.forMode(d.mode)).indexOf(d) + 1;

  async function loadBoard() {
    const seq = ++board.seq;
    const e = entryFor(board.map, board.bots, board.skill);
    $('board-map').textContent = `${pickerNum(MAPS.byId(board.map))}. ${mapName(board.map)}`;
    $('board-kind').textContent = t(e.kind === 'race' ? 'boardRace' : 'boardBattle');
    $('board-opts').classList.toggle('hidden', e.kind === 'race');
    document.querySelectorAll('[data-bbots]').forEach(b => b.classList.toggle('active', +b.dataset.bbots === board.bots));
    document.querySelectorAll('[data-bskill]').forEach(b => b.classList.toggle('active', b.dataset.bskill === board.skill));
    const ol = $('board-list');
    ol.innerHTML = `<li class="info">${esc(t('boardLoading'))}</li>`;
    $('board-me').textContent = '';
    try {
      await Online.flush();
      const [rows, mine] = await Promise.all([Online.leaderboard(e, 50), Online.myRanks(e)]);
      if (seq !== board.seq) return;
      const me = Online.getPlayer();
      ol.innerHTML = rows && rows.length ? '' : `<li class="info">${esc(t('boardEmpty'))}</li>`;
      for (const r of rows || []) {
        const li = document.createElement('li');
        if (me && r.name === me.name) li.className = 'me';
        // Rennen: „Replay“ hinter der Zeit zeigt die gespeicherte Fahrt
        const canReplay = e.kind === 'race' && r.ghost_id != null && !Versus.room;
        li.innerHTML = `<span class="pl">${esc(r.rank)}.</span><span class="nm">${esc(r.name)}</span><span class="pts">${esc(fmtValue(e, r.value))}</span>`
          + (e.kind !== 'race' ? '' : canReplay ? `<button type="button" class="rplay" title="${esc(t('replayTitle'))}">${esc(t('replay'))}</button>` : '<span class="rnone"></span>')
          + `<span class="dev" title="${esc(devName(r.device))}">${devIcon(r.device)}</span>`;
        // Rennen: 👻 wählt diesen Geist als Gegner (nur wenn die Fahrt gespeichert ist)
        if (e.kind === 'race') {
          const pk = setup.ghostPick[raceKey(board.map)];
          li.insertAdjacentHTML('beforeend', r.ghost_id == null ? '<span class="gnone"></span>'
            : `<button type="button" class="gpick${setup.ghost === 'pick' && pk && String(pk.id) === String(r.ghost_id) ? ' on' : ''}" title="${esc(t('ghostPickTitle'))}">👻</button>`);
          const gb = li.querySelector('.gpick');
          if (gb) gb.addEventListener('click', () => {
            setup.ghostPick[raceKey(board.map)] = { id: Number(r.ghost_id), name: r.name, device: r.device };
            setup.ghost = 'pick';
            saveSetup();
            ol.querySelectorAll('.gpick').forEach(x => x.classList.toggle('on', x === gb));
            toast(t('ghostPicked', { name: r.name }), 'good');
          });
        }
        const rb = li.querySelector('.rplay');
        if (rb) rb.addEventListener('click', async () => {
          const map = board.map;
          rb.disabled = true;
          try {
            const d = await Online.getGhost(Number(r.ghost_id));
            if (!Ghost.valid(d) || d.map !== raceKey(map)) throw new Error('ghost_invalid');
            if (!$('ov-board').classList.contains('hidden') && board.map === map) startReplay(map, d, r.name, 'ov-board');
          } catch (err) { console.warn(err); toast(t('boardErr'), 'bad'); }
          finally { rb.disabled = false; }
        });
        ol.appendChild(li);
      }
      // eigene Platzierung je Gerät, dieses Gerät zuerst
      mine.sort((a, b) => (b.device === Online.device) - (a.device === Online.device));
      $('board-me').textContent = !me ? '' : mine.length
        ? mine.map(m => t('youRank', { r: m.rank, n: m.total, v: `${fmtValue(e, m.value)} ${devIcon(m.device)}` })).join('\n') : t('youNone');
    } catch (err) {
      console.warn(err);
      if (seq === board.seq) ol.innerHTML = `<li class="info">${esc(t('boardErr'))}</li>`;
    }
  }

  // ---------- Spieler (Vorlage Snekfrens; ein Profil für alle Gamefrens-Spiele, siehe online.js) ----------
  /** Name im 👤-Knopf; in der Bestenliste für Gäste der Hinweis zum Anlegen. */
  function renderAccount() {
    const p = Online.getPlayer();
    $('player-name').textContent = p ? p.name : t('guest');
    $('board-account').textContent = p ? '' : t('boardGuest');
  }
  /** Nach Anmelden/Abmelden (hier oder in einem anderen Tab): Anzeige, Bestenliste (falls offen) und Namensfeld neu. */
  function accountChanged() {
    renderAccount();
    if (!$('ov-board').classList.contains('hidden')) loadBoard();
    if (!$('ov-menu').classList.contains('hidden')) updateBest();
    syncNameField();
  }
  const dlgPlayer = $('dlg-player');
  function openPlayerDialog() {
    // Solo-Spiel anhalten, solange das Fenster offen ist
    if (!demo && mode === 'solo' && !paused && !resultShown) setPause(true);
    const p = Online.getPlayer();
    $('player-error').textContent = '';
    $('player-current').classList.toggle('hidden', !p);
    if (p) {
      $('player-current-name').textContent = p.name;
      $('player-code').value = p.id;
    }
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
  /** Angemeldet: Fenster zu, lokale Bestwerte nachmelden, Willkommen. */
  function loggedIn(p) {
    dlgPlayer.close();
    syncBest();
    accountChanged();
    toast(t('welcome') + p.name);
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
  $('btn-logout').addEventListener('click', () => {
    Online.clearPlayer();
    dlgPlayer.close();
    accountChanged();
  });
  $('btn-copy-code').addEventListener('click', async () => {
    const p = Online.getPlayer();
    try { await navigator.clipboard.writeText(p.id); $('btn-copy-code').textContent = t('codeCopied'); }
    catch (_) { $('player-code').select(); }
    setTimeout(() => { $('btn-copy-code').textContent = t('copy'); }, 1500);
  });
  // in einem anderen Tab (anderes Spiel) an- oder abgemeldet
  window.addEventListener('storage', e => { if (e.key === 'frens.player') { syncBest(); accountChanged(); } });

  $('btn-board').addEventListener('click', openBoard);
  $('btn-board-top').addEventListener('click', openBoard);
  $('btn-board-back').addEventListener('click', closeBoard);
  document.querySelectorAll('[data-board-step]').forEach(b => b.addEventListener('click', () => {
    const list = boardMaps(), n = list.length, k = list.findIndex(d => d.id === board.map);
    board.map = list[(k + Number(b.dataset.boardStep) + n) % n].id;
    loadBoard();
  }));
  document.querySelectorAll('[data-bbots]').forEach(b => b.addEventListener('click', () => { board.bots = +b.dataset.bbots; loadBoard(); }));
  document.querySelectorAll('[data-bskill]').forEach(b => b.addEventListener('click', () => { board.skill = b.dataset.bskill; loadBoard(); }));
  /** Namensfeld für Räume nur ohne Gamefrens-Spieler. */
  function syncNameField() { $('name-field').classList.toggle('hidden', !!playerName()); }

  // für Tests im Browser (nur lesen)
  window.Ballerfrens = { get game() { return game; }, get cam() { return cam; }, get me() { return ME; },
    get ghost() { return ghostData ? { name: ghostName, time: ghostData.time } : null; } };

  $('footer').textContent = `Ballerfrens v${APP_VERSION}`;
  showFsButton();
  applyLang();
  showSetup();
  updateBest();
  newDemo();
  resize();
  // Name für Räume (nur nötig ohne Gamefrens-Spieler)
  $('input-name').value = localStorage.getItem(NAME_KEY) || '';
  syncNameField();
  Online.flush().catch(() => {});
  syncBest();   // meldet auch fehlende Bestwerte und Bestfahrten aus dem Browser nach (früher einmalig: baller.sync3)
  // Einladungslink ?raum=ABCD
  // ---------- Strecken-Editor ----------
  const toEditor = id => {
    // eingebettet (Probefahrt): der Editor schließt die Ebene und ist sofort wieder da
    if (EMBED) { parent.postMessage({ baller: 'editor' }, location.origin); return; }
    // eigene Strecke: öffnen; offizielle (aus dem Baukasten) oder fremde aus dem Pool: als Kopie laden (Lade-Dialog)
    const d = id ? MAPS.byId(id) : null, ok = d && d.id === id;
    location.href = 'editor/' + (ok && d.own ? `?id=${id}` : ok && (d.remote || Array.isArray(d.rec)) ? `?load=${id}` : '');
  };
  $('btn-editor').addEventListener('click', () => toEditor(raceGm() ? menuMap() : null));
  $('btn-editor-pause').addEventListener('click', () => toEditor(game && game.map.def.id));
  $('btn-editor-over').addEventListener('click', () => toEditor(game && game.map.def.id));
  // Probefahrt aus dem Editor: ?track=<id> startet die eigene Strecke sofort
  const tryTrack = new URLSearchParams(location.search).get('track');
  if (tryTrack && MAPS.byId(tryTrack).custom && MAPS.byId(tryTrack).id === tryTrack) {
    setup.gm = 'custom'; setup.map.custom = tryTrack; saveSetup();
    history.replaceState(null, '', location.pathname);
    showSetup(); updateBest();
    startGame();
    // Vollbild braucht ein Antippen (der Start kam ohne): auf Touch-Geräten schaltet die erste Berührung im Spiel es ein
    if (isTouch && !EMBED) {
      const fsOnTouch = () => {
        document.removeEventListener('touchend', fsOnTouch, true);
        document.removeEventListener('pointerup', fsOnTouch, true);
        if (!demo && !fsEl()) goFullscreen();
      };
      document.addEventListener('touchend', fsOnTouch, true);
      document.addEventListener('pointerup', fsOnTouch, true);
    }
  }

  const invite = new URLSearchParams(location.search).get('raum');
  if (invite) {
    $('input-room').value = Versus.normalizeCode(invite);
    if (myName().length >= 2) enterRoom(invite);
    else { $('name-field').classList.remove('hidden'); $('input-name').focus(); }
  }
  // Streckenpool online auffrischen (Eigenbau)
  if (!tryTrack) refreshPool();
  requestAnimationFrame(loop);
})();
