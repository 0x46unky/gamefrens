// Oberfläche: Menü, Lobby und Ablauf einer Partie. Kennt keine Spielregeln (die stehen in js/games/).
(() => {
  const APP_VERSION = 9; // bei jeder Veröffentlichung erhöhen (auch ?v= in index.html)
  const COLORS = ['#7bd389', '#e8577e', '#f4b942', '#4d8ef0', '#a77bf3', '#f08a4b'];
  const SIDE = matchMedia('(orientation: landscape) and (max-height: 520px)'); // Handy quer: Brett links, Rest rechts
  const BOT_MS = 650;    // so lange "überlegt" der Computer mindestens

  const $ = id => document.getElementById(id);
  const store = {
    get(k, d) { try { return JSON.parse(localStorage.getItem('board.' + k)) ?? d; } catch (_) { return d; } },
    set(k, v) { localStorage.setItem('board.' + k, JSON.stringify(v)); },
  };

  let lang = store.get('lang', null) || localStorage.getItem('frens.lang') || (navigator.language || '');
  lang = lang.toLowerCase().startsWith('de') ? 'de' : 'en';
  let player = Online.getPlayer();
  let gameId = Object.hasOwn(Games, store.get('game', '')) ? store.get('game', '') : 'four';
  let rivals = Math.max(1, Math.min(3, store.get('rivals', 3) | 0));   // Computergegner bei Spielen für mehr als zwei
  let people = Math.max(2, Math.min(4, store.get('people', 4) | 0));   // Menschen an einem Gerät
  let level = Math.max(1, Math.min(3, store.get('level', 2) | 0));

  let mode = 'menu';     // menu | lobby | play
  // Laufende Partie: { kind: 'bot' | 'local' | 'online', game, players: [{ id, name, bot, anchor }], table, log, state, counted, landAt }
  let game = null;
  let wins = {};         // Siege dieser Sitzung je Spieler-ID
  let starter = 0;       // gegen Computer / an einem Gerät: Anfang wechselt
  let asked = false;     // eigene Bitte um Rücknahme läuft
  let askSeat = -1;      // Gegner bittet um Rücknahme
  let noticeTimer = null;

  const t = (key, vars = {}) => String(I18N[lang][key] ?? key).replace(/\{(\w+)\}/g, (_, v) => vars[v] ?? '');

  // ---------- Computer (im Worker) ----------
  const Bot = (() => {
    let worker = null, id = 0, done = null;
    const local = (g, log, lv, table) => { const n = id; setTimeout(() => { if (n === id && done) done(Games[g].think(Core.replay(g, log, table), lv)); }, 30); };
    try {
      worker = new Worker('js/ai-worker.js?v=' + APP_VERSION);
      worker.onmessage = e => { if (e.data.id === id && done) done(e.data.move); };
      worker.onerror = () => { worker = null; if (done && game) local(game.game, game.log, level, game.table); };
    } catch (_) { worker = null; }
    return {
      think(g, log, lv, table, fn) { id++; done = m => { done = null; fn(m); }; if (worker) worker.postMessage({ id, game: g, log, level: lv, table }); else local(g, log, lv, table); },
      cancel() { id++; done = null; },
    };
  })();

  // ---------- Partie ----------
  const mySeat = () => (!game ? -1 : game.kind === 'online' ? Versus.mySeat() : game.kind === 'bot' ? game.players.findIndex(p => !p.bot) : game.state.turn);
  /** Stärke des Computers auf diesem Platz oder 0. Bei Spielen für mehrere kann er auch für jemanden einspringen. */
  const botAt = i => (!game ? 0 : game.players[i].bot || (game.state.bots && game.state.bots[i]) || 0);
  const online = () => !!game && game.kind === 'online';
  function canMove() {
    return !!game && mode === 'play' && !game.state.result && game.state.turn === mySeat() && !botAt(mySeat()) && performance.now() >= game.landAt && (!online() || Versus.active());
  }

  function openGame(g) {
    Bot.cancel();
    clearNotice();
    const table = Core.setup(g.players, g.seed);
    game = { ...g, table, state: Core.replay(g.game, g.log, table), counted: false, landAt: 0, planned: null };
    asked = false;
    askSeat = -1;
    mode = 'play';
    showView();
    Board.open(game.game, game.state, { colors: COLORS, flip: game.kind !== 'local' && mySeat() === 1, seat: game.kind === 'local' ? 0 : mySeat(), canMove, onMove: m => { Sound.unlock(); setLog([...game.log, m === 'roll' ? roll() : m], true); } });
    render();
    layout();   // erst danach messen: Namen, Status und Knöpfe brauchen Platz
    botTurn();
  }

  /** Eintrag für den eigenen Wurf: online das nächste Glied der Würfelkette, sonst frischer Zufall. */
  const roll = () => 'r' + (online() ? Versus.reveal(game.state) : Core.randomHex());

  function startLocal(kind) {
    Sound.unlock();
    const me = { id: 'me', name: player ? player.name : t(kind === 'bot' ? 'you' : 'player1') };
    const other = kind === 'bot' ? { id: 'bot', name: t('computer'), bot: level } : { id: 'p2', name: t('player2') };
    const players = [me, other];
    if (Games[gameId].seats > 2) {
      const n = kind === 'bot' ? rivals + 1 : people;
      if (kind === 'bot' && n > 2) other.name = t('computer') + ' 1';
      for (let i = 2; i < n; i++) players.push(kind === 'bot' ? { id: 'bot' + i, name: t('computer') + ' ' + i, bot: level } : { id: 'p' + (i + 1), name: t('playerN', { n: i + 1 }) });
    }
    for (let i = 0; i < starter % players.length; i++) players.push(players.shift());
    openGame({ kind, game: gameId, players, log: [], level, seed: Core.randomHex() });
  }
  function playAgain() { starter++; startLocal(game.kind); }

  /** Neue Zugliste übernehmen; own = eigener (oder Computer-)Zug, der online noch gesendet werden muss. */
  function setLog(log, own = false) {
    const old = game.log;
    const state = Core.replay(game.game, log, game.table), view = Views[game.game];
    if (!state) return;
    const step = log.length === old.length + 1 && old.every((m, i) => m === log[i]) ? log[log.length - 1] : null;
    if (step === null && log.length === old.length && old.every((m, i) => m === log[i])) return;
    const mover = game.state.turn;
    game.log = log;
    game.state = state;
    asked = false;
    askSeat = -1;
    if (own && online()) Versus.update(log);
    const ms = Board.show(state, step);
    if (step !== null) {
      if (view.sound) view.sound(step, state, Sound.play);
      else Sound.play.stone(view.instant ? 0 : ms / 1000);
      const said = view.say(step, t, state);
      if (said) $('sr').textContent = t('played', { name: game.players[mover].name, move: said });
      if (/^[bh]/.test(step)) notice(t(step[0] === 'b' ? 'botIn' : 'botOut', { name: game.players[+step[1]].name }), step[0] === 'b');
    } else if (online() && log.length < old.length) notice(t('undone'));
    const g = game;
    game.landAt = view.defer ? performance.now() + ms : 0;
    if (state.result) setTimeout(() => { if (game === g && g.state === state) finish(); }, ms + 150);
    else if (step !== null && online() && !view.defer && canMove()) Sound.play.turn();
    // Würfelspiele: erst wenn der Würfel liegt, verraten, wie es weitergeht
    if (view.defer && ms) setTimeout(() => { if (game === g && g.state === state) { render(); Board.redraw(); } }, ms + 10); else render();
    botTurn();
  }

  function botTurn() {
    const g = game, { log, state } = g, view = Views[g.game], t0 = performance.now(), key = log + '|' + botAt(state.turn) + '|' + drives();
    if (g.planned === key) return;             // läuft schon
    g.planned = key;
    Bot.cancel();
    if (state.result || (online() && !Versus.active())) return;
    const play = (m, wait) => setTimeout(() => { if (game === g && g.log === log && g.planned === key && mode === 'play') setLog([...log, m === 'roll' ? roll() : m], true); }, Math.max(0, wait));
    const pause = () => Math.max(t0 + (view.pace || BOT_MS), g.landAt + 150) - performance.now();
    const bot = botAt(state.turn);
    if (bot) { if (drives()) Bot.think(g.game, log, bot, g.table, m => play(m, pause())); return; }
    // Von selbst: Würfel mischen und der einzig mögliche Zug
    const auto = view.auto && state.turn === mySeat() ? view.auto(state) : null;
    if (auto !== null) play(auto, state.phase === 'mix' ? 0 : pause());
  }
  /** Spielt dieser Browser die Computer? Online der erste anwesende Mensch am Tisch. */
  function drives() {
    if (!online()) return true;
    const i = game.players.findIndex((p, k) => !botAt(k) && Versus.isHere(p.id));
    return i >= 0 && i === Versus.mySeat();
  }
  /** Online mit mehr als zwei Plätzen: Wer weg ist, wird vom Computer vertreten, bis er wieder da ist. */
  function watchSeats() {
    const { state } = game, me = Versus.mySeat();
    if (!state.bots || !Versus.active() || me < 0) return;
    if (state.bots[me] && !game.players[me].bot) return setLog([...game.log, 'h' + me], true);
    const gone = game.players.findIndex((p, k) => !botAt(k) && !Versus.isHere(p.id));
    if (gone >= 0 && drives()) return setLog([...game.log, 'b' + gone], true);
    botTurn();                                 // vielleicht sind jetzt wir für die Computer zuständig
  }

  /** Online-Ergebnis für die globale Bestenliste: 1 = gewonnen (auch geteilt), 2 = nicht. Unentschieden wird nicht gemeldet. */
  function reportMatch(me) {
    const { result, bots } = game.state, m = Versus.match;
    if (!online() || !m || me < 0 || (bots && bots[me])) return;    // vom Computer vertreten: nicht der eigene Sieg
    if (result.winner < 0 && !result.top) return;
    const won = result.winner === me || (!!result.top && result.top.includes(me));
    Matches.record('board', Online.getPlayer(), m.id, won ? 1 : 2, game.players.length);
  }

  /** Partie ist aus und der letzte Stein liegt: zählen, Ton. */
  function finish() {
    if (game.counted) return;
    game.counted = true;
    const { winner, top } = game.state.result;   // top: Plätze, die sich die Spitze teilen
    const me = mySeat(), out = winner < 0 && game.kind !== 'local' && me >= 0 && !!top && !top.includes(me);
    if (winner >= 0) wins[game.players[winner].id] = (wins[game.players[winner].id] || 0) + 1;
    if (out) Sound.play.lose();
    else if (winner < 0) Sound.play.draw();
    else if (game.kind === 'local' || me < 0 || winner === me) Sound.play.win();
    else Sound.play.lose();
    if (game.kind === 'bot') {
      const all = store.get('stats', {}), key = game.game + game.level, s = all[key] || { w: 0, l: 0, d: 0 };
      s[out ? 'l' : winner < 0 ? 'd' : winner === me ? 'w' : 'l']++;
      all[key] = s;
      store.set('stats', all);
    }
    reportMatch(me);
    render();
  }

  function undo() {
    if (!game || game.state.result) return;
    if (online()) {
      if (Versus.ask()) { asked = true; render(); }
      return;
    }
    const log = game.kind === 'local' ? game.log.slice(0, -1) : Core.undoFor(game.game, game.log, mySeat(), game.table);
    if (log && game.log.length) setLog(log);
  }
  /** Online nur zu zweit: In größerer Runde träfe es auch die, die nicht gefragt wurden. */
  const mayUndo = () => !Games[game.game].noUndo && (!online() || (game.players.length === 2 && !game.players.some((p, i) => botAt(i))));
  const canUndo = seat => !!game && !game.state.result && seat >= 0 && mayUndo() && !!Core.undoFor(game.game, game.log, seat, game.table);

  // ---------- Anzeige ----------
  function showView() {
    for (const v of ['menu', 'lobby', 'play']) $(v).classList.toggle('hidden', v !== mode);
    if (mode !== 'play') { Board.close(); game = null; Bot.cancel(); }
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }

  function layout() {
    if (!game) return;
    // Erst verkleinern: ein zu breites Brett (z. B. nach dem Drehen) würde am Handy die Fenstermaße verfälschen
    $('board').style.width = $('board').style.height = '1px';
    const { clientWidth: w, clientHeight: h } = document.documentElement;
    const top = document.querySelector('.topbar').offsetHeight;
    if (SIDE.matches) { Board.resize(w - 24 - $('panel').offsetWidth - 16, h - top - 16); return; }
    const used = top + $('play').offsetHeight - $('well').offsetHeight + (h > 600 ? $('footer').offsetHeight + 10 : 0);
    Board.resize(Math.min(760, w - 20), Math.max(180, h - used - 24));
  }

  function notice(text, bad = false) {
    clearTimeout(noticeTimer);
    const el = $('toast');
    el.textContent = text;
    el.classList.toggle('bad', bad);
    el.classList.add('show');
    noticeTimer = setTimeout(clearNotice, 2600);
  }
  function clearNotice() { clearTimeout(noticeTimer); $('toast').classList.remove('show'); }

  function statusText() {
    const s = game.state, me = mySeat(), names = game.players.map(p => p.name);
    if (s.result) {
      if (!game.counted) return '\u00a0';   // letzter Stein fällt noch
      const why = s.result.why ? ' ' + t('why_' + s.result.why) : '';
      if (s.result.top) return t('shared', { names: s.result.top.map(i => names[i]).join(' + ') });
      if (s.result.winner < 0) return t('draw') + why;
      if (game.kind !== 'local' && me === s.result.winner) return t('youWin') + why;
      return t(game.kind === 'local' || me < 0 ? 'wins' : 'youLose', { name: names[s.result.winner] }) + why;
    }
    if (online()) {
      const away = game.players.find((p, i) => !botAt(i) && Versus.isAway(p.id));
      if (away) return t('away', { name: away.name });
    }
    const pass = s.passed >= 0 ? (game.kind !== 'local' && s.passed === me ? t('passMe') : t('pass', { name: names[s.passed] })) + ' ' : '';
    return pass + turnText(s, me, names);
  }
  function turnText(s, me, names) {
    if (s.phase === 'mix') return t('mixing');
    if (botAt(s.turn)) return names.length > 2 ? t('turnOf', { name: names[s.turn] }) : t('thinking');
    const hint = Views[game.game].hint && Views[game.game].hint(s, t);   // z. B. "Zieh einen Stein"
    if (hint && s.turn === me) return game.kind === 'local' ? `${names[me]}: ${hint}` : hint;
    if (game.kind !== 'local' && s.turn === me) return t('yourTurn');
    return t('turnOf', { name: names[s.turn] });
  }

  /** Alles rund ums Brett: Spieler, Status, Knöpfe. */
  function render() {
    if (mode === 'menu') return renderMenu();
    if (mode === 'lobby') return renderLobby();
    if (!game) return;
    const s = game.state, me = mySeat(), over = !!s.result && game.counted;
    const bar = $('seats');
    bar.classList.toggle('many', game.players.length > 2);
    bar.replaceChildren(...game.players.map((p, i) => {
      const el = document.createElement('div');
      el.className = 'seat' + (!s.result && s.turn === i ? ' turn' : '') + (over && (s.result.winner === i || (s.result.top && s.result.top.includes(i))) ? ' won' : '');
      el.style.setProperty('--c', COLORS[i]);
      const dot = document.createElement('span'); dot.className = 'dot side' + i;
      const name = document.createElement('span'); name.className = 'pname'; name.textContent = p.name;
      if (game.kind !== 'local' && i === me && p.name !== t('you')) name.textContent += ` (${t('you')})`;
      if (!p.bot && botAt(i)) name.textContent = '🤖 ' + name.textContent;
      const score = document.createElement('b'); score.textContent = wins[p.id] || 0;
      el.append(dot, name, score);
      return el;
    }));
    $('status').textContent = statusText();
    const host = online() && Versus.isHost();
    $('ask-box').classList.toggle('hidden', askSeat < 0);
    if (askSeat >= 0) $('ask-text').textContent = t('wantsUndo', { name: game.players[askSeat].name });
    $('btn-undo').classList.toggle('hidden', over || me < 0 || !mayUndo());
    $('btn-undo').textContent = t(!online() ? 'undo' : asked ? 'asked' : 'askUndo');
    $('btn-undo').disabled = asked || (game.kind === 'local' ? !game.log.length || !!s.result : !canUndo(me));
    $('btn-rematch').classList.toggle('hidden', !over || (online() && !host));
    $('btn-rematch').textContent = t(online() ? 'rematch' : 'again');
    $('btn-lobby').classList.toggle('hidden', !over || !online());
    $('rematch-hint').classList.toggle('hidden', !over || !online() || host);
    $('btn-quit').textContent = t(online() ? 'leave' : 'menu');
  }

  function renderMenu() {
    $('player-name').textContent = player ? player.name : t('guest');
    $('guest-field').classList.toggle('hidden', !!player);
    document.querySelectorAll('.games').forEach(box => {
      const room = box.id === 'room-games', cur = room ? Versus.game() : gameId;
      box.replaceChildren(...Object.keys(Games).map(g => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'tile' + (g === cur ? ' active' : '');
        b.setAttribute('aria-pressed', g === cur);
        const n = document.createElement('b'); n.textContent = t('g_' + g);
        const d = document.createElement('small'); d.textContent = t('d_' + g);
        b.append(n, d);
        b.disabled = room && !Versus.isHost();
        b.addEventListener('click', () => { if (room) Versus.setGame(g); gameId = g; store.set('game', g); render(); });
        return b;
      }));
    });
    $('rules').textContent = t('r_' + gameId);
    document.querySelectorAll('#choice-level button').forEach(b => b.classList.toggle('active', Number(b.dataset.v) === level));
    const many = Games[gameId].seats > 2;
    for (const [id, v] of [['choice-rivals', rivals], ['choice-people', people]]) {
      $(id).classList.toggle('hidden', !many);
      document.querySelectorAll(`#${id} button`).forEach(b => b.classList.toggle('active', Number(b.dataset.v) === v));
    }
    $('btn-local').textContent = t(many ? 'playShared' : 'playLocal');
    const s = store.get('stats', {})[gameId + level];
    $('record').textContent = s ? t('record', s) : t('noRecord');
  }

  function renderLobby() {
    renderMenu();
    if (!Versus.room || !Versus.me) return;
    $('lobby-code').textContent = Versus.room;
    const members = Versus.members(), host = Versus.isHost(), seats = Games[Versus.game()].seats;
    $('lobby-players').replaceChildren(...members.map((m, i) => {
      const li = document.createElement('li');
      if (m.id === Versus.me.id) li.className = 'me';
      const name = document.createElement('span'); name.textContent = m.name;
      const tag = document.createElement('span'); tag.className = 'tag';
      tag.textContent = [i === 0 && t('host'), m.id === Versus.me.id && t('you'), i >= seats && t('spectator')].filter(Boolean).join(' · ');
      li.append(name, tag);
      return li;
    }));
    const many = seats > 2, bots = many ? Math.min(Versus.fill(), seats - Math.min(seats, members.length)) : 0;
    for (let i = 1; i <= bots; i++) { const li = document.createElement('li'); li.textContent = '🤖 Computer ' + i; $('lobby-players').append(li); }
    $('choice-fill').classList.toggle('hidden', !many || !host);
    document.querySelectorAll('#choice-fill button').forEach(b => b.classList.toggle('active', Number(b.dataset.v) === Versus.fill()));
    $('lobby-rules').textContent = t('r_' + Versus.game());
    $('btn-start').classList.toggle('hidden', !host);
    $('btn-start').disabled = members.length < 2;
    $('lobby-info').textContent = members.length < 2 ? t('needTwo') : host ? '' : t('waitHost');
  }

  function applyTexts() {
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
    document.querySelectorAll('[data-i18n-title]').forEach(el => { el.title = t(el.dataset.i18nTitle); el.setAttribute('aria-label', el.title); });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(el => { el.placeholder = t(el.dataset.i18nPlaceholder); });
    document.querySelectorAll('.lang-switch button').forEach(b => b.classList.toggle('active', b.dataset.lang === lang));
    $('player-name').textContent = player ? player.name : t('guest');
    $('btn-mute').textContent = Sound.muted ? '🔇' : '🔊';
    render();
  }

  // ---------- Online ----------
  function setUrlRoom(code) {
    const url = new URL(location.href);
    if (code) url.searchParams.set('raum', code); else url.searchParams.delete('raum');
    history.replaceState(null, '', url);
    return url.toString();
  }

  async function enterRoom(code) {
    $('menu-error').textContent = '';
    const name = player ? player.name : $('input-guest').value.trim();
    if (name.length < 2) { $('menu-error').textContent = t('errName'); $('input-guest').focus(); return; }
    if (!player) store.set('guest', name);
    mode = 'lobby';
    wins = {};
    showView();
    $('lobby-code').textContent = code || '····';
    $('lobby-players').replaceChildren();
    $('btn-start').classList.add('hidden');
    $('lobby-info').textContent = t('connecting');
    try {
      setUrlRoom(await Versus.join(code, name, gameId, Math.max(0, Math.min(3, store.get('fill', 0) | 0))));
      render();
    } catch (err) {
      if (mode !== 'lobby') return;       // schon selbst abgebrochen
      console.warn('Boardfrens: join failed', err);
      toMenu();
      $('menu-error').textContent = t('connError');
    }
  }

  function toMenu() {
    Versus.leave();
    setUrlRoom(null);
    mode = 'menu';
    wins = {};
    showView();
    render();
  }
  function toLobby() { mode = 'lobby'; showView(); render(); }

  Versus.on('change', () => { if (game && performance.now() < game.landAt) return; render(); });
  Versus.on('tick', () => { if (!online()) return; if (performance.now() >= game.landAt) $('status').textContent = statusText(); watchSeats(); });
  Versus.on('status', s => {
    if (s === 'reconnecting') notice(t('reconnecting'), true);
    if (s === 'error' && mode !== 'menu') notice(t('connError'), true);
  });
  Versus.on('start', m => openGame({ kind: 'online', game: m.game, players: m.players, log: m.log }));
  Versus.on('log', m => { if (online()) setLog(m.log); });
  Versus.on('ask', seat => {
    if (!online() || seat < 0 || seat === Versus.mySeat() || !canUndo(seat)) return;
    askSeat = seat;
    Sound.play.ask();
    render();
  });
  Versus.on('deny', () => { if (asked) { asked = false; notice(t('refused'), true); render(); } });
  Versus.on('abort', name => {
    if (!online()) return;
    notice(name ? t('left', { name }) : t('cancelled'), true);
    toLobby();
  });

  // ---------- Bedienung ----------
  const on = (id, fn, ev = 'click') => $(id).addEventListener(ev, fn);
  on('btn-bot', () => { starter = 0; wins = {}; startLocal('bot'); });
  on('btn-local', () => { starter = 0; wins = {}; startLocal('local'); });
  on('btn-create', () => enterRoom(null));
  on('form-join', e => { e.preventDefault(); const c = Versus.normalizeCode($('input-room').value); if (c.length >= 4) enterRoom(c); }, 'submit');
  on('btn-start', () => { Sound.unlock(); Versus.start(level); });
  on('btn-leave', toMenu);
  on('btn-undo', undo);
  on('btn-allow', () => {
    const log = askSeat >= 0 && canUndo(askSeat) && Core.undoFor(game.game, game.log, askSeat, game.table);
    if (log) setLog(log, true);
  });
  on('btn-refuse', () => { askSeat = -1; Versus.deny(); render(); });
  on('btn-rematch', () => {
    if (!online()) return playAgain();
    if (!Versus.start(level)) toLobby();        // Gegner ist inzwischen gegangen
  });
  on('btn-lobby', toLobby);
  on('btn-quit', () => { if (game && !game.state.result && game.log.length && !confirm(t('quitConfirm'))) return; toMenu(); });
  on('btn-mute', () => { Sound.toggle(); $('btn-mute').textContent = Sound.muted ? '🔇' : '🔊'; });
  on('btn-copy-link', async () => {
    const url = setUrlRoom(Versus.room);
    try { await navigator.clipboard.writeText(url); $('btn-copy-link').textContent = t('copied'); } catch (_) { prompt('Link', url); }
    setTimeout(() => { $('btn-copy-link').textContent = t('copyLink'); }, 1500);
  });
  document.querySelectorAll('#choice-level button').forEach(b => b.addEventListener('click', () => { level = Number(b.dataset.v); store.set('level', level); render(); }));
  for (const [id, fn] of [['choice-rivals', v => { rivals = v; store.set('rivals', v); render(); }], ['choice-people', v => { people = v; store.set('people', v); render(); }], ['choice-fill', v => { store.set('fill', v); Versus.setFill(v); }]]) {
    document.querySelectorAll(`#${id} button`).forEach(b => b.addEventListener('click', () => fn(Number(b.dataset.v))));
  }
  document.querySelectorAll('.lang-switch button').forEach(b => b.addEventListener('click', () => { lang = b.dataset.lang; store.set('lang', lang); applyTexts(); }));
  window.addEventListener('resize', layout);
  window.addEventListener('pagehide', () => { if (Versus.room) Versus.leave(); });
  // Aus dem Zwischenspeicher des Browsers zurück: der Raum ist schon verlassen
  window.addEventListener('pageshow', e => { if (e.persisted && (mode === 'lobby' || online())) toMenu(); });
  document.addEventListener('pointerdown', () => Sound.unlock(), { once: true });

  // ---------- Spieler ----------
  const dlg = $('dlg-player');
  function setPlayer(p) { player = p; dlg.close(); applyTexts(); }
  function errorText(err) {
    if (/name_taken|duplicate/i.test(err.message)) return t('errTaken');
    if (/players_name_check|check constraint/i.test(err.message)) return t('errName');
    if (/unknown_code|invalid input syntax/i.test(err.message)) return t('errCode');
    return t('errNetwork');
  }
  on('btn-player', () => {
    $('player-error').textContent = '';
    $('player-current').classList.toggle('hidden', !player);
    if (player) { $('player-current-name').textContent = player.name; $('player-code').value = player.id; }
    $('input-name').value = $('input-code').value = '';
    dlg.showModal();
  });
  on('form-register', async e => {
    e.preventDefault();
    const name = $('input-name').value.trim();
    if (name.length < 2 || name.length > 20) { $('player-error').textContent = t('errName'); return; }
    try { setPlayer(await Online.register(name)); } catch (err) { $('player-error').textContent = errorText(err); }
  }, 'submit');
  on('form-login', async e => {
    e.preventDefault();
    const code = $('input-code').value.trim();
    if (!code) return;
    try { setPlayer(await Online.login(code)); } catch (err) { $('player-error').textContent = errorText(err); }
  }, 'submit');
  on('btn-logout', () => { Online.clearPlayer(); setPlayer(null); });
  on('btn-copy-code', async () => {
    try { await navigator.clipboard.writeText(player.id); $('btn-copy-code').textContent = t('copied'); } catch (_) { $('player-code').select(); }
    setTimeout(() => { $('btn-copy-code').textContent = t('copy'); }, 1500);
  });

  // ---------- Start ----------
  window.Boardfrens = { get game() { return game; }, get mode() { return mode; } }; // nur lesend, für Tests
  $('input-guest').value = store.get('guest', '');
  $('footer').textContent = `Boardfrens v${APP_VERSION}`;
  showView();
  applyTexts();

  // Einladungslink ?raum=ABCD
  const invite = Versus.normalizeCode(new URLSearchParams(location.search).get('raum'));
  if (invite) {
    $('input-room').value = invite;
    if (player || $('input-guest').value.trim().length >= 2) enterRoom(invite);
    else $('input-guest').focus();
  }
})();
