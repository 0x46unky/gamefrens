// Oberfläche: verbindet Wortlisten, Spiellogik und Statistik.
(() => {
  const LANG_KEY = 'wordler.lang';
  const GAME_KEY = 'wordler.game.v1';

  const LAYOUTS = {
    en: ['qwertyuiop', 'asdfghjkl', '+zxcvbnm-'],
    de: ['qwertzuiopü', 'asdfghjklöä', '+yxcvbnm-'],
  };
  const RANK = { absent: 1, present: 2, correct: 3 };
  // Dauer des Umdrehens: 0,7 s je Feld, jeweils 0,16 s versetzt (siehe style.css)
  const FLIP_STEP = 0.16;
  const REVEAL_MS = Math.round(((WORD_LENGTH - 1) * FLIP_STEP + 0.7) * 1000);

  const $ = id => document.getElementById(id);
  const boardEl = $('board');
  const keyboardEl = $('keyboard');
  const messageEl = $('message');
  const newBtn = $('btn-new');

  const GUEST_KEY = 'wordler.guestChosen';

  let lang = localStorage.getItem(LANG_KEY) === 'de' ? 'de' : 'en';
  let player = Online.getPlayer(); // { id, name } oder null (Gast)
  Stats.setScope(player && player.id, lang);
  let words = null;   // { solutions, valid, source }
  let game = null;
  let busy = false;   // während des Ladens keine Eingaben
  let messageTimer = null;

  const t = key => I18N[lang][key];

  // ---------- Statistik ----------
  function renderStats() {
    const s = Stats.get();
    $('stat-played').textContent = s.played;
    $('stat-winpct').textContent = Stats.winPct(s);
    $('stat-maxstreak').textContent = s.maxStreak;
  }

  /** Überträgt offene Ergebnisse und übernimmt die Statistik vom Server. */
  async function syncStats() {
    if (!player) return;
    const id = player.id;
    const forLang = lang;
    try {
      if (!(await Online.flush())) return;
      const row = await Online.myStats(id, forLang);
      if (row && player && player.id === id && lang === forLang) {
        Stats.setFromServer(row);
        renderStats();
      }
    } catch (err) {
      console.warn('Wordler: sync failed', err);
    }
  }

  function recordResult(won, guesses, showNow = true) {
    if (won) Stats.recordWin(); else Stats.recordLoss();
    if (showNow) renderStats();
    if (player) {
      Online.recordGame(player.id, lang, won, Math.min(Math.max(guesses, 1), MAX_GUESSES))
        .then(ok => { if (ok) syncStats(); })
        .catch(err => console.warn('Wordler: record failed', err));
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

  function showMessage(text, sticky = false) {
    clearTimeout(messageTimer);
    messageEl.textContent = text;
    if (!sticky) messageTimer = setTimeout(() => { messageEl.textContent = ''; }, 1800);
  }

  // ---------- Spielfeld ----------
  function buildBoard() {
    boardEl.innerHTML = '';
    for (let r = 0; r < MAX_GUESSES; r++) {
      const row = document.createElement('div');
      row.className = 'row';
      for (let c = 0; c < WORD_LENGTH; c++) {
        const tile = document.createElement('div');
        tile.className = 'tile';
        row.appendChild(tile);
      }
      boardEl.appendChild(row);
    }
  }

  function renderBoard() {
    const rows = boardEl.children;
    for (let r = 0; r < MAX_GUESSES; r++) {
      const tiles = rows[r].children;
      const guess = game.guesses[r];
      const text = guess ? guess.word : (r === game.guesses.length ? game.current : '');
      for (let c = 0; c < WORD_LENGTH; c++) {
        const tile = tiles[c];
        const ch = text[c] || '';
        tile.textContent = ch;
        tile.className = 'tile' + (ch ? ' filled' : '') + (guess ? ' ' + guess.result[c] : '');
        tile.style.animationDelay = guess ? `${c * FLIP_STEP}s` : '';
      }
    }
  }

  // ---------- Tastatur ----------
  function buildKeyboard() {
    keyboardEl.innerHTML = '';
    for (const rowKeys of LAYOUTS[lang]) {
      const row = document.createElement('div');
      row.className = 'kb-row';
      for (const k of rowKeys) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'key';
        if (k === '+') { btn.textContent = t('enter'); btn.dataset.key = 'Enter'; btn.classList.add('wide'); }
        else if (k === '-') { btn.textContent = '⌫'; btn.dataset.key = 'Backspace'; btn.classList.add('wide'); }
        else { btn.textContent = k; btn.dataset.key = k; }
        row.appendChild(btn);
      }
      keyboardEl.appendChild(row);
    }
  }

  function renderKeyboard() {
    const best = {};
    for (const { word, result } of game.guesses) {
      [...word].forEach((ch, i) => {
        if (!best[ch] || RANK[result[i]] > RANK[best[ch]]) best[ch] = result[i];
      });
    }
    keyboardEl.querySelectorAll('.key').forEach(btn => {
      btn.classList.remove('correct', 'present', 'absent');
      const state = best[btn.dataset.key];
      if (state) btn.classList.add(state);
    });
  }

  const render = () => { renderBoard(); renderKeyboard(); };

  // ---------- Spielstand speichern (Neuladen setzt das Spiel fort) ----------
  function saveGame() {
    if (!game) return;
    if (game.status !== 'playing') { localStorage.removeItem(GAME_KEY); return; }
    localStorage.setItem(GAME_KEY, JSON.stringify({
      lang, solution: game.solution, guesses: game.guesses.map(g => g.word),
    }));
  }

  function restoreGame() {
    try {
      const saved = JSON.parse(localStorage.getItem(GAME_KEY));
      if (!saved || saved.lang !== lang || !saved.solution) return null;
      const g = new Game(saved.solution);
      for (const w of saved.guesses) { g.current = w; g.submit(null); }
      return g.status === 'playing' ? g : null;
    } catch (_) {
      return null;
    }
  }

  // ---------- Spielablauf ----------
  function startGame(resume = false) {
    game = (resume && restoreGame()) || new Game(Words.random(words.solutions));
    newBtn.classList.add('hidden');
    messageEl.textContent = '';
    saveGame();
    render();
  }

  /** Bricht ein begonnenes Spiel ab (zählt als verloren). false, wenn der Nutzer abbricht. */
  function abandonIfRunning() {
    if (!game || game.status !== 'playing' || !game.started) return true;
    if (!confirm(t('confirmAbandon'))) return false;
    recordResult(false, game.guesses.length);
    game.status = 'lost';
    localStorage.removeItem(GAME_KEY);
    return true;
  }

  /** Zeigt das Spielende an (das Ergebnis ist da schon gespeichert). */
  function showGameEnd() {
    if (game.status === 'won') {
      showMessage(t('win')[game.guesses.length - 1], true);
    } else {
      showMessage(t('lose') + game.solution.toUpperCase(), true);
    }
    renderStats();
    newBtn.classList.remove('hidden');
    newBtn.focus();
  }

  function shakeCurrentRow() {
    const row = boardEl.children[game.guesses.length];
    row.classList.remove('shake');
    void row.offsetWidth; // Animation neu starten
    row.classList.add('shake');
  }

  function handleKey(key) {
    if (busy || !game || game.status !== 'playing') return;
    if (key === 'Enter') {
      const res = game.submit(words.valid);
      if (!res.ok) {
        if (res.error) { showMessage(t(res.error)); shakeCurrentRow(); }
        return;
      }
      renderBoard();
      saveGame();
      const ended = game.status !== 'playing';
      // Ergebnis sofort speichern, damit es auch bei schnellem Sprachwechsel zählt
      if (ended) recordResult(game.status === 'won', game.guesses.length, false);
      // Tastaturfarben und Spielende erst zeigen, wenn alle Felder umgedreht sind
      const current = game;
      setTimeout(() => {
        if (game !== current) return;
        renderKeyboard();
        if (ended) showGameEnd();
      }, REVEAL_MS);
    } else if (key === 'Backspace') {
      game.removeLetter();
      renderBoard();
    } else if (LAYOUTS[lang].join('').includes(key) && key.length === 1 && /\p{L}/u.test(key)) {
      game.addLetter(key);
      renderBoard();
    }
  }

  async function loadLanguage(resume = false) {
    busy = true;
    applyTexts();
    buildKeyboard();
    showMessage(t('loading'), true);
    words = await Words.load(lang);
    const info = { online: 'sourceOnline', cache: 'sourceCache', fallback: 'sourceFallback' }[words.source];
    $('source-info').textContent = `${t(info)} · ${words.solutions.length}`;
    busy = false;
    startGame(resume);
  }

  // ---------- Ereignisse ----------
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (document.querySelector('dialog[open]') || e.target.matches('input, textarea')) return;
    if (e.key === 'Enter' && document.activeElement === newBtn) return; // Knopf selbst auslösen lassen
    if (e.key === 'Enter' || e.key === 'Backspace') { e.preventDefault(); handleKey(e.key); }
    else if (e.key.length === 1) handleKey(e.key.toLowerCase());
  });

  keyboardEl.addEventListener('click', e => {
    const btn = e.target.closest('.key');
    if (btn) { handleKey(btn.dataset.key); btn.blur(); }
  });

  newBtn.addEventListener('click', () => { if (!busy) startGame(); });

  document.querySelectorAll('.lang-switch button').forEach(btn => {
    btn.addEventListener('click', () => {
      if (busy || btn.dataset.lang === lang || !abandonIfRunning()) return;
      lang = btn.dataset.lang;
      localStorage.setItem(LANG_KEY, lang);
      Stats.setScope(player && player.id, lang);
      renderStats();
      syncStats();
      loadLanguage();
    });
  });

  $('btn-reset').addEventListener('click', async () => {
    if (!confirm(t(player ? 'confirmResetOnline' : 'confirmReset'))) return;
    if (player) {
      try {
        Online.dropPending(player.id, lang);
        await Online.resetPlayer(player.id, lang);
      } catch (err) {
        console.warn('Wordler: reset failed', err);
        showMessage(t('errNetwork'));
        return;
      }
    }
    Stats.reset();
    renderStats();
    showMessage(t('statsReset'));
  });

  // ---------- Spieler ----------
  const dlgPlayer = $('dlg-player');
  const playerError = $('player-error');

  function openPlayerDialog() {
    playerError.textContent = '';
    $('input-name').value = '';
    $('input-code').value = '';
    $('player-current').classList.toggle('hidden', !player);
    if (player) {
      $('player-current-name').textContent = player.name;
      $('player-code').value = player.id;
    }
    dlgPlayer.showModal();
    if (!player) $('input-name').focus();
  }

  /** Wechselt den Spieler (null = Gast). false, wenn der Nutzer abbricht. */
  function switchPlayer(newPlayer) {
    if (!abandonIfRunning()) return false;
    player = newPlayer;
    if (!player) Online.clearPlayer();
    Stats.setScope(player && player.id, lang);
    applyTexts();
    renderStats();
    if (words && (!game || game.status !== 'playing')) startGame();
    syncStats();
    return true;
  }

  function setBusy(form, on) {
    form.querySelectorAll('button, input').forEach(el => { el.disabled = on; });
  }

  $('btn-player').addEventListener('click', openPlayerDialog);

  $('form-register').addEventListener('submit', async e => {
    e.preventDefault();
    const name = $('input-name').value.trim().replace(/\s+/g, ' ');
    if (name.length < 2 || name.length > 20) { playerError.textContent = t('errName'); return; }
    const form = e.currentTarget;
    if (!abandonIfRunning()) return;
    setBusy(form, true);
    try {
      const created = await Online.register(name);
      switchPlayer(created);
      dlgPlayer.close();
      showMessage(t('welcome') + created.name + '!');
    } catch (err) {
      playerError.textContent = err.message === 'name_taken' ? t('errTaken') : t('errNetwork');
    } finally {
      setBusy(form, false);
    }
  });

  $('form-login').addEventListener('submit', async e => {
    e.preventDefault();
    const code = $('input-code').value.trim().toLowerCase();
    if (!/^[0-9a-f-]{36}$/.test(code)) { playerError.textContent = t('errCode'); return; }
    const form = e.currentTarget;
    if (!abandonIfRunning()) return;
    setBusy(form, true);
    try {
      const { player: p } = await Online.login(code);
      switchPlayer(p);
      dlgPlayer.close();
      showMessage(t('welcome') + p.name + '!');
    } catch (err) {
      playerError.textContent = /unknown_code|invalid input/i.test(err.message) ? t('errCode') : t('errNetwork');
    } finally {
      setBusy(form, false);
    }
  });

  $('btn-logout').addEventListener('click', () => {
    if (switchPlayer(null)) dlgPlayer.close();
  });

  $('btn-copy-code').addEventListener('click', async e => {
    const input = $('player-code');
    try {
      await navigator.clipboard.writeText(input.value);
    } catch (_) {
      input.select();
      document.execCommand('copy');
    }
    const btn = e.currentTarget;
    btn.textContent = t('copied');
    setTimeout(() => { btn.textContent = t('copy'); }, 1500);
  });

  // Dialog geschlossen ohne Spieler => Gast-Modus merken, nicht erneut fragen
  dlgPlayer.addEventListener('close', () => {
    if (!player) localStorage.setItem(GUEST_KEY, '1');
  });

  // ---------- Bestenliste ----------
  const dlgBoard = $('dlg-board');

  async function openBoard() {
    const body = $('board-body');
    const status = $('board-status');
    body.innerHTML = '';
    status.textContent = t('boardLoading');
    dlgBoard.showModal();
    try {
      await Online.flush();
      const rows = await Online.leaderboard(lang, 20);
      body.innerHTML = '';
      rows.forEach((r, i) => {
        const tr = document.createElement('tr');
        if (player && r.name.toLowerCase() === player.name.toLowerCase()) tr.className = 'me';
        for (const v of [i + 1, r.name, r.played, r.wins, r.win_pct, r.max_streak]) {
          const td = document.createElement('td');
          td.textContent = v;
          tr.appendChild(td);
        }
        body.appendChild(tr);
      });
      status.textContent = !rows.length ? t('boardEmpty') : (player ? '' : t('boardGuest'));
    } catch (err) {
      console.warn('Wordler: leaderboard failed', err);
      status.textContent = t('errNetwork');
    }
  }

  $('btn-board').addEventListener('click', openBoard);

  // ---------- Start ----------
  buildBoard();
  renderStats();
  loadLanguage(true).then(() => {
    syncStats();
    if (!player && !localStorage.getItem(GUEST_KEY)) openPlayerDialog();
  });
})();
