// Oberfläche: verbindet Spiel, Zeichnen, Zielen, Bestenliste und Mehrspieler.
(() => {
  const APP_VERSION = 4; // bei jeder Veröffentlichung erhöhen (auch ?v= in index.html)
  const LANG_KEY = 'billard.lang';
  const GUEST_NAME_KEY = 'billard.guestName';
  const BOTS_KEY = 'billard.bots';      // { n, level }
  const LOCAL_KEY = 'billard.local';    // + .<spieler|guest>: { best, games, vsWins }
  const STATE_EVERY_MS = 2000;          // Gastgeber: Stand als Lebenszeichen
  const AIM_EVERY_MS = 80;              // eigene Queue-Richtung an die anderen
  const PULL_CM = 40;                   // Maus: so weit zurückziehen = volle Kraft

  const $ = id => document.getElementById(id);
  const canvas = $('board');
  const canvas3d = $('board3d');
  const VIEW_KEY = 'billard.view';     // '2d' | '3d'
  const CAM_KEY = 'billard.cam';       // 'cue' | 'top'
  const has3d = Render3D.init(canvas3d);
  let view3d = has3d && localStorage.getItem(VIEW_KEY) === '3d';
  let cam3d = localStorage.getItem(CAM_KEY) === 'top' ? 'top' : 'cue';
  let camH = 0.35;                     // Höhe der Queue-Kamera (0 = flach, 1 = hoch)

  const storedLang = localStorage.getItem(LANG_KEY);
  let lang = storedLang ? (storedLang === 'de' ? 'de' : 'en')
    : ((navigator.language || '').toLowerCase().startsWith('de') ? 'de' : 'en');
  let player = Online.getPlayer();     // { id, name } oder null (Gast)

  // mode: menu | serie | bots | over | lobby | mp | result
  let mode = 'menu';
  let game = null;
  let myId = 'me';
  let hosting = false;                 // dieser Browser ist Schiedsrichter im Mehrspieler
  let view = { s: 3, rot: false };
  let aim = { dx: 1, dy: 0, p: 0 };    // eigene Queue
  let aimKey = null;                   // für welchen Stoß die Queue gilt
  let remoteAim = null;                // Queue des Spielers am Zug (andere / Computer)
  let drag = null;                     // { kind: 'cue' | 'pull' | 'aim' | 'bar', ... }
  let charging = false;                // Leertaste gehalten
  let pendingState = null;             // Stand vom Gastgeber, der nach dem laufenden Stoß gilt
  let pendingSince = 0;
  let bot = null;                      // { t, shot, from } – Computer am Zug
  let botLevel = 2;
  let botCount = 1;
  let botRules = 'eight';               // Gegen Computer: 'eight' | 'ffa'
  let lastLocal = false;               // letztes lokales Spiel war zu zweit an einem Gerät
  let lastStateSent = 0;
  let lastAimSent = 0;
  let aimDirty = false;
  let toastTimer = null;
  let boardTab = 'solo';
  let lastFrame = performance.now();
  let lastTurnKey = '';

  const t = (key, vars = {}) => String(I18N[lang][key] ?? key).replace(/\{(\w+)\}/g, (_, v) => vars[v] ?? '');
  const locale = () => (lang === 'de' ? 'de-DE' : 'en-GB');
  const fmt = n => Number(n || 0).toLocaleString(locale());
  const randomSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];
  function fmtClock(ms) {
    const sec = Math.ceil(Math.max(0, ms || 0) / 1000);
    return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  }
  const colorOf = b => ballHex(b);
  /** Farbe eines Spielers: Spielerfarbe, bei 8-Ball seine Gruppe (grau, solange der Tisch offen ist). */
  function playerHex(i) {
    if (!game || !game.eight) return BALL_COLORS[i % BALL_COLORS.length];
    const g = game.groupOf(i);
    return g === null ? NEUTRAL_COLOR : EIGHT.colors[g];
  }
  const groupName = k => t(k === 0 ? 'magenta' : 'cyan');

  // ---------- Takt ----------
  // Ein Worker gibt den Takt vor: Timer im Worker werden in Hintergrund-Tabs kaum gebremst,
  // damit rechnet der Gastgeber weiter, auch wenn er den Tab wechselt.
  const Clock = (() => {
    let fn = null;
    let last = performance.now();
    const tick = () => {
      const now = performance.now();
      const dt = Math.min(250, now - last);
      last = now;
      if (fn) fn(dt);
    };
    try {
      const url = URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 8);'], { type: 'text/javascript' }));
      new Worker(url).onmessage = tick;
    } catch (_) {
      setInterval(tick, 8);
    }
    return { set(f) { fn = f; } };
  })();

  // ---------- Lokale Statistik ----------
  const localKey = () => `${LOCAL_KEY}.${player ? player.id : 'guest'}`;
  function getLocal() {
    try { return { best: 0, games: 0, vsWins: null, ...JSON.parse(localStorage.getItem(localKey())) }; }
    catch (_) { return { best: 0, games: 0, vsWins: null }; }
  }
  const saveLocal = s => localStorage.setItem(localKey(), JSON.stringify(s));

  function renderStats() {
    const s = getLocal();
    $('stat-best').textContent = fmt(s.best);
    $('stat-games').textContent = fmt(s.games);
    $('stat-vs').textContent = player && s.vsWins !== null ? fmt(s.vsWins) : '–';
  }

  /** Bestwerte vom Server holen (gilt über alle Geräte). */
  async function syncStats() {
    if (!player) return;
    const id = player.id;
    try {
      await Online.flush();
      const row = await Online.myBest(id);
      if (!row || !player || player.id !== id) return;
      const s = getLocal();
      saveLocal({ best: Math.max(s.best, Number(row.best)), games: Math.max(s.games, Number(row.games)), vsWins: Number(row.vs_wins) });
      renderStats();
    } catch (err) {
      console.warn('Billardfrens: stats sync failed', err);
    }
  }

  // ---------- Texte ----------
  function applyTexts() {
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
    document.querySelectorAll('[data-i18n-title]').forEach(el => { el.title = t(el.dataset.i18nTitle); });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(el => { el.placeholder = t(el.dataset.i18nPlaceholder); });
    $('player-name').textContent = player ? player.name : t('guest');
    document.querySelectorAll('.lang-switch button').forEach(b => b.classList.toggle('active', b.dataset.lang === lang));
    $('guest-name-field').classList.toggle('hidden', !!player);
    if (Versus.room) renderLobby();
    renderPlayers(true);
  }

  function toast(text, bad = false) {
    const el = $('toast');
    el.textContent = text;
    el.classList.toggle('bad', bad);
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 1700);
  }

  function banner(text) {
    const el = $('ov-banner');
    el.textContent = text || '';
    el.classList.toggle('hidden', !text);
  }

  const OVERLAYS = ['ov-menu', 'ov-over', 'ov-lobby', 'ov-result'];
  function showOverlay(id) {
    for (const o of OVERLAYS) $(o).classList.toggle('hidden', o !== id);
    // Das Menü ist eine eigene Seite: Spielfeld und Leisten sind dann ausgeblendet
    document.body.classList.toggle('in-menu', id === 'ov-menu');
    if (!id && document.activeElement && document.activeElement.blur) document.activeElement.blur();
    $('controls').classList.toggle('hidden', !!id || !game);
  }

  // ---------- Größe ----------
  function layout() {
    const matchView = !!game && !game.serie;
    document.body.classList.toggle('serie', !matchView);
    document.body.classList.toggle('match', matchView);
    document.body.classList.toggle('nogame', !game);
    const narrow = window.innerWidth <= 700;
    const ctr = $('controls');
    const ctrH = ctr.classList.contains('hidden') ? 0 : ctr.offsetHeight + 10;
    const left = $('side-left'), right = $('side-right');
    const sidesH = narrow ? left.offsetHeight + (matchView ? right.offsetHeight : 0) + 14 : 0;
    const availH = window.innerHeight - document.querySelector('.topbar').offsetHeight - ctrH - sidesH - 40;
    const sidesW = narrow ? 0 : left.offsetWidth + (matchView ? right.offsetWidth : 0) + 40;
    const availW = window.innerWidth - sidesW - 20;
    document.body.classList.toggle('v3d', view3d);
    canvas.classList.toggle('hidden', view3d);
    canvas3d.classList.toggle('hidden', !view3d);
    if (view3d) {
      Render3D.resize(Math.max(260, Math.floor(availW)), Math.max(240, Math.floor(availH)), Math.min(2, window.devicePixelRatio || 1));
      draw(0);
      return;
    }
    const { w: W, h: H, rail } = TABLE;
    const ww = W + 2 * rail, hh = H + 2 * rail;
    const sFlat = Math.min(availW / ww, availH / hh);
    const sRot = Math.min(availW / hh, availH / ww);
    view = { s: Math.max(0.8, Math.max(sFlat, sRot)), rot: sRot > sFlat * 1.15 };
    if (!view.rot) view.s = Math.max(0.8, sFlat);
    else view.s = Math.max(0.8, sRot);
    document.body.classList.toggle('rot', view.rot);
    draw(0);
  }

  // ---------- Wer ist dran ----------
  const myIndex = () => (game ? game.players.findIndex(p => p.id === myId) : -1);
  function myTurn() {
    if (!game || game.phase !== 'aim') return false;
    if (game.serie) return mode === 'serie';
    const cur = game.current;
    if (!cur || cur.bot) return false;
    // zu zweit an einem Gerät: beide Spieler sind Menschen hier
    return mode === 'mp' ? cur.id === myId : mode === 'bots';
  }

  /** Neue Queue für einen neuen Stoß: auf den nächsten erlaubten Ball. */
  function freshAim() {
    const cue = game.cue;
    let best = null, bd = Infinity;
    const legal = new Set(legalTargets(game));
    game.balls.forEach((b, i) => {
      if (!legal.has(i)) return;
      const d = (b.x - cue.x) ** 2 + (b.y - cue.y) ** 2;
      if (d < bd) { bd = d; best = b; }
    });
    if (game.hand === 'kitchen' && game.objectsLeft() >= game.balls.length - 1) best = { x: TABLE.foot, y: TABLE.h / 2 };
    if (best) {
      const dx = best.x - cue.x, dy = best.y - cue.y, d = Math.hypot(dx, dy) || 1;
      aim = { dx: dx / d, dy: dy / d, p: 0 };
    }
  }

  function setAimTo(w) {
    const cue = game.cue;
    const dx = w.x - cue.x, dy = w.y - cue.y, d = Math.hypot(dx, dy);
    if (d < TABLE.r * 0.6) return;
    aim.dx = dx / d; aim.dy = dy / d;
    aimDirty = true;
  }

  function rotateAim(a) {
    const c = Math.cos(a), s = Math.sin(a);
    const dx = aim.dx * c - aim.dy * s, dy = aim.dx * s + aim.dy * c;
    const d = Math.hypot(dx, dy);
    aim.dx = dx / d; aim.dy = dy / d;
    aimDirty = true;
  }

  function setPower(p) {
    aim.p = Math.max(0, Math.min(1, p));
    aimDirty = true;
  }

  function shoot() {
    if (!myTurn()) return;
    const p = aim.p;
    aim.p = 0;
    if (p < 0.02) return;
    const shot = { dx: aim.dx, dy: aim.dy, p };
    if (game.hand) { shot.cx = game.cue.x; shot.cy = game.cue.y; }
    if (mode === 'mp') Versus.sendShot(game.shotNo, shot);
    game.shoot(shot);
  }

  // ---------- Zeichnen ----------
  function draw(dt) {
    let shownAim = null, mine = false;
    if (game && game.phase === 'aim') {
      if (myTurn()) { shownAim = aim; mine = true; }
      else if (remoteAim) shownAim = remoteAim;
    }
    const hand = !!game && !!game.hand && (mine || !!remoteAim || (game.current && game.current.bot));
    if (view3d) {
      Render3D.frame(game, {
        aim: shownAim, mine, hand, now: performance.now(), dt: dt / 1000,
        cam: cam3d, camH, freeze: !!drag && drag.kind === 'cue',
      });
    } else {
      Render.draw(canvas, game, view, { aim: shownAim, mine, hand, now: performance.now(), dt: dt / 1000 });
    }
    const fill = $('power-fill');
    const p = myTurn() ? aim.p : (remoteAim ? remoteAim.p || 0 : 0);
    fill.style.width = (p * 100).toFixed(1) + '%';
    $('power').classList.toggle('off', !myTurn());
    if (!game) return;
    if (game.serie) {
      $('val-score').textContent = fmt(game.score);
      $('val-combo').textContent = game.combo > 0 ? '×' + game.combo : '–';
      $('val-shots').textContent = fmt(game.shotsLeft);
      $('val-rack').textContent = fmt(game.rack);
    } else {
      const cur = game.current;
      const turn = $('val-turn');
      turn.textContent = cur ? (cur.id === myId ? t('you') : cur.name) : '–';
      turn.style.color = cur ? playerHex(cur.color) : '';
      // zu zweit an einem Gerät: Bälle des Spielers am Zug
      const mi = lastLocal && mode === 'bots' ? game.turn : myIndex();
      const left = mi >= 0 ? game.ballsLeft(mi) : null;
      const mine = $('val-mine');
      mine.textContent = mi < 0 ? '–' : left === null ? t('open') : fmt(left);
      mine.style.color = mi >= 0 && game.eight ? playerHex(mi) : '';
      $('val-clock').textContent = mode === 'mp' && game.phase === 'aim' ? fmtClock(RULES.shotMs - game.turnTime) : '–';
    }
  }

  /** Spielerliste rechts (Jeder gegen jeden). */
  function renderPlayers(force = false) {
    const list = $('players');
    if (!game || game.serie) { list.innerHTML = ''; list._key = ''; return; }
    const key = game.players.map((p, i) => `${game.ballsLeft(i)}:${p.out}:${p.place}`).join(',') + game.turn + myId + lang + game.phase;
    if (!force && list._key === key) return;
    list._key = key;
    list.innerHTML = '';
    const order = [...game.players].sort((a, b) => (a.out - b.out) || (a.out ? a.place - b.place : a.color - b.color));
    for (const p of order) {
      const li = document.createElement('li');
      li.classList.toggle('me', p.id === myId);
      li.classList.toggle('dead', p.out && p.place !== 1);
      li.classList.toggle('turn', game.phase !== 'over' && game.turn === p.color);
      li.style.setProperty('--c', playerHex(p.color));
      const dot = document.createElement('span');
      dot.className = 'dot';
      const name = document.createElement('span');
      name.className = 'pname';
      name.textContent = p.name;
      const info = document.createElement('span');
      info.className = 'pinfo';
      const left = game.ballsLeft(p.color);
      info.textContent = p.out ? (p.place === 1 ? '🏆' : `#${p.place}`)
        : left === null ? t('open') : left === 0 && game.eight ? '🎱' : '●'.repeat(Math.min(7, left));
      li.append(dot, name, info);
      list.appendChild(li);
    }
  }

  // ---------- Spielereignisse ----------
  function onEvent(e) {
    switch (e.type) {
      case 'shot':
        Sound.play.cue(e.p || 0);
        remoteAim = null;
        if (mode !== 'mp' || !Versus.match || !Versus.match.spectator) banner('');
        break;
      case 'sound':
        onPhysicsSound(e);
        break;
      case 'settled':
        settled(e);
        break;
      case 'out': {
        const p = game.players[e.p];
        if (p) {
          const me = p.id === myId;
          toast(me ? t('outMe') : t('outToast', { name: p.name }), me);
          Sound.play.out(me);
        }
        break;
      }
      case 'timeout':
        toast(t('timeoutToast'), true);
        Sound.play.foul();
        break;
      case 'over':
        if (game.serie) setTimeout(soloOver, 700);
        else setTimeout(matchOver, 1400);
        break;
    }
  }

  /** Geräusche und Funken der Physik. */
  function onPhysicsSound(s) {
    if (s.kind === 'ball') Sound.play.click(s.v);
    else if (s.kind === 'cushion') Sound.play.cushion(s.v);
    else if (s.kind === 'pot') {
      Sound.play.pot();
      const b = game.balls[s.i];
      if (b) (view3d ? Render3D : Render).burst(s.x, s.y, colorOf(b), 14, 35);
    }
  }

  function settled(r) {
    if (game.serie) {
      if (r.foul) { toast(r.cueIn ? t('foulCue') : t('foulMiss'), true); Sound.play.foul(); }
      else if (r.pots) { toast(t('potted', { n: fmt(r.points) })); Sound.play.good(game.combo); }
      else toast(t('miss'));
      if (r.rack) { toast(t('rackToast', { n: RULES.rackBonus })); Sound.play.rack(); }
    } else if (game.eight) {
      const by = game.players[r.by];
      const name = by ? (by.id === myId ? t('you') : by.name) : '';
      if (r.winner !== undefined) toast(r.win ? t('eightWin', { name }) : t('eightLose', { name }), !r.win);
      else if (r.foul) { toast(r.why === 'wrong' ? t('foulWrong') : r.why === 'cue' ? t('foulCue') : t('foulMiss'), true); Sound.play.foul(); }
      else if (r.assign !== undefined) toast(t('groupToast', { name, group: groupName(r.assign) }));
      if (r.respot) setTimeout(() => toast(t('eightRespot')), 1200);
      if (hosting) sendState();
    } else {
      if (r.foul) { toast(r.cueIn ? t('foulCue') : t('foulMiss'), true); Sound.play.foul(); }
      if (hosting) sendState();
    }
    renderPlayers();
  }

  /** Neuer Zug: Queue zurücksetzen, Hinweis zeigen. */
  function checkTurn() {
    if (!game || game.phase !== 'aim') return;
    const key = game.shotNo + ':' + game.turn;
    if (key === lastTurnKey) return;
    lastTurnKey = key;
    remoteAim = null;
    if (myTurn()) {
      freshAim();
      if (!game.serie) {
        toast(lastLocal && mode === 'bots' ? t('turnName', { name: game.current.name }) : t('yourTurn'));
        Sound.play.turn();
      }
      if (game.hand === 'kitchen') banner(t('breakShot'));
      else if (game.hand) banner(t('placeCue'));
      else banner('');
      if (mode === 'mp') aimDirty = true;
    } else {
      banner('');
      if (!game.serie && game.current && game.phase === 'aim') {
        const cur = game.current;
        if (mode === 'mp' && myIndex() >= 0 && game.players[myIndex()].out) banner(t('outMe'));
        toast(t('turnName', { name: cur.name }));
      }
    }
    renderPlayers();
  }

  // ---------- Serie ----------
  function startSerie() {
    myId = 'me';
    hosting = false;
    game = new Game({ mode: 'serie', players: [{ id: 'me', name: player ? player.name : '' }], seed: randomSeed(), onEvent });
    mode = 'serie';
    lastTurnKey = '';
    bot = null;
    showOverlay(null);
    layout();
  }

  function soloOver() {
    if (!game || mode !== 'serie') return;
    mode = 'over';
    banner('');
    Sound.play.over();
    const score = game.score;
    const s = getLocal();
    const isBest = score > s.best;
    s.games++;
    s.best = Math.max(s.best, score);
    saveLocal(s);
    renderStats();
    $('final-score').textContent = fmt(score);
    $('final-best').classList.toggle('hidden', !isBest);
    $('final-info').textContent = t('shotsInfo', { balls: fmt(game.potTotal), rack: fmt(game.rack), time: fmtClock(game.time) });
    showOverlay('ov-over');
    if (player && score > 0) {
      Online.submitScore(player.id, score, game.rack, game.potTotal, game.time).then(ok => {
        $('final-info').textContent += ' · ' + t(ok ? 'scoreSaved' : 'scoreQueued');
        if (ok) syncStats();
      });
    }
  }

  // ---------- Gegen den Computer ----------
  /** Gegen den Computer (local = false) oder 8-Ball zu zweit an einem Gerät (local = true). */
  function startBots(local = false) {
    myId = 'me';
    hosting = false;
    lastLocal = local === true;
    const rules = lastLocal ? 'eight' : botRules;
    const players = [{ id: 'me', name: player ? player.name : t(lastLocal ? 'player1' : 'you') }];
    if (lastLocal) players.push({ id: 'p2', name: t('player2') });
    else for (let i = 1; i <= (rules === 'eight' ? 1 : botCount); i++) players.push({ id: 'bot' + i, name: t('computer', { n: i }), bot: botLevel });
    // Reihenfolge auslosen
    for (let i = players.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [players[i], players[j]] = [players[j], players[i]];
    }
    game = new Game({ mode: 'match', rules, players, seed: randomSeed(), onEvent });
    mode = 'bots';
    lastTurnKey = '';
    bot = null;
    showOverlay(null);
    renderPlayers(true);
    layout();
  }

  /** Computer am Zug: kurz überlegen, Queue sichtbar ausrichten, stoßen. */
  function botStep(dt) {
    const cur = game.current;
    if (!cur || !cur.bot || game.phase !== 'aim') { bot = null; return; }
    if (!bot || bot.key !== game.shotNo) {
      const c = game.cue;
      bot = { key: game.shotNo, t: 0, shot: null, from: remoteAim ? { ...remoteAim } : { dx: c.x < TABLE.w / 2 ? 1 : -1, dy: 0 } };
    }
    bot.t += dt;
    if (!bot.shot && bot.t > 450) {
      bot.shot = AI.plan(game, cur.bot);
      if (Number.isFinite(bot.shot.cx)) game.placeCue(bot.shot.cx, bot.shot.cy);
    }
    if (!bot.shot) { remoteAim = { ...bot.from, p: 0 }; return; }
    const k = Math.min(1, (bot.t - 450) / 700);
    const e = k * k * (3 - 2 * k);
    let dx = bot.from.dx + (bot.shot.dx - bot.from.dx) * e, dy = bot.from.dy + (bot.shot.dy - bot.from.dy) * e;
    const d = Math.hypot(dx, dy) || 1;
    dx /= d; dy /= d;
    const pk = Math.max(0, Math.min(1, (bot.t - 1250) / 350));
    remoteAim = { dx, dy, p: bot.shot.p * pk };
    if (bot.t > 1700) {
      const shot = bot.shot;
      bot = null;
      game.shoot(shot);
    }
  }

  // ---------- Mehrspieler ----------
  function vsName() {
    if (player) return player.name;
    const name = $('input-guest-name').value.trim();
    if (name.length < 2 || name.length > 20) return null;
    localStorage.setItem(GUEST_NAME_KEY, name);
    return name;
  }

  async function enterRoom(code) {
    $('menu-error').textContent = '';
    const name = vsName();
    if (!name) { $('menu-error').textContent = t('errName'); $('input-guest-name').focus(); return; }
    mode = 'lobby';
    game = null;
    showOverlay('ov-lobby');
    $('lobby-code').textContent = code ? Versus.normalizeCode(code) : '····';
    $('lobby-players').innerHTML = '';
    $('lobby-field').textContent = '';
    $('lobby-info').textContent = t('connecting');
    $('btn-start').classList.add('hidden');
    try {
      const room = await Versus.join(code, name);
      Versus.setRules(localStorage.getItem(ROOM_RULES_KEY) === 'ffa' ? 'ffa' : 'eight');
      const url = new URL(location.href);
      url.searchParams.set('raum', room);
      history.replaceState(null, '', url);
      renderLobby();
      layout();
    } catch (err) {
      console.warn('Billardfrens: join failed', err);
      await Versus.leave();
      toMenu();
      $('menu-error').textContent = t('connError');
    }
  }

  async function leaveRoom() {
    await Versus.leave();
    const url = new URL(location.href);
    url.searchParams.delete('raum');
    history.replaceState(null, '', url);
    toMenu();
  }

  function reset() {
    game = null;
    hosting = false;
    remoteAim = null;
    pendingState = null;
    bot = null;
    drag = null;
    charging = false;
    banner('');
  }

  function toMenu() {
    mode = 'menu';
    reset();
    showOverlay('ov-menu');
    renderPlayers();
    layout();
  }

  function toLobby() {
    mode = 'lobby';
    reset();
    showOverlay('ov-lobby');
    renderPlayers();
    renderLobby();
    layout();
  }

  function renderLobby() {
    if (!Versus.room) return;
    $('lobby-code').textContent = Versus.room;
    const members = Versus.members();
    const list = $('lobby-players');
    list.innerHTML = '';
    members.forEach((m, i) => {
      const li = document.createElement('li');
      if (m.id === Versus.me.id) li.className = 'me';
      const name = document.createElement('span');
      name.textContent = m.name;
      const tags = [];
      if (i === 0) tags.push(t('host'));
      if (m.id === Versus.me.id) tags.push(t('you'));
      if (i >= Versus.maxPlayers()) tags.push(t('spectator'));
      else if (m.matchId) tags.push(t('inGame'));
      const tag = document.createElement('span');
      tag.className = 'tag';
      tag.textContent = tags.join(' · ');
      li.append(name, tag);
      list.appendChild(li);
    });
    const eight = Versus.rules() === 'eight';
    const n = Math.max(2, Math.min(Versus.maxPlayers(), members.length));
    $('lobby-field').textContent = (eight ? t('fieldInfo8') : t('fieldInfo', { n, k: ballsPerPlayer(n) }))
      + (members.length > Versus.maxPlayers() ? ' · ' + t(eight ? 'tooMany8' : 'tooMany') : '');
    const host = Versus.isHost();
    $('choice-room-rules').classList.toggle('hidden', !host);
    $('lobby-rules').textContent = t(eight ? 'rules8' : 'rules');
    document.querySelectorAll('#choice-room-rules button').forEach(b => b.classList.toggle('active', b.dataset.rules === Versus.rules()));
    const busy = Versus.busy;
    const enough = members.length >= 2;
    $('btn-start').classList.toggle('hidden', !host);
    $('btn-start').disabled = !enough || busy;
    $('lobby-info').textContent = busy ? t('roundRunning') : !enough ? t('needTwo') : host ? '' : t('waitHost');
  }

  function sendState() {
    if (!hosting || !game) return;
    lastStateSent = performance.now();
    Versus.sendState(game.getState());
  }

  /** Stand vom Gastgeber übernehmen. Die eigene Lage der Weißen bleibt, solange man sie gerade hinlegt. */
  function applyState(s) {
    const keepCue = myTurn() && game.hand && s.n === game.shotNo ? { x: game.cue.x, y: game.cue.y } : null;
    game.setState(s);
    if (keepCue && myTurn() && game.hand) game.placeCue(keepCue.x, keepCue.y);
    pendingState = null;
    renderPlayers();
  }

  function onState(s) {
    if (!game || hosting) return;
    if (game.phase === 'roll') {
      if (s.n > game.shotNo) {
        // Ergebnis nach diesem Stoß: gilt, sobald die Bälle stehen (bei großem Rückstand sofort)
        pendingState = s;
        pendingSince = performance.now();
        if (s.n > game.shotNo + 1) { game.finish(); applyState(s); }
      }
      return;
    }
    if (s.n >= game.shotNo) applyState(s);
  }

  function matchOver() {
    if (!game || (mode !== 'mp' && mode !== 'bots')) return;
    const match = mode === 'mp' ? Versus.match : null;
    if (match) Versus.endMatch();
    banner('');
    renderPlayers(true);
    const standings = game.players.map(p => ({ ...p, isMe: p.id === myId })).sort((a, b) => a.place - b.place || a.color - b.color);
    const wasMode = mode;
    mode = 'result';
    const mine = standings.find(s => s.isMe);
    const first = standings[0];
    $('result-title').textContent = mine && mine.place === 1 ? t('winner')
      : lastLocal && first ? t('winsName', { name: first.name }) : t('results');
    if (mine && mine.place === 1) Sound.play.win(); else Sound.play.over();
    const list = $('result-list');
    list.innerHTML = '';
    for (const s of standings) {
      const li = document.createElement('li');
      li.style.setProperty('--c', BALL_COLORS[s.color]);
      const dot = document.createElement('span');
      dot.className = 'dot';
      li.append(dot, document.createTextNode(t('placeLine', { place: s.place, name: s.name })));
      if (s.isMe) li.className = 'me';
      list.appendChild(li);
    }
    const local = wasMode === 'bots';
    $('btn-rematch').classList.toggle('hidden', !local && !Versus.isHost());
    $('btn-rematch').disabled = false;
    $('btn-back-lobby').textContent = local ? t('menu') : t('backLobby');
    $('btn-rematch').textContent = local ? t('again') : t('rematch');
    $('ov-result').dataset.local = local ? '1' : '';
    showOverlay('ov-result');
    if (match && player && mine && !match.spectator) {
      Online.recordMatch(player.id, match.id, mine.place, game.players.length).then(ok => { if (ok) syncStats(); });
    }
  }

  Versus.on('change', renderLobby);
  Versus.on('status', s => {
    if (s === 'reconnecting') toast(t('reconnecting'), true);
    if (s === 'error') toast(t('connError'), true);
  });

  Versus.on('start', match => {
    myId = Versus.me.id;
    hosting = match.host === myId;
    lastLocal = false;
    game = new Game({ mode: 'match', rules: match.rules, players: match.players, seed: match.seed, onEvent });
    mode = 'mp';
    lastTurnKey = '';
    pendingState = null;
    remoteAim = null;
    showOverlay(null);
    banner(match.spectator ? t('spectating') : '');
    renderLobby();
    renderPlayers(true);
    layout();
    if (hosting) sendState();
  });

  Versus.on('state', s => onState(s));

  Versus.on('shot', ({ id, n, shot }) => {
    if (!game || mode !== 'mp' || game.phase !== 'aim') return;
    if (n !== game.shotNo || !game.current || game.current.id !== id) return;
    game.shoot(shot);
  });

  Versus.on('aim', a => {
    if (!game || mode !== 'mp' || game.phase !== 'aim' || !game.current || game.current.id !== a.id || a.id === myId) return;
    remoteAim = { dx: a.dx, dy: a.dy, p: Math.max(0, Math.min(1, a.p)) };
    if (game.hand && a.cx !== null && a.cy !== null) game.placeCue(a.cx, a.cy);
  });

  Versus.on('gone', id => {
    if (!hosting || !game || mode !== 'mp') return;
    const p = game.players.find(x => x.id === id);
    if (p && !p.left) toast(t('outToast', { name: p.name }), true);
    game.removePlayer(id);
    renderPlayers();
    if (game.phase !== 'roll') sendState();
  });

  Versus.on('abort', () => {
    if (mode === 'mp') {
      toast(t('hostLeft'), true);
      toLobby();
    }
  });

  // ---------- Spielschleife ----------
  Clock.set(dt => {
    if (!game || game.phase === 'over' || !['serie', 'bots', 'mp'].includes(mode)) return;
    game.update(dt);
    if (pendingState && game.phase !== 'roll') applyState(pendingState);
    else if (pendingState && performance.now() - pendingSince > 8000) { game.finish(); applyState(pendingState); }
    if (game.phase === 'over') return;
    if (charging && myTurn()) setPower(aim.p + dt / 1400);
    if (mode === 'bots') botStep(dt);
    if (mode === 'mp' && hosting) {
      if (game.phase === 'aim' && game.turnTime > RULES.shotMs) { game.timeout(); sendState(); }
      else if (game.phase !== 'roll' && performance.now() - lastStateSent > STATE_EVERY_MS) sendState();
    }
    if (mode === 'mp' && aimDirty && myTurn() && performance.now() - lastAimSent > AIM_EVERY_MS) {
      aimDirty = false;
      lastAimSent = performance.now();
      const a = { dx: aim.dx, dy: aim.dy, p: aim.p };
      if (game.hand) { a.cx = game.cue.x; a.cy = game.cue.y; }
      Versus.sendAim(a);
    }
  });

  let playersAt = 0;
  function frame(now) {
    const dt = Math.min(100, now - lastFrame);
    lastFrame = now;
    checkTurn();
    draw(dt);
    if (game && !game.serie && now - playersAt > 300) { playersAt = now; renderPlayers(); }
    requestAnimationFrame(frame);
  }

  // ---------- Zielen und Stoßen ----------
  /** Zeiger -> Punkt auf dem Tisch (oder null, wenn er in 3D daneben zeigt). */
  function eventWorld(e) {
    const cv = view3d ? canvas3d : canvas;
    const r = cv.getBoundingClientRect();
    return view3d ? Render3D.pick(e.clientX - r.left, e.clientY - r.top) : Render.toWorld(view, e.clientX - r.left, e.clientY - r.top);
  }
  /** 3D mit Kamera hinter der Weißen: Ziehen dreht die Queue statt auf einen Punkt zu zeigen. */
  const orbitAim = () => view3d && cam3d === 'cue';

  function onDown(e) {
    Sound.unlock();
    if (!myTurn()) return;
    const w = eventWorld(e);
    const cue = game.cue;
    const near = !!w && Math.hypot(w.x - cue.x, w.y - cue.y) < TABLE.r * 3.2;
    if (game.hand && near) drag = { kind: 'cue' };
    else if (orbitAim()) drag = { kind: 'orbit', px: e.clientX, py: e.clientY };
    else if (!w) return;
    else if (e.pointerType === 'mouse') {
      if (e.button !== 0) return;
      setAimTo(w);
      drag = { kind: 'pull', x: w.x, y: w.y };
    } else {
      drag = { kind: 'aim' };
      setAimTo(w);
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    e.preventDefault();
  }

  function onMove(e) {
    if (!myTurn()) return;
    if (drag && drag.kind === 'orbit') {
      const dx = e.clientX - drag.px, dy = e.clientY - drag.py;
      drag.px = e.clientX; drag.py = e.clientY;
      rotateAim(dx * (e.shiftKey ? 0.0007 : 0.0035));
      camH = Math.max(0, Math.min(1, camH - dy * 0.004));
      return;
    }
    const w = eventWorld(e);
    if (!w) return;
    if (!drag) {
      if (e.pointerType === 'mouse' && !orbitAim()) setAimTo(w);
      return;
    }
    if (drag.kind === 'cue') {
      const spot = freeCueSpot(game.balls, w.x, w.y, game.hand);
      if (game.placeCue(spot.x, spot.y)) aimDirty = true;
    } else if (drag.kind === 'pull') {
      const back = -((w.x - drag.x) * aim.dx + (w.y - drag.y) * aim.dy);
      setPower(back / PULL_CM);
    } else if (drag.kind === 'aim') setAimTo(w);
  }

  function endDrag() {
    if (!drag) return;
    const kind = drag.kind;
    drag = null;
    if (kind === 'pull') shoot();
  }
  for (const cv of [canvas, canvas3d]) {
    cv.addEventListener('pointerdown', onDown);
    cv.addEventListener('pointermove', onMove);
    cv.addEventListener('pointerup', endDrag);
    cv.addEventListener('pointercancel', () => { if (drag && drag.kind === 'pull') setPower(0); drag = null; });
    cv.addEventListener('contextmenu', e => { e.preventDefault(); if (drag && drag.kind === 'pull') { setPower(0); drag = null; } });
    // Mausrad: fein zielen
    cv.addEventListener('wheel', e => {
      if (!myTurn()) return;
      e.preventDefault();
      rotateAim(Math.sign(e.deltaY) * (e.shiftKey ? 0.006 : 0.0015));
    }, { passive: false });
  }

  // Kraftleiste
  const power = $('power');
  power.addEventListener('pointerdown', e => {
    Sound.unlock();
    if (!myTurn()) return;
    const r = power.getBoundingClientRect();
    drag = { kind: 'bar', x0: e.clientX, moved: false };
    setPower((e.clientX - r.left) / r.width);
    power.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  power.addEventListener('pointermove', e => {
    if (!drag || drag.kind !== 'bar') return;
    const r = power.getBoundingClientRect();
    if (Math.abs(e.clientX - drag.x0) > 6) drag.moved = true;
    setPower((e.clientX - r.left) / r.width);
  });
  power.addEventListener('pointerup', () => {
    if (!drag || drag.kind !== 'bar') return;
    const moved = drag.moved;
    drag = null;
    if (moved) shoot(); else setPower(0);
  });
  power.addEventListener('pointercancel', () => { drag = null; setPower(0); });

  // Feinzielen (gedrückt halten wiederholt, wird schneller)
  function holdButton(btn, dir) {
    let timer = null, n = 0;
    const step = () => {
      if (myTurn()) rotateAim(dir * (n < 8 ? 0.0015 : n < 30 ? 0.004 : 0.012));
      n++;
      timer = setTimeout(step, n === 1 ? 300 : 40);
    };
    const stop = () => { clearTimeout(timer); timer = null; };
    btn.addEventListener('pointerdown', e => { e.preventDefault(); n = 0; stop(); step(); });
    btn.addEventListener('pointerup', stop);
    btn.addEventListener('pointerleave', stop);
    btn.addEventListener('pointercancel', stop);
  }
  holdButton($('btn-left'), -1);
  holdButton($('btn-right'), 1);

  document.addEventListener('keydown', e => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if (document.querySelector('dialog[open]')) return;
    if (!myTurn()) return;
    const k = e.key;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') { rotateAim(e.shiftKey ? -0.02 : -0.002); e.preventDefault(); }
    else if (k === 'ArrowRight' || k === 'd' || k === 'D') { rotateAim(e.shiftKey ? 0.02 : 0.002); e.preventDefault(); }
    else if (k === ' ') {
      e.preventDefault();
      if (!charging && !e.repeat) { charging = true; setPower(0); }
    } else if (k === 'Escape') { charging = false; setPower(0); drag = null; }
  });
  document.addEventListener('keyup', e => {
    if (e.key === ' ' && charging) {
      charging = false;
      shoot();
    }
  });

  // ---------- Bedienelemente ----------
  function setChoice(groupId, value) {
    document.querySelectorAll(`#${groupId} button`).forEach(b => b.classList.toggle('active', Number(b.dataset.v) === value));
  }
  function saveBots() { localStorage.setItem(BOTS_KEY, JSON.stringify({ n: botCount, level: botLevel, rules: botRules })); }
  function setBotRules(r) {
    botRules = r === 'ffa' ? 'ffa' : 'eight';
    document.querySelectorAll('#choice-rules button').forEach(b => b.classList.toggle('active', b.dataset.rules === botRules));
    $('choice-bots').classList.toggle('hidden', botRules === 'eight');
  }
  document.querySelectorAll('#choice-rules button').forEach(b => b.addEventListener('click', () => { setBotRules(b.dataset.rules); saveBots(); }));
  // Gastgeber wählt die Spielart im Raum (gilt auch für die nächste Runde, wird gespeichert)
  const ROOM_RULES_KEY = 'billard.roomRules';
  document.querySelectorAll('#choice-room-rules button').forEach(b => b.addEventListener('click', () => {
    localStorage.setItem(ROOM_RULES_KEY, b.dataset.rules);
    Versus.setRules(b.dataset.rules);
  }));
  document.querySelectorAll('#choice-bots button').forEach(b => b.addEventListener('click', () => {
    botCount = Number(b.dataset.v); setChoice('choice-bots', botCount); saveBots();
  }));
  document.querySelectorAll('#choice-level button').forEach(b => b.addEventListener('click', () => {
    botLevel = Number(b.dataset.v); setChoice('choice-level', botLevel); saveBots();
  }));
  try {
    const s = JSON.parse(localStorage.getItem(BOTS_KEY));
    if (s) { botCount = Math.max(1, Math.min(5, s.n | 0)) || 1; botLevel = Math.max(1, Math.min(3, s.level | 0)) || 2; botRules = s.rules === 'ffa' ? 'ffa' : 'eight'; }
  } catch (_) { /* Standard */ }
  setChoice('choice-bots', botCount);
  setChoice('choice-level', botLevel);
  setBotRules(botRules);

  function setView(v3) {
    view3d = has3d && v3;
    localStorage.setItem(VIEW_KEY, view3d ? '3d' : '2d');
    document.querySelectorAll('#choice-view button').forEach(b => b.classList.toggle('active', (b.dataset.view === '3d') === view3d));
    layout();
  }
  document.querySelectorAll('#choice-view button').forEach(b => b.addEventListener('click', () => setView(b.dataset.view === '3d')));
  $('choice-view').classList.toggle('hidden', !has3d);
  setView(view3d);
  $('btn-cam').addEventListener('click', () => {
    cam3d = cam3d === 'cue' ? 'top' : 'cue';
    localStorage.setItem(CAM_KEY, cam3d);
    toast(t(cam3d === 'cue' ? 'camCue' : 'camTop'));
  });

  $('btn-serie').addEventListener('click', startSerie);
  $('btn-again').addEventListener('click', startSerie);
  $('btn-menu').addEventListener('click', toMenu);
  $('btn-bots').addEventListener('click', () => startBots(false));
  $('btn-local').addEventListener('click', () => startBots(true));
  $('btn-create-room').addEventListener('click', () => enterRoom(null));
  $('form-join').addEventListener('submit', e => {
    e.preventDefault();
    const code = Versus.normalizeCode($('input-room').value);
    if (code.length >= 4) enterRoom(code);
  });
  $('btn-start').addEventListener('click', () => Versus.start());
  $('btn-leave').addEventListener('click', leaveRoom);
  $('btn-rematch').addEventListener('click', () => {
    if ($('ov-result').dataset.local) { startBots(lastLocal); return; }
    // Die anderen melden ihr Spielende spätestens mit dem nächsten Lebenszeichen (max. 2 s)
    $('btn-rematch').disabled = true;
    const tryStart = (n = 0) => {
      if (mode !== 'result') return;
      if (Versus.busy && n < 6) { setTimeout(() => tryStart(n + 1), 500); return; }
      if (!Versus.start()) $('btn-rematch').disabled = false;
    };
    tryStart();
  });
  $('btn-back-lobby').addEventListener('click', () => {
    if ($('ov-result').dataset.local) toMenu(); else toLobby();
  });
  $('btn-exit').addEventListener('click', () => {
    if (!confirm(t('quitConfirm'))) return;
    if (mode === 'mp') leaveRoom(); else toMenu();
  });
  $('btn-mute').addEventListener('click', () => {
    Sound.toggle();
    $('btn-mute').textContent = Sound.muted ? '🔇' : '🔊';
  });
  $('btn-mute').textContent = Sound.muted ? '🔇' : '🔊';
  document.addEventListener('pointerdown', () => Sound.unlock(), { once: true });
  document.addEventListener('keydown', () => Sound.unlock(), { once: true });

  $('btn-copy-link').addEventListener('click', async () => {
    const url = new URL(location.href);
    url.searchParams.set('raum', Versus.room);
    try { await navigator.clipboard.writeText(url.toString()); $('btn-copy-link').textContent = t('copied'); }
    catch (_) { prompt('Link', url.toString()); }
    setTimeout(() => { $('btn-copy-link').textContent = t('copyLink'); }, 1500);
  });

  document.querySelectorAll('.lang-switch button').forEach(b => b.addEventListener('click', () => {
    lang = b.dataset.lang;
    localStorage.setItem(LANG_KEY, lang);
    applyTexts();
    renderStats();
  }));

  window.addEventListener('resize', layout);
  window.addEventListener('beforeunload', () => { if (Versus.room) Versus.leave(); });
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
    const cols = boardTab === 'solo'
      ? ['#', t('name'), t('points'), t('racks'), t('games')]
      : ['#', t('name'), t('wins'), t('played'), t('winPct'), t('avgPlace')];
    head.innerHTML = '<tr>' + cols.map(() => '<th></th>').join('') + '</tr>';
    [...head.querySelectorAll('th')].forEach((th, i) => { th.textContent = cols[i]; });
    body.innerHTML = '';
    status.textContent = t('boardLoading');
    const tab = boardTab;
    try {
      const rows = tab === 'solo' ? await Online.leaderboard() : await Online.vsLeaderboard();
      if (tab !== boardTab) return;
      status.textContent = rows.length ? (player ? '' : t('boardGuest')) : t('boardEmpty');
      rows.forEach((r, i) => {
        const tr = document.createElement('tr');
        if (player && r.name === player.name) tr.className = 'me';
        const vals = tab === 'solo'
          ? [i + 1, r.name, fmt(r.score), fmt(r.racks), fmt(r.games)]
          : [i + 1, r.name, fmt(r.wins), fmt(r.played), r.win_pct, Number(r.avg_place).toLocaleString(locale())];
        for (const v of vals) {
          const td = document.createElement('td');
          td.textContent = v;
          tr.appendChild(td);
        }
        body.appendChild(tr);
      });
    } catch (err) {
      console.warn('Billardfrens: leaderboard failed', err);
      if (tab === boardTab) status.textContent = t('errNetwork');
    }
  }
  $('btn-board').addEventListener('click', () => { dlgBoard.showModal(); loadBoard(); });
  document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => {
    boardTab = b.dataset.tab;
    loadBoard();
  }));

  // Nur lesend, für Tests in der Konsole
  window.Billard = { get game() { return game; }, get mode() { return mode; }, get hosting() { return hosting; } };

  // ---------- Start ----------
  $('input-guest-name').value = localStorage.getItem(GUEST_NAME_KEY) || '';
  $('footer').textContent = `Billardfrens v${APP_VERSION}`;
  applyTexts();
  renderStats();
  showOverlay('ov-menu');
  layout();
  syncStats();
  requestAnimationFrame(frame);

  // Einladungslink ?raum=ABCD
  const invite = new URLSearchParams(location.search).get('raum');
  if (invite) {
    $('input-room').value = Versus.normalizeCode(invite);
    if (player || $('input-guest-name').value.trim().length >= 2) enterRoom(invite);
    else $('input-guest-name').focus();
  }
})();
