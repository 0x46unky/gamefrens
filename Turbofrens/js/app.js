// Verbindet Spiel, Darstellung, Steuerung, Töne und Mehrspieler.
const App = (() => {
  const APP_VERSION = 9;
  const $ = id => document.getElementById(id);
  const DT = Engine.DT;
  const t_ = I18n.t;
  const SHARED_KEYS = ['bomb.player', 'fren.player', 'ratne.player', 'snek.player', 'curve.player', 'space.player', 'tank.player', 'jump.player', 'fren3d.player'];
  const isTouch = Input.hasTouch();

  const settings = {
    track: Tracks.DEFS.some(d => d.id === localStorage.getItem('turbo.track')) ? localStorage.getItem('turbo.track') : 'neon',
    diff: localStorage.getItem('turbo.diff') || 'normal',
    steer: localStorage.getItem('turbo.steer') || (isTouch ? 'tilt' : 'keys'),
    craft: Math.max(0, Math.min(Engine.CRAFTS.length - 1, Number(localStorage.getItem('turbo.craft')) || 0)),
  };
  if (!isTouch && settings.steer === 'tilt') settings.steer = 'keys';

  // Zustand
  let race = null, me = null, kind = 'attract';   // attract | solo | mp
  let paused = false, acc = 0, last = 0, clock = 0;
  let camH = 0, camZ = 0, camCar = null, steerSm = 0, boostVis = 0;
  let resultShown = false, resultFinal = false, myDoneAt = 0, stepCount = 0;
  let lowBeep = 0, boostTold = false, pitTold = 0, lastCount = null, bannerUntil = 0;
  let wakeLock = null;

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
    for (const k of SHARED_KEYS) {
      try { const p = JSON.parse(localStorage.getItem(k)); if (p && p.name) return p.name; } catch (_) { /* weiter */ }
    }
    return '';
  }

  const bestKey = id => 'turbo.best.' + id;
  const readBest = id => { try { return JSON.parse(localStorage.getItem(bestKey(id))) || {}; } catch (_) { return {}; } };

  // ---------- Menü ----------
  function buildMenu() {
    const sel = $('sel-track');
    sel.innerHTML = '';
    Tracks.DEFS.forEach((d, k) => {
      const o = document.createElement('option');
      o.value = d.id; o.textContent = `${k + 1}. ${d.name[I18n.lang] || d.name.de}`;
      sel.appendChild(o);
    });
    sel.value = settings.track;
    for (const [id, key] of [['seg-diff', 'diff'], ['seg-steer', 'steer']]) {
      $(id).querySelectorAll('button').forEach(b => {
        b.classList.toggle('active', b.dataset.v === settings[key]);
        if (id === 'seg-steer' && b.dataset.v === 'tilt') b.disabled = !isTouch;
      });
    }
    document.querySelectorAll('.sens-opt').forEach(el => el.classList.toggle('hidden', settings.steer !== 'tilt'));
    syncSens();
    $('controls-hint').textContent = t_(settings.steer === 'tilt' ? 'ctlTilt' : settings.steer === 'touch' ? 'ctlZones' : 'ctlKeys');
    const best = readBest(settings.track);
    $('menu-best').textContent = best.race
      ? `${t_('bestTime')} ${fmt(best.race)} · ${t_('bestLap')} ${fmt(best.lap)}` : '';
    if (!$('input-name').value) $('input-name').value = playerName();
  }

  function bindMenu() {
    $('sel-track').addEventListener('change', e => {
      settings.track = e.target.value;
      localStorage.setItem('turbo.track', settings.track);
      buildMenu();
      if (kind === 'attract') newAttract();       // Demo-Rennen zeigt die gewählte Strecke
    });
    for (const [id, key] of [['seg-diff', 'diff'], ['seg-steer', 'steer']]) {
      $(id).addEventListener('click', e => {
        const b = e.target.closest('button');
        if (!b || b.disabled) return;
        settings[key] = b.dataset.v;
        localStorage.setItem('turbo.' + key, b.dataset.v);
        buildMenu();
      });
    }
    $('btn-solo').addEventListener('click', async () => { await prepareControls(); startSolo(); });
    $('btn-create').addEventListener('click', () => joinRoom(''));
    $('form-join').addEventListener('submit', e => { e.preventDefault(); joinRoom($('input-room').value); });
    $('btn-again').addEventListener('click', () => { if (kind === 'mp') toLobby(); else startSolo(); });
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
    $('btn-mute').addEventListener('click', () => { $('btn-mute').textContent = Sound.toggle() ? '🔇' : '🔊'; });
    $('btn-mute').textContent = Sound.muted ? '🔇' : '🔊';
    $('btn-full').addEventListener('click', () => {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      else document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(() => {});
    });
    document.querySelectorAll('[data-lang]').forEach(b => b.addEventListener('click', () => { I18n.set(b.dataset.lang); buildMenu(); renderLobby(); renderCraft(); }));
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
    Input.reset();
    // Pause/Ergebnis immer schließen; Menü und Lobby nur beim echten Rennen (das Demo-Rennen läuft hinter ihnen)
    for (const id of ['ov-pause', 'ov-result']) show(id, false);
    if (k !== 'attract') for (const id of ['ov-menu', 'ov-lobby']) show(id, false);
    show('hud', k !== 'attract');
    $('btn-pause').classList.toggle('hidden', k !== 'solo');
    show('pads', k !== 'attract' && (isTouch || Input.mode !== 'keys'));
    if (k === 'attract') { Sound.engineOff(); leaveRaceScreen(); }
    else { Sound.engineOn(); enterRaceScreen(); }
    $('hud-of').textContent = '/' + race.cars.length;
  }

  function newAttract() {
    const r = Engine.createRace({ trackId: settings.track, entries: [], seed: (Math.random() * 1e9) | 0, difficulty: 'hard' });
    r.time = -0.5;
    begin(r, null, 'attract');
  }

  function startAttract() {
    newAttract();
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

  function toMenu() {
    if (Versus.room) { Versus.leave(); history.replaceState(null, '', location.pathname); }
    startAttract();
  }

  function setPaused(p) {
    if (kind !== 'solo' || resultShown) return;
    paused = p;
    show('ov-pause', p);
    document.querySelectorAll('.sens-opt').forEach(el => el.classList.toggle('hidden', Input.mode !== 'tilt'));
    syncSens();
    if (p) Sound.engine(0, false, false);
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
    // Gleiter-Vorschau im Menü bzw. in der Lobby
    for (const id of ['ov-menu', 'ov-lobby']) {
      const ov = $(id);
      if (!ov.classList.contains('hidden')) {
        const cv = ov.querySelector('.craft-canvas');
        if (cv) Render.preview(cv, settings.craft, Engine.CRAFTS[settings.craft].color, clock);
      }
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
    const rate = Input.mode === 'tilt' ? 16 : 5.5;
    const d = raw.steer - steerSm;
    // Gegenlenken geht schneller
    const k = Math.sign(raw.steer) !== Math.sign(steerSm) && Input.mode !== 'tilt' ? 2.2 : 1;
    steerSm += Math.max(-rate * k * DT, Math.min(rate * k * DT, d));
    return { steer: steerSm, brake: raw.brake, gas: raw.gas, boost: raw.boost };
  }

  function stepOnce() {
    for (const c of race.cars) { c.px = c.x; c.py = c.y; c.ph = c.h; }
    const before = race.time;
    Engine.step(race, c => (c === me ? myInput() : { steer: 0 }));
    stepCount++;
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
        case 'lap': Sound.lap(); toast(t_('lapMsg', { n: Engine.lapOf(race, me) })); break;
        case 'final': Sound.final(); toast(t_('finalLap')); break;
        case 'finish': Sound.finish(); banner(t_('finish'), true, 1500); vibrate([60, 40, 60]); myDone(); break;
        case 'jump': Sound.jump(); break;
        case 'land': Sound.land(); vibrate(30); break;
        case 'fall': Sound.fall(); toast(t_('fallMsg'), true, 1800); vibrate(200); break;
        case 'mine': Sound.mine(); toast(t_('mineMsg'), true, 1200); vibrate(150); break;
        case 'retire': Sound.retire(); toast(t_('retiredMsg'), true, 2500); vibrate(300); myDone(); break;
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
    if (kind === 'solo') {
      saveBest();
      setTimeout(() => showResult(), 1600);
    } else {
      setTimeout(() => showResult(), 1600);
    }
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
    show('result-best', kind === 'solo' && newBest);
    $('btn-again').textContent = t_(kind === 'mp' ? 'backLobby' : 'again');
    $('btn-menu').classList.toggle('hidden', false);
    renderResult();
  }

  function renderResult() {
    const order = Engine.rank(race);
    const ol = $('result-list');
    ol.innerHTML = '';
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
    if (kind === 'mp' && !me) camCar = Engine.rank(race)[0];
    const c = camCar;
    camH += Engine.wrapA(c.rh - camH) * (1 - Math.exp(-7 * dt));
    const boosting = c.boostT > 0 || c.dashT > 0 ? 1 : 0;
    boostVis += (boosting - boostVis) * (1 - Math.exp(-4 * dt));
    const roll = (c === me ? steerSm : c.steer || 0) * 0.03;
    camZ += (Math.max(0, c.z || 0) - camZ) * (1 - Math.exp(-10 * dt));
    Render.frame(race, { x: c.rx, y: c.ry, h: camH, boost: boostVis, z: camZ }, c, clock, roll);
    if (kind !== 'attract') hud(now);
  }

  let hudCache = {};
  function setText(id, v) { if (hudCache[id] !== v) { hudCache[id] = v; $(id).textContent = v; } }
  function hud(now) {
    const c = me || camCar;
    setText('hud-place', String(c.place));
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
    if (kind !== 'attract') newAttract();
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
      if (!resultShown) showResult();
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
      pause: () => { if (kind === 'solo') setPaused(!paused); },
    });
    Input.setMode(settings.steer === 'tilt' ? 'keys' : settings.steer);
    bindMenu();
    document.querySelectorAll('[data-craft-step]').forEach(b => b.addEventListener('click', () => stepCraft(Number(b.dataset.craftStep))));
    renderCraft();
    bindVersus();
    window.addEventListener('resize', () => Render.resize());
    if (screen.orientation) screen.orientation.addEventListener('change', () => setTimeout(() => Render.resize(), 200));
    document.addEventListener('visibilitychange', () => { if (document.hidden && kind === 'solo' && !resultShown) setPaused(true); });
    const room = new URLSearchParams(location.search).get('raum');
    if (room) $('input-room').value = Versus.normalizeCode(room);
    startAttract();
    requestAnimationFrame(t => { last = t; requestAnimationFrame(loop); });
  }

  init();
  return { get race() { return race; }, get me() { return me; } };
})();
