// Verbindet Spiel, Darstellung, Steuerung, Töne und Mehrspieler.
const App = (() => {
  const APP_VERSION = 33;
  const $ = id => document.getElementById(id);
  const DT = Engine.DT;
  const t_ = I18n.t;
  const isTouch = Input.hasTouch();

  const settings = {
    track: Tracks.DEFS.some(d => d.id === localStorage.getItem('turbo.track')) ? localStorage.getItem('turbo.track') : 'neon',
    diff: localStorage.getItem('turbo.diff') || 'normal',
    steer: localStorage.getItem('turbo.steer'),
    craft: Math.max(0, Math.min(Engine.CRAFTS.length - 1, Number(localStorage.getItem('turbo.craft')) || 0)),
    // Geist im Zeitfahren: 'me' (eigene Bestfahrt, auch von anderen Geräten), 'top' (schnellste online), 'pick' (aus der Bestenliste)
    ghostsel: ['me', 'top', 'pick'].includes(localStorage.getItem('turbo.ghostsel')) ? localStorage.getItem('turbo.ghostsel') : 'me',
  };
  let ghostPick = {};   // je Strecke der in der Bestenliste gewählte Geist { id, name }
  try { ghostPick = JSON.parse(localStorage.getItem('turbo.ghostPick')) || {}; } catch (_) { /* leer */ }
  // Steuerung: auf Touch-Geräten Touch (Joystick, Standard) oder Neigung; am PC Tasten
  settings.steer = !isTouch ? 'keys' : settings.steer === 'tilt' ? 'tilt' : 'touch';

  // Zustand
  let race = null, me = null, kind = 'attract';   // attract | solo | mp
  let paused = false, acc = 0, last = 0, clock = 0;
  let camH = 0, camZ = 0, camCar = null, steerSm = 0, boostVis = 0;
  // Zuschauen im Mehrspieler: nach dem eigenen Ziel (oder als Zuschauer ohne Gleiter) einem anderen folgen
  let specCar = null, watching = false;
  let resultShown = false, resultFinal = false, myDoneAt = 0, stepCount = 0;
  let lowBeep = 0, boostTold = false, pitTold = 0, lastCount = null, bannerUntil = 0;
  let wakeLock = null;
  let attractTrack = settings.track;   // Strecke des Demo-Rennens
  let picker = null;                   // offene Streckenauswahl: { cards, focus, pending }
  let tt = null;                       // Zeitfahren: { rec, ghost, gcar, pmax, saved }
  const single = () => kind === 'solo' || kind === 'tt';

  // ---------- Hilfen ----------
  const fmt = s => {
    if (!(s > 0)) return '–';
    const m = Math.floor(s / 60), r = s - m * 60;
    return `${m}:${r < 10 ? '0' : ''}${r.toFixed(2)}`;
  };
  const show = (id, on) => $(id).classList.toggle('hidden', !on);
  let toastTimer = null;
  function toast(msg, bad = false, ms = 1600) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.toggle('bad', bad);
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), ms);
  }
  function banner(text, go = false, ms = 900) {
    const el = $('banner');
    el.textContent = text;
    el.classList.toggle('go', go);
    bannerUntil = performance.now() + ms;
  }
  const vibrate = ms => { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (_) { /* egal */ } };

  function playerName() {
    const own = localStorage.getItem('turbo.name');
    if (own) return own;
    const p = Online.getPlayer();          // gemeinsames Gamefrens-Profil
    return p ? p.name : '';
  }

  const bestKey = id => 'turbo.best.' + id;
  const readBest = id => { try { return JSON.parse(localStorage.getItem(bestKey(id))) || {}; } catch (_) { return {}; } };

  // Geist: je Strecke die beste Zeitfahrt, alle 0,1 s eine Probe [x, y, h·1000, z, Fortschritt, Lenkung·100]
  const GHOST_DT = 0.1, GS = 6;
  const ghostKey = id => 'turbo.ghost.' + id;
  function loadGhost(id) {
    try {
      const g = JSON.parse(localStorage.getItem(ghostKey(id)));
      if (validGhost(g)) return g;
    } catch (_) { /* kaputt */ }
    return null;
  }
  const validGhost = g => !!g && g.v === 1 && Array.isArray(g.s) && g.s.length >= GS * 2 && g.s.length % GS === 0 && g.t > 0;
  const fmtD = d => (d < 0 ? '−' : '+') + Math.abs(d).toFixed(2);

  // ---------- Menü ----------
  function buildMenu() {
    const k = Tracks.DEFS.findIndex(d => d.id === settings.track);
    $('btn-track-name').textContent = `${k + 1}. ${trackName(Tracks.DEFS[k])}`;
    document.querySelectorAll('.seg-music button').forEach(b => b.classList.toggle('active', (b.dataset.v === 'on') === Music.enabled));
    const pk = ghostPick[settings.track];
    $('ghost-pick').classList.toggle('hidden', !pk);
    $('ghost-pick').textContent = pk ? `👻 ${pk.name}` : '';
    for (const [id, key] of [['seg-diff', 'diff'], ['seg-steer', 'steer'], ['seg-ghostsel', 'ghostsel']]) {
      $(id).querySelectorAll('button').forEach(b => {
        b.classList.toggle('active', b.dataset.v === (key === 'ghostsel' ? ghostMode() : settings[key]));
      });
    }
    prepGhost();
    showGhostInfo();
    $('opt-steer').classList.toggle('hidden', !isTouch);
    document.querySelectorAll('.sens-opt').forEach(el => el.classList.toggle('hidden', settings.steer !== 'tilt'));
    syncSens();
    $('controls-hint').textContent = t_(settings.steer === 'tilt' ? 'ctlTilt' : settings.steer === 'touch' ? 'ctlZones' : 'ctlKeys');
    renderStats();
    if (!$('input-name').value) $('input-name').value = playerName();
  }

  // Eigene Bestzeiten vom Server (alle Geräte, Online.syncBest): bessere als im Browser werden mit angezeigt.
  // „Zurücksetzen“ blendet die bis dahin gefahrenen Server-Zeiten dieser Strecke und dieses Modus aus.
  const RESET_KEY = 'turbo.resetAt';
  const readReset = () => { try { return JSON.parse(localStorage.getItem(RESET_KEY)) || {}; } catch (_) { return {}; } };
  function serverBest(id, mode) {
    const v = (Online.bestAll()[id] || {})[mode], r = (readReset()[id] || {})[mode === 'tt' ? 'tt' : 'solo'] || 0;
    return v && v.at > r ? v : null;
  }
  /** Abgleich: Offenes melden, eigene Bestzeiten vom Server holen, fehlende aus dem Browser nachmelden. */
  function syncBest() {
    if (!Online.getPlayer()) return;
    Online.flush().then(() => Online.syncBest())
      .then(changed => { submitLocalBests(); if (changed && !$('ov-menu').classList.contains('hidden')) renderStats(); })
      .catch(err => console.warn('Turbofrens: Bestzeiten nicht abgeglichen', err));
  }

  // Eigene Bestwerte der gewählten Strecke, je Modus mit „Zurücksetzen“ (zweiter Tipp bestätigt)
  function renderStats() {
    const id = settings.track, best = readBest(id), gh = loadGhost(id);
    const sLap = serverBest(id, 'lap'), sTt = serverBest(id, 'tt');
    if (sLap && !(best.lap <= sLap.s)) best.lap = sLap.s;
    const tt = sTt && !(gh && gh.t <= sTt.s) ? { t: sTt.s, craft: sTt.craft } : gh;
    const box = $('menu-best');
    box.innerHTML = '';
    const row = (mode, label, text) => {
      const r = document.createElement('div');
      r.className = 'stat-row';
      r.innerHTML = '<span class="stat-txt"><b></b> <span></span></span><button type="button" class="link stat-reset"></button>';
      r.querySelector('b').textContent = label;
      r.querySelector('.stat-txt span').textContent = text;
      const btn = r.querySelector('button');
      btn.textContent = t_('reset');
      btn.addEventListener('click', () => {
        if (!btn.classList.contains('armed')) {
          btn.classList.add('armed');
          btn.textContent = t_('resetSure');
          clearTimeout(btn._t);
          btn._t = setTimeout(() => { btn.classList.remove('armed'); btn.textContent = t_('reset'); }, 3000);
          return;
        }
        localStorage.removeItem(mode === 'tt' ? ghostKey(id) : bestKey(id));
        const rs = readReset();
        (rs[id] = rs[id] || {})[mode] = Date.now();
        localStorage.setItem(RESET_KEY, JSON.stringify(rs));
        renderStats();
        if (cardEls) cardEls.forEach(fillCard);
      });
      box.appendChild(r);
    };
    if (best.race || best.lap) row('solo', t_('soloShort'), `${fmt(best.race)} · ${t_('bestLap')} ${fmt(best.lap)}`);
    if (tt) row('tt', t_('ttTitle'), `${fmt(tt.t)} · ${Engine.CRAFTS[tt.craft] ? Engine.CRAFTS[tt.craft].name : '?'}`);
  }

  // ---------- Online-Bestenliste ----------
  const board = { track: 'neon', mode: 'tt', seq: 0, codeShown: false, back: [] };
  const OVERLAYS = ['ov-menu', 'ov-lobby', 'ov-pause', 'ov-result'];
  const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /** Bestenliste öffnen – aus dem Menü oder über 🏆 in der Titelzeile von überall (Solo-Rennen wird angehalten). */
  function openBoard() {
    if (!$('ov-board').classList.contains('hidden')) { closeBoard(); return; }
    if (picker) closeTracks(null);
    if (race && single() && !paused && !resultShown) setPaused(true);
    board.back = OVERLAYS.filter(id => !$(id).classList.contains('hidden'));
    board.back.forEach(id => show(id, false));
    board.track = race && kind !== 'attract' ? race.track.id : settings.track;
    show('ov-board', true);
    renderAccount();
    loadBoard();
  }
  function closeBoard() {
    show('ov-board', false);
    board.back.forEach(id => show(id, true));
    if (board.back.includes('ov-menu')) buildMenu();
    board.back = [];
  }

  async function loadBoard() {
    const seq = ++board.seq;
    const d = Tracks.DEFS.find(x => x.id === board.track);
    $('board-track').textContent = `${Tracks.DEFS.indexOf(d) + 1}. ${trackName(d)}`;
    $('seg-board').querySelectorAll('button').forEach(b => b.classList.toggle('active', b.dataset.v === board.mode));
    const ol = $('board-list');
    ol.innerHTML = `<li class="info">${esc(t_('boardLoading'))}</li>`;
    $('board-me').textContent = '';
    $('board-note').textContent = '';
    try {
      await Online.flush();
      const [rows, mine] = await Promise.all([Online.leaderboard(board.track, board.mode, 50), Online.myRank(board.track, board.mode)]);
      if (seq !== board.seq) return;
      const me_ = Online.getPlayer();
      ol.innerHTML = rows && rows.length ? '' : `<li class="info">${esc(t_('boardEmpty'))}</li>`;
      for (const r of rows || []) {
        const li = document.createElement('li');
        if (me_ && r.name === me_.name) li.className = 'me';
        const cr = Engine.CRAFTS[r.craft];
        li.innerHTML = `<span class="pl">${esc(r.rank)}</span><span class="nm"><i class="dot" style="background:${cr ? cr.color : '#fff'}"></i><span>${esc(r.name)}</span><span class="cr">${esc(cr ? cr.name : '')}</span></span><span class="tm">${esc(fmt(r.time_ms / 1000))}</span>`;
        // Zeitfahren: 👻 wählt diesen Geist als Gegner (nur wenn die Fahrt gespeichert ist)
        if (board.mode === 'tt' && r.ghost_id != null) {
          const track = board.track, pk = ghostPick[track];
          const gb = document.createElement('button');
          gb.type = 'button';
          gb.className = 'gpick' + (settings.ghostsel === 'pick' && pk && String(pk.id) === String(r.ghost_id) ? ' on' : '');
          gb.title = t_('ghostPickTitle');
          gb.textContent = '👻';
          gb.addEventListener('click', () => {
            ghostPick[track] = { id: Number(r.ghost_id), name: r.name };
            localStorage.setItem('turbo.ghostPick', JSON.stringify(ghostPick));
            settings.ghostsel = 'pick'; localStorage.setItem('turbo.ghostsel', 'pick');
            ol.querySelectorAll('.gpick').forEach(x => x.classList.toggle('on', x === gb));
            $('board-note').textContent = t_('ghostPicked', { name: r.name });
          });
          li.appendChild(gb);
        }
        ol.appendChild(li);
      }
      $('board-me').textContent = !me_ ? '' : mine
        ? t_('youRank', { r: mine.rank, n: mine.total, t: fmt(mine.time_ms / 1000) }) : t_('youNone');
    } catch (err) {
      console.warn(err);
      if (seq === board.seq) ol.innerHTML = `<li class="info">${esc(t_('boardErr'))}</li>`;
    }
  }

  // ---------- Spieler (Vorlage Snekfrens; ein Profil für alle Gamefrens-Spiele, siehe online.js) ----------
  /** Name im 👤-Knopf; in der Bestenliste für Gäste der Hinweis zum Anlegen. */
  function renderAccount() {
    const p = Online.getPlayer();
    $('player-name').textContent = p ? p.name : t_('guest');
    $('board-account').textContent = p ? '' : t_('boardGuest');
  }
  /** Nach Anmelden/Abmelden (hier oder in einem anderen Tab): Anzeige und Bestenliste (falls offen) neu. */
  function accountChanged() {
    renderAccount();
    if (!$('ov-board').classList.contains('hidden')) loadBoard();
    if (!$('ov-menu').classList.contains('hidden')) renderStats();
  }
  function openPlayerDialog() {
    // Solo-Rennen anhalten, solange das Fenster offen ist
    if (race && single() && !paused && !resultShown) setPaused(true);
    const p = Online.getPlayer();
    $('player-error').textContent = '';
    $('player-current').classList.toggle('hidden', !p);
    if (p) {
      $('player-current-name').textContent = p.name;
      $('player-code').value = p.id;
    }
    $('input-player-name').value = '';
    $('input-code').value = '';
    $('dlg-player').showModal();
  }
  function errorText(err) {
    if (/name_taken|duplicate/i.test(err.message)) return t_('errTaken');
    if (/players_name_check|check constraint/i.test(err.message)) return t_('errName');
    if (/unknown_code|invalid input syntax/i.test(err.message)) return t_('errCode');
    return t_('errNetwork');
  }
  /** Angemeldet: Fenster zu, lokale Bestzeiten nachmelden, Willkommen. */
  function loggedIn(p) {
    $('dlg-player').close();
    if (!$('input-name').value) $('input-name').value = p.name;
    syncBest();
    accountChanged();
    toast(t_('welcome') + p.name);
  }
  function bindAccount() {
    $('btn-player').addEventListener('click', openPlayerDialog);
    $('form-register').addEventListener('submit', async e => {
      e.preventDefault();
      const name = $('input-player-name').value.trim();
      if (name.length < 2 || name.length > 20) { $('player-error').textContent = t_('errName'); return; }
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
      $('dlg-player').close();
      accountChanged();
    });
    $('btn-copy-code').addEventListener('click', async () => {
      const p = Online.getPlayer();
      try { await navigator.clipboard.writeText(p.id); $('btn-copy-code').textContent = t_('codeCopied'); }
      catch (_) { $('player-code').select(); }
      setTimeout(() => { $('btn-copy-code').textContent = t_('copy'); }, 1500);
    });
    // in einem anderen Tab (anderes Spiel) an- oder abgemeldet
    window.addEventListener('storage', e => { if (e.key === 'frens.player') { syncBest(); accountChanged(); } });
    renderAccount();
  }

  /** Nach dem Anmelden: lokal gespeicherte Bestwerte nachmelden (der Server nimmt nur plausible Zeiten). */
  function submitLocalBests() {
    for (const d of Tracks.DEFS) {
      const g = loadGhost(d.id), b = readBest(d.id);
      if (g) Online.submit(d.id, 'tt', g.t, g.craft);
      const lap = Math.min(b.lap || Infinity, g && g.laps ? Math.min(...g.laps) : Infinity);
      if (lap < Infinity) Online.submit(d.id, 'lap', lap, g && g.laps && Math.min(...g.laps) === lap ? g.craft : settings.craft);
      if (g) Online.submitGhost(d.id, g);
    }
    Online.flush();
  }

  /** Nach dem Rennen: Zeiten melden und Platzierung im Ergebnis zeigen. */
  async function reportOnline() {
    const el = $('result-online');
    el.textContent = '';
    if (!me) return;
    const track = race.track.id, jobs = [];
    if (kind === 'tt' && me.finished) jobs.push(['tt', me.finishTime]);
    if (me.bestLap) jobs.push(['lap', me.bestLap]);
    if (!jobs.length) return;
    if (!Online.getPlayer()) { el.textContent = t_('onlineNo'); return; }
    for (const [mode, sec] of jobs) Online.submit(track, mode, sec, me.craft);
    const ok = await Online.flush();
    if (!ok) { el.textContent = t_('onlineOff'); return; }
    try {
      const parts = [];
      for (const [mode] of jobs) {
        const r = await Online.myRank(track, mode);
        if (r) parts.push(t_('onlineRank', { mode: t_(mode === 'tt' ? 'ttTitle' : 'fastestLap'), r: r.rank, n: r.total }));
      }
      el.textContent = parts.join(' · ');
    } catch (_) { el.textContent = t_('onlineOff'); }
  }

  function bindMenu() {
    $('btn-track').addEventListener('click', openTracks);
    $('btn-tracks-back').addEventListener('click', () => closeTracks(null));
    for (const [id, key] of [['seg-diff', 'diff'], ['seg-steer', 'steer'], ['seg-ghostsel', 'ghostsel']]) {
      $(id).addEventListener('click', e => {
        const b = e.target.closest('button');
        if (!b || b.disabled) return;
        settings[key] = b.dataset.v;
        localStorage.setItem('turbo.' + key, b.dataset.v);
        buildMenu();
      });
    }
    $('btn-solo').addEventListener('click', async () => { await prepareControls(); startSolo(); });
    $('btn-tt').addEventListener('click', async () => { await prepareControls(); await startTT(); });
    $('btn-board').addEventListener('click', openBoard);
    $('btn-board-top').addEventListener('click', openBoard);
    $('btn-board-back').addEventListener('click', closeBoard);
    document.querySelectorAll('[data-board-step]').forEach(b => b.addEventListener('click', () => {
      const n = Tracks.DEFS.length, k = Tracks.DEFS.findIndex(d => d.id === board.track);
      board.track = Tracks.DEFS[(k + Number(b.dataset.boardStep) + n) % n].id;
      loadBoard();
    }));
    $('seg-board').addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      board.mode = b.dataset.v;
      loadBoard();
    });
    $('btn-create').addEventListener('click', () => joinRoom(''));
    $('form-join').addEventListener('submit', e => { e.preventDefault(); joinRoom($('input-room').value); });
    document.querySelectorAll('[data-spec]').forEach(b => b.addEventListener('click', () => stepSpec(Number(b.dataset.spec))));
    $('btn-spec-result').addEventListener('click', () => setWatching(false));
    $('btn-watch').addEventListener('click', () => setWatching(true));
    document.addEventListener('keydown', e => {
      if (!watching || e.repeat) return;
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') stepSpec(-1);
      if (e.code === 'ArrowRight' || e.code === 'KeyD') stepSpec(1);
    });
    $('btn-again').addEventListener('click', () => { if (kind === 'mp') toLobby(); else if (kind === 'tt') startTT(); else startSolo(); });
    $('btn-menu').addEventListener('click', toMenu);
    $('btn-resume').addEventListener('click', () => setPaused(false));
    $('btn-quit').addEventListener('click', toMenu);
    $('btn-pause').addEventListener('click', () => setPaused(true));
    $('btn-leave').addEventListener('click', async () => { await Versus.leave(); history.replaceState(null, '', location.pathname); toMenu(); });
    $('btn-start').addEventListener('click', () => {
      Versus.start({ track: settings.track, difficulty: settings.diff, bots: $('chk-bots').checked });
    });
    $('btn-copy').addEventListener('click', async () => {
      const url = `${location.origin}${location.pathname}?raum=${Versus.room}`;
      try { await navigator.clipboard.writeText(url); toastMenu(t_('copied')); } catch (_) { prompt('Link', url); }
    });
    document.querySelectorAll('.seg-music').forEach(seg => seg.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      Music.enabled = b.dataset.v === 'on';
      if (Music.enabled && kind === 'attract') Music.menu();
      else if (Music.enabled && race && race.time > 0 && me && !me.finished && !me.retired) {
        Music.race(Math.max(0, Tracks.DEFS.findIndex(d => d.id === race.track.id)));
        if (paused) Music.pause(true);
      }
      buildMenu();
    }));
    $('btn-mute').addEventListener('click', () => { $('btn-mute').textContent = Sound.toggle() ? '🔇' : '🔊'; });
    $('btn-mute').textContent = Sound.muted ? '🔇' : '🔊';
    $('btn-full').addEventListener('click', () => {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      else document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(() => {});
    });
    document.querySelectorAll('[data-lang]').forEach(b => b.addEventListener('click', () => { I18n.set(b.dataset.lang); buildMenu(); renderLobby(); renderCraft(); renderAccount(); }));
  }
  // Empfindlichkeit der Neigung: 50–250 % (voller Einschlag bei 30° … 6°)
  let sens = Math.max(0.5, Math.min(2.5, Number(localStorage.getItem('turbo.sens')) || 1));
  Input.sensitivity = sens;
  function syncSens() {
    document.querySelectorAll('.sens-range').forEach(r => { r.value = Math.round(sens * 100); });
    const deg = Input.TILT_FULL / sens;
    document.querySelectorAll('.sens-val').forEach(el => {
      el.textContent = `${Math.round(sens * 100)} % · ${t_('fullAt', { d: deg < 10 ? deg.toFixed(1) : Math.round(deg) })}`;
    });
  }
  document.querySelectorAll('.sens-range').forEach(r => r.addEventListener('input', () => {
    sens = Number(r.value) / 100;
    Input.sensitivity = sens;
    localStorage.setItem('turbo.sens', String(sens));
    syncSens();
  }));

  function toastMenu(msg) { $('lobby-info').textContent = msg; setTimeout(renderLobby, 1500); }

  /** Neigung freigeben (muss aus einem Klick kommen), Ton entsperren. */
  async function prepareControls() {
    Sound.ensure();
    let mode = settings.steer;
    if (mode === 'tilt') {
      const ok = await Input.enableTilt();
      if (!ok) { mode = 'touch'; toast(t_('tiltFail'), true, 2500); }
    }
    Input.setMode(mode);
    document.querySelector('.steer-bar').classList.toggle('hidden', mode !== 'tilt');
    $('pads').classList.toggle('mode-touch', mode === 'touch');
  }

  async function enterRaceScreen() {
    if (!isTouch) return;
    document.body.classList.add('racing');
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();
    } catch (_) { /* egal */ }
    try { if (screen.orientation && screen.orientation.lock) await screen.orientation.lock('landscape'); } catch (_) { /* egal */ }
    try { if (navigator.wakeLock) wakeLock = await navigator.wakeLock.request('screen'); } catch (_) { /* egal */ }
    setTimeout(() => Render.resize(), 300);
  }
  function leaveRaceScreen() {
    document.body.classList.remove('racing');
    try { if (wakeLock) wakeLock.release(); } catch (_) { /* egal */ }
    wakeLock = null;
    setTimeout(() => Render.resize(), 100);
  }

  // ---------- Rennen ----------
  function begin(r, mine, k) {
    race = r; me = mine; kind = k;
    camCar = me || race.cars[0];
    camH = camCar.h;
    acc = 0; paused = false; steerSm = 0; boostVis = 0; stepCount = 0;
    resultShown = false; resultFinal = false; myDoneAt = 0;
    boostTold = false; pitTold = 0; lastCount = null; lowBeep = 0;
    specCar = null; setWatching(k === 'mp' && !me);   // Zuschauer ohne Gleiter schauen von Anfang an zu
    Input.reset();
    // Pause/Ergebnis immer schließen; Menü und Lobby nur beim echten Rennen (das Demo-Rennen läuft hinter ihnen)
    for (const id of ['ov-pause', 'ov-result']) show(id, false);
    if (k !== 'attract') for (const id of ['ov-menu', 'ov-lobby', 'ov-board']) show(id, false);
    show('hud', k !== 'attract');
    document.body.classList.toggle('in-menu', k === 'attract');
    $('btn-pause').classList.toggle('hidden', !single());
    $('hud-place').parentElement.classList.toggle('hidden', k === 'tt');
    document.querySelector('.hud-delta').classList.toggle('hidden', !(k === 'tt' && tt && tt.ghost));
    if (k !== 'tt') tt = null;
    show('pads', k !== 'attract' && !watching && (isTouch || Input.mode !== 'keys'));
    $('pads').classList.toggle('mode-touch', Input.mode === 'touch');
    if (k === 'attract') { Sound.engineOff(); leaveRaceScreen(); Music.menu(); }
    else { Sound.engineOn(); enterRaceScreen(); Music.stop(0.6); }
    $('hud-of').textContent = '/' + race.cars.length;
    $('result-online').textContent = '';
  }

  function newAttract(trackId = attractTrack) {
    attractTrack = trackId;
    const r = Engine.createRace({ trackId, entries: [], seed: (Math.random() * 1e9) | 0, difficulty: 'hard' });
    r.time = -0.5;
    begin(r, null, 'attract');
  }

  function startAttract() {
    newAttract(settings.track);
    show('ov-lobby', false);
    show('ov-menu', true);
    buildMenu();
  }

  function startSolo() {
    const name = $('input-name').value.trim() || playerName() || 'Du';
    const r = Engine.createRace({
      trackId: settings.track, difficulty: settings.diff, seed: (Math.random() * 1e9) | 0, startBack: true,
      entries: [{ id: 'me', name, human: true, local: true, craft: settings.craft }],
    });
    begin(r, r.cars.find(c => c.id === 'me'), 'solo');
  }

  // ---------- Geist wählen und laden (im Browser und über Supabase) ----------
  /** Gewählte Art; 'pick' ohne gewählten Geist auf dieser Strecke gilt als 'me'. */
  const ghostMode = () => (settings.ghostsel === 'pick' && !ghostPick[settings.track] ? 'me' : settings.ghostsel);
  const isMyName = n => { const p = Online.getPlayer(); return !!p && p.name === n; };
  let ghostPrep = null;   // { sig, promise, result: { data, name, fallback } | undefined }
  /** Geist der Strecke im Menü schon vorab laden, damit der Start nicht warten muss. */
  function prepGhost() {
    const track = settings.track, mode_ = ghostMode();
    const sig = `${track}|${mode_}|${(ghostPick[track] || {}).id || ''}`;
    if (ghostPrep && ghostPrep.sig === sig) return ghostPrep;
    const prep = { sig, result: undefined };
    prep.promise = resolveGhost(mode_, track)
      .catch(err => { console.warn('Turbofrens: Geist nicht geladen', err); return { data: loadGhost(track), name: null, fallback: mode_ !== 'me' }; })
      .then(r => { prep.result = r; if (ghostPrep === prep) showGhostInfo(); return r; });
    ghostPrep = prep;
    return prep;
  }
  async function resolveGhost(mode_, track) {
    const local = loadGhost(track);
    if (mode_ === 'me') {
      const m = await Online.myGhost(track).catch(() => null);
      if (m && (!local || m.time_ms < Math.round(local.t * 1000))) {
        const d = await Online.getGhost(m.id);
        if (validGhost(d)) return { data: d, name: null };
      }
      return { data: local, name: null };
    }
    const g = mode_ === 'top' ? await Online.bestGhost(track) : ghostPick[track];
    if (g) {
      const d = await Online.getGhost(g.id);
      if (validGhost(d)) return { data: d, name: isMyName(g.name) ? null : g.name };
    }
    return { data: local, name: null, fallback: true };
  }
  function showGhostInfo() {
    const el = $('ghost-info'), r = ghostPrep && ghostPrep.result;
    if (!ghostPrep || r === undefined) { el.textContent = t_('ghostLoading'); return; }
    if (!r.data) el.textContent = t_('ghostNoneYet');
    else if (r.fallback) el.textContent = `${t_('ghostNoneOnline')} ${fmt(r.data.t)}`;
    else if (r.name) el.textContent = t_('ghostInfoOf', { name: r.name, t: fmt(r.data.t) });
    else el.textContent = t_('ghostHas', { t: fmt(r.data.t) });
  }

  /** Zeitfahren: allein auf der Strecke, gegen einen Geist (eigene Bestfahrt, schnellste online oder gewählt). */
  async function startTT() {
    // Geist: meist schon im Menü geladen, sonst höchstens 2,5 s warten
    const p = prepGhost();
    let gr = p.result;
    if (gr === undefined) {
      $('btn-tt').disabled = true;
      gr = await Promise.race([p.promise, new Promise(r => setTimeout(() => r(null), 2500))]);
      $('btn-tt').disabled = false;
    }
    if (!gr) gr = { data: loadGhost(settings.track), name: null };
    const name = $('input-name').value.trim() || playerName() || 'Du';
    const r = Engine.createRace({
      trackId: settings.track, difficulty: 'normal', seed: (Math.random() * 1e9) | 0, fill: false,
      entries: [{ id: 'me', name, human: true, local: true, craft: settings.craft }],
    });
    const g = gr.data;
    tt = { rec: [], ghost: g, ghostName: g ? gr.name : null, gcar: null, pmax: null, saved: false };
    if (g) {
      const n = g.s.length / GS;
      tt.pmax = new Float64Array(n);
      for (let i = 0, m = -Infinity; i < n; i++) { m = Math.max(m, g.s[i * GS + 4]); tt.pmax[i] = m; }
      tt.gcar = { id: 'ghost', ghost: true, craft: g.craft, color: g.color || '#e6dcf7', slot: 0, rx: g.s[0], ry: g.s[1], rh: g.s[2] / 1000, z: 0, steer: 0, fallT: 0 };
      r.ghosts = [tt.gcar];
    }
    begin(r, r.cars[0], 'tt');
    document.querySelector('.hud-delta small').textContent = tt.ghostName || t_('ghost');
    setTimeout(() => {
      if (kind === 'tt') toast(!g ? t_('ttNoGhost') : tt.ghostName ? t_('ttGhostOfName', { name: tt.ghostName, t: fmt(g.t) }) : t_('ttGhostOf', { t: fmt(g.t) }), false, 2200);
    }, 400);
  }

  /** Geist zur Rennzeit t auf seine aufgezeichnete Stelle setzen; nach seinem Ziel verschwindet er. */
  function ghostPose(t) {
    const g = tt.ghost, s = g.s, n = s.length / GS;
    const f = Math.max(0, t) / GHOST_DT;
    if (f > n - 1 + 5) { race.ghosts = []; return; }
    const i = Math.min(n - 2, Math.floor(f)), u = Math.min(1, f - i);
    const a = i * GS, b = a + GS, c = tt.gcar;
    const lerp = k => s[a + k] + (s[b + k] - s[a + k]) * u;
    // Sprung nach Absturz/Bergung nicht verschmieren
    const jump = Math.hypot(s[b] - s[a], s[b + 1] - s[a + 1]) > 200;
    c.rx = jump ? s[a] : lerp(0); c.ry = jump ? s[a + 1] : lerp(1);
    c.rh = s[a + 2] / 1000 + Engine.wrapA((s[b + 2] - s[a + 2]) / 1000) * u;
    c.z = lerp(3); c.steer = lerp(5) / 100;
  }

  /** Abstand zum Geist in Sekunden (negativ = vorn): wann war der Geist da, wo ich jetzt bin? */
  function ghostDelta() {
    const p = me.prog, P = tt.pmax, n = P.length;
    if (p <= P[0]) return null;
    if (p > P[n - 1]) return null;
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (P[m] >= p) hi = m; else lo = m; }
    const u = P[hi] > P[lo] ? (p - P[lo]) / (P[hi] - P[lo]) : 0;
    return race.time - (lo + u) * GHOST_DT;
  }

  function ttRecord() {
    if (!me || me.finished || me.retired) return;
    const k = Math.round(race.time / DT);
    if (k < 0 || k % Math.round(GHOST_DT / DT)) return;
    tt.rec.push(Math.round(me.x), Math.round(me.y), Math.round(me.h * 1000), Math.round(me.z || 0), Math.round(me.prog), Math.round((me.steer || 0) * 100));
  }

  /** Zeitfahrt im Ziel: neue eigene Bestfahrt wird der Geist (im Browser) und geht online, wenn angemeldet. */
  function saveTT() {
    if (!tt || !me || !me.finished) return;
    tt.rec.push(Math.round(me.x), Math.round(me.y), Math.round(me.h * 1000), Math.round(me.z || 0), Math.round(me.prog), 0);
    const data = { v: 1, t: me.finishTime, craft: me.craft, color: me.color, name: me.name, laps: me.lapTimes.slice(), s: tt.rec };
    const own = loadGhost(race.track.id);   // verglichen wird mit der eigenen Bestfahrt, nicht mit einem fremden Geist
    if (!own || me.finishTime < own.t) {
      try { localStorage.setItem(ghostKey(race.track.id), JSON.stringify(data)); tt.saved = true; } catch (_) { /* Speicher voll */ }
    }
    Online.submitGhost(race.track.id, data);   // nimmt nur Fahrten, die schneller sind als die schon hochgeladene
    ghostPrep = null;                          // im Menü neu bestimmen
  }

  function toMenu() {
    if (Versus.room) { Versus.leave(); history.replaceState(null, '', location.pathname); }
    startAttract();
  }

  function setPaused(p) {
    if (!single() || resultShown) return;
    if (!$('ov-board').classList.contains('hidden')) return;   // Bestenliste offen: Rennen bleibt angehalten
    paused = p;
    show('ov-pause', p);
    document.querySelectorAll('.sens-opt').forEach(el => el.classList.toggle('hidden', Input.mode !== 'tilt'));
    syncSens();
    if (p) Sound.engine(0, false, false);
    Music.pause(p);
    last = performance.now();
  }

  // ---------- Schleife ----------
  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    clock += dt;
    if (!race) return;
    if (!paused) {
      acc += dt;
      let n = 0;
      while (acc >= DT && n < 8) { stepOnce(); acc -= DT; n++; }
      if (n === 8) acc = 0;
    }
    draw(dt, now);
    if (picker) pickerStill();
    // Gleiter-Vorschau im Menü bzw. in der Lobby
    for (const id of ['ov-menu', 'ov-lobby']) {
      const ov = $(id);
      if (!ov.classList.contains('hidden')) {
        const cv = ov.querySelector('.craft-canvas');
        if (cv) Render.preview(cv, settings.craft, Engine.CRAFTS[settings.craft].color, clock);
      }
    }
  }

  // ---------- Streckenauswahl ----------
  // Alle Strecken als Demo-Rennen untereinander. Das Rennen in der Mitte läuft (Darstellung wird in sein Canvas
  // umgelenkt), die anderen zeigen ein Standbild.
  const trackName = d => d.name[I18n.lang] || d.name.de;
  let cardEls = null;

  function buildCards() {
    const list = $('track-list');
    list.innerHTML = '';
    cardEls = Tracks.DEFS.map((d, k) => {
      const el = document.createElement('div');
      el.className = 'track-card';
      el.tabIndex = 0;
      el.setAttribute('role', 'button');
      el.innerHTML = '<div class="tc-title"><span class="tc-num"></span><span class="tc-name"></span><span class="tc-pick"></span></div>'
        + '<div class="tc-view"><canvas></canvas><span class="tc-paused">❚❚</span><span class="tc-hint"></span></div><div class="tc-info"></div>';
      el.querySelector('.tc-num').textContent = k + 1;
      el.addEventListener('click', () => {
        if (!picker) return;
        if (picker.focus === k) closeTracks(d.id);
        else scrollToCard(k, true);
      });
      list.appendChild(el);
      return { id: d.id, def: d, el, cv: el.querySelector('canvas'), still: false };
    });
    // Schon während des Wischens wechseln, wenn die Strecke vorbereitet ist; sonst erst, wenn die Liste steht
    list.addEventListener('scroll', () => {
      if (!picker) return;
      picker.lastScroll = performance.now();
      clearTimeout(list._t);
      list._t = setTimeout(updateFocus, 110);
      if (!list._raf) list._raf = requestAnimationFrame(() => { list._raf = 0; updateFocus(true); });
    }, { passive: true });
  }

  function fillCard(c) {
    const d = c.def;
    c.el.querySelector('.tc-name').textContent = trackName(d);
    c.el.querySelector('.tc-pick').textContent = d.id === settings.track ? '✓ ' + t_('picked') : '';
    c.el.classList.toggle('chosen', d.id === settings.track);
    c.el.querySelector('.tc-hint').textContent = t_('tapToPick');
    const tags = [];
    if (d.grip < 0.7) tags.push(t_('f_ice')); else if (d.grip < 1) tags.push(t_('f_dusty'));
    if (d.jumps && d.jumps.length) tags.push(t_('f_jump'));
    if (d.gaps && d.gaps.length) tags.push(t_('f_gap'));
    if (d.norail && d.norail.length) tags.push(t_('f_norail'));
    if (d.mines && d.mines.length) tags.push(t_('f_mines'));
    const info = c.el.querySelector('.tc-info');
    info.innerHTML = '';
    for (const x of tags) { const sp = document.createElement('span'); sp.textContent = x; info.appendChild(sp); }
    const best = readBest(d.id);
    if (best.race) {
      const sp = document.createElement('span'); sp.className = 'tc-best';
      sp.textContent = `${t_('bestTime')} ${fmt(best.race)}`;
      info.appendChild(sp);
    }
  }

  /** Kartengröße so wählen, dass eine Karte samt Titel ganz in die Liste passt. */
  function layoutTracks() {
    const list = $('track-list'), c = cardEls[0].el;
    const extra = c.offsetHeight - c.querySelector('.tc-view').offsetHeight;   // Titel (+ Merkmale)
    const short = list.clientHeight < 470;
    // nebeneinander: Nachbarn links und rechts sollen noch hereinschauen
    const w = horiz()
      ? Math.min(list.clientWidth * 0.76, (list.clientHeight - extra - 16) * 16 / 9)
      : Math.min(list.clientWidth - (short ? 24 : 32), short ? 1000 : 640, (list.clientHeight - extra - (short ? 10 : 40)) * 16 / 9);
    list.style.setProperty('--tcw', Math.max(200, Math.floor(w)) + 'px');
  }

  /** Liste läuft waagerecht (Handy quer)? */
  const horiz = () => getComputedStyle($('track-list')).flexDirection === 'row';

  function scrollToCard(k, smooth) {
    const list = $('track-list'), el = cardEls[k].el, lr = list.getBoundingClientRect(), r = el.getBoundingClientRect();
    const behavior = smooth ? 'smooth' : 'auto';
    if (horiz()) list.scrollTo({ left: list.scrollLeft + r.left + r.width / 2 - (lr.left + list.clientWidth / 2), behavior });
    else list.scrollTo({ top: list.scrollTop + r.top + r.height / 2 - (lr.top + list.clientHeight / 2), behavior });
  }

  function updateFocus(onlyReady = false) {
    if (!picker) return;
    const list = $('track-list'), lr = list.getBoundingClientRect(), h = horiz();
    const mid = h ? lr.left + list.clientWidth / 2 : lr.top + list.clientHeight / 2;
    let best = 0, bd = Infinity;
    cardEls.forEach((c, k) => {
      const r = c.el.getBoundingClientRect(), dd = Math.abs(h ? r.left + r.width / 2 - mid : r.top + r.height / 2 - mid);
      if (dd < bd) { bd = dd; best = k; }
    });
    if (onlyReady && !Render.isBaked(cardEls[best].id)) return;
    setFocus(best);
  }

  function setFocus(k) {
    if (!picker || picker.focus === k) return;
    if (picker.focus >= 0 && race && race.track.id === cardEls[picker.focus].id) cardEls[picker.focus].race = race;   // hält an
    picker.focus = k;
    cardEls.forEach((c, i) => c.el.classList.toggle('focus', i === k));
    const c = cardEls[k];
    Render.setTarget(c.cv, true);
    c.still = true;                            // bekommt ab jetzt laufend Bilder
    // Rennen läuft dort weiter, wo das Standbild steht
    if (c.race && !c.race.cars.every(x => x.finished)) { attractTrack = c.id; begin(c.race, null, 'attract'); }
    else newAttract(c.id);
    c.race = race;
  }

  function openTracks() {
    if (kind !== 'attract') return;
    if (!cardEls) buildCards();
    cardEls.forEach(fillCard);
    for (const d of Tracks.DEFS) if (d.skyline) Render.loadImage(d.skyline);
    show('ov-menu', false);
    document.body.classList.add('picking');
    show('ov-tracks', true);
    layoutTracks();
    const k = Math.max(0, Tracks.DEFS.findIndex(d => d.id === settings.track));
    picker = { focus: -1 };
    scrollToCard(k, false);
    setFocus(k);
    cardEls[k].el.focus({ preventScroll: true });
  }

  function closeTracks(id) {
    if (!picker) return;
    if (picker.focus >= 0 && race && race.track.id === cardEls[picker.focus].id) cardEls[picker.focus].race = race;
    picker = null;
    cardEls.forEach(c => c.el.classList.remove('focus'));
    if (id) { settings.track = id; localStorage.setItem('turbo.track', id); }
    show('ov-tracks', false);
    document.body.classList.remove('picking');
    show('ov-menu', true);
    Render.setTarget($('screen'));
    if (kind === 'attract') newAttract(settings.track);
    buildMenu();
  }

  /**
   * Vorarbeit in Ruhephasen (nicht beim Wischen), je Bild höchstens ein Schritt: erst Standbilder für Karten
   * ohne Bild (nächste zur Mitte zuerst), danach die Nachbarn der Mitte vorab backen.
   */
  function pickerStill() {
    if (performance.now() - (picker.lastScroll || 0) < 300) return;
    if (pickerStillOne()) return;
    for (const d of [1, -1]) {
      const c = cardEls[picker.focus + d];
      if (c && Render.prebake(Engine.track(c.id))) return;
    }
  }
  function pickerStillOne() {
    let k = -1, bd = Infinity;
    cardEls.forEach((c, i) => {
      if (c.still) return;
      const sky = c.def.skyline && Render.loadImage(c.def.skyline);
      if (sky && !sky.complete) return;
      const dd = Math.abs(i - picker.focus);
      if (dd < bd) { bd = dd; k = i; }
    });
    if (k < 0) return false;
    const c = cardEls[k];
    // in kleinen Schritten, je Bild einer: Textur stückweise backen (samt Himmel), Rennen in Paketen vorlaufen
    // lassen, zuletzt das Standbild zeichnen
    if (Render.prebake(Engine.track(c.id))) return true;
    if (!c.pre) {
      c.pre = Engine.createRace({ trackId: c.id, entries: [], seed: 7 + k, difficulty: 'hard' });
      c.pre.time = -0.5; c.preN = 0;
    }
    if (c.preN < 60 * 4) {
      for (let i = 0; i < 60; i++) Engine.step(c.pre, () => ({ steer: 0 }));
      c.pre.events.length = 0; c.preN += 60;
      return true;
    }
    const r = c.pre;
    c.pre = null; c.still = true;
    for (const car of r.cars) { car.rx = car.x; car.ry = car.y; car.rh = car.h; }
    const lead = r.cars[0];                    // dieselbe Kamera wie später im laufenden Rennen
    Render.setTarget(c.cv, true);
    Render.frame(r, { x: lead.rx, y: lead.ry, h: lead.rh, boost: 0, z: Math.max(0, lead.z || 0) }, lead, clock, 0);
    Render.setTarget(cardEls[picker.focus].cv, true);
    c.race = r;
    return true;
  }

  function pickerKey(e) {
    if (!picker) return;
    const n = cardEls.length;
    if (['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
      const d = e.code === 'ArrowDown' || e.code === 'ArrowRight' ? 1 : -1;
      scrollToCard(Math.max(0, Math.min(n - 1, picker.focus + d)), true);
    } else if (e.code === 'Enter' || e.code === 'Space') {
      e.preventDefault();
      closeTracks(cardEls[picker.focus].id);
    } else if (e.code === 'Escape') {
      e.preventDefault();
      closeTracks(null);
    }
  }

  // ---------- Gleiterwahl ----------
  function renderCraft() {
    const c = Engine.CRAFTS[settings.craft];
    const stats = [['statSpd', c.spd], ['statAcc', c.acc], ['statGrip', c.grip], ['statArm', c.arm]];
    document.querySelectorAll('.craft-card').forEach(card => {
      card.querySelector('.craft-name').textContent = c.name;
      card.querySelector('.craft-trait').textContent = t_('tr_' + c.trait);
      card.querySelector('.craft-stats').innerHTML = stats.map(([k, v]) =>
        `<span>${t_(k)}</span><i><b style="width:${Math.round(Math.max(0.08, Math.min(1, (v - 185) / 160)) * 100)}%"></b></i>`).join('');
      card.querySelector('.craft-name').style.color = c.color;
    });
  }
  function stepCraft(d) {
    const n = Engine.CRAFTS.length;
    settings.craft = (settings.craft + d + n) % n;
    localStorage.setItem('turbo.craft', String(settings.craft));
    renderCraft();
    if (Versus.room) Versus.setCraft(settings.craft);
  }

  function myInput() {
    const raw = Input.read();
    const analog = Input.mode === 'tilt' || Input.mode === 'touch';   // Neigung und Joystick sind stufenlos
    const rate = analog ? 16 : 5.5;
    const d = raw.steer - steerSm;
    // Gegenlenken geht schneller
    const k = Math.sign(raw.steer) !== Math.sign(steerSm) && !analog ? 2.2 : 1;
    steerSm += Math.max(-rate * k * DT, Math.min(rate * k * DT, d));
    return { steer: steerSm, brake: raw.brake, gas: raw.gas, boost: raw.boost };
  }

  function stepOnce() {
    for (const c of race.cars) { c.px = c.x; c.py = c.y; c.ph = c.h; }
    const before = race.time;
    Engine.step(race, c => (c === me ? myInput() : { steer: 0 }));
    stepCount++;
    if (kind === 'tt' && tt) ttRecord();
    if (kind !== 'attract') {
      countdown(before, race.time);
      handleEvents();
      if (kind === 'mp' && stepCount % 4 === 0) netSend();
      if (kind === 'mp') checkMpEnd();
    } else {
      race.events.length = 0;
      if (race.cars.every(c => c.finished || c.retired) || race.time > 400) newAttract();   // Overlays bleiben, wie sie sind
    }
  }

  function countdown(before, now) {
    if (now < 0) {
      const n = Math.ceil(-now);
      if (n !== lastCount && n <= 3) { lastCount = n; banner(String(n), false, 900); Sound.count(); }
    } else if (before < 0) {
      banner(t_('go'), true, 800); Sound.go(); vibrate(60);
      Music.race(Math.max(0, Tracks.DEFS.findIndex(d => d.id === race.track.id)));
    }
  }

  function handleEvents() {
    for (const ev of race.events) {
      const mine = ev.car === me || ev.a === me || ev.b === me;
      if (!mine) continue;
      switch (ev.type) {
        case 'wall': Sound.wall(ev.power); vibrate(Math.min(80, 20 + ev.power / 8)); break;
        case 'bump': Sound.bump(); vibrate(25); break;
        case 'boost': Sound.boost(); vibrate(40); break;
        case 'dash': Sound.dash(); break;
        case 'lap': {
          Sound.lap();
          let msg = t_('lapMsg', { n: Engine.lapOf(race, me) });
          const done = me.lapTimes.length;
          if (kind === 'tt' && tt && tt.ghost && tt.ghost.laps && tt.ghost.laps.length >= done && done > 0) {
            const mine = me.lapTimes.reduce((a, b) => a + b, 0), his = tt.ghost.laps.slice(0, done).reduce((a, b) => a + b, 0);
            msg += ' · ' + fmtD(mine - his);
          }
          toast(msg);
          break;
        }
        case 'final': Sound.final(); Music.final(); toast(t_('finalLap')); break;
        case 'finish': Sound.finish(); Music.finish(); banner(t_('finish'), true, 1500); vibrate([60, 40, 60]); myDone(); break;
        case 'jump': Sound.jump(); break;
        case 'land': Sound.land(); vibrate(30); break;
        case 'fall': Sound.fall(); toast(t_('fallMsg'), true, 1800); vibrate(200); break;
        case 'mine': Sound.mine(); toast(t_('mineMsg'), true, 1200); vibrate(150); break;
        case 'retire': Sound.retire(); Music.finish(); toast(t_('retiredMsg'), true, 2500); vibrate(300); myDone(); break;
      }
    }
    race.events.length = 0;
    if (!me || me.finished || me.retired) return;
    if (me.lap >= 1 && !boostTold) {
      boostTold = true;
      setTimeout(() => toast(`${t_('boostReady')} (${t_(Input.mode === 'keys' ? 'boostHintKeys' : 'boostHintTilt')})`), 1300);
    }
    if (me.inPit && me.energy < 99 && clock - pitTold > 3) { pitTold = clock; toast(t_('pit')); }
    if (me.energy < 25 && clock - lowBeep > 0.9) {
      lowBeep = clock; Sound.low();
      if (me.energy < 25 && clock - pitTold > 5) { pitTold = clock; toast(t_('lowEnergy'), true); }
    }
  }

  function myDone() {
    myDoneAt = clock;
    if (kind === 'tt') saveTT();   // vor dem Melden, damit der Geist mit hochgeht
    if (kind === 'tt' || kind === 'solo') reportOnline();
    if (kind === 'tt') {
      setTimeout(() => showResult(), 1600);
    } else if (kind === 'solo') {
      saveBest();
      setTimeout(() => showResult(), 1600);
    } else {
      reportMatch(race, me, Versus.match);
      // Mehrspieler: zuschauen, solange andere noch fahren (Zwischenstand über 🏁)
      setTimeout(() => { if (kind !== 'mp' || resultFinal) return; showResult(); setWatching(specCands().length > 0); }, 1600);
    }
  }

  /**
   * Mehrspieler-Ergebnis für die globale Bestenliste. Wer nach mir ankommt, ändert meinen Platz nicht mehr – deshalb
   * nicht aufs Rennende warten (der Sieger verlässt den Raum oft vorher), nur auf Zielzeiten, die noch unterwegs sind.
   */
  function reportMatch(r, c, match) {
    if (!match) return;
    setTimeout(() => {
      const place = c.finished ? Engine.rank(r).indexOf(c) + 1 : r.cars.length;
      Matches.record('turbo', Online.getPlayer(), match.id, place, r.cars.length);
    }, 2500);
  }

  // ---------- Zuschauen ----------
  /** Wer noch fährt, in Rennreihenfolge. */
  const specCands = () => Engine.rank(race).filter(c => c !== me && !c.finished && !c.retired);
  function setWatching(on) {
    watching = on && kind === 'mp' && !resultFinal;
    show('spec-bar', watching);
    if (watching) { show('ov-result', false); show('pads', false); updateSpecName(); }
    else if (resultShown) show('ov-result', true);
    show('btn-watch', kind === 'mp' && !resultFinal && !watching && specCands().length > 0);
  }
  function stepSpec(d) {
    const list = specCands().length ? specCands() : Engine.rank(race).filter(c => c !== me);
    if (!list.length) return;
    const k = list.indexOf(specCar);
    specCar = list[(k < 0 ? 0 : k + d + list.length) % list.length];
    updateSpecName();
  }
  function updateSpecName() {
    if (specCar) setText('spec-name', `${specCar.place}. ${specCar.name}`);
  }

  let newBest = false;
  function saveBest() {
    newBest = false;
    if (!me) return;
    const b = readBest(race.track.id);
    if (me.finished && (!b.race || me.finishTime < b.race)) { b.race = me.finishTime; newBest = true; }
    if (me.bestLap && (!b.lap || me.bestLap < b.lap)) { b.lap = me.bestLap; newBest = true; }
    localStorage.setItem(bestKey(race.track.id), JSON.stringify(b));
  }

  function showResult() {
    if (!race || kind === 'attract') return;
    resultShown = true;
    $('toast').classList.remove('show');
    show('ov-result', true);
    $('ov-result').classList.add('see-through');
    $('ov-result').querySelector('.ov-title').textContent = t_(kind === 'tt' ? 'ttTitle' : 'results');
    show('result-best', (kind === 'solo' && newBest) || kind === 'tt');
    $('result-best').textContent = t_('newBest');
    if (kind === 'tt') {
      const g = tt && tt.ghost;
      const nm = tt && tt.ghostName, d = g && me.finished ? Math.abs(me.finishTime - g.t).toFixed(2) + ' s' : '';
      $('result-best').textContent = !me.finished ? t_('retired')
        : nm ? t_(me.finishTime < g.t ? 'ttBeat' : 'ttMissedOf', { name: nm, d }) + (tt.saved ? ` · ${t_('ttSaved')}` : '')
          : (tt && tt.saved) || !g ? t_('ttSaved') : t_('ttMissed', { d });
    }
    $('btn-again').textContent = t_(kind === 'mp' ? 'backLobby' : 'again');
    $('btn-menu').classList.toggle('hidden', false);
    renderResult();
  }

  function renderResult() {
    const ol = $('result-list');
    ol.innerHTML = '';
    if (kind === 'tt') { renderTTResult(ol); return; }
    const order = Engine.rank(race);
    for (const c of order) {
      const li = document.createElement('li');
      if (c === me) li.className = 'me';
      const time = c.finished ? fmt(c.finishTime) : c.gone ? t_('gone') : c.retired ? t_('retired') : t_('racing');
      li.innerHTML = '<span class="pl"></span><span class="nm"><i class="dot"></i><span></span></span><span class="tm"></span>';
      li.querySelector('.pl').textContent = c.place;
      li.querySelector('.dot').style.background = c.color;
      li.querySelector('.nm span').textContent = c.name + (c.human || kind === 'solo' ? '' : ' 🤖') + ' · ' + Engine.CRAFTS[c.craft].name;
      li.querySelector('.tm').textContent = time;
      ol.appendChild(li);
    }
  }

  /** Zeitfahren: Rundenzeiten mit Abstand zum Geist (oder zur vorigen Bestfahrt). */
  function renderTTResult(ol) {
    const g = tt && tt.ghost, gl = (g && g.laps) || [];
    const row = (pl, name, time, d, cls) => {
      const li = document.createElement('li');
      if (cls) li.className = cls;
      li.innerHTML = '<span class="pl"></span><span class="nm"><span></span></span><span class="tm"></span>';
      li.querySelector('.pl').textContent = pl;
      li.querySelector('.nm span').textContent = name;
      li.querySelector('.tm').textContent = time;
      if (d != null) {
        const sp = document.createElement('span');
        sp.className = 'sp ' + (d < 0 ? 'ahead' : 'behind');
        sp.textContent = fmtD(d);
        li.querySelector('.tm').appendChild(sp);
      }
      ol.appendChild(li);
    };
    me.lapTimes.forEach((lt, k) => row(k + 1, t_('lapMsg', { n: k + 1 }), fmt(lt), gl[k] ? lt - gl[k] : null, lt === me.bestLap ? 'me' : ''));
    row('Σ', `${t_('total')} · ${Engine.CRAFTS[me.craft].name}`, me.finished ? fmt(me.finishTime) : t_('retired'),
      g && me.finished ? me.finishTime - g.t : null, 'total');
  }

  // ---------- Zeichnen ----------
  function draw(dt, now) {
    const a = Math.min(1, acc / DT);
    for (const c of race.cars) {
      if (c.local || kind !== 'mp') {
        const px = c.px ?? c.x, py = c.py ?? c.y, ph = c.ph ?? c.h;
        c.rx = px + (c.x - px) * a; c.ry = py + (c.y - py) * a;
        c.rh = ph + Engine.wrapA(c.h - ph) * a;
      } else {
        netSmooth(c, dt, now);
      }
    }
    if (kind === 'attract' && (!camCar || camCar.finished)) camCar = race.cars.find(c => !c.finished) || race.cars[0];
    if (kind === 'mp' && (watching || !me)) {
      // beobachteter Gleiter im Ziel oder weg: zum Bestplatzierten, der noch fährt
      if (!specCar || specCar.finished || specCar.retired || !race.cars.includes(specCar)) {
        const next = specCands()[0];
        if (next || !specCar) { specCar = next || Engine.rank(race)[0]; hudCache['spec-name'] = null; }
      }
      camCar = specCar;
    }
    const c = camCar;
    camH += Engine.wrapA(c.rh - camH) * (1 - Math.exp(-7 * dt));
    const boosting = c.boostT > 0 || c.dashT > 0 ? 1 : 0;
    boostVis += (boosting - boostVis) * (1 - Math.exp(-4 * dt));
    const roll = (c === me ? steerSm : c.steer || 0) * 0.03;
    camZ += (Math.max(0, c.z || 0) - camZ) * (1 - Math.exp(-10 * dt));
    if (kind === 'tt' && tt && tt.gcar && race.ghosts && race.ghosts.length) ghostPose(race.time - (1 - a) * DT);
    Render.frame(race, { x: c.rx, y: c.ry, h: camH, boost: boostVis, z: camZ }, c, clock, roll);
    if (kind !== 'attract') hud(now);
  }

  let hudCache = {};
  function setText(id, v) { if (hudCache[id] !== v) { hudCache[id] = v; $(id).textContent = v; } }
  function hud(now) {
    const c = watching || !me ? camCar : me;
    setText('hud-place', String(c.place));
    if (watching) updateSpecName();
    if (kind === 'tt' && tt && tt.ghost) {
      const d = c.finished ? c.finishTime - tt.ghost.t : race.time > 0.5 ? ghostDelta() : null;
      setText('hud-delta', d == null ? '–' : fmtD(d));
      const el = $('hud-delta');
      el.classList.toggle('ahead', d != null && d < 0);
      el.classList.toggle('behind', d != null && d > 0);
    }
    setText('hud-lap', `${Engine.lapOf(race, c)}/${race.laps}`);
    setText('hud-time', fmt(Math.max(0, c.finished ? c.finishTime : race.time)) === '–' ? '0:00.00' : fmt(c.finished ? c.finishTime : race.time));
    setText('hud-best', c.bestLap ? `${t_('bestLap')} ${fmt(c.bestLap)}` : '');
    setText('hud-speed', String(Engine.kmh(c.vf)));
    const e = $('hud-energy');
    e.style.width = Math.max(0, c.energy) + '%';
    e.classList.toggle('low', c.energy < 25 && !c.inPit);
    e.classList.toggle('pit', !!c.inPit);
    const canBoost = c.lap >= 1 && !c.finished && c.energy > Engine.RULES.boostCost + 1;
    setText('hud-boost', canBoost ? `BOOST · ${t_(Input.mode === 'keys' ? 'boostHintKeys' : 'boostHintTilt')}` : '');
    $('hud-steer').style.left = (50 + steerSm * 50) + '%';
    Render.minimap($('minimap'), race, c);
    $('banner').style.opacity = now < bannerUntil ? 1 : 0;
    if (me && !paused) Sound.engine(me.vf, me.boostT > 0 || me.dashT > 0, true);
    if (resultShown && !resultFinal && Math.floor(clock * 2) !== hudCache.rs) { hudCache.rs = Math.floor(clock * 2); renderResult(); }
  }

  // ---------- Mehrspieler ----------
  async function joinRoom(code) {
    const name = $('input-name').value.trim();
    $('menu-error').textContent = '';
    if (!name) { $('input-name').focus(); $('menu-error').textContent = t_('yourName') + '?'; return; }
    localStorage.setItem('turbo.name', name);
    await prepareControls();
    try {
      const room = await Versus.join(code, name, settings.craft);
      history.replaceState(null, '', `${location.pathname}?raum=${room}`);
      toLobby();
    } catch (err) {
      console.warn(err);
      $('menu-error').textContent = t_('connErr');
    }
  }

  function toLobby() {
    if (!Versus.room) { toMenu(); return; }
    if (kind !== 'attract') newAttract(settings.track);
    show('ov-menu', false);
    show('ov-lobby', true);
    renderLobby();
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
      li.innerHTML = '<span></span><span class="muted small"></span>';
      li.firstChild.textContent = (i === 0 ? '★ ' : '') + m.name;
      const ct = document.createElement('span'); ct.className = 'craft-tag'; ct.textContent = Engine.CRAFTS[m.craft || 0].name;
      li.insertBefore(ct, li.lastChild);
      li.lastChild.textContent = i >= Versus.MAX_PLAYERS ? '👀' : '';
      ul.appendChild(li);
    });
    const host = Versus.isHost();
    show('btn-start', host && mem.length >= 2 && !Versus.busy);
    show('lobby-bots', host);
    $('lobby-info').textContent = Versus.busy ? t_('busy')
      : mem.length < 2 ? t_('needTwo') : host ? '' : t_('waitHost', { name: mem[0].name });
  }

  function startMp(m) {
    const entries = m.players.map(p => ({ id: p.id, name: p.name, human: true, local: p.id === Versus.me.id, craft: p.craft }));
    const r = Engine.createRace({ trackId: m.track, difficulty: m.difficulty, seed: m.seed, entries, fill: m.bots });
    const host = m.host === Versus.me.id;
    for (const c of r.cars) {
      if (!c.human) c.local = host;
      c.net = null;
    }
    begin(r, r.cars.find(c => c.id === Versus.me.id) || null, 'mp');
  }

  const R1 = v => Math.round(v * 10) / 10;
  function netSend() {
    if (me && (!me.finished || clock - myDoneAt < 3)) {
      Versus.send('car', {
        x: R1(me.x), y: R1(me.y), h: Math.round(me.h * 1000) / 1000, vx: R1(me.vx), vy: R1(me.vy),
        p: Math.round(me.prog), l: me.lap, e: Math.round(me.energy), st: Math.round(me.steer * 100) / 100,
        b: me.boostT > 0 || me.dashT > 0 ? 1 : 0, f: me.finished ? Math.round(me.finishTime * 1000) : 0,
        r: me.retired ? 1 : 0, bl: Math.round((me.bestLap || 0) * 1000),
        z: Math.round(me.z || 0), fa: me.fallT > 0 ? 1 : 0,
      });
    } else if (me && stepCount % 60 === 0) {
      Versus.send('car', { x: R1(me.x), y: R1(me.y), h: me.h, vx: 0, vy: 0, p: Math.round(me.prog), l: me.lap, e: Math.round(me.energy),
        st: 0, b: 0, f: me.finished ? Math.round(me.finishTime * 1000) : 0, r: me.retired ? 1 : 0, bl: Math.round((me.bestLap || 0) * 1000) });
    }
    if (Versus.match && Versus.match.host === Versus.me.id) {
      const bots = race.cars.filter(c => !c.human);
      if (bots.length) {
        Versus.send('bots', {
          c: bots.map(b => [R1(b.x), R1(b.y), Math.round(b.h * 1000) / 1000, R1(b.vx), R1(b.vy), Math.round(b.prog), b.lap,
            Math.round(b.energy), Math.round(b.steer * 100) / 100, b.boostT > 0 || b.dashT > 0 ? 1 : 0,
            b.finished ? Math.round(b.finishTime * 1000) : 0, b.retired ? 1 : 0, Math.round(b.z || 0), b.fallT > 0 ? 1 : 0]),
        });
      }
    }
  }

  function applyNet(c, d) {
    const num = v => (Number.isFinite(+v) ? +v : 0);
    const first = !c.net;
    c.net = { x: num(d.x), y: num(d.y), h: num(d.h), vx: num(d.vx), vy: num(d.vy), at: performance.now() };
    if (first) { c.x = c.net.x; c.y = c.net.y; c.h = c.net.h; }
    c.prog = num(d.p); c.lap = num(d.l); c.energy = num(d.e); c.steer = num(d.st);
    c.vx = c.net.vx; c.vy = c.net.vy; c.vf = Math.hypot(c.vx, c.vy);
    c.boostT = d.b ? 0.1 : 0; c.dashT = 0;
    c.idx = Tracks.locate(race.track, c.net.x, c.net.y, c.idx);
    if (d.f && !c.finished) { c.finished = true; c.finishTime = num(d.f) / 1000; }
    if (d.r) c.retired = true;
    if (d.bl) c.bestLap = num(d.bl) / 1000;
    c.z = num(d.z); c.fallT = d.fa ? 1 : 0;
  }

  function netSmooth(c, dt, now) {
    if (c.net) {
      const age = Math.min(0.3, (now - c.net.at) / 1000);
      const tx = c.net.x + c.net.vx * age, ty = c.net.y + c.net.vy * age;
      const k = 1 - Math.exp(-12 * dt);
      if (Math.hypot(tx - c.x, ty - c.y) > 150) { c.x = tx; c.y = ty; }
      c.x += (tx - c.x) * k; c.y += (ty - c.y) * k;
      c.h += Engine.wrapA(c.net.h - c.h) * k;
    }
    c.rx = c.x; c.ry = c.y; c.rh = c.h;
  }

  function checkMpEnd() {
    if (resultFinal) return;
    const humans = race.cars.filter(c => c.human);
    const done = humans.every(c => c.finished || c.retired);
    const timeout = myDoneAt && clock - myDoneAt > 60;
    if ((done || timeout) && (myDoneAt || !me)) {
      resultFinal = true;
      Versus.endMatch();
      setWatching(false);
      if (!resultShown) showResult();
      show('ov-result', true);
      renderResult();
    }
  }

  function bindVersus() {
    Versus.on('change', renderLobby);
    Versus.on('status', s => { if (s === 'error') { $('menu-error').textContent = t_('connErr'); } });
    Versus.on('start', m => startMp(m));
    Versus.on('car', d => {
      if (kind !== 'mp' || !race) return;
      const c = race.cars.find(x => x.id === d.id);
      if (c && !c.local) applyNet(c, d);
    });
    Versus.on('bots', d => {
      if (kind !== 'mp' || !race || !Array.isArray(d.c)) return;
      const bots = race.cars.filter(c => !c.human);
      d.c.forEach((a, i) => {
        const c = bots[i];
        if (!c || c.local || !Array.isArray(a)) return;
        applyNet(c, { x: a[0], y: a[1], h: a[2], vx: a[3], vy: a[4], p: a[5], l: a[6], e: a[7], st: a[8], b: a[9], f: a[10], r: a[11], z: a[12], fa: a[13] });
      });
    });
    Versus.on('gone', id => {
      if (kind !== 'mp' || !race) return;
      const c = race.cars.find(x => x.id === id);
      if (c && !c.finished) { c.retired = true; c.gone = true; }
      if (Versus.match && id === Versus.match.host) toast(t_('hostLeft'), true, 2500);
    });
  }

  // ---------- Start ----------
  function init() {
    I18n.apply();
    $('footer').textContent = `Turbofrens v${APP_VERSION}`;
    Render.init($('screen'));
    Input.bind($('stage'));
    Input.setHandlers({
      active: () => kind !== 'attract' && !paused && !resultShown,
      pause: () => { if (single()) setPaused(!paused); },
    });
    Input.setMode(settings.steer === 'tilt' ? 'keys' : settings.steer);
    bindMenu();
    bindAccount();
    Online.flush().catch(() => {});
    syncBest();   // meldet auch fehlende Bestzeiten und Bestfahrten aus dem Browser nach (früher einmalig: turbo.ghostsync)
    document.querySelectorAll('[data-craft-step]').forEach(b => b.addEventListener('click', () => stepCraft(Number(b.dataset.craftStep))));
    renderCraft();
    bindVersus();
    window.addEventListener('resize', () => { if (picker) { layoutTracks(); scrollToCard(picker.focus, false); } Render.resize(); });
    document.addEventListener('keydown', pickerKey);
    if (screen.orientation) screen.orientation.addEventListener('change', () => setTimeout(() => Render.resize(), 200));
    document.addEventListener('visibilitychange', () => { if (document.hidden && single() && !resultShown) setPaused(true); });
    const room = new URLSearchParams(location.search).get('raum');
    if (room) $('input-room').value = Versus.normalizeCode(room);
    startAttract();
    requestAnimationFrame(t => { last = t; requestAnimationFrame(loop); });
  }

  init();
  return { get race() { return race; }, get me() { return me; } };
})();
