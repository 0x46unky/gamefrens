// Wortlisten: online laden, im localStorage zwischenspeichern, notfalls eingebaute Ersatzliste.
const Words = (() => {
  const CACHE_PREFIX = 'wordler.words.v1.';
  const CACHE_MAX_AGE = 30 * 24 * 60 * 60 * 1000; // 30 Tage

  const SOURCES = {
    en: {
      // Original-Wordle-Lösungsliste (2.315 Wörter) und zusätzlich erlaubte Rateversuche
      answers: 'https://gist.githubusercontent.com/cfreshman/a03ef2cba789d8cf00c08f767e0fad7b/raw/wordle-answers-alphabetical.txt',
      allowed: 'https://gist.githubusercontent.com/cfreshman/cdcdf777450c5b5301e439061d29694c/raw/wordle-allowed-guesses.txt',
    },
    de: {
      // Deutsche Wortliste nach Scrabble-Regeln (ohne Eigennamen) für die Eingabeprüfung
      words: 'https://raw.githubusercontent.com/enz/german-wordlist/main/words',
      // Häufigkeitsliste, damit nur gängige Wörter als Lösung gezogen werden
      frequency: 'https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/de/de_50k.txt',
    },
  };

  // Gängige, aber als Lösung unpassende Treffer (Anglizismen, Namen, Vulgäres)
  const DE_BLOCKLIST = new Set([
    // Anglizismen und Namen
    'count', 'nigel', 'ringo', 'media', 'board', 'green', 'quest', 'award', 'patch', 'pager',
    'spike', 'louis', 'chico', 'ghost', 'cloud', 'champ', 'pinot', 'espen', 'madam', 'dolly',
    'beach', 'power', 'first', 'lodge', 'bambi', 'fiona', 'milan', 'hindi', 'sioux', 'moses',
    'merle', 'lotte', 'padre', 'event', 'flyer',
    // Funktionswörter, die auch als Substantiv in der Liste stehen
    'seins', 'wenns', 'ihnen', 'heute', 'gehen', 'sehen', 'seine', 'denke', 'guter', 'halbe',
    'letzt', 'kluge', 'packe', 'passe', 'leibe', 'wolfe', 'atmen', 'teste',
    // Vulgäres und Abwertendes
    'titte', 'fotze', 'wichs', 'nutte', 'kacke', 'pisse', 'neger', 'tusse', 'lesbe',
  ]);
  const DE_FREQ_LIMIT = 30000;

  const FALLBACK = {
    en: ['apple', 'brave', 'crane', 'drink', 'eagle', 'flame', 'grape', 'house', 'index', 'joker',
      'knife', 'lemon', 'mango', 'night', 'ocean', 'piano', 'queen', 'river', 'stone', 'tiger',
      'ultra', 'voice', 'whale', 'young', 'zebra', 'bread', 'chair', 'dance', 'earth', 'fruit',
      'glass', 'heart', 'light', 'money', 'paint', 'plant', 'smile', 'sound', 'table', 'water'],
    de: ['apfel', 'birne', 'blume', 'brief', 'dampf', 'eimer', 'feder', 'flug', 'gabel', 'garten',
      'hafen', 'insel', 'kerze', 'klang', 'lampe', 'leder', 'mauer', 'nadel', 'nebel', 'ofen',
      'pferd', 'platz', 'quark', 'regen', 'sonne', 'stuhl', 'tasse', 'traum', 'vogel', 'wagen',
      'wolke', 'zange', 'zucker', 'bauer', 'fisch', 'hunde', 'katze', 'licht', 'musik', 'stern']
      .filter(w => w.length === 5),
  };

  const FIVE = /^[a-zäöü]{5}$/;

  async function fetchText(url) {
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return res.text();
  }

  const lines = text => text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);

  async function loadEnglish() {
    const [answersTxt, allowedTxt] = await Promise.all([
      fetchText(SOURCES.en.answers), fetchText(SOURCES.en.allowed),
    ]);
    const solutions = lines(answersTxt).map(w => w.toLowerCase()).filter(w => FIVE.test(w));
    const valid = new Set([...solutions, ...lines(allowedTxt).map(w => w.toLowerCase()).filter(w => FIVE.test(w))]);
    return { solutions, valid: [...valid] };
  }

  async function loadGerman() {
    const [wordsTxt, freqTxt] = await Promise.all([
      fetchText(SOURCES.de.words), fetchText(SOURCES.de.frequency),
    ]);
    const valid = new Set();
    const nouns = new Set();     // Substantive mit 5 Buchstaben (groß geschrieben)
    const allNouns = new Set();  // alle Substantive, für den Genitiv-Filter
    for (const w of lines(wordsTxt)) {
      const low = w.toLowerCase();
      const isNoun = /^[A-ZÄÖÜ]/.test(w);
      if (isNoun) allNouns.add(low);
      if (!FIVE.test(low)) continue;
      valid.add(low);
      if (isNoun) nouns.add(low);
    }
    // Genitiv- und s-Formen (z. B. "zuges" von "Zug") nicht als Lösung verwenden
    const isInflected = w => (w.endsWith('es') && allNouns.has(w.slice(0, -2)))
      || (w.endsWith('s') && allNouns.has(w.slice(0, -1)));
    const solutions = [];
    const seen = new Set();
    for (const line of lines(freqTxt).slice(0, DE_FREQ_LIMIT)) {
      const w = line.split(/\s+/)[0].toLowerCase();
      if (nouns.has(w) && !DE_BLOCKLIST.has(w) && !isInflected(w) && !seen.has(w)) {
        seen.add(w);
        solutions.push(w);
      }
    }
    return { solutions, valid: [...valid] };
  }

  function readCache(lang) {
    try {
      const data = JSON.parse(localStorage.getItem(CACHE_PREFIX + lang));
      if (data && Array.isArray(data.solutions) && data.solutions.length) return data;
    } catch (_) { /* defekter Cache wird ignoriert */ }
    return null;
  }

  function writeCache(lang, data) {
    try {
      localStorage.setItem(CACHE_PREFIX + lang, JSON.stringify({ ...data, ts: Date.now() }));
    } catch (_) { /* Speicher voll: dann eben ohne Cache */ }
  }

  /**
   * Liefert { solutions: string[], valid: Set|null, source: 'online'|'cache'|'fallback' }.
   * valid === null bedeutet: keine Eingabeprüfung möglich.
   */
  async function load(lang) {
    const cached = readCache(lang);
    if (cached && Date.now() - (cached.ts || 0) < CACHE_MAX_AGE) {
      return { solutions: cached.solutions, valid: new Set(cached.valid), source: 'cache' };
    }
    try {
      const data = lang === 'de' ? await loadGerman() : await loadEnglish();
      if (!data.solutions.length) throw new Error('empty list');
      writeCache(lang, data);
      return { solutions: data.solutions, valid: new Set(data.valid), source: 'online' };
    } catch (err) {
      console.warn('Wordler: loading word list failed', err);
      if (cached) return { solutions: cached.solutions, valid: new Set(cached.valid), source: 'cache' };
      return { solutions: FALLBACK[lang], valid: null, source: 'fallback' };
    }
  }

  const random = list => list[Math.floor(Math.random() * list.length)];

  return { load, random };
})();
