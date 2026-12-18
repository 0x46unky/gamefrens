// Texte Deutsch/Englisch. Elemente mit data-i18n bekommen den Text, data-i18n-placeholder/-title entsprechend.
const I18n = (() => {
  const T = {
    de: {
      tagline: 'Schwebegleiter-Rennen in Neon – 1 bis 8 Spieler.',
      board: 'Bestenliste', fastestLap: 'Schnellste Runde', boardEmpty: 'Noch keine Zeiten auf dieser Strecke.', boardLoading: 'Lade …',
      boardErr: 'Bestenliste gerade nicht erreichbar.', youRank: 'Dein Platz: {r} von {n} · {t}', youNone: 'Du hast hier noch keine Zeit.',
      player: 'Spieler', guest: 'Gast',
      loggedInAs: 'Du spielst als', playerCode: 'Spieler-Code',
      playerCodeHint: 'Bewahre diesen Code auf, um auf einem anderen Gerät zu spielen. Er gilt in allen Gamefrens-Spielen.',
      copy: 'Kopieren', codeCopied: 'Kopiert!', logout: 'Abmelden (als Gast spielen)',
      newPlayer: 'Neuer Spieler', namePlaceholder: 'Dein Name', create: 'Anlegen',
      haveCode: 'Du hast schon einen Spieler-Code (aus einem Gamefrens-Spiel)?', codePlaceholder: 'Spieler-Code', login: 'Anmelden',
      playAsGuest: 'Als Gast spielen (ohne Bestenliste)',
      privacy: 'Datenschutz: Für Spieler werden nur der gewählte Name und die Spielergebnisse gespeichert (Supabase, Frankfurt). Gäste spielen nur im Browser; in Mehrspieler-Räumen gehen nur Name, Lenkbefehle und Rennstand an die Mitspieler. Kein Tracking, keine Werbung.',
      errName: 'Der Name muss 2–20 Zeichen lang sein.', errTaken: 'Dieser Name ist schon vergeben.', errCode: 'Unbekannter Spieler-Code.',
      errNetwork: 'Keine Verbindung zur Bestenliste. Bitte später erneut versuchen.',
      boardGuest: 'Lege einen Spieler an, um in der Bestenliste zu erscheinen.', welcome: 'Willkommen, ',
      onlineRank: '{mode}: Platz {r} von {n}', onlineNo: 'Online-Bestenliste: oben über 👤 einen Spieler anlegen.',
      onlineOff: 'Bestenliste nicht erreichbar – wird später nachgetragen.', onlineSame: 'Online-Bestzeit nicht verbessert.',
      reset: 'Zurücksetzen', resetSure: 'Wirklich löschen?', soloShort: 'Solo',
      back: 'Zurück', chooseTrack: 'Strecke wählen', tapToPick: 'Antippen zum Fahren', picked: 'gewählt',
      f_jump: 'Schanze', f_gap: 'Lücke', f_norail: 'ohne Leitplanke', f_mines: 'Minen', f_ice: 'glatt', f_dusty: 'rutschig',
      track: 'Strecke', difficulty: 'Gegner', easy: 'Leicht', normal: 'Normal', hard: 'Schwer',
      steering: 'Steuerung', tilt: 'Neigung', touchCtl: 'Touch', keys: 'Tasten',
      soloRace: 'Solo-Rennen', timeTrial: 'Zeitfahren mit Geist', ttTitle: 'Zeitfahren', ttRecord: 'Rekord im Zeitfahren',
      ttNoGhost: 'Noch kein Geist – fahr eine Zeit vor!', ttGhostOf: 'Geist: {t}', ttSaved: 'Neuer Rekord – Geist gespeichert!',
      ttMissed: 'Geist um {d} verpasst', ttMissedOf: '{name} um {d} verpasst', ttBeat: '{name} um {d} geschlagen!', ttGhostOfName: 'Geist: {name} {t}',
      ghostMe: 'Meiner', ghostTop: 'Bester', ghostLoading: 'lade Geist …', ghostHas: 'deine Bestfahrt {t}', ghostInfoOf: '{name} · {t}',
      ghostNoneOnline: 'noch kein Geist online – deine Bestfahrt', ghostNoneYet: 'noch kein Geist – fahr eine Zeit vor',
      ghostPicked: '{name} ist jetzt dein Geist auf dieser Strecke', ghostPickTitle: 'Gegen diesen Geist fahren', total: 'Gesamt', ghost: 'Geist', delGhost: 'Geist löschen', vsTitle: 'Mehrspieler', yourName: 'Dein Name',
      createRoom: 'Raum erstellen', joinRoom: 'Beitreten', roomCode: 'Raumcode',
      ctlTilt: 'Handy neigen = lenken · Gas rechts unten, Bremse links unten · Gas zweimal tippen = Boost (ab Runde 2)',
      ctlZones: 'Joystick links = lenken · rechts Bremse oben, Gas darunter · Gas zweimal tippen = Boost (ab Runde 2)',
      ctlKeys: '← → lenken · ↑ Gas · ↓ bremsen · Leertaste = Boost (ab Runde 2) · Esc Pause',
      gasBtn: 'Gas', brakeBtn: 'Bremse', sensitivity: 'Empfindlichkeit', music: 'Musik', on: 'An', off: 'Aus', fullAt: 'voll bei {d}°', fallMsg: 'Absturz! Bergung …', mineMsg: 'Mine!',
      statSpd: 'Tempo', statAcc: 'Beschl.', statGrip: 'Griff', statArm: 'Panzer',
      tr_balanced: 'ausgewogen', tr_corners: 'Kurvenkünstler', tr_topspeed: 'Höchsttempo, träge', tr_sprinter: 'Sprinter – zieht schnell an',
      tr_armored: 'gepanzert – steckt viel ein', tr_nimble: 'leicht und wendig, empfindlich',
      bestTime: 'Bestzeit', bestLap: 'Beste Runde', none: '–',
      paused: 'Pause', resume: 'Weiter', quit: 'Zum Menü',
      room: 'Raum', copyLink: 'Link kopieren', copied: 'Kopiert!', start: 'Rennen starten', leave: 'Raum verlassen',
      fillBots: 'Freie Plätze mit Computer-Fahrern füllen',
      waitHost: 'Warte, bis {name} das Rennen startet …', needTwo: 'Warte auf mindestens einen Mitspieler …',
      busy: 'Es läuft gerade ein Rennen – du bist beim nächsten dabei.', spectating: 'Du schaust zu (Raum voll).',
      results: 'Ergebnis', watch: 'Zuschauen', standings: 'Zwischenstand', again: 'Nochmal', menu: 'Menü', backLobby: 'Zur Lobby',
      newBest: 'Neue Bestzeit!', retired: 'Ausgeschieden', racing: 'fährt noch …', gone: 'weg',
      lap: 'Runde', place: 'Platz', time: 'Zeit', energy: 'Energie',
      lapMsg: 'Runde {n}', finalLap: 'Letzte Runde!', finish: 'Ziel!', boostReady: 'Boost bereit!',
      boostHintTilt: 'Gas 2× tippen', boostHintKeys: 'Leertaste', pit: 'Box: Energie lädt',
      lowEnergy: 'Energie knapp – ab in die Box!', retiredMsg: 'Energie leer – ausgeschieden',
      go: 'LOS!', tiltFail: 'Kein Neigungssensor – Lenkung über Tippen.', tiltHold: 'Handy quer halten wie ein Lenkrad',
      hostLeft: 'Der Gastgeber ist weg.', connErr: 'Keine Verbindung zum Raum.', roomFull: 'Raum ist voll.',
      sound: 'Ton', fullscreen: 'Vollbild', playerN: '{n} Spieler', computer: 'Computer',
    },
    en: {
      tagline: 'Neon hover racing – 1 to 8 players.',
      board: 'Leaderboard', fastestLap: 'Fastest lap', boardEmpty: 'No times on this track yet.', boardLoading: 'Loading …',
      boardErr: 'Leaderboard unreachable right now.', youRank: 'Your rank: {r} of {n} · {t}', youNone: 'You have no time here yet.',
      player: 'Player', guest: 'Guest',
      loggedInAs: 'Playing as', playerCode: 'Player code',
      playerCodeHint: 'Keep this code to play on another device. It works in all Gamefrens games.',
      copy: 'Copy', codeCopied: 'Copied!', logout: 'Sign out (play as guest)',
      newPlayer: 'New player', namePlaceholder: 'Your name', create: 'Create',
      haveCode: 'Already have a player code (from any Gamefrens game)?', codePlaceholder: 'Player code', login: 'Sign in',
      playAsGuest: 'Play as guest (no leaderboard)',
      privacy: 'Privacy: For players, only the chosen name and game results are stored (Supabase, Frankfurt). Guests play entirely in the browser; in multiplayer rooms only the name, steering inputs and the race state are sent to the other players. No tracking, no ads.',
      errName: 'Name must be 2–20 characters.', errTaken: 'This name is already taken.', errCode: 'Unknown player code.',
      errNetwork: 'No connection to the leaderboard. Please try again later.',
      boardGuest: 'Create a player to appear on the leaderboard.', welcome: 'Welcome, ',
      onlineRank: '{mode}: rank {r} of {n}', onlineNo: 'Online leaderboard: create a player via 👤 at the top.',
      onlineOff: 'Leaderboard unreachable – will be sent later.', onlineSame: 'Online best not improved.',
      reset: 'Reset', resetSure: 'Really delete?', soloShort: 'Solo',
      back: 'Back', chooseTrack: 'Choose track', tapToPick: 'Tap to race here', picked: 'selected',
      f_jump: 'jump', f_gap: 'gap', f_norail: 'no rails', f_mines: 'mines', f_ice: 'icy', f_dusty: 'slippery',
      track: 'Track', difficulty: 'Rivals', easy: 'Easy', normal: 'Normal', hard: 'Hard',
      steering: 'Controls', tilt: 'Tilt', touchCtl: 'Touch', keys: 'Keys',
      soloRace: 'Solo race', timeTrial: 'Time trial with ghost', ttTitle: 'Time trial', ttRecord: 'Time trial record',
      ttNoGhost: 'No ghost yet – set a time!', ttGhostOf: 'Ghost: {t}', ttSaved: 'New record – ghost saved!',
      ttMissed: 'Missed the ghost by {d}', ttMissedOf: 'Missed {name} by {d}', ttBeat: 'Beat {name} by {d}!', ttGhostOfName: 'Ghost: {name} {t}',
      ghostMe: 'Mine', ghostTop: 'Best', ghostLoading: 'loading ghost …', ghostHas: 'your best run {t}', ghostInfoOf: '{name} · {t}',
      ghostNoneOnline: 'no ghost online yet – your best run', ghostNoneYet: 'no ghost yet – set a time',
      ghostPicked: '{name} is now your ghost on this track', ghostPickTitle: 'Race against this ghost', total: 'Total', ghost: 'Ghost', delGhost: 'Delete ghost', vsTitle: 'Multiplayer', yourName: 'Your name',
      createRoom: 'Create room', joinRoom: 'Join', roomCode: 'Room code',
      ctlTilt: 'Tilt phone = steer · throttle bottom right, brake bottom left · double tap throttle = boost (from lap 2)',
      ctlZones: 'Joystick on the left = steer · on the right brake at the top, throttle below · double tap throttle = boost (from lap 2)',
      ctlKeys: '← → steer · ↑ throttle · ↓ brake · space = boost (from lap 2) · Esc pause',
      gasBtn: 'Gas', brakeBtn: 'Brake', sensitivity: 'Sensitivity', music: 'Music', on: 'On', off: 'Off', fullAt: 'full at {d}°', fallMsg: 'Crashed! Recovering …', mineMsg: 'Mine!',
      statSpd: 'Speed', statAcc: 'Accel.', statGrip: 'Grip', statArm: 'Armor',
      tr_balanced: 'balanced', tr_corners: 'cornering ace', tr_topspeed: 'top speed, sluggish', tr_sprinter: 'sprinter – quick off the line',
      tr_armored: 'armored – takes a beating', tr_nimble: 'light and agile, fragile',
      bestTime: 'Best time', bestLap: 'Best lap', none: '–',
      paused: 'Paused', resume: 'Resume', quit: 'Quit to menu',
      room: 'Room', copyLink: 'Copy link', copied: 'Copied!', start: 'Start race', leave: 'Leave room',
      fillBots: 'Fill empty slots with computer racers',
      waitHost: 'Waiting for {name} to start the race …', needTwo: 'Waiting for at least one more player …',
      busy: 'A race is running – you will join the next one.', spectating: 'You are watching (room full).',
      results: 'Results', watch: 'Spectate', standings: 'Standings', again: 'Race again', menu: 'Menu', backLobby: 'Back to lobby',
      newBest: 'New best time!', retired: 'Retired', racing: 'still racing …', gone: 'left',
      lap: 'Lap', place: 'Place', time: 'Time', energy: 'Energy',
      lapMsg: 'Lap {n}', finalLap: 'Final lap!', finish: 'Finish!', boostReady: 'Boost ready!',
      boostHintTilt: 'double tap throttle', boostHintKeys: 'space', pit: 'Pit: recharging',
      lowEnergy: 'Low energy – go to the pit!', retiredMsg: 'Out of energy – retired',
      go: 'GO!', tiltFail: 'No tilt sensor – steering by tapping.', tiltHold: 'Hold the phone sideways like a wheel',
      hostLeft: 'The host has left.', connErr: 'Could not connect to the room.', roomFull: 'Room is full.',
      sound: 'Sound', fullscreen: 'Fullscreen', playerN: '{n} players', computer: 'Computer',
    },
  };
  let lang = localStorage.getItem('turbo.lang') || ((navigator.language || 'de').startsWith('de') ? 'de' : 'en');

  function t(key, vars) {
    let s = (T[lang] && T[lang][key]) ?? T.de[key] ?? key;
    if (vars) for (const k in vars) s = s.replace(`{${k}}`, vars[k]);
    return s;
  }

  function apply(root = document) {
    document.documentElement.lang = lang;
    root.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
    root.querySelectorAll('[data-i18n-placeholder]').forEach(el => { el.placeholder = t(el.dataset.i18nPlaceholder); });
    root.querySelectorAll('[data-i18n-title]').forEach(el => { el.title = t(el.dataset.i18nTitle); });
    root.querySelectorAll('[data-lang]').forEach(b => b.classList.toggle('active', b.dataset.lang === lang));
  }

  function set(l) {
    lang = l === 'en' ? 'en' : 'de';
    localStorage.setItem('turbo.lang', lang);
    apply();
  }

  return { t, apply, set, get lang() { return lang; } };
})();
