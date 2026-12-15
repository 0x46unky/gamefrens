// Verbindet alles: Menü, Countdown, Spielschleife, Kamera, Anzeigen, Ergebnis.
(() => {
  const APP_VERSION = 1; // bei jeder Veröffentlichung erhöhen (auch ?v= in index.html)
  const $ = id => document.getElementById(id);
  const LANG_KEY = 'frens.lang';
  const BEST_KEY = 'baller.best';
  const SETUP_KEY = 'baller.setup';
  const SHARED_PLAYER_KEYS = ['fren.player', 'ratne.player', 'fren3d.player', 'snek.player', 'curve.player', 'space.player', 'tank.player', 'jump.player', 'bomb.player', 'turbo.player'];
  const BOT_NAMES = ['Murmel', 'Flummi', 'Knödel', 'Bommel', 'Klicker', 'Pompom', 'Kugelblitz'];
  const ME = 'me';

  // ---------- Sprache ----------
  let lang = localStorage.getItem(LANG_KEY) || ((navigator.language || '').toLowerCase().startsWith('de') ? 'de' : 'en');
  const t = (key, vars = {}) => (I18N[lang][key] || I18N.en[key] || key).replace(/\{(\w+)\}/g, (_, k) => vars[k] != null ? vars[k] : '');
  function applyLang() {
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
    document.querySelectorAll('[data-i18n-title]').forEach(el => { el.title = t(el.dataset.i18nTitle); });
    document.querySelectorAll('[data-lang]').forEach(b => b.classList.toggle('active', b.dataset.lang === lang));
  }
  document.querySelectorAll('[data-lang]').forEach(b => b.addEventListener('click', () => {
    lang = b.dataset.lang;
    localStorage.setItem(LANG_KEY, lang);
    applyLang();
  }));

  // ---------- Gerät ----------
  const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  document.body.classList.toggle('touch', isTouch);
  // auf dem Handy auch im Querformat nur Touch; mit Maus am PC keine Felder
  const portrait = () => window.innerHeight > window.innerWidth;

  function playerName() {
    for (const key of SHARED_PLAYER_KEYS) {
      try {
        const p = JSON.parse(localStorage.getItem(key));
        if (p && p.name) return p.name;
      } catch (_) { /* Gast */ }
    }
    return null;
  }

  // ---------- Einstellungen im Menü ----------
  let setup = { bots: 3, skill: 'normal' };
  try { setup = { ...setup, ...JSON.parse(localStorage.getItem(SETUP_KEY)) }; } catch (_) { /* Standard */ }
  function showSetup() {
    document.querySelectorAll('[data-bots]').forEach(b => b.classList.toggle('active', +b.dataset.bots === setup.bots));
    document.querySelectorAll('[data-skill]').forEach(b => b.classList.toggle('active', b.dataset.skill === setup.skill));
  }
  document.querySelectorAll('[data-bots]').forEach(b => b.addEventListener('click', () => {
    setup.bots = +b.dataset.bots; localStorage.setItem(SETUP_KEY, JSON.stringify(setup)); showSetup(); updateBest();
  }));
  document.querySelectorAll('[data-skill]').forEach(b => b.addEventListener('click', () => {
    setup.skill = b.dataset.skill; localStorage.setItem(SETUP_KEY, JSON.stringify(setup)); showSetup(); updateBest();
  }));
  const bestKey = () => `${setup.bots}-${setup.skill}`;
  function getBest() {
    try { return JSON.parse(localStorage.getItem(BEST_KEY)) || {}; } catch (_) { return {}; }
  }
  function updateBest() {
    const b = getBest()[bestKey()];
    $('menu-best').textContent = b != null ? b : '–';
  }

  // ---------- Overlays ----------
  const overlays = ['ov-menu', 'ov-pause', 'ov-over'];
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
  if (!Render.init($('gl'), $('hud'))) {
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
  const inputs = { [ME]: { mx: 0, mz: 0, jump: false, fire: false } };
  const cam = { yaw: 0, pitch: 0.36, dist: 7.2, at: [0, 1, 0], manual: 0, eye: [0, 5, 10] };
  let lastCount = 4;

  function newDemo() {
    // Im Menü rollen ein paar Computer-Bälle im Hintergrund
    game = Engine.create({
      players: [0, 1, 2, 3].map(i => ({ id: 'd' + i, name: BOT_NAMES[i], bot: 'normal' })),
      seed: (Math.random() * 1e9) | 0, duration: 1e9,
    });
    game.phase = 'play'; game.countdown = 0;
    Render.setMap(game.map);
    demo = true;
    cam.at = [0, 1, 0];
  }

  function startGame() {
    Sound.unlock();
    const players = [{ id: ME, name: playerName() || t('you') }];
    const names = BOT_NAMES.slice().sort(() => Math.random() - 0.5);
    for (let i = 0; i < setup.bots; i++) players.push({ id: 'b' + i, name: names[i], bot: setup.skill });
    game = Engine.create({ players, seed: (Math.random() * 1e9) | 0 });
    Render.setMap(game.map);
    demo = false;
    paused = false;
    lastCount = 4;
    const me = game.balls[0];
    cam.yaw = me.face; cam.at = [me.p[0], me.p[1] + 0.6, me.p[2]]; cam.manual = 0;
    Input.reset();
    show(null);
    $('hud-bar').classList.remove('hidden');
    document.body.classList.add('playing');
    if (isTouch) goFullscreen();
    setTimeout(resize, 50);
  }

  function goFullscreen() {
    const el = document.documentElement;
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (req && !document.fullscreenElement) {
      try {
        const p = req.call(el, { navigationUI: 'hide' });
        if (p && p.then) p.then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => {})).catch(() => {});
      } catch (_) { /* nicht erlaubt */ }
    }
  }

  function toMenu() {
    document.body.classList.remove('playing');
    $('hud-bar').classList.add('hidden');
    $('count').classList.add('hidden');
    show('ov-menu');
    updateBest();
    newDemo();
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
    setTimeout(resize, 50);
  }

  function setPause(on) {
    if (demo || !game || game.phase === 'over') return;
    paused = on;
    show(on ? 'ov-pause' : null);
    Input.reset();
  }

  function checkRotate() {
    const need = isTouch && portrait() && !demo;
    $('ov-rotate').classList.toggle('hidden', !need);
    if (need && !paused) setPause(true);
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
        case 'go': Sound.play.count(true); $('count').textContent = t('go'); setTimeout(() => $('count').classList.add('hidden'), 600); break;
        case 'fall':
          Sound.play.fall(mine);
          if (e.by === ME && !mine) { Sound.play.ko(); toast(t('koYou', { name: nameOf(e.id) }), 'good'); }
          else if (mine && e.by) toast(t('koMe', { by: nameOf(e.by) }), 'bad');
          else if (mine) toast(t('fallMe'), 'bad');
          else if (e.by) toast(t('koByOther', { by: nameOf(e.by), name: nameOf(e.id) }));
          else toast(t('fallOther', { name: nameOf(e.id) }));
          break;
        case 'over': finish(); break;
      }
    }
  }

  function finish() {
    Sound.play.over();
    const rank = Engine.ranking(game);
    const me = game.balls.find(b => b.id === ME);
    const list = $('over-list');
    list.innerHTML = '';
    rank.forEach((b, i) => {
      const li = document.createElement('li');
      if (b.id === ME) li.className = 'me';
      li.innerHTML = `<span>${i + 1}.</span><span class="dot"></span><span class="nm"></span><span class="sub"></span><span class="pts"></span>`;
      li.querySelector('.dot').style.background = b.color;
      li.querySelector('.nm').textContent = b.name;
      li.querySelector('.sub').textContent = `${b.kos}↓ ${b.falls}✕`;
      li.querySelector('.pts').textContent = b.score;
      list.appendChild(li);
    });
    $('over-line').textContent = t('resultLine', { score: me.score, kos: me.kos, falls: me.falls });
    const best = getBest();
    const isBest = best[bestKey()] == null || me.score > best[bestKey()];
    if (isBest) { best[bestKey()] = me.score; localStorage.setItem(BEST_KEY, JSON.stringify(best)); }
    $('over-best').classList.toggle('hidden', !isBest);
    setTimeout(() => show('ov-over'), 700);
  }

  // ---------- Kamera ----------
  const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };

  function updateCamera(dt, inp) {
    let focus;
    if (demo) {
      cam.yaw += dt * 0.12;
      focus = [0, 2, 0];
      cam.dist = 26; cam.pitch = 0.42;
    } else {
      const me = game.balls.find(b => b.id === ME);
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
      const moving = Math.hypot(inp.jx, inp.jy) > 0.3;
      if (cam.manual <= 0 && moving && sp > 1.5 && me.out <= 0) {
        const d = angDiff(cam.yaw, Math.atan2(me.v[0], me.v[2]));
        if (Math.abs(d) < 2.2) cam.yaw += d * Math.min(1, dt * 1.6 * Math.min(1, sp / 6));
      }
    }
    const k = 1 - Math.exp(-dt * (demo ? 2 : 9));
    cam.at = cam.at.map((v, i) => v + (focus[i] - v) * k);
    const fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw);
    const cp = Math.cos(cam.pitch), spp = Math.sin(cam.pitch);
    let eye = [cam.at[0] - fx * cp * cam.dist, cam.at[1] + spp * cam.dist, cam.at[2] - fz * cp * cam.dist];
    // Kamera nicht hinter Plattformen verstecken
    if (!demo) {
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
    const me = game.balls.find(b => b.id === ME);
    if (game.phase === 'count') {
      const n = Math.ceil(game.countdown);
      if (n !== lastCount && n > 0) {
        lastCount = n;
        $('count').textContent = n;
        $('count').classList.remove('hidden');
        Sound.play.count(false);
      }
    }
    const left = Math.max(0, game.duration - game.time);
    $('hud-time').textContent = `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`;
    $('hud-score').textContent = me.score;
    $('hud-wumms').textContent = `${me.wumms}%`;
    $('hud-wumms').style.color = me.wumms > 80 ? '#ff7a7a' : me.wumms > 40 ? '#ffd84a' : '#fff';
    const rank = Engine.ranking(game);
    $('hud-place').textContent = `${rank.indexOf(me) + 1}/${rank.length}`;
  }

  // ---------- Schleife ----------
  function loop(now) {
    const dt = Math.min(0.05, (now - (lastT || now)) / 1000);
    lastT = now;
    const inp = Input.read();
    if (game && !paused) {
      if (!demo) {
        // Joystick relativ zur Kamera: vor = Blickrichtung, rechts = rechts im Bild
        const fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw);
        const i = inputs[ME];
        i.mx = fx * inp.jy - fz * inp.jx;
        i.mz = fz * inp.jy + fx * inp.jx;
        if (inp.jump) i.jump = true;
        i.fire = inp.fire;
      }
      Engine.update(game, inputs, dt);
      handleEvents(game.events);
      game.events.length = 0;
      if (demo && game.time > 300) newDemo();
    }
    if (game) {
      updateCamera(paused ? 0 : dt, inp);
      Render.frame(game, { dt: paused ? 0 : dt, time: now / 1000, meId: demo ? null : ME });
      updateHud();
    }
    requestAnimationFrame(loop);
  }

  // ---------- Knöpfe ----------
  $('btn-play').addEventListener('click', startGame);
  $('btn-again').addEventListener('click', startGame);
  $('btn-menu').addEventListener('click', toMenu);
  $('btn-quit').addEventListener('click', () => { paused = false; toMenu(); });
  $('btn-resume').addEventListener('click', () => { if (!(isTouch && portrait())) setPause(false); });
  $('btn-pause').addEventListener('click', () => setPause(true));
  $('btn-mute').addEventListener('click', () => { $('btn-mute').textContent = Sound.toggle() ? '🔇' : '🔊'; });
  $('btn-mute').textContent = Sound.muted ? '🔇' : '🔊';
  document.addEventListener('visibilitychange', () => { if (document.hidden) setPause(true); });
  window.addEventListener('resize', () => { if (!(isTouch && portrait()) && !$('ov-rotate').classList.contains('hidden')) checkRotate(); });

  Input.init({ stickEl: $('stick'), knobEl: $('stick-knob'), fireEl: $('fire'), fieldEl: field }, () => {
    if (paused) { if (!(isTouch && portrait())) setPause(false); } else setPause(true);
  });

  // für Tests im Browser (nur lesen)
  window.Ballerfrens = { get game() { return game; }, get cam() { return cam; } };

  $('footer').textContent = `Ballerfrens v${APP_VERSION}`;
  applyLang();
  showSetup();
  updateBest();
  newDemo();
  resize();
  requestAnimationFrame(loop);
})();
