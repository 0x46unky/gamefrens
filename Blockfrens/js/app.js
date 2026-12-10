// Oberfläche: verbindet Spiel, Zeichnen, Eingabe, Bestenliste und VS-Modus.
(() => {
  const APP_VERSION = 6; // bei jeder Veröffentlichung erhöhen (auch ?v= in index.html)
  const LANG_KEY = 'fren.lang';
  const GUEST_NAME_KEY = 'fren.guestName';
  const LOCAL_KEY = 'fren.local';       // + .<spieler|guest>: { best, games }
  const STATE_MS = 300;                 // Spielstand an Gegner senden
  const COUNTDOWN_MS = 3000;

  const $ = id => document.getElementById(id);
  const boardCanvas = $('board');
  const holdCanvas = $('hold');
  const nextCanvas = $('next');
  const opponentsEl = $('opponents');

  const storedLang = localStorage.getItem(LANG_KEY);
  let lang = storedLang ? (storedLang === 'de' ? 'de' : 'en')
    : ((navigator.language || '').toLowerCase().startsWith('de') ? 'de' : 'en');
  let player = Online.getPlayer();     // { id, name } oder null (Gast)

  // mode: menu | solo | paused | over | lobby | countdown | vs | vsDead | result
  let mode = 'menu';
  let game = null;
  let cell = 28;
  let sideCell = 18;
  let miniCell = 8;
  let flash = 0;
  let flashRows = [];     // sichtbare Zeilen, die gerade abgeräumt wurden
  let lastCount = 0;      // zuletzt gezeigte Countdown-Zahl
  let justCleared = false; // letzter Stein hat Reihen abgeräumt
  let countdown = 0;
  let stateTimer = 0;
  let toastTimer = null;
  let boardTab = 'solo';

  const t = (key, vars = {}) => String(I18N[lang][key] ?? key).replace(/\{(\w+)\}/g, (_, v) => vars[v] ?? '');
  const fmt = n => Number(n || 0).toLocaleString(lang === 'de' ? 'de-DE' : 'en-GB');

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
      console.warn('Blockfrens: stats sync failed', err);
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
  }

  function toast(text, bad = false) {
    const el = $('toast');
    el.textContent = text;
    el.classList.toggle('bad', bad);
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 1400);
  }

  function banner(text, big = false) {
    const el = $('ov-banner');
    el.textContent = text || '';
    el.classList.toggle('big', big);
    el.classList.toggle('hidden', !text);
  }

  const OVERLAYS = ['ov-menu', 'ov-pause', 'ov-over', 'ov-lobby', 'ov-result'];
  function showOverlay(id) {
    for (const o of OVERLAYS) $(o).classList.toggle('hidden', o !== id);
    // Fokus von Knöpfen nehmen, damit die Leertaste nicht erneut klickt
    if (!id && document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }

  // ---------- Größen ----------
  function layout() {
    const narrow = window.innerWidth <= 560;
    // Gegnerfelder: breit neben dem Spielfeld, schmal in der rechten Spalte
    const target = narrow ? document.querySelector('.side.right') : document.querySelector('.play');
    if (opponentsEl.parentElement !== target) target.appendChild(opponentsEl);

    const touch = $('touch');
    const touchH = getComputedStyle(touch).display === 'none' ? 0 : touch.offsetHeight + 12;
    const availH = window.innerHeight - document.querySelector('.topbar').offsetHeight - touchH - 60;
    const sideW = document.querySelector('.side.left').offsetWidth;
    const oppW = !narrow && Versus.room ? Math.min(opponentsEl.offsetWidth || 0, 360) + 12 : 0;
    const availW = window.innerWidth - 2 * sideW - oppW - 40;
    cell = Math.max(12, Math.min(34, Math.floor(availH / ROWS), Math.floor(availW / COLS)));
    sideCell = Math.max(9, Math.floor((sideW - 20) / 5));
    const n = Math.max(1, opponentsEl.children.length);
    miniCell = narrow ? 4 : n <= 1 ? Math.max(6, Math.floor(cell * 0.6)) : n <= 3 ? 8 : n <= 6 ? 6 : 5;
    draw(true);
  }

  // ---------- Zeichnen ----------
  function draw(full = false) {
    const g = game || emptyGame;
    Render.board(boardCanvas, g, cell, flash > 0 ? { alpha: flash, rows: flashRows } : null);
    Render.side(holdCanvas, [g.hold], sideCell, g.holdUsed);
    Render.side(nextCanvas, g.queue.slice(0, 3), sideCell);
    $('val-score').textContent = fmt(g.score);
    $('val-lines').textContent = fmt(g.lines);
    $('val-level').textContent = g.level;
    if (full) renderOpponents();
  }
  const emptyGame = (() => {
    const g = new Game({ seed: 1 });
    g.status = 'idle';
    g.queue = [];
    return g;
  })();

  // ---------- Solo ----------
  function newGame(seed) {
    return new Game({ seed, onEvent });
  }

  function startSolo() {
    game = newGame(crypto.getRandomValues(new Uint32Array(1))[0]);
    mode = 'solo';
    showOverlay(null);
    banner('');
    Input.enable(true);
  }

  function togglePause() {
    if (mode === 'solo') {
      mode = 'paused';
      Input.enable(false);
      showOverlay('ov-pause');
    } else if (mode === 'paused') {
      mode = 'solo';
      showOverlay(null);
      Input.enable(true);
    }
  }

  function soloOver() {
    mode = 'over';
    Input.enable(false);
    const s = getLocal();
    const isBest = game.score > s.best;
    s.games++;
    s.best = Math.max(s.best, game.score);
    saveLocal(s);
    renderStats();
    $('final-score').textContent = fmt(game.score);
    $('final-best').classList.toggle('hidden', !isBest || game.score === 0);
    $('final-info').textContent = `${t('lines')}: ${game.lines} · ${t('level')}: ${game.level}`;
    showOverlay('ov-over');
    if (player) {
      const id = player.id;
      Online.submitScore(id, game).then(ok => {
        $('final-info').textContent += ' · ' + t(ok ? 'scoreSaved' : 'scoreQueued');
        if (ok) syncStats();
      });
    }
  }

  // ---------- Spielereignisse ----------
  function onEvent(e) {
    if (e.type === 'clear') {
      flash = 1;
      justCleared = true;
      flashRows = e.rows.map(y => y - HIDDEN).filter(y => y >= 0);
      Sound.play.clear(e.lines, Math.max(0, e.combo));
      if (e.perfect) toast('✨ PERFECT ✨');
      else if (e.lines === 4) toast('★ 4 ★');
      else if (e.combo >= 2) toast(`Combo ×${e.combo}`);
    } else if (e.type === 'attack' && Versus.match && mode === 'vs') {
      const target = Versus.sendAttack(e.lines);
      if (target) { toast(t('attackTo', { n: e.lines, name: target })); Sound.play.attack(); }
    } else if (e.type === 'lock') {
      if (!justCleared) Sound.play.lock(); // beim Abräumen klingt schon der Abräum-Ton
      justCleared = false;
    } else if (e.type === 'garbage') {
      Sound.play.garbage();
    } else if (e.type === 'over') {
      Sound.play.over();
      // erst nach dem aktuellen Ereignis auswerten
      setTimeout(() => {
        if (mode === 'solo') soloOver();
        else if (mode === 'vs') { Versus.sendState(game); Versus.reportKO(); }
      }, 0);
    }
  }

  // ---------- VS ----------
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
    $('lobby-info').textContent = t('connecting');
    $('btn-start').classList.add('hidden');
    try {
      const room = await Versus.join(code, name);
      const url = new URL(location.href);
      url.searchParams.set('raum', room);
      history.replaceState(null, '', url);
      opponentsEl.classList.remove('hidden');
      renderLobby();
      layout();
    } catch (err) {
      console.warn('Blockfrens: join failed', err);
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

  function toMenu() {
    mode = 'menu';
    game = null;
    Input.enable(false);
    banner('');
    opponentsEl.classList.add('hidden');
    opponentsEl.innerHTML = '';
    showOverlay('ov-menu');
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
      if (m.matchId) tags.push(t('inGame'));
      const tag = document.createElement('span');
      tag.className = 'tag';
      tag.textContent = tags.join(' · ');
      li.append(name, tag);
      list.appendChild(li);
    });
    const host = Versus.isHost();
    const busy = Versus.busy;
    const enough = members.length >= 2;
    $('btn-start').classList.toggle('hidden', !host);
    $('btn-start').disabled = !enough || busy;
    $('lobby-info').textContent = busy ? t('roundRunning') : !enough ? t('needTwo') : host ? '' : t('waitHost');
  }

  function renderOpponents() {
    if (!Versus.room) return;
    const match = Versus.match;
    const others = [...Versus.peers.values()].sort((a, b) => a.joinedAt - b.joinedAt);
    // vorhandene Elemente wiederverwenden
    const seen = new Set();
    for (const p of others) {
      seen.add(p.id);
      let el = opponentsEl.querySelector(`[data-id="${p.id}"]`);
      if (!el) {
        el = document.createElement('div');
        el.className = 'opp';
        el.dataset.id = p.id;
        el.innerHTML = '<span class="opp-name"></span><canvas></canvas><span class="opp-info"></span>';
        opponentsEl.appendChild(el);
      }
      const place = match && match.places.get(p.id);
      const dead = !!place && place > 1;
      el.classList.toggle('dead', dead);
      el.querySelector('.opp-name').textContent = p.name;
      el.querySelector('.opp-info').textContent = dead ? t('place', { n: place }) : `${fmt(p.score)} · ${p.lines}`;
      Render.mini(el.querySelector('canvas'), p.snap, miniCell, dead);
    }
    for (const el of [...opponentsEl.children]) if (!seen.has(el.dataset.id)) el.remove();
  }

  Versus.on('change', () => { renderLobby(); layout(); });
  Versus.on('state', () => renderOpponents());
  Versus.on('status', s => {
    if (s === 'reconnecting') toast(t('reconnecting'), true);
    if (s === 'error') { toast(t('connError'), true); }
  });

  Versus.on('start', match => {
    renderLobby();
    renderOpponents();
    if (match.spectator) return; // läuft ohne uns – Lobby zeigt "Runde läuft"
    game = newGame(match.seed);
    mode = 'countdown';
    countdown = COUNTDOWN_MS;
    lastCount = 0;
    stateTimer = 0;
    showOverlay(null);
    Input.enable(false);
  });

  Versus.on('attack', ({ lines, from }) => {
    if (!game || mode !== 'vs' || !lines) return;
    game.receiveGarbage(lines);
    toast(t('attackFrom', { n: lines, name: from }), true);
  });

  Versus.on('ko', ({ isMe, place }) => {
    renderOpponents();
    if (isMe) {
      mode = 'vsDead';
      Sound.play.over();
      Input.enable(false);
      banner(`${t('ko', { n: place })}\n${t('watching')}`);
    }
  });

  Versus.on('end', standings => {
    const match = Versus.match;
    renderOpponents();
    banner('');
    if (match.spectator) { renderLobby(); return; }
    if (game) Versus.sendState(game);
    Input.enable(false);
    mode = 'result';
    const mine = standings.find(s => s.isMe);
    $('result-title').textContent = mine && mine.place === 1 ? t('winner') : t('results');
    if (mine && mine.place === 1) Sound.play.win();
    updateRematch();
    const list = $('result-list');
    list.innerHTML = '';
    for (const s of standings) {
      const li = document.createElement('li');
      li.textContent = s.name;
      if (s.isMe) li.className = 'me';
      list.appendChild(li);
    }
    showOverlay('ov-result');
    $('btn-rematch').disabled = false;
    if (player && mine && mine.place) {
      Online.recordMatch(player.id, match.id, mine.place, match.players.length).then(ok => { if (ok) syncStats(); });
    }
  });

  // ---------- Spielschleife ----------
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(100, now - last);
    last = now;

    if (mode === 'countdown') {
      countdown -= dt;
      const n = Math.ceil(countdown / 1000);
      if (countdown <= 0) {
        mode = 'vs';
        banner('');
        Sound.play.count(true);
        Input.enable(true);
      } else {
        if (n !== lastCount) { Sound.play.count(); lastCount = n; }
        banner(String(n), true);
      }
    }

    if (game && (mode === 'solo' || mode === 'vs')) {
      Input.update(dt);
      game.update(dt);
    }
    if (game && (mode === 'vs' || mode === 'vsDead' || mode === 'countdown')) {
      stateTimer -= dt;
      if (stateTimer <= 0) { stateTimer = STATE_MS; Versus.sendState(game); }
    }
    if (flash > 0) flash = Math.max(0, flash - dt / 250);
    draw();
    requestAnimationFrame(frame);
  }

  Input.setHandlers({
    move: dx => { const ok = game && game.move(dx); if (ok) Sound.play.move(); return ok; },
    rotate: d => { if (game && game.rotate(d)) Sound.play.rotate(); },
    soft: on => { if (game) game.setSoftDrop(on); },
    hard: () => { if (game && game.status === 'playing') { Sound.play.hard(); game.hardDrop(); } },
    hold: () => { if (game && game.status === 'playing' && !game.holdUsed) { Sound.play.hold(); game.holdPiece(); } },
    pause: () => togglePause(),
  });
  Input.bindTouch($('touch'));

  // ---------- Bedienelemente ----------
  $('btn-solo').addEventListener('click', startSolo);
  $('btn-again').addEventListener('click', startSolo);
  $('btn-menu').addEventListener('click', toMenu);
  $('btn-resume').addEventListener('click', togglePause);
  $('btn-quit').addEventListener('click', toMenu);
  $('btn-create-room').addEventListener('click', () => enterRoom(null));
  $('form-join').addEventListener('submit', e => {
    e.preventDefault();
    const code = Versus.normalizeCode($('input-room').value);
    if (code.length >= 4) enterRoom(code);
  });
  $('btn-start').addEventListener('click', () => Versus.start());
  $('btn-leave').addEventListener('click', leaveRoom);
  // Revanche: Gastgeber startet direkt aus dem Ergebnis eine neue Runde
  function updateRematch() {
    const btn = $('btn-rematch');
    btn.classList.toggle('hidden', !Versus.isHost());
  }
  $('btn-rematch').addEventListener('click', () => {
    // Die anderen melden ihr Rundenende erst mit dem nächsten Lebenszeichen (max. 2 s)
    $('btn-rematch').disabled = true;
    const tryStart = (n = 0) => {
      if (mode !== 'result') return;
      if (Versus.busy && n < 6) { setTimeout(() => tryStart(n + 1), 500); return; }
      if (!Versus.start()) { $('btn-rematch').disabled = false; }
    };
    tryStart();
  });
  $('btn-mute').addEventListener('click', () => {
    Sound.toggle();
    $('btn-mute').textContent = Sound.muted ? '🔇' : '🔊';
  });
  $('btn-mute').textContent = Sound.muted ? '🔇' : '🔊';
  document.addEventListener('pointerdown', () => Sound.unlock(), { once: true });
  document.addEventListener('keydown', () => Sound.unlock(), { once: true });

  $('btn-back-lobby').addEventListener('click', () => {
    mode = 'lobby';
    game = null;
    showOverlay('ov-lobby');
    renderLobby();
  });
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

  document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'solo') togglePause(); });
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
      ? ['#', t('name'), t('score'), t('lines'), t('level'), t('games')]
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
          ? [i + 1, r.name, fmt(r.score), fmt(r.lines), r.level, fmt(r.games)]
          : [i + 1, r.name, fmt(r.wins), fmt(r.played), r.win_pct, Number(r.avg_place).toLocaleString(lang === 'de' ? 'de-DE' : 'en-GB')];
        for (const v of vals) {
          const td = document.createElement('td');
          td.textContent = v;
          tr.appendChild(td);
        }
        body.appendChild(tr);
      });
    } catch (err) {
      console.warn('Blockfrens: leaderboard failed', err);
      if (tab === boardTab) status.textContent = t('errNetwork');
    }
  }
  $('btn-board').addEventListener('click', () => { dlgBoard.showModal(); loadBoard(); });
  document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => {
    boardTab = b.dataset.tab;
    loadBoard();
  }));

  // Pause, wenn ein Dialog aufgeht
  $('btn-player').addEventListener('click', () => { if (mode === 'solo') togglePause(); });
  $('btn-board').addEventListener('click', () => { if (mode === 'solo') togglePause(); });

  // ---------- Start ----------
  $('input-guest-name').value = localStorage.getItem(GUEST_NAME_KEY) || '';
  $('footer').textContent = `Blockfrens v${APP_VERSION}`;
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
