// Oberfläche: verbindet Spiel, Zeichnen, Eingabe, Töne und Bestenliste.
(() => {
  const APP_VERSION = 1; // bei jeder Veröffentlichung erhöhen (auch ?v= in index.html)
  const LANG_KEY = 'fren3d.lang';
  const LOCAL_KEY = 'fren3d.local';     // + .<spieler|guest>: { best, games }

  const $ = id => document.getElementById(id);
  const boardCanvas = $('board');
  const holdCanvas = $('hold');
  const nextCanvas = $('next');
  const depthCanvas = $('depth');

  const storedLang = localStorage.getItem(LANG_KEY);
  let lang = storedLang ? (storedLang === 'de' ? 'de' : 'en')
    : ((navigator.language || '').toLowerCase().startsWith('de') ? 'de' : 'en');
  let player = Online.getPlayer();     // { id, name } oder null (Gast)

  // mode: menu | solo | paused | over
  let mode = 'menu';
  let game = null;
  let size = 480;         // Kantenlänge des Hauptfelds in px
  let sideCell = 16;
  let meterW = 60;
  let narrow = false;     // schmaler Bildschirm (Handy hochkant)
  let flash = 0;
  let flashZs = [];
  let justCleared = false;
  let toastTimer = null;

  const t = key => String(I18N[lang][key] ?? key);
  const fmt = n => Number(n || 0).toLocaleString(lang === 'de' ? 'de-DE' : 'en-GB');

  // ---------- Lokale Statistik ----------
  const localKey = () => `${LOCAL_KEY}.${player ? player.id : 'guest'}`;
  function getLocal() {
    try { return { best: 0, games: 0, ...JSON.parse(localStorage.getItem(localKey())) }; }
    catch (_) { return { best: 0, games: 0 }; }
  }
  const saveLocal = s => localStorage.setItem(localKey(), JSON.stringify(s));

  function renderStats() {
    const s = getLocal();
    $('stat-best').textContent = fmt(s.best);
    $('stat-games').textContent = fmt(s.games);
  }

  async function syncStats() {
    if (!player) return;
    const id = player.id;
    try {
      await Online.flush();
      const row = await Online.myBest(id);
      if (!row || !player || player.id !== id) return;
      const s = getLocal();
      saveLocal({ best: Math.max(s.best, Number(row.best)), games: Math.max(s.games, Number(row.games)) });
      renderStats();
    } catch (err) {
      console.warn('Blockfrens3D: stats sync failed', err);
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
  }

  function toast(text) {
    const el = $('toast');
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 1400);
  }

  const OVERLAYS = ['ov-menu', 'ov-pause', 'ov-over'];
  function showOverlay(id) {
    for (const o of OVERLAYS) $(o).classList.toggle('hidden', o !== id);
    // Fokus von Knöpfen nehmen, damit die Leertaste nicht erneut klickt
    if (!id && document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }

  // ---------- Größen ----------
  function layout() {
    narrow = window.innerWidth <= 560;
    const touch = $('touch');
    const touchH = getComputedStyle(touch).display === 'none' ? 0 : touch.offsetHeight + 12;
    const topH = document.querySelector('.topbar').offsetHeight;
    if (narrow) {
      // Infozeile über dem Feld, Tiefenstreifen rechts
      const rowH = document.querySelector('.b-score').offsetHeight;
      const depthW = 34;
      const availH = window.innerHeight - topH - touchH - rowH - 50;
      const availW = window.innerWidth - depthW - 20;
      size = Math.max(160, Math.min(720, availH, availW));
      sideCell = Math.max(5, Math.floor((window.innerWidth - depthW) / 6 / 5.4));
      meterW = depthW - 14;
    } else {
      const availH = window.innerHeight - topH - touchH - 60;
      const sideW = document.querySelector('.side.left').offsetWidth;
      const availW = window.innerWidth - 2 * sideW - 40;
      size = Math.max(160, Math.min(720, availH, availW));
      sideCell = Math.max(8, Math.floor((sideW - 20) / 5));
      meterW = Math.max(30, sideCell * 5);
    }
    draw();
  }

  // ---------- Zeichnen ----------
  const emptyGame = (() => {
    const g = new Game({ seed: 1 });
    g.status = 'idle';
    g.queue = [];
    return g;
  })();

  function draw() {
    const g = game || emptyGame;
    Render.board(boardCanvas, g, size, flash > 0 ? { alpha: flash, zs: flashZs } : null);
    Render.side(holdCanvas, [g.hold], sideCell, g.holdUsed);
    Render.side(nextCanvas, g.queue.slice(0, narrow ? 1 : 3), sideCell);
    const segH = narrow ? Math.floor((size - 20) / DEPTH) : Math.max(6, Math.min(14, Math.floor(size / DEPTH / 3)));
    Render.depthMeter(depthCanvas, g, meterW, segH);
    $('val-score').textContent = fmt(g.score);
    $('val-layers').textContent = fmt(g.layers);
    $('val-level').textContent = g.level;
  }

  // ---------- Solo ----------
  function startSolo() {
    game = new Game({ seed: crypto.getRandomValues(new Uint32Array(1))[0], onEvent });
    mode = 'solo';
    showOverlay(null);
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
    $('final-info').textContent = `${t('layers')}: ${game.layers} · ${t('level')}: ${game.level}`;
    showOverlay('ov-over');
    if (player) {
      const id = player.id;
      Online.submitScore(id, game).then(ok => {
        $('final-info').textContent += ' · ' + t(ok ? 'scoreSaved' : 'scoreQueued');
        if (ok) syncStats();
      });
    }
  }

  function toMenu() {
    mode = 'menu';
    game = null;
    Input.enable(false);
    showOverlay('ov-menu');
  }

  // ---------- Spielereignisse ----------
  function onEvent(e) {
    if (e.type === 'clear') {
      flash = 1;
      justCleared = true;
      flashZs = e.zs;
      Sound.play.clear(Math.min(4, e.layers), Math.max(0, e.combo));
      if (e.perfect) toast('✨ PERFECT ✨');
      else if (e.layers >= 3) toast(`★ ${e.layers} ★`);
      else if (e.combo >= 2) toast(`Combo ×${e.combo}`);
    } else if (e.type === 'lock') {
      if (!justCleared) Sound.play.lock();
      justCleared = false;
    } else if (e.type === 'over') {
      Sound.play.over();
      setTimeout(() => { if (mode === 'solo') soloOver(); }, 0);
    }
  }

  // ---------- Spielschleife ----------
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(100, now - last);
    last = now;
    if (game && mode === 'solo') {
      Input.update(dt);
      game.update(dt);
    }
    if (game) Render.update(dt, game);
    if (flash > 0) flash = Math.max(0, flash - dt / 350);
    draw();
    requestAnimationFrame(frame);
  }

  Input.setHandlers({
    move: (dx, dy) => { const ok = game && game.move(dx, dy); if (ok) Sound.play.move(); return ok; },
    rotate: (axis, dir) => {
      if (game && game.rotate(axis, dir)) { Render.rotated(axis, dir); Sound.play.rotate(); }
    },
    soft: on => { if (game) game.setSoftDrop(on); },
    hard: () => { if (game && game.status === 'playing') { Sound.play.hard(); game.hardDrop(); } },
    hold: () => { if (game && game.status === 'playing' && !game.holdUsed) { Sound.play.hold(); game.holdPiece(); } },
    pause: () => togglePause(),
  });
  Input.bindTouch($('touch'));
  // Etwa eine Feldbreite auf halber Schachttiefe
  Input.bindDrag(boardCanvas, () => Math.max(18, size / Math.max(COLS, ROWS) * 0.6));

  // ---------- Bedienelemente ----------
  $('btn-solo').addEventListener('click', startSolo);
  $('btn-again').addEventListener('click', startSolo);
  $('btn-menu').addEventListener('click', toMenu);
  $('btn-resume').addEventListener('click', togglePause);
  $('btn-quit').addEventListener('click', toMenu);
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

  document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'solo') togglePause(); });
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
    const head = $('board-head');
    const body = $('board-body');
    const status = $('board-status');
    const cols = ['#', t('name'), t('score'), t('layers'), t('level'), t('games')];
    head.innerHTML = '<tr>' + cols.map(() => '<th></th>').join('') + '</tr>';
    [...head.querySelectorAll('th')].forEach((th, i) => { th.textContent = cols[i]; });
    body.innerHTML = '';
    status.textContent = t('boardLoading');
    try {
      const rows = await Online.leaderboard();
      status.textContent = rows.length ? (player ? '' : t('boardGuest')) : t('boardEmpty');
      rows.forEach((r, i) => {
        const tr = document.createElement('tr');
        if (player && r.name === player.name) tr.className = 'me';
        for (const v of [i + 1, r.name, fmt(r.score), fmt(r.layers), r.level, fmt(r.games)]) {
          const td = document.createElement('td');
          td.textContent = v;
          tr.appendChild(td);
        }
        body.appendChild(tr);
      });
    } catch (err) {
      console.warn('Blockfrens3D: leaderboard failed', err);
      status.textContent = t('errNetwork');
    }
  }
  $('btn-board').addEventListener('click', () => { dlgBoard.showModal(); loadBoard(); });

  // Pause, wenn ein Dialog aufgeht
  $('btn-player').addEventListener('click', () => { if (mode === 'solo') togglePause(); });
  $('btn-board').addEventListener('click', () => { if (mode === 'solo') togglePause(); });

  // ---------- Start ----------
  $('footer').textContent = `Blockfrens3D v${APP_VERSION}`;
  applyTexts();
  renderStats();
  showOverlay('ov-menu');
  layout();
  syncStats();
  requestAnimationFrame(frame);
})();
