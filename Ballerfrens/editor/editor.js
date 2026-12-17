// Strecken-Editor: Strecke als Liste von Bausteinen (Streckenbaukasten), Vorschau sofort, Probefahrt im Spiel,
// Speichern im Browser (js/custom.js), Teilen per Code oder Link.
(() => {
  const $ = id => document.getElementById(id);
  const LANG_KEY = 'frens.lang', LAST_KEY = 'baller.custom.last';
  let lang = localStorage.getItem(LANG_KEY) || ((navigator.language || '').toLowerCase().startsWith('de') ? 'de' : 'en');

  const TX = {
    de: {
      toGame: '‹ Zum Spiel', title: 'Strecken-Editor', new: 'Neu', copy: 'Kopie', del: 'Löschen', name: 'Name', undo: 'Rückgängig',
      add: '+ Baustein', share: 'Teilen', import: 'Code laden', drive: '▶ Probefahren', addTitle: 'Baustein einfügen', cancel: 'Abbrechen',
      close: 'Schließen', copyLink: 'Link kopieren', start: 'Start', finish: 'Ziel', startSum: 'Startfläche mit 8 Plätzen',
      finishSum: 'Zielfläche mit goldenem Tor', insertAfter: 'Einfügen nach {n}. {name}', insertEnd: 'Einfügen am Ende',
      insertHere: '+ danach einfügen', left: 'links', right: 'rechts', info: '≈ {len} m · {gates} Tore · {n} Bausteine',
      full: 'Höchstens {n} Bausteine.', newName: 'Meine Strecke {n}', copyOf: '{name} (Kopie)', confirmDel: '„{name}“ wirklich löschen?',
      shareTitle: 'Strecke teilen', shareHint: 'Diesen Code oder den Link weitergeben – wer ihn öffnet, bekommt eine eigene Kopie der Strecke.',
      copied: 'Kopiert.', copyFail: 'Kopieren nicht möglich – bitte den Text markieren und kopieren.', copyCode: 'Code kopieren',
      importTitle: 'Code laden', importHint: 'Code einer geteilten Strecke einfügen (beginnt mit BF1.).', importGo: 'Laden',
      badCode: 'Das ist kein gültiger Strecken-Code.', imported: 'Strecke „{name}“ geladen.', untitled: 'Ohne Namen',
      load: 'Laden', loadTitle: 'Strecke laden', srcOfficial: 'Offizielle', srcPool: 'Eigenbau-Pool', srcCode: 'Code',
      saveAs: 'Speichern als', loadGo: 'Laden', loadPick: 'Strecke wählen.', poolEmpty: 'Noch keine fremden Strecken online.',
      poolOffline: 'Pool nicht erreichbar – zuletzt geladene Liste.', byAuthor: 'von {name}', loaded: '„{name}“ als eigene Strecke gespeichert.',
      lvl_easy: 'Einsteiger', lvl_normal: 'mittel', lvl_hard: 'sehr schwer', lvl_extreme: 'extrem',
      taken_official: 'So heißt schon eine offizielle Strecke.', taken_local: 'So heißt schon eine deiner Strecken.',
      taken_online: 'So heißt schon eine Strecke im Eigenbau-Pool.', nameFixed: 'Name war vergeben – die Strecke heißt jetzt „{name}“.',
      nameShort: 'Mindestens 2 Zeichen.', offsetShort: 'Versatz', gateSize: 'Größe',
      online: '☁ Online', upTitle: 'Online stellen', upGo: 'Hochladen', upDel: 'Online löschen',
      upHint: 'Hochgeladene Strecken stehen im Spiel unter „Eigenbau“ für alle bereit – mit Bestenliste und Geistern. Hochladen geht, wenn du genau diese Fassung selbst ins Ziel gefahren bist.',
      upLoading: 'Lade …', upNoPlayer: 'Melde dich im Spiel in der Bestenliste (🏆) an, um Strecken hochzuladen.',
      upNoFinish: 'Fahr diese Fassung erst selbst ins Ziel (▶ Probefahren).', upReady: 'Deine Bestzeit auf dieser Fassung: {time}.',
      upLive: '☁ Diese Fassung ist online.', upOld: '☁ Eine ältere Fassung ist online – mit „Hochladen“ ersetzen (ihre Bestenliste wird geleert).',
      upNot: 'Noch nicht online.', upName: 'Erst einen Namen eingeben (mindestens 2 Zeichen).', upOffline: 'Keine Verbindung zum Server.',
      upDone: 'Hochgeladen – die Strecke steht jetzt unter „Eigenbau“.', upDeleted: 'Online gelöscht.', upConfirmDel: '„{name}“ online löschen (mit Bestenliste und Geistern)?',
      upTaken: 'Diese Strecken-ID ist vergeben – mach eine Kopie und lade die hoch.', upTooMany: 'Höchstens 30 Strecken je Spieler.',
      upTooFast: 'Zu schnell – in ein paar Sekunden noch einmal.', upBad: 'Der Server hat die Strecke abgelehnt.', alsoOnline: 'Sie steht auch online – dort ebenfalls löschen?',
      heightHint: 'Höher als 1,2 m springt kein Ball', gateNote: 'Tor über der letzten Fläche', discard: '↺ Verwerfen', tiltShort: 'Neigung', withFunnel: 'mit Trichter', straight: 'gerade', curveHint: 'Kurve: ↰ links, ↱ rechts (90° oder 180°); mit Winkel wird daraus eine Wendel (in Kurven höchstens −60° bzw. +30°). Danach geht die Strecke in der neuen Richtung weiter', on: 'An', off: 'Aus', angHint: 'Winkel: ↗ hinauf, ↘ hinab (bis −85° fast senkrecht; ab −30° kommt unten eine Auffangfläche dazu). Länge entlang der Röhre', funnelHint: 'Trichter: breite Öffnung davor, lenkt seitlich versetzte Bälle hinein', tiltHint: 'Neigung: Pfeil zeigt zur tieferen Seite (in Fahrtrichtung)', stickyHint: 'Bremst stark (≈ 3 m/s), Landung ohne Rutschen', tubeHint: 'Rundum geschlossen, Dach im Spiel halbdurchsichtig',
    },
    en: {
      toGame: '‹ To the game', title: 'Track editor', new: 'New', copy: 'Copy', del: 'Delete', name: 'Name', undo: 'Undo',
      add: '+ Piece', share: 'Share', import: 'Load code', drive: '▶ Test drive', addTitle: 'Insert piece', cancel: 'Cancel',
      close: 'Close', copyLink: 'Copy link', start: 'Start', finish: 'Finish', startSum: 'start area with 8 slots',
      finishSum: 'finish area with golden gate', insertAfter: 'Insert after {n}. {name}', insertEnd: 'Insert at the end',
      insertHere: '+ insert after', left: 'left', right: 'right', info: '≈ {len} m · {gates} gates · {n} pieces',
      full: 'At most {n} pieces.', newName: 'My track {n}', copyOf: '{name} (copy)', confirmDel: 'Really delete “{name}”?',
      shareTitle: 'Share track', shareHint: 'Pass on this code or the link – whoever opens it gets their own copy of the track.',
      copied: 'Copied.', copyFail: 'Copying failed – please select the text and copy it.', copyCode: 'Copy code',
      importTitle: 'Load code', importHint: 'Paste the code of a shared track (starts with BF1.).', importGo: 'Load',
      badCode: 'That is not a valid track code.', imported: 'Track “{name}” loaded.', untitled: 'Untitled',
      load: 'Load', loadTitle: 'Load track', srcOfficial: 'Official', srcPool: 'Custom pool', srcCode: 'Code',
      saveAs: 'Save as', loadGo: 'Load', loadPick: 'Choose a track.', poolEmpty: 'No tracks by others online yet.',
      poolOffline: 'Pool not reachable – last loaded list.', byAuthor: 'by {name}', loaded: '“{name}” saved as your own track.',
      lvl_easy: 'beginner', lvl_normal: 'medium', lvl_hard: 'very hard', lvl_extreme: 'extreme',
      taken_official: 'An official track already has this name.', taken_local: 'One of your tracks already has this name.',
      taken_online: 'A track in the custom pool already has this name.', nameFixed: 'Name was taken – the track is now called “{name}”.',
      nameShort: 'At least 2 characters.', offsetShort: 'offset', gateSize: 'size',
      online: '☁ Online', upTitle: 'Put online', upGo: 'Upload', upDel: 'Delete online',
      upHint: 'Uploaded tracks are available to everyone in the game under “Custom” – with leaderboard and ghosts. You can upload once you have raced exactly this version to the finish yourself.',
      upLoading: 'Loading …', upNoPlayer: 'Join the leaderboard in the game (🏆) to upload tracks.',
      upNoFinish: 'Race this version to the finish yourself first (▶ Test drive).', upReady: 'Your best time on this version: {time}.',
      upLive: '☁ This version is online.', upOld: '☁ An older version is online – “Upload” replaces it (its leaderboard is cleared).',
      upNot: 'Not online yet.', upName: 'Enter a name first (at least 2 characters).', upOffline: 'No connection to the server.',
      upDone: 'Uploaded – the track is now under “Custom”.', upDeleted: 'Deleted online.', upConfirmDel: 'Delete “{name}” online (with leaderboard and ghosts)?',
      upTaken: 'This track ID is taken – make a copy and upload that.', upTooMany: 'At most 30 tracks per player.',
      upTooFast: 'Too fast – try again in a few seconds.', upBad: 'The server rejected the track.', alsoOnline: 'It is online too – delete it there as well?',
      heightHint: 'No ball jumps higher than 1.2 m', gateNote: 'gate above the last surface', discard: '↺ Discard', tiltShort: 'tilt', withFunnel: 'with funnel', straight: 'straight', curveHint: 'Curve: ↰ left, ↱ right (90° or 180°); with an angle it becomes a spiral (in curves at most −60° / +30°). The track continues in the new direction', on: 'On', off: 'Off', angHint: 'Angle: ↗ up, ↘ down (down to −85°, almost vertical; from −30° a catch area is added below). Length along the tube', funnelHint: 'Funnel: wide opening in front, guides off-centre balls in', tiltHint: 'Tilt: the arrow points to the lower side (in driving direction)', stickyHint: 'Brakes hard (≈ 3 m/s), landing without sliding', tubeHint: 'Closed all round, roof see-through in the game',
    },
  };
  const t = (k, v = {}) => (TX[lang][k] || TX.en[k] || k).replace(/\{(\w+)\}/g, (_, x) => v[x] ?? '');
  const num = v => (lang === 'de' ? String(v).replace('.', ',') : String(v));
  /** Seitliche Neigung: Pfeil zeigt zur tieferen Seite. */
  const fmtDeg = v => (v ? `${v > 0 ? '↘' : '↙'} ${Math.abs(v)}°` : '0°');
  /** Winkel der Röhre: hinauf/hinab. */
  const fmtAng = v => (v ? `${v > 0 ? '↗' : '↘'} ${Math.abs(v)}°` : '0°');
  /** Kurve der Röhre: links/rechts. */
  const fmtCurve = v => (v ? `${v > 0 ? '↱' : '↰'} ${Math.abs(v)}°` : t('straight'));

  // ---------- Zustand ----------
  let track = null;          // { id, name, steps }
  let def = null;            // aufgebaute Karte
  let sel = -1;              // gewählter Baustein (Index in steps), -1 = keiner
  let history = [];          // Rückgängig: frühere Fassungen (JSON)
  let dragSnap = null;       // Fassung vor dem Ändern des Namens
  // Bearbeitung des gewählten Bausteins: Werte wirken sofort (Vorschau, gespeichert); Zuklappen oder ein anderer Baustein
  // macht daraus einen Rückgängig-Schritt, „Verwerfen“ stellt den Baustein wie beim Öffnen wieder her.
  let edit = null;           // { i, orig: Baustein vorher (JSON), snap: Fassung vorher }

  const snapshot = () => JSON.stringify({ steps: track.steps, name: track.name, sel });
  function pushHistory(s = snapshot()) {
    if (history[history.length - 1] === s) return;
    history.push(s);
    if (history.length > 80) history.shift();
    $('btn-undo').disabled = false;
  }
  const editDirty = () => !!edit && JSON.stringify(track.steps[edit.i]) !== edit.orig;
  /** Bearbeitung abschließen und Änderungen behalten (ein Rückgängig-Schritt). */
  function applyEdit() {
    if (editDirty()) pushHistory(edit.snap);
    edit = null;
  }
  /** Bearbeitung verwerfen: Baustein wie vor dem Öffnen. */
  function discardEdit() {
    if (!edit) return;
    track.steps[edit.i] = JSON.parse(edit.orig);   // Baustein bleibt offen, Regler stehen wieder auf den alten Werten
    commit();
  }
  /** Baustein i zum Bearbeiten öffnen (-1 = keinen); offene Bearbeitung vorher übernehmen. */
  function setSel(i) {
    applyEdit();
    sel = i;
    edit = i >= 0 && track.steps[i] ? { i, orig: JSON.stringify(track.steps[i]), snap: snapshot() } : null;
  }
  function undo() {
    if (editDirty()) { discardEdit(); return; }
    edit = null;
    const s = history.pop();
    if (!s) return;
    const o = JSON.parse(s);
    track.steps = o.steps; track.name = o.name; setSel(Math.min(o.sel, track.steps.length - 1));
    $('name').value = track.name;
    commit(true);
    $('btn-undo').disabled = !history.length;
  }

  // ---------- Strecken laden / anlegen ----------
  // Strecken im Eigenbau-Pool (für eindeutige Namen); erst die zuletzt geladene Liste, dann frisch vom Server
  let poolRows = Online.cachedTracks(), poolFresh = false;
  const loadPool = () => Online.trackList().then(r => { poolRows = r; poolFresh = true; return r; }).catch(() => poolRows);
  loadPool();
  function nextName() {
    let n = 1;
    while (Custom.nameTaken(t('newName', { n }), null, poolRows)) n++;
    return t('newName', { n });
  }
  /** Hinweis unter dem Namensfeld: vergeben oder zu kurz. */
  function nameCheck() {
    const el = $('name-msg'), nm = (track.name || '').trim(), who = Custom.nameTaken(nm, track.id, poolRows);
    el.className = 'name-msg' + (who || nm.length < 2 ? '' : ' hidden');
    el.textContent = who ? t('taken_' + who) : nm.length < 2 ? t('nameShort') : '';
    return !who && nm.length >= 2;
  }
  /** Beim Verlassen des Namensfelds: vergebener oder leerer Name wird eindeutig gemacht. */
  function fixName() {
    if (nameCheck()) return;
    const nm = Custom.uniqueName((track.name || '').trim().length >= 2 ? track.name : nextName(), track.id, poolRows);
    track.name = nm; $('name').value = nm; commit(false);
    nameCheck();
    $('name-msg').className = 'name-msg ok';
    $('name-msg').textContent = t('nameFixed', { name: nm });
  }
  function open(id) {
    const x = Custom.get(id);
    if (!x) return false;
    track = x; sel = -1; edit = null; history = []; $('btn-undo').disabled = true;
    localStorage.setItem(LAST_KEY, id);
    window.history.replaceState(null, "", `?id=${id}`);
    $('name').value = track.name;
    commit(true);
    nameCheck();
    return true;
  }
  function create(steps = Custom.defaultSteps(), name = nextName()) {
    const x = Custom.save({ id: Custom.newId(), name, steps });
    open(x.id);
  }
  function fillSelect() {
    const s = $('track');
    s.innerHTML = '';
    for (const x of Custom.all()) {
      const o = document.createElement('option');
      o.value = x.id; o.textContent = x.name || t('untitled');
      s.appendChild(o);
    }
    if (track) s.value = track.id;
  }

  /** Nach jeder Änderung: speichern, neu aufbauen, anzeigen. */
  function commit(rebuildList = true) {
    // dasselbe Objekt behalten (die Regler schreiben in track.steps), gespeichert wird eine bereinigte Kopie
    track.id = Custom.save(track).id;
    def = Custom.build(track);
    fillSelect();
    if (rebuildList) renderList(); else renderSums();
    editButtons();
    draw();
    const f = Preview.features(def);
    $('info').textContent = t('info', { len: Math.round(f.length / 10) * 10, gates: def.gates.length, n: track.steps.length });
  }

  // ---------- Vorschau ----------
  let anim = 0;
  let frame = null;          // festgehaltener Vorschau-Ausschnitt während der Bearbeitung
  function draw(now = performance.now()) {
    const span = sel >= 0 ? def.spans[sel] : null;
    // während ein Baustein bearbeitet wird, bleibt der Ausschnitt stehen (zoomt nur heraus, wenn die Strecke wächst)
    if (!edit) frame = null; else if (!frame || frame.e !== edit) frame = { e: edit };
    Preview.draw($('pv'), def, now / 1000, { hi: span && span[1] > span[0] ? span : null, frame });
  }
  function loop(now) {
    if (def && def.boxes.some(b => b.move)) draw(now);
    anim = requestAnimationFrame(loop);
  }

  // ---------- Bausteinliste ----------
  const specOf = s => Custom.SPEC[s[0]];
  const label = s => specOf(s)[lang] || specOf(s).en;
  function summary(s) {
    const sp = specOf(s);
    if (s[0] === 'gate') return t('gateNote') + (s[1] !== 2.4 ? ` · ${t('gateSize')} ${num(s[1])} m` : '');
    return sp.p.map((q, i) => {
      const v = s[i + 1];
      if (q[0] === 'dy' && v === 0 && (s[0] === 'plat' || s[0] === 'sticky')) return null;
      if (q[7] === 'deg') return v ? `${t('tiltShort')} ${fmtDeg(v)}` : null;
      if (q[7] === 'ang') return v ? fmtAng(v) : null;
      if (q[7] === 'onoff') return v ? t('withFunnel') : null;
      if (q[7] === 'curve') return v ? fmtCurve(v) : null;
      if (q[7] === 'phase') return v ? `${t('offsetShort')} ${num(v)}` : null;
      if (q[7] === 'lr') return v < 0 ? t('left') : t('right');
      const sign = q[0] === 'dy' || q[0] === 'side' ? (v > 0 ? '+' : '') : '';
      return `${sign}${num(v)}${q[7] ? ' ' + q[7] : ''}`;
    }).filter(Boolean).join(' · ');
  }

  function renderList() {
    const ol = $('steps');
    ol.innerHTML = '';
    ol.appendChild(fixedRow(t('start'), '⚑', t('startSum')));
    track.steps.forEach((s, i) => ol.appendChild(stepRow(s, i)));
    ol.appendChild(fixedRow(t('finish'), '🏁', t('finishSum')));
  }
  function renderSums() {
    document.querySelectorAll('#steps li[data-i]').forEach(li => {
      li.querySelector('.st-sum').textContent = summary(track.steps[+li.dataset.i]);
    });
  }
  function fixedRow(name, icon, sum) {
    const li = document.createElement('li');
    li.className = 'fixed';
    li.innerHTML = '<div class="st-head"><div class="st-main"><span class="st-num"></span><span class="st-icon"></span><span class="st-name"></span><span class="st-sum"></span></div></div>';
    li.querySelector('.st-icon').textContent = icon;
    li.querySelector('.st-name').textContent = name;
    li.querySelector('.st-sum').textContent = sum;
    return li;
  }
  function stepRow(s, i) {
    const li = document.createElement('li');
    li.dataset.i = i;
    li.classList.toggle('sel', i === sel);
    li.innerHTML = '<div class="st-head"><button type="button" class="st-main"><span class="st-num"></span><span class="st-icon"></span>'
      + '<span class="st-name"></span><span class="st-sum"></span></button><span class="st-ctl">'
      + '<button type="button" data-a="up" aria-label="↑">▲</button><button type="button" data-a="down" aria-label="↓">▼</button>'
      + '<button type="button" data-a="del" aria-label="✕">✕</button></span></div>';
    li.querySelector('.st-num').textContent = i + 1;
    li.querySelector('.st-icon').textContent = specOf(s).icon;
    li.querySelector('.st-name').textContent = label(s);
    li.querySelector('.st-sum').textContent = summary(s);
    li.querySelector('[data-a=up]').disabled = i === 0;
    li.querySelector('[data-a=down]').disabled = i === track.steps.length - 1;
    li.querySelector('.st-main').addEventListener('click', () => { setSel(sel === i ? -1 : i); commit(); });
    li.querySelector('[data-a=up]').addEventListener('click', () => move(i, -1));
    li.querySelector('[data-a=down]').addEventListener('click', () => move(i, 1));
    li.querySelector('[data-a=del]').addEventListener('click', () => {
      applyEdit();
      pushHistory();
      track.steps.splice(i, 1);
      setSel(sel >= track.steps.length || sel === i ? -1 : sel > i ? sel - 1 : sel);
      commit();
    });
    if (i === sel) li.appendChild(params(s, i));
    return li;
  }
  function move(i, d) {
    const j = i + d;
    if (j < 0 || j >= track.steps.length) return;
    applyEdit();
    pushHistory();
    [track.steps[i], track.steps[j]] = [track.steps[j], track.steps[i]];
    setSel(sel === i ? j : sel === j ? i : sel);
    commit();
  }

  /** Regler für die Werte des gewählten Bausteins. */
  function params(s, i) {
    const box = document.createElement('div');
    box.className = 'st-params';
    specOf(s).p.forEach((q, k) => {
      const row = document.createElement('label');
      row.className = 'prm';
      const name = document.createElement('span');
      name.textContent = lang === 'de' ? q[1] : q[2];
      row.appendChild(name);
      if (q[7] === 'lr' || q[7] === 'onoff') {
        const lr = document.createElement('div');
        lr.className = 'lr';
        for (const [v, k2] of q[7] === 'lr' ? [[-1, 'left'], [1, 'right']] : [[0, 'off'], [1, 'on']]) {
          const b = document.createElement('button');
          b.type = 'button'; b.textContent = t(k2);
          b.classList.toggle('active', s[k + 1] === v);
          b.addEventListener('click', () => { track.steps[i][k + 1] = v; commit(); });
          lr.appendChild(b);
        }
        row.appendChild(lr);
        row.appendChild(document.createElement('span'));
      } else {
        const r = document.createElement('input');
        r.type = 'range'; r.min = q[3]; r.max = q[4]; r.step = q[5]; r.value = s[k + 1];
        const out = document.createElement('output');
        const show = () => { const v = track.steps[i][k + 1]; out.textContent = q[7] === 'deg' ? fmtDeg(v) : q[7] === 'ang' ? fmtAng(v) : q[7] === 'curve' ? fmtCurve(v) : q[7] === 'phase' ? num(v) : `${num(v)}${q[7] ? ' ' + q[7] : ''}`; };
        show();
        r.addEventListener('input', () => {
          track.steps[i][k + 1] = Math.round(Number(r.value) * 100) / 100;
          show();
          commit(false);
          editButtons();
        });
        row.appendChild(r);
        row.appendChild(out);
      }
      box.appendChild(row);
    });
    const hints = [];
    if (s[0] === 'plat' || s[0] === 'pad') hints.push(t('heightHint'));
    if (specOf(s).p.some(q => q[7] === 'deg')) hints.push(t('tiltHint'));
    if (s[0] === 'sticky') hints.push(t('stickyHint'));
    if (s[0] === 'tube') hints.push(t('tubeHint'), t('angHint'), t('curveHint'), t('funnelHint'));
    for (const h of hints) {
      const hint = document.createElement('p');
      hint.className = 'muted small';
      hint.style.margin = '0';
      hint.textContent = h;
      box.appendChild(hint);
    }
    const ins = document.createElement('div');
    ins.className = 'st-insert';
    const mk = (cls, key, fn) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = cls; b.textContent = t(key); b.dataset.e = key;
      b.addEventListener('click', fn);
      ins.appendChild(b);
    };
    mk('small accent', 'insertHere', openPalette);
    mk('small', 'discard', discardEdit);
    box.appendChild(ins);
    return box;
  }

  /** Verwerfen nur, wenn etwas geändert wurde; geänderter Baustein markiert. */
  function editButtons() {
    const d = editDirty();
    document.querySelectorAll('[data-e=discard]').forEach(b => { b.disabled = !d; });
    document.querySelectorAll('#steps li.sel').forEach(li => li.classList.toggle('dirty', d));
    $('btn-undo').disabled = !history.length && !d;
  }

  // ---------- Bausteine einfügen ----------
  function openPalette() {
    if (track.steps.length >= Custom.MAX_STEPS) { alert(t('full', { n: Custom.MAX_STEPS })); return; }
    $('palette-where').textContent = sel >= 0 ? t('insertAfter', { n: sel + 1, name: label(track.steps[sel]) }) : t('insertEnd');
    const grid = $('palette-grid');
    grid.innerHTML = '';
    for (const k of Custom.ORDER) {
      const sp = Custom.SPEC[k], b = document.createElement('button');
      b.type = 'button';
      b.innerHTML = '<b></b><span></span>';
      b.querySelector('b').textContent = sp.icon;
      b.querySelector('span').textContent = sp[lang] || sp.en;
      b.addEventListener('click', () => {
        applyEdit();
        pushHistory();
        const at = sel >= 0 ? sel + 1 : track.steps.length;
        track.steps.splice(at, 0, Custom.cleanStep([k]));
        setSel(at);
        closeSheets();
        commit();
        const li = document.querySelector(`#steps li[data-i="${at}"]`);
        if (li) li.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });
      grid.appendChild(b);
    }
    $('palette').classList.remove('hidden');
  }
  function closeSheets() { document.querySelectorAll('.sheet').forEach(s => s.classList.add('hidden')); }
  document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', closeSheets));
  document.querySelectorAll('.sheet').forEach(s => s.addEventListener('click', e => { if (e.target === s) closeSheets(); }));

  // ---------- Teilen und Code laden ----------
  const shareLink = code => `${location.origin}${location.pathname}?code=${code}`;
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); $('share-msg').textContent = t('copied'); }
    catch (_) { $('share-text').select(); $('share-msg').textContent = t('copyFail'); }
  }
  function openShare() {
    const code = Custom.encode(track);
    $('share-title').textContent = t('shareTitle');
    $('share-hint').textContent = t('shareHint');
    $('share-text').value = code; $('share-text').readOnly = true;
    $('share-msg').textContent = '';
    $('share-link').classList.remove('hidden');
    $('share-link').onclick = () => copy(shareLink(code));
    $('share-go').textContent = t('copyCode');
    $('share-go').onclick = () => copy(code);
    $('share').classList.remove('hidden');
  }
  // ---------- Strecke laden: offizielle, aus dem Eigenbau-Pool oder per Code – immer als eigene Kopie ----------
  // Offizielle Strecken kommen aus der Aufzeichnung des Streckenbaukastens (Custom.fromCourse); überschreiben lassen sie
  // sich nicht, aber eine veränderte Kopie kann später eine offizielle ersetzen.
  let loadSrc = null;          // { steps, name }
  let loadTab = 'official';
  const mapLabel = d => d.name[lang] || d.name.en;
  function openLoad(tab = loadTab, pick = null, code = '') {
    loadTab = tab; loadSrc = null;
    $('load-name').value = ''; $('load-msg').textContent = ''; $('load-code').value = code;
    $('load').classList.remove('hidden');
    renderLoad(pick);
    if (tab === 'pool' && !poolFresh) loadPool().then(() => { if (loadTab === 'pool' && !$('load').classList.contains('hidden')) renderLoad(pick); });
    if (tab === 'code') { codeInput(); $('load-code').focus(); }
  }
  function renderLoad(pick) {
    document.querySelectorAll('[data-src]').forEach(b => b.classList.toggle('active', b.dataset.src === loadTab));
    const list = $('load-list'), code = loadTab === 'code';
    list.classList.toggle('hidden', code);
    $('load-code').classList.toggle('hidden', !code);
    if (code) return;
    list.innerHTML = '';
    const mine = new Set(Custom.all().map(x => x.id));
    const items = loadTab === 'official'
      ? Custom.officials().map(d => ({ key: d.id, name: mapLabel(d), info: t('lvl_' + (d.level || 'normal')), steps: () => Custom.fromCourse(d) }))
      : poolRows.filter(r => r && !mine.has(r.id)).map(r => ({ key: r.id, name: r.name, info: t('byAuthor', { name: r.author }), steps: () => Custom.clean({ steps: r.steps }).steps }));
    if (!items.length) { list.innerHTML = `<p class="muted small"></p>`; list.firstChild.textContent = t('poolEmpty'); }
    if (loadTab === 'pool' && !poolFresh) { const p = document.createElement('p'); p.className = 'muted small'; p.textContent = t('poolOffline'); list.prepend(p); }
    for (const it of items) {
      const b = document.createElement('button');
      b.type = 'button';
      b.innerHTML = '<b></b><span></span>';
      b.querySelector('b').textContent = it.name;
      b.querySelector('span').textContent = it.info;
      b.addEventListener('click', () => choose(it, b));
      list.appendChild(b);
      if (pick && it.key === pick) { choose(it, b); requestAnimationFrame(() => b.scrollIntoView({ block: 'nearest' })); }
    }
    $('load-go').disabled = !loadSrc;
  }
  function choose(it, btn) {
    loadSrc = { steps: it.steps(), name: it.name };
    document.querySelectorAll('#load-list button').forEach(b => b.classList.toggle('active', b === btn));
    $('load-name').value = Custom.uniqueName(it.name, null, poolRows);
    loadNameCheck();
  }
  function codeInput() {
    const x = Custom.decode($('load-code').value);
    loadSrc = x ? { steps: x.steps, name: x.name } : null;
    $('load-msg').textContent = $('load-code').value.trim() && !x ? t('badCode') : '';
    if (x && !$('load-name').value) $('load-name').value = Custom.uniqueName(x.name || t('untitled'), null, poolRows);
    loadNameCheck();
  }
  function loadNameCheck() {
    const nm = $('load-name').value.trim(), who = Custom.nameTaken(nm, null, poolRows);
    if (loadSrc) $('load-msg').textContent = who ? t('taken_' + who) : nm.length < 2 ? t('nameShort') : '';
    $('load-go').disabled = !loadSrc || !!who || nm.length < 2;
  }
  document.querySelectorAll('[data-src]').forEach(b => b.addEventListener('click', () => {
    loadTab = b.dataset.src; loadSrc = null; $('load-name').value = ''; $('load-msg').textContent = '';
    renderLoad();
    if (loadTab === 'pool' && !poolFresh) loadPool().then(() => { if (loadTab === 'pool') renderLoad(); });
    if (loadTab === 'code') codeInput();
  }));
  $('load-code').addEventListener('input', codeInput);
  $('load-name').addEventListener('input', loadNameCheck);
  $('load-go').addEventListener('click', () => {
    loadNameCheck();
    if ($('load-go').disabled) return;
    const name = $('load-name').value.trim();
    create(JSON.parse(JSON.stringify(loadSrc.steps)), name);
    closeSheets();
    toast(t('loaded', { name }));
  });
  function toast(msg) { $('info').textContent = msg; setTimeout(() => commit(false), 2500); }

  // ---------- Online stellen (Streckenpool „Eigenbau“ im Spiel) ----------
  const fmtTime = sec => {
    const m = Math.floor(sec / 60), r = Math.floor((sec - m * 60) * 100) / 100;
    return num(`${m}:${r.toFixed(2).padStart(5, '0')}`);
  };
  /** Eigene Online-Zeile dieser Strecke (oder null). */
  async function onlineRow(id) {
    const p = Online.getPlayer();
    if (!p) return null;
    const rows = await Online.trackList();
    return rows.find(r => r.id === id && r.author === p.name) || null;
  }
  const bestOf = (id, rev) => { try { return (JSON.parse(localStorage.getItem('baller.best')) || {})[`race-${id}.r${rev}`]; } catch (_) { return null; } };
  let upSeq = 0;
  async function openOnline() {
    applyEdit();
    const seq = ++upSeq, id = track.id, rev = def.rev, best = bestOf(id, rev);
    const st = $('up-state'), go = $('up-go'), del = $('up-del');
    $('up-msg').textContent = '';
    go.disabled = true; del.classList.add('hidden');
    $('up').classList.remove('hidden');
    if (!Online.getPlayer()) { st.textContent = t('upNoPlayer'); return; }
    st.textContent = t('upLoading');
    let row;
    try { row = await onlineRow(id); } catch (_) { if (seq === upSeq) st.textContent = t('upOffline'); return; }
    if (seq !== upSeq) return;
    const live = row && row.rev === rev;
    st.textContent = [live ? t('upLive') : row ? t('upOld') : t('upNot'), best != null ? t('upReady', { time: fmtTime(best) }) : t('upNoFinish')].join(' ');
    go.disabled = live || best == null;
    del.classList.toggle('hidden', !row);
    go.onclick = async () => {
      if ((track.name || '').trim().length < 2) { $('up-msg').textContent = t('upName'); return; }
      await loadPool();
      const who = Custom.nameTaken(track.name, id, poolRows);
      if (who) { $('up-msg').textContent = t('taken_' + who); return; }
      go.disabled = true;
      try {
        await Online.uploadTrack(Custom.clean(track), rev, best);
      } catch (err) {
        const m = /name_taken|baller_tracks_name|taken|too_many|too_fast|implausible/.exec(err.message);
        $('up-msg').textContent = t(m ? { name_taken: 'taken_online', baller_tracks_name: 'taken_online', taken: 'upTaken', too_many: 'upTooMany', too_fast: 'upTooFast', implausible: 'upBad' }[m[0]] : 'upOffline');
        go.disabled = false;
        return;
      }
      // eigene Bestzeit und Geist dieser Fassung gleich mit in die Bestenliste
      Online.submit({ kind: 'race', map: id, rev, bots: 0, skill: 'normal' }, best);
      const g = Ghost.load(`${id}.r${rev}`);
      if (g) Online.submitGhost(g);
      Online.flush().catch(() => {});
      st.textContent = `${t('upLive')} ${t('upReady', { time: fmtTime(best) })}`;
      $('up-msg').textContent = t('upDone');
      del.classList.remove('hidden');
    };
    del.onclick = async () => {
      if (!confirm(t('upConfirmDel', { name: track.name || t('untitled') }))) return;
      try { await Online.deleteTrack(id); } catch (_) { $('up-msg').textContent = t('upOffline'); return; }
      st.textContent = `${t('upNot')} ${best != null ? t('upReady', { time: fmtTime(best) }) : t('upNoFinish')}`;
      $('up-msg').textContent = t('upDeleted');
      del.classList.add('hidden');
      go.disabled = best == null;
    };
  }

  // ---------- Knöpfe ----------
  $('track').addEventListener('change', e => open(e.target.value));
  $('btn-new').addEventListener('click', () => create());
  $('btn-copy').addEventListener('click', () => create(JSON.parse(JSON.stringify(track.steps)), Custom.uniqueName(t('copyOf', { name: track.name || t('untitled') }), null, poolRows)));
  $('btn-del').addEventListener('click', async () => {
    if (!confirm(t('confirmDel', { name: track.name || t('untitled') }))) return;
    // steht sie (von mir) online? Dann fragen, ob sie dort auch weg soll – sonst bliebe sie ohne Bearbeitungsmöglichkeit stehen
    const row = await onlineRow(track.id).catch(() => null);
    if (row && confirm(t('alsoOnline'))) await Online.deleteTrack(track.id).catch(() => {});
    Custom.remove(track.id);
    const rest = Custom.all();
    if (rest.length) open(rest[0].id); else create();
  });
  $('name').addEventListener('focus', () => { dragSnap = snapshot(); });
  $('name').addEventListener('input', () => { track.name = $('name').value; commit(false); nameCheck(); });
  $('name').addEventListener('change', () => { if (dragSnap) pushHistory(dragSnap); dragSnap = null; fixName(); });
  $('btn-undo').addEventListener('click', undo);
  $('btn-add').addEventListener('click', openPalette);
  $('btn-share').addEventListener('click', openShare);
  $('btn-import').addEventListener('click', () => openLoad());
  $('btn-online').addEventListener('click', openOnline);
  // Probefahrt: am Handy/Tablet in einer Vollbild-Ebene mit dem Spiel darin – der Tipp auf „Probefahren“ ist das Antippen,
  // das der Browser für Vollbild verlangt (nach einem Seitenwechsel ginge es erst bei der nächsten Berührung).
  // Am Rechner wie bisher als eigene Seite.
  const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  let driveLock = null;
  function closeDrive() {
    const ov = $('drive');
    if (ov.classList.contains('hidden')) return;
    ov.classList.add('hidden');
    $('drive-frame').contentWindow.location.replace('about:blank');
    document.body.classList.remove('driving');
    try { if (driveLock) driveLock.release(); } catch (_) { /* egal */ }
    driveLock = null;
    try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (_) { /* egal */ }
    const fs = document.fullscreenElement || document.webkitFullscreenElement;
    const ex = document.exitFullscreen || document.webkitExitFullscreen;
    if (fs && ex) try { Promise.resolve(ex.call(document)).catch(() => {}); } catch (_) { /* egal */ }
    if (window.history.state && window.history.state.drive) window.history.back();
    draw();
  }
  $('btn-drive').addEventListener('click', () => {
    applyEdit();
    Custom.save(track);
    const url = `../?track=${track.id}`;
    if (!isTouch) { location.href = url; return; }
    const ov = $('drive');
    const req = ov.requestFullscreen || ov.webkitRequestFullscreen;
    ov.classList.remove('hidden');
    let fs = Promise.resolve();
    try { if (req) fs = Promise.resolve(req.call(ov, { navigationUI: 'hide' })).catch(() => {}); } catch (_) { /* kein Vollbild */ }
    document.body.classList.add('driving');
    // replace statt src: kein zusätzlicher Eintrag im Verlauf
    $('drive-frame').contentWindow.location.replace(new URL(`${url}&embed=1`, location.href).href);
    window.history.pushState({ drive: 1 }, '');
    fs.then(async () => {
      try { if (screen.orientation && screen.orientation.lock) await screen.orientation.lock('landscape'); } catch (_) { /* z. B. iPhone */ }
      try { if (navigator.wakeLock && !driveLock) driveLock = await navigator.wakeLock.request('screen'); } catch (_) { /* egal */ }
      $('drive-frame').focus();
    });
  });
  window.addEventListener('message', e => {
    if (e.origin === location.origin && e.data && e.data.baller === 'editor') closeDrive();
  });
  // Zurück-Taste des Handys schließt die Probefahrt statt den Editor zu verlassen
  window.addEventListener('popstate', () => { if (!$('drive').classList.contains('hidden')) closeDrive(); });
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'z' && document.activeElement.tagName !== 'INPUT') { e.preventDefault(); undo(); }
    if (e.key === 'Escape') closeSheets();
  });
  window.addEventListener('resize', () => def && draw());

  // ---------- Sprache ----------
  function applyLang() {
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-t]').forEach(el => { el.textContent = t(el.dataset.t); });
    document.querySelectorAll('[data-t-title]').forEach(el => { el.title = t(el.dataset.tTitle); });
    document.querySelectorAll('[data-lang]').forEach(b => b.classList.toggle('active', b.dataset.lang === lang));
    document.title = `Ballerfrens · ${t('title')}`;
    if (track) commit();
  }
  document.querySelectorAll('[data-lang]').forEach(b => b.addEventListener('click', () => {
    lang = b.dataset.lang; localStorage.setItem(LANG_KEY, lang); applyLang();
  }));

  // ---------- Start ----------
  applyLang();
  const q = new URLSearchParams(location.search);
  const code = q.get('code'), load = q.get('load');
  if (!open(q.get('id')) && !open(localStorage.getItem(LAST_KEY))) {
    const first = Custom.all()[0];
    if (!first || !open(first.id)) create();
  }
  // geteilter Link (?code=) oder „bearbeiten“ aus dem Spiel (?load=<Strecke>): Lade-Dialog mit Namensvorschlag
  if (code && Custom.decode(code)) openLoad('code', null, code);
  else if (load) openLoad(Custom.officials().some(d => d.id === load) ? 'official' : 'pool', load);
  if (code || load) window.history.replaceState(null, '', `?id=${track.id}`);
  $('btn-undo').disabled = !history.length;
  anim = requestAnimationFrame(loop);
})();
