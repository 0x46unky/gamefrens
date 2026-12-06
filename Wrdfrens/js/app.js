// Oberfläche: verbindet Wortlisten, Spiellogik und Statistik.
(() => {
  const LANG_KEY = 'wordler.lang';
  const GAME_KEY = 'wordler.game.v1';

  const LAYOUTS = {
    en: ['qwertyuiop', 'asdfghjkl', '+zxcvbnm-'],
    de: ['qwertzuiopü', 'asdfghjklöä', '+yxcvbnm-'],
  };
  const RANK = { absent: 1, present: 2, correct: 3 };

  const $ = id => document.getElementById(id);
  const boardEl = $('board');
  const keyboardEl = $('keyboard');
  const messageEl = $('message');
  const newBtn = $('btn-new');

  let lang = localStorage.getItem(LANG_KEY) === 'de' ? 'de' : 'en';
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

  // ---------- Texte ----------
  function applyTexts() {
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
    document.querySelectorAll('[data-i18n-title]').forEach(el => { el.title = t(el.dataset.i18nTitle); });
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
        tile.style.animationDelay = guess ? `${c * 0.08}s` : '';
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
    Stats.recordLoss();
    renderStats();
    localStorage.removeItem(GAME_KEY);
    return true;
  }

  function finishGame() {
    if (game.status === 'won') {
      Stats.recordWin();
      showMessage(t('win')[game.guesses.length - 1], true);
    } else {
      Stats.recordLoss();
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
      render();
      saveGame();
      if (game.status !== 'playing') finishGame();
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
      loadLanguage();
    });
  });

  $('btn-reset').addEventListener('click', () => {
    if (!confirm(t('confirmReset'))) return;
    Stats.reset();
    renderStats();
    showMessage(t('statsReset'));
  });

  // ---------- Start ----------
  buildBoard();
  renderStats();
  loadLanguage(true);
})();
