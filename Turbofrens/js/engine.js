// Fahrphysik, Runden, Energie, Computer-Fahrer. Ohne DOM (läuft auch in Node).
// Koordinaten: x nach rechts, y nach unten; Richtung h im Bogenmaß (0 = nach rechts, positiv = im Uhrzeigersinn).
const Engine = (() => {
  const T = typeof Tracks !== 'undefined' ? Tracks : require('./tracks.js');

  const DT = 1 / 60;
  const RULES = {
    vmax: 620,          // Höchsttempo (Einheiten/s)
    acc: 430,           // Beschleunigung aus dem Stand
    brake: 720,         // Verzögerung beim Bremsen
    drag: 1.4,          // Abbau von Übertempo (je s)
    boostV: 900, boostTime: 1.1, boostCost: 16,
    dashV: 960, dashTime: 0.9,
    turnLow: 2.6, turnHigh: 1.75, brakeTurn: 1.35,
    grip: 7, brakeGrip: 2.4,
    radius: 13,
    wallBounce: 0.35, wallDmg: 0.018, scrape: 0.9, scrapeDmg: 0.6,
    coast: 0.22,        // Ausrollen ohne Gas (je s, plus 20 Einheiten/s²)
    carDmg: 0.008,
    pitRate: 35,
    countdown: 3,
  };
  const turnRate = v => {
    const k = Math.min(1, Math.max(0, v / RULES.vmax));
    return (RULES.turnLow + (RULES.turnHigh - RULES.turnLow) * k) * Math.min(1, 0.25 + v / 160);
  };

  const COLORS = ['#7bd389', '#e8577e', '#f4b942', '#4d8ef0', '#a77bf3', '#f08a4b', '#2ec4b6', '#e6dcf7'];
  const BOT_NAMES = ['Nova', 'Blitz', 'Komet', 'Vega', 'Pixel', 'Zirkon', 'Orbit', 'Quasar', 'Funke', 'Neon'];
  const DIFF = { easy: [0.86, 0.92], normal: [0.92, 0.985], hard: [0.98, 1.03] };

  function rng(seed) {
    let s = seed >>> 0 || 1;
    return () => {
      s = (s + 0x6D2B79F5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a));
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  const trackCache = {};
  function track(id) {
    if (!trackCache[id]) {
      trackCache[id] = T.buildTrack(T.get(id), { rate: turnRate, margin: 0.78, brake: RULES.brake * 0.8 });
    }
    return trackCache[id];
  }

  /**
   * Rennen anlegen.
   * entries: [{ id, name, human, local }] in Startreihenfolge (Index 0 = Pole). Fehlende Plätze bis 8 werden
   * mit Computer-Fahrern aufgefüllt, wenn fill = true.
   */
  function createRace({ trackId = 'neon', entries, seed = 1, difficulty = 'normal', fill = true, laps, startBack = false }) {
    const tr = track(trackId);
    const R = rng(seed);
    const list = entries.slice(0, 8);
    let b = 0;
    const names = BOT_NAMES.slice().sort(() => R() - 0.5);
    while (fill && list.length < 8) list.push({ id: 'bot' + b, name: names[b++], human: false, local: true });
    if (startBack) list.sort((a, c) => (a.human ? 1 : 0) - (c.human ? 1 : 0));   // Menschen nach hinten
    const [s0, s1] = DIFF[difficulty] || DIFF.normal;
    const race = {
      track: tr, laps: laps || tr.laps, time: -RULES.countdown, steps: 0, cars: [], events: [], seed,
      over: false,
    };
    // Farben: vorgegebene behalten, die übrigen der Reihe nach vergeben
    const used = new Set(list.map(e => e.color).filter(Boolean));
    const free = COLORS.filter(c => !used.has(c));
    for (const e of list) if (!e.color) e.color = free.shift() || COLORS[0];
    list.forEach((e, k) => {
      // Startaufstellung hinter der Linie, zwei Reihen versetzt
      const row = k >> 1, side = k & 1 ? 1 : -1;
      const back = 40 + row * 46 + (k & 1) * 18;
      const i = (tr.n - Math.round(back / tr.step)) % tr.n;
      const lat = side * 34;
      const car = {
        id: e.id, name: e.name, human: !!e.human, local: e.local !== false, slot: k,
        color: e.color,
        x: tr.X[i] + tr.NX[i] * lat, y: tr.Y[i] + tr.NY[i] * lat,
        h: Math.atan2(tr.TY[i], tr.TX[i]), vx: 0, vy: 0, vf: 0,
        idx: i, lat, lap: -1, s: 0, prog: 0,
        energy: 100, boostT: 0, dashT: 0, wallT: 0, inPit: false,
        steer: 0, brake: false, boost: false,
        finished: false, finishTime: 0, retired: false,
        lapStart: 0, lapTimes: [], bestLap: 0,
        place: k + 1,
        ai: e.human ? null : makeAi(R, s0, s1),
        auto: null,          // Autopilot nach dem Ziel
      };
      updateTrackPos(race, car);
      race.cars.push(car);
    });
    return race;
  }

  function makeAi(R, s0, s1) {
    return {
      skill: s0 + (s1 - s0) * R(),
      lane: (R() - 0.5) * 60, laneT: 0, wantLane: 0,
      boostChance: 0.3 + R() * 0.5,
      rubber: 1, r: R,
    };
  }

  function updateTrackPos(race, car) {
    const tr = race.track;
    const prev = car.idx;
    const i = T.locate(tr, car.x, car.y, prev);
    const dx = car.x - tr.X[i], dy = car.y - tr.Y[i];
    car.idx = i;
    car.lat = dx * tr.NX[i] + dy * tr.NY[i];
    car.s = i * tr.step + dx * tr.TX[i] + dy * tr.TY[i];
    // Zielübergang
    if (prev > tr.n * 0.75 && i < tr.n * 0.25) crossLine(race, car, 1);
    else if (prev < tr.n * 0.25 && i > tr.n * 0.75) car.lap--;
    car.prog = car.lap * tr.len + car.s;
  }

  function crossLine(race, car, dir) {
    car.lap += dir;
    if (car.lap > car.maxLap || car.maxLap === undefined) {
      car.maxLap = car.lap;
      if (car.lap >= 1 && !car.finished) {
        const lt = race.time - car.lapStart;
        car.lapTimes.push(lt);
        if (!car.bestLap || lt < car.bestLap) car.bestLap = lt;
      }
      car.lapStart = race.time;
      if (car.lap >= race.laps && !car.finished && !car.retired) {
        car.finished = true;
        car.finishTime = race.time;
        race.events.push({ type: 'finish', car });
      } else if (car.lap >= 1 && !car.finished) {
        race.events.push({ type: car.lap === race.laps - 1 ? 'final' : 'lap', car });
      }
    }
  }

  // ---------- Computer-Fahrer ----------
  function aiInput(race, car, ai, cars) {
    const tr = race.track, n = tr.n;
    const v = Math.max(car.vf, 80);
    ai.laneT -= DT;
    if (ai.laneT <= 0) {
      ai.laneT = 1.5 + ai.r() * 3;
      ai.wantLane = (ai.r() - 0.5) * tr.width * 0.55;
    }
    let want = ai.wantLane;
    // Box bei wenig Energie (ab Runde 2 bzw. wenn knapp)
    const toPit = (tr.pit.i0 - car.idx + n) % n;
    if (car.energy < 55 && (toPit < 160 || (car.idx >= tr.pit.i0 && car.idx <= tr.pit.i1))) want = tr.pit.lat0 + 22;
    // Vorausfahrenden ausweichen
    for (const o of cars) {
      if (o === car || o.retired) continue;
      const d = (o.idx - car.idx + n) % n;
      if (d > 0 && d < 12 && Math.abs(o.lat - car.lat) < 28 && o.vf < car.vf + 30) {
        want = o.lat + (o.lat > 0 || (o.lat > -40 && ai.r() < 0.5) ? -40 : 40);
        break;
      }
    }
    want = clamp(want, -tr.width / 2 + 22, tr.width / 2 - 22);
    ai.lane += clamp(want - ai.lane, -90 * DT, 90 * DT);
    const look = Math.round((50 + v * 0.3) / tr.step);
    const j = (car.idx + look) % n;
    const tx = tr.X[j] + tr.NX[j] * ai.lane, ty = tr.Y[j] + tr.NY[j] * ai.lane;
    const diff = wrapA(Math.atan2(ty - car.y, tx - car.x) - car.h);
    car.steer = clamp(diff * 3.2, -1, 1);
    // Tempo-Profil kurz voraus
    let vs = Infinity;
    for (let k = 2; k <= 10; k += 2) vs = Math.min(vs, tr.vsafe[(car.idx + k) % n]);
    const top = RULES.vmax * ai.skill * ai.rubber;
    car.brake = car.vf > Math.min(vs * (0.92 + ai.skill * 0.1), top * 1.6) + 15;
    car.topMul = ai.skill * ai.rubber;
    car.gas = true;
    // Boost auf langen Geraden
    car.boost = false;
    if (car.lap >= 1 && car.energy > 50 && car.boostT <= 0 && ai.r() < ai.boostChance * DT) {
      let ok = true;
      for (let k = 0; k < 90; k += 6) if (tr.vsafe[(car.idx + k) % n] < RULES.boostV) { ok = false; break; }
      car.boost = ok;
    }
  }

  // ---------- Schritt ----------
  function stepCar(race, car) {
    const tr = race.track;
    if (car.retired) {
      car.vx *= Math.exp(-2.5 * DT); car.vy *= Math.exp(-2.5 * DT);
      car.x += car.vx * DT; car.y += car.vy * DT;
      car.vf = Math.hypot(car.vx, car.vy);
      return;
    }
    const fx = Math.cos(car.h), fy = Math.sin(car.h);
    let vf = car.vx * fx + car.vy * fy;
    let vl = -car.vx * fy + car.vy * fx;
    const brake = car.brake && race.time > 0;
    // Boost
    if (car.boost && car.lap >= 1 && car.boostT <= 0 && car.energy > RULES.boostCost + 1 && !car.finished) {
      car.energy -= RULES.boostCost;
      car.boostT = RULES.boostTime;
      race.events.push({ type: 'boost', car });
    }
    car.boost = false;
    let target = RULES.vmax * (car.topMul || 1);
    if (car.boostT > 0) { target = Math.max(target, RULES.boostV); car.boostT -= DT; }
    if (car.dashT > 0) { target = Math.max(target, RULES.dashV); car.dashT -= DT; }
    if (race.time < 0) target = 0;
    const gas = car.gas || car.boostT > 0 || car.dashT > 0;
    if (brake) vf = Math.max(0, vf - RULES.brake * DT);
    else if (!gas) vf = Math.max(0, vf - (vf * RULES.coast + 20) * DT);
    else if (vf < target) {
      const extra = car.boostT > 0 || car.dashT > 0 ? 3 : 1;
      vf = Math.min(target, vf + RULES.acc * extra * DT * Math.max(0.12, 1 - vf / target));
    } else vf -= (vf - target) * RULES.drag * DT;
    if (vf < 0) vf *= 0.9;
    // Lenken
    car.h = wrapA(car.h + car.steer * turnRate(vf) * (brake ? RULES.brakeTurn : 1) * DT);
    vl *= Math.exp(-(brake ? RULES.brakeGrip : RULES.grip) * DT);
    const nfx = Math.cos(car.h), nfy = Math.sin(car.h);
    // Geschwindigkeit bleibt beim Lenken erhalten; der Seitenanteil baut sich über die Haftung ab
    car.vx = fx * vf - fy * vl;
    car.vy = fy * vf + fx * vl;
    // neu in Fahrtrichtung zerlegen, damit der Seitenanteil (Drift) entsteht
    const vf2 = car.vx * nfx + car.vy * nfy;
    car.vf = vf2;
    car.x += car.vx * DT;
    car.y += car.vy * DT;
    updateTrackPos(race, car);
    // Leitplanken
    const lim = tr.width / 2 - RULES.radius;
    car.wallT -= DT;
    if (Math.abs(car.lat) > lim) {
      const sg = Math.sign(car.lat), i = car.idx;
      const nx = tr.NX[i] * sg, ny = tr.NY[i] * sg;
      const over = Math.abs(car.lat) - lim;
      car.x -= nx * over; car.y -= ny * over;
      car.lat = sg * lim;
      const vn = car.vx * nx + car.vy * ny;
      if (vn > 0) {
        car.vx -= nx * vn * (1 + RULES.wallBounce);
        car.vy -= ny * vn * (1 + RULES.wallBounce);
        const dmg = vn * RULES.wallDmg;
        if (vn > 60) {
          car.energy -= dmg;
          // Nase zur Strecke drehen
          const tang = Math.atan2(tr.TY[i], tr.TX[i]);
          car.h = wrapA(car.h + wrapA(tang - car.h) * Math.min(0.6, vn / 500));
          if (car.wallT <= 0) race.events.push({ type: 'wall', car, power: vn });
          car.wallT = 0.25;
        }
      }
      // Schleifen bremst und kostet etwas Energie
      car.vx *= 1 - RULES.scrape * DT;
      car.vy *= 1 - RULES.scrape * DT;
      car.energy -= RULES.scrapeDmg * DT;
    }
    // Box
    const p = tr.pit;
    car.inPit = car.idx >= p.i0 && car.idx <= p.i1 && car.lat < p.lat1 && race.time > 0;
    if (car.inPit) car.energy = Math.min(100, car.energy + RULES.pitRate * DT);
    // Beschleunigerfelder
    for (const d of tr.dash) {
      const di = (car.idx - d.i + tr.n) % tr.n;
      if (di < d.len && Math.abs(car.lat - d.lat) < 22) {
        if (car.dashT <= 0.6) race.events.push({ type: 'dash', car });
        car.dashT = RULES.dashTime;
      }
    }
    if (car.energy <= 0 && !car.finished) {
      car.energy = 0;
      car.retired = true;
      race.events.push({ type: 'retire', car });
    }
  }

  function collide(race, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy, min = RULES.radius * 2;
    if (d2 >= min * min || d2 === 0) return;
    const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, over = min - d;
    const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;     // > 0: aufeinander zu
    const moveA = a.local && !a.retired, moveB = b.local && !b.retired;
    const wa = moveA && moveB ? 0.5 : moveA ? 1 : 0, wb = moveA && moveB ? 0.5 : moveB ? 1 : 0;
    a.x -= nx * over * wa; a.y -= ny * over * wa;
    b.x += nx * over * wb; b.y += ny * over * wb;
    if (rel > 0) {
      const imp = rel * 1.4;      // Rückprall 0,4
      a.vx -= nx * imp * wa; a.vy -= ny * imp * wa;
      b.vx += nx * imp * wb; b.vy += ny * imp * wb;
      if (rel > 30) {
        if (moveA) a.energy -= rel * RULES.carDmg;
        if (moveB) b.energy -= rel * RULES.carDmg;
        race.events.push({ type: 'bump', a, b, power: rel });
      }
    }
  }

  /** Einen festen Schritt rechnen. inputFor(car) liefert für lokale Menschen { steer, brake, boost }. */
  function step(race, inputFor) {
    const cars = race.cars;
    race.time += DT;
    race.steps++;
    // Gummiband: Computer-Fahrer weit vor dem besten Menschen werden etwas langsamer, weit dahinter schneller
    let lead = -Infinity;
    for (const c of cars) if (c.human && !c.retired) lead = Math.max(lead, c.prog);
    for (const c of cars) {
      if (!c.local) continue;
      if (c.ai) {
        if (lead > -Infinity) {
          const gap = c.prog - lead;
          c.ai.rubber = gap > 900 ? 0.95 : gap < -1500 ? 1.04 : 1;
        }
        aiInput(race, c, c.ai, cars);
      } else if (c.finished || c.retired) {
        // Autopilot nach dem Ziel
        if (!c.auto) c.auto = makeAi(rng(race.seed + c.slot), 0.8, 0.82);
        aiInput(race, c, c.auto, cars);
      } else if (inputFor) {
        const inp = inputFor(c);
        c.steer = clamp(inp.steer || 0, -1, 1);
        c.brake = !!inp.brake;
        c.gas = !!inp.gas;
        c.boost = !!inp.boost;
        c.topMul = 1;
      }
      stepCar(race, c);
    }
    for (let i = 0; i < cars.length; i++) {
      for (let j = i + 1; j < cars.length; j++) {
        if (cars[i].local || cars[j].local) collide(race, cars[i], cars[j]);
      }
    }
    rank(race);
  }

  function rank(race) {
    const order = race.cars.slice().sort((a, b) =>
      (a.finished !== b.finished ? (a.finished ? -1 : 1)
        : a.finished ? a.finishTime - b.finishTime
          : a.retired !== b.retired ? (a.retired ? 1 : -1)
            : b.prog - a.prog));
    order.forEach((c, k) => { c.place = k + 1; });
    return order;
  }

  /** Rundenanzeige 1…laps */
  const lapOf = (race, car) => Math.max(1, Math.min(race.laps, car.lap + 1));
  const kmh = v => Math.round(Math.abs(v) * 0.75);

  return { DT, RULES, COLORS, track, createRace, step, rank, lapOf, kmh, rng, wrapA, turnRate, updateTrackPos };
})();
if (typeof module !== 'undefined') module.exports = Engine;
