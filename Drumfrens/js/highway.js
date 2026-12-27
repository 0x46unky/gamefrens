// Notenbahn (2D-Canvas mit Perspektive): drei oder fünf Spuren laufen von hinten auf die Trefferlinie zu.
// Dazu Bühne im Hintergrund (Lichtkegel, Publikum), Trefferblitze, Bewertungen, Punkte, Serie und Groove-Meter.
const Highway = (() => {
  // Spuren: 0 Hi-Hat, 1 Snare, 2 Bassdrum, 3 Tom, 4 Stand-Tom. ORDER = Reihenfolge von links nach rechts
  const ORDER = { 3: [0, 1, 2], 5: [0, 3, 1, 4, 2] };
  let NL = 3, order = ORDER[3];
  const COL = ['#f4b942', '#e8577e', '#4d8ef0', '#a77bf3', '#2ec4b6'];
  const LIGHT = ['#ffe3a3', '#ffb3c6', '#a9c8ff', '#dccbff', '#b5f2ea'];
  const SKIN = ['', '#ffd0dc', '', '#e6daff', '#cdf5ef'], DOT = ['', '#b8324f', '', '#6b3fc0', '#14877c'];   // Tom-Fell und Punkt
  const K = 2.6, P1 = 1 / (1 + K);
  let cv, c, w = 0, h = 0, dpr = 1;
  let geo = null, bgGrad = null, roadGrad = null, fadeGrad = null;
  // Qualität: 2 = volle Pixeldichte und Leuchten, 1 = Pixeldichte ≤ 1,5 ohne Weichzeichner-Schatten,
  // 0 = Pixeldichte 1, keine Lichtkegel, Publikum nur jede zweite Figur
  let q = 2;
  const pressT = Array(5).fill(-9), fx = [], pops = [], laneMiss = Array(5).fill(-9);
  let kickFlash = -9;
  let labels = { perfect: 'PERFECT', good: 'GOOD', ok: 'OK', miss: 'MISS', lanes: ['HI-HAT', 'SNARE', 'BASS', 'TOM', 'FLOOR'], keys: ['A', 'S', 'D', 'W', 'E'], combo: 'combo', score: 'Score', groove: 'Groove' };

  function init(canvas) { cv = canvas; c = cv.getContext('2d'); }
  function resize(cw, ch, ratio) {
    w = cw; h = ch; dpr = Math.min(ratio, q >= 2 ? 2 : q === 1 ? 1.5 : 1);
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    cv.style.width = w + 'px'; cv.style.height = h + 'px';
    const hitY = h - Math.max(64, Math.min(120, h * 0.15));
    const horY = Math.max(64, h * 0.12);
    const hw = NL === 5 ? Math.min(w * 0.44, (hitY - horY) * 0.92, 440) : Math.min(w * 0.44, (hitY - horY) * 0.62, 320);
    geo = { cx: w / 2, hitY, horY, hw };
    // Verläufe hängen nur von der Größe ab: einmal anlegen statt in jedem Bild
    bgGrad = c.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, '#0d0719'); bgGrad.addColorStop(0.6, '#1c1230'); bgGrad.addColorStop(1, '#150d26');
    roadGrad = c.createLinearGradient(0, yOf(1), 0, yOf(-0.16));
    roadGrad.addColorStop(0, 'rgba(21,13,38,.2)'); roadGrad.addColorStop(0.35, 'rgba(21,13,38,.88)'); roadGrad.addColorStop(1, 'rgba(28,18,48,.96)');
    fadeGrad = c.createLinearGradient(0, horY - 10, 0, horY + (hitY - horY) * 0.18);
    fadeGrad.addColorStop(0, 'rgba(13,7,25,1)'); fadeGrad.addColorStop(1, 'rgba(13,7,25,0)');
  }
  /** Weicher Schatten nur in höchster Qualität (auf schwachen Geräten sehr teuer). */
  const glow = (col, blur) => { if (q >= 2) { c.shadowColor = col; c.shadowBlur = blur; } };
  const noGlow = () => { if (q >= 2) c.shadowBlur = 0; };
  const pz = z => 1 / (1 + K * z);
  const yOf = z => geo.horY + (geo.hitY - geo.horY) * (pz(z) - P1) / (1 - P1);
  const xOf = (off, z) => geo.cx + off * geo.hw * pz(z);
  const laneOff = l => (2 * order.indexOf(l) + 1) / NL - 1;

  /** Spur zu einer Bildschirm-x-Position (Tippen). */
  function laneAt(x) {
    if (!geo) return 1;
    const i = Math.floor(((x - geo.cx) / geo.hw + 1) / 2 * NL);
    return order[Math.max(0, Math.min(NL - 1, i))];
  }

  function press(lane, now) { pressT[lane] = now; }
  /** Ereignis aus der Spiellogik anzeigen. */
  function event(ev, now) {
    if (ev.type === 'hit') {
      const n = (10 + (ev.judge === 'perfect' ? 10 : 0)) >> (q > 0 ? 0 : 1);
      for (let i = 0; i < n; i++) {
        const a = -Math.PI * (0.1 + Math.random() * 0.8), v = 90 + Math.random() * 220;
        fx.push({ lane: ev.lane, x: 0, y: 0, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: now, life: 0.35 + Math.random() * 0.3 });
      }
      pop({ lane: ev.lane, text: labels[ev.judge], judge: ev.judge, t: now, early: ev.dt < 0 });
      if (ev.lane === 2) kickFlash = now;
    } else if (ev.type === 'miss') {
      laneMiss[ev.lane] = now;
      pop({ lane: ev.lane, text: labels.miss, judge: 'miss', t: now });
    } else if (ev.type === 'extra') {
      laneMiss[ev.lane] = now;
    }
  }
  function reset() { fx.length = 0; pops.length = 0; pressT.fill(-9); laneMiss.fill(-9); kickFlash = -9; }

  // ---------- Hintergrund ----------
  function stage(T, beat, groove, now) {
    c.fillStyle = bgGrad; c.fillRect(0, 0, w, h);
    const bt = T / beat, pulse = Math.pow(1 - (bt - Math.floor(bt)), 3);
    const kf = Math.max(0, 1 - (now - kickFlash) / 0.25);
    if (q > 0) {
    c.save();
    c.globalCompositeOperation = 'lighter';
    const beams = [['#a77bf3', -0.25], ['#2ec4b6', 1.25], ['#e8577e', 0.12], ['#f4b942', 0.88]];
    beams.forEach(([col, fx0], i) => {
      if (i >= 2 && groove < 0.55) return;
      const x0 = w * fx0, ang = Math.sin(T * 0.6 + i * 1.7) * 0.35 + (fx0 < 0.5 ? 0.35 : -0.35);
      const len = h * 1.3, spread = 0.16;
      c.globalAlpha = (0.05 + groove * 0.1 + pulse * 0.05 + kf * 0.08) * (i >= 2 ? 0.8 : 1);
      const gr = c.createLinearGradient(x0, 0, x0 + Math.sin(ang) * len, Math.cos(ang) * len);
      gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = gr;
      c.beginPath(); c.moveTo(x0, -10);
      c.lineTo(x0 + Math.sin(ang - spread) * len, Math.cos(ang - spread) * len);
      c.lineTo(x0 + Math.sin(ang + spread) * len, Math.cos(ang + spread) * len);
      c.closePath(); c.fill();
    });
    c.restore();
    }
    // Publikum: Köpfe und Schultern, nicken im Takt, bei viel Groove Hände hoch
    const n = Math.ceil(w / 34) + 1, base = h + 6;
    c.fillStyle = '#0a0414';
    for (let i = q > 0 ? 0 : 1; i < n; i += q > 0 ? 1 : 2) {
      const x = i * 34 - 10 + (i % 2) * 8, ph = (i * 0.37) % 1;
      const bob = Math.max(0, Math.sin((bt + ph) * Math.PI * 2)) * 4 * (0.3 + groove);
      const y = base - 34 - (i % 3) * 6 - bob;
      c.beginPath(); c.arc(x, y, 11, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.ellipse(x, y + 30, 20, 20, 0, Math.PI, 0); c.fill();
      if (groove > 0.7 && (i * 7) % 3 === 0) {
        const up = 14 + Math.sin((bt + ph) * Math.PI) * 6;
        c.fillRect(x - 17, y + 4 - up, 5, up + 10);
        c.beginPath(); c.arc(x - 14.5, y + 4 - up, 4, 0, Math.PI * 2); c.fill();
      }
    }
  }

  // ---------- Bahn ----------
  function road(T, beat, look, groove, now) {
    const zb = -0.16, zt = 1;
    c.beginPath();
    c.moveTo(xOf(-1, zt), yOf(zt)); c.lineTo(xOf(1, zt), yOf(zt));
    c.lineTo(xOf(1, zb), yOf(zb)); c.lineTo(xOf(-1, zb), yOf(zb)); c.closePath();
    c.fillStyle = roadGrad; c.fill();
    // Spurfarben, ganz zart; Fehler färbt kurz rot
    for (let l = 0; l < NL; l++) {
      const o = laneOff(l), m = Math.max(0, 1 - (now - laneMiss[l]) / 0.3), p = Math.max(0, 1 - (now - pressT[l]) / 0.18);
      c.beginPath();
      c.moveTo(xOf(o - 1 / NL, zt), yOf(zt)); c.lineTo(xOf(o + 1 / NL, zt), yOf(zt));
      c.lineTo(xOf(o + 1 / NL, zb), yOf(zb)); c.lineTo(xOf(o - 1 / NL, zb), yOf(zb)); c.closePath();
      const lg = c.createLinearGradient(0, yOf(zt), 0, geo.hitY);
      lg.addColorStop(0, 'rgba(0,0,0,0)');
      lg.addColorStop(1, m > 0 ? `rgba(255,80,90,${(0.25 * m).toFixed(3)})` : hexA(COL[l], (0.06 + p * 0.22).toFixed(3)));
      c.fillStyle = lg; c.fill();
    }
    // Taktlinien
    const bt0 = Math.ceil((T - look * 0.16) / beat), bt1 = Math.floor((T + look) / beat);
    for (let b = bt0; b <= bt1; b++) {
      const z = (b * beat - T) / look;
      if (z < zb || z > zt) continue;
      const bar = ((b % 4) + 4) % 4 === 0;
      c.strokeStyle = bar ? 'rgba(167,123,243,.42)' : 'rgba(167,123,243,.14)';
      c.lineWidth = (bar ? 2.2 : 1) * pz(z);
      c.beginPath(); c.moveTo(xOf(-1, z), yOf(z)); c.lineTo(xOf(1, z), yOf(z)); c.stroke();
    }
    // Trennlinien und Ränder (Ränder leuchten mit dem Groove)
    c.lineWidth = 1.2;
    for (let i = 1; i < NL; i++) {
      const o = 2 * i / NL - 1;
      c.strokeStyle = 'rgba(167,123,243,.22)';
      c.beginPath(); c.moveTo(xOf(o, zt), yOf(zt)); c.lineTo(xOf(o, zb), yOf(zb)); c.stroke();
    }
    const rail = groove > 0.8 ? '#7bd389' : groove > 0.45 ? '#2ec4b6' : '#4a3870';
    c.strokeStyle = rail; c.lineWidth = 3;
    glow(rail, 8 + groove * 10);
    for (const o of [-1, 1]) { c.beginPath(); c.moveTo(xOf(o, zt), yOf(zt)); c.lineTo(xOf(o, zb), yOf(zb)); c.stroke(); }
    noGlow();
    // Trefferlinie
    c.strokeStyle = 'rgba(241,236,250,.5)'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(xOf(-1, 0), geo.hitY); c.lineTo(xOf(1, 0), geo.hitY); c.stroke();
  }

  function hexA(hex, a) {
    const v = parseInt(hex.slice(1), 16);
    return `rgba(${v >> 16},${(v >> 8) & 255},${v & 255},${a})`;
  }

  /** Trommelfelder an der Trefferlinie. */
  function pads(now, touch) {
    const lw = geo.hw * 2 / NL;
    for (let l = 0; l < NL; l++) {
      const x = xOf(laneOff(l), 0), y = geo.hitY, p = Math.max(0, 1 - (now - pressT[l]) / 0.15);
      const rx = lw * 0.4, ry = rx * 0.4;
      c.fillStyle = hexA(COL[l], 0.15 + p * 0.5);
      c.beginPath(); c.ellipse(x, y, rx * (1 + p * 0.08), ry * (1 + p * 0.08), 0, 0, Math.PI * 2); c.fill();
      c.strokeStyle = COL[l]; c.lineWidth = 3 + p * 2;
      glow(COL[l], 6 + p * 18);
      c.stroke(); noGlow();
      c.fillStyle = hexA('#f1ecfa', 0.75);
      c.font = `700 ${Math.max(10, Math.min(13, lw * 0.11))}px system-ui, sans-serif`;
      c.textAlign = 'center'; c.textBaseline = 'top';
      c.fillText(labels.lanes[l], x, y + ry + 6);
      if (!touch) {
        c.fillStyle = 'rgba(169,155,196,.8)';
        c.font = '600 11px system-ui, sans-serif';
        c.fillText(labels.keys[l], x, y + ry + 22);
      }
    }
  }

  /** Note zeichnen: Hi-Hat als Becken, Snare als Trommel, Bassdrum als breiter Balken. */
  function gem(n, z) {
    const s = pz(z), x = xOf(laneOff(n.lane), z), y = yOf(z), lw = geo.hw * 2 / NL * s;
    const col = COL[n.lane], a0 = c.globalAlpha;
    if (z < 0) c.globalAlpha = a0 * Math.max(0, 1 + z * 6);
    if (n.lane === 2) {
      const ww = lw * 0.86, hh = Math.max(4, lw * 0.16);
      c.fillStyle = col; glow(col, 8 * s);
      round(x - ww / 2, y - hh / 2, ww, hh, hh / 2); c.fill();
      noGlow();
      c.fillStyle = 'rgba(255,255,255,.55)'; round(x - ww / 2 + hh * 0.4, y - hh / 2 + 1.5 * s, ww - hh * 0.8, hh * 0.3, hh * 0.15); c.fill();
    } else {
      const ghost = n.kind === 'g', tom = 'tmf'.includes(n.kind), crash = n.kind === 'c', open = n.kind === 'o';
      const rx = lw * (crash ? 0.46 : ghost ? 0.26 : 0.38), ry = rx * (n.lane === 0 ? 0.34 : 0.46);
      if (ghost) c.globalAlpha *= 0.6;
      glow(col, 8 * s);
      c.fillStyle = col;
      c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); c.fill();
      noGlow();
      if (n.lane === 0) {   // Becken: Glanzring und Kuppe
        c.strokeStyle = 'rgba(255,255,255,.5)'; c.lineWidth = Math.max(1, 1.4 * s);
        c.beginPath(); c.ellipse(x, y, rx * 0.66, ry * 0.66, 0, 0, Math.PI * 2); c.stroke();
        c.fillStyle = open ? '#150d26' : LIGHT[0];
        c.beginPath(); c.ellipse(x, y, rx * (open ? 0.4 : 0.2), ry * (open ? 0.4 : 0.2), 0, 0, Math.PI * 2); c.fill();
        if (crash) {
          c.strokeStyle = '#fff'; c.lineWidth = 1.5 * s;
          for (let k = 0; k < 4; k++) { const a = k * Math.PI / 4; c.beginPath(); c.moveTo(x - Math.cos(a) * rx * 0.95, y - Math.sin(a) * ry * 0.95); c.lineTo(x + Math.cos(a) * rx * 0.95, y + Math.sin(a) * ry * 0.95); c.stroke(); }
        }
      } else {               // Trommel: helles Fell mit Rand
        c.fillStyle = tom ? SKIN[n.lane] : '#fff2f6';
        c.beginPath(); c.ellipse(x, y - ry * 0.12, rx * 0.72, ry * 0.62, 0, 0, Math.PI * 2); c.fill();
        if (tom) { c.fillStyle = DOT[n.lane]; c.beginPath(); c.ellipse(x, y - ry * 0.12, rx * 0.25, ry * 0.22, 0, 0, Math.PI * 2); c.fill(); }
      }
    }
    c.globalAlpha = a0;
  }
  function round(x, y, ww, hh, r) {
    c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + ww, y, x + ww, y + hh, r); c.arcTo(x + ww, y + hh, x, y + hh, r);
    c.arcTo(x, y + hh, x, y, r); c.arcTo(x, y, x + ww, y, r); c.closePath();
  }

  /** Bei fünf schmalen Spuren nur die neueste Bewertung je Spur zeigen. */
  function pop(p) {
    if (NL === 5) for (let i = pops.length - 1; i >= 0; i--) if (pops[i].lane === p.lane) pops.splice(i, 1);
    pops.push(p);
  }
  function effects(now) {
    const maxFont = geo.hw * 2 / NL / 5;   // „PERFEKT!“ bleibt in der Spur
    c.save();
    c.globalCompositeOperation = 'lighter';
    for (let i = fx.length - 1; i >= 0; i--) {
      const p = fx[i], a = (now - p.t);
      if (a > p.life) { fx.splice(i, 1); continue; }
      const x = xOf(laneOff(p.lane), 0) + p.vx * a, y = geo.hitY + p.vy * a + 380 * a * a;
      c.globalAlpha = 1 - a / p.life;
      c.fillStyle = LIGHT[p.lane];
      c.fillRect(x - 2, y - 2, 4, 4);
    }
    c.restore();
    for (let i = pops.length - 1; i >= 0; i--) {
      const p = pops[i], a = now - p.t;
      if (a > 0.6) { pops.splice(i, 1); continue; }
      const x = xOf(laneOff(p.lane), 0), y = geo.hitY - 36 - a * 50;
      c.globalAlpha = Math.min(1, (0.6 - a) / 0.25);
      c.font = `900 ${Math.min(maxFont, p.judge === 'perfect' ? 17 : 15)}px system-ui, sans-serif`;
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillStyle = '#150d26'; c.fillText(p.text, x + 1.5, y + 1.5);
      c.fillStyle = p.judge === 'perfect' ? '#7bd389' : p.judge === 'good' ? '#2ec4b6' : p.judge === 'ok' ? '#f4b942' : '#a99bc4';
      c.fillText(p.text, x, y);
      c.globalAlpha = 1;
    }
  }

  function hud(g, T, len, beat) {
    // Fortschritt ganz oben
    c.fillStyle = 'rgba(74,56,112,.6)'; c.fillRect(0, 0, w, 4);
    c.fillStyle = '#7bd389'; c.fillRect(0, 0, w * Math.max(0, Math.min(1, T / len)), 4);
    c.textBaseline = 'top'; c.textAlign = 'left';
    c.fillStyle = '#a99bc4'; c.font = '600 11px system-ui, sans-serif';
    c.fillText(labels.score.toUpperCase(), 12, 12);
    c.fillStyle = '#f1ecfa'; c.font = '800 24px system-ui, sans-serif';
    c.fillText(g.score.toLocaleString(labels.locale), 12, 25);
    // Multiplikator
    const mcol = ['#a99bc4', '#2ec4b6', '#f4b942', '#e8577e'][g.mult - 1];
    c.fillStyle = mcol; c.font = '900 20px system-ui, sans-serif';
    c.fillText('×' + g.mult, 12, 53);
    // Fortschritt zum nächsten Multiplikator
    if (g.mult < 4) {
      const k = (g.combo % 8) / 8;
      for (let i = 0; i < 8; i++) { c.fillStyle = i < k * 8 ? mcol : 'rgba(74,56,112,.8)'; c.fillRect(46 + i * 7, 59, 5, 10); }
    }
    // Serie in der Mitte oben
    if (g.combo >= 4) {
      const bt = T / beat, p = Math.pow(1 - (bt - Math.floor(bt)), 4);
      c.textAlign = 'center';
      c.font = `900 ${26 + p * 4}px system-ui, sans-serif`;
      c.fillStyle = '#150d26'; c.fillText(g.combo, w / 2 + 2, 14);
      c.fillStyle = g.combo >= 24 ? '#e8577e' : '#f1ecfa'; c.fillText(g.combo, w / 2, 12);
      c.font = '700 11px system-ui, sans-serif'; c.fillStyle = '#a99bc4';
      c.fillText(labels.combo.toUpperCase(), w / 2, 44 + p * 2);
    }
    // Groove-Meter links neben der Bahn
    const gx = Math.max(10, xOf(-1, 0) - 26), gy0 = geo.hitY, gy1 = geo.horY + (geo.hitY - geo.horY) * 0.35;
    const gh = gy0 - gy1;
    c.fillStyle = 'rgba(21,13,38,.8)'; round(gx, gy1, 12, gh, 6); c.fill();
    const gr = c.createLinearGradient(0, gy0, 0, gy1);
    gr.addColorStop(0, '#e8577e'); gr.addColorStop(0.5, '#f4b942'); gr.addColorStop(1, '#7bd389');
    c.fillStyle = gr; round(gx + 2, gy0 - (gh - 4) * g.groove - 2, 8, (gh - 4) * g.groove, 4); c.fill();
    c.save(); c.translate(gx + 6, gy1 - 8); c.rotate(-Math.PI / 2);
    c.fillStyle = '#a99bc4'; c.font = '700 10px system-ui, sans-serif'; c.textAlign = 'left'; c.textBaseline = 'middle';
    c.fillText(labels.groove.toUpperCase(), 0, 0);
    c.restore();
  }

  /** Einzählen vor dem ersten Takt (4 – 3 – 2 – 1). */
  function countIn(T, beat) {
    if (T >= 0 || T < -4 * beat) return;
    const n = Math.ceil(-T / beat), f = (-T / beat) % 1;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.globalAlpha = Math.min(1, f * 3);
    c.font = `900 ${60 + (1 - f) * 20}px system-ui, sans-serif`;
    c.fillStyle = '#150d26'; c.fillText(n, w / 2 + 3, h * 0.42 + 3);
    c.fillStyle = '#f1ecfa'; c.fillText(n, w / 2, h * 0.42);
    c.globalAlpha = 1;
  }

  /** Ein Bild. st: {game, t (Liedzeit), look (Vorlauf in s), now (s), touch}. */
  function draw(st) {
    if (!geo) return;
    const g = st.game, T = st.t, beat = 60 / g.song.bpm, now = st.now;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    stage(T, beat, g.groove, now);
    road(T, beat, st.look, g.groove, now);
    pads(now, st.touch);
    // Noten von hinten nach vorn
    const ch = g.chart;
    let lo = 0, hi = ch.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (ch[m].t < T - 0.2) lo = m + 1; else hi = m; }
    let end = lo;
    while (end < ch.length && ch[end].t <= T + st.look) end++;
    for (let i = end - 1; i >= lo; i--) {
      const n = ch[i];
      if (n.res && n.res !== 'miss') continue;
      const z = (n.t - T) / st.look;
      if (n.res === 'miss') { c.globalAlpha = 0.35; gem(n, z); c.globalAlpha = 1; } else gem(n, z);
    }
    // Horizont weich ausblenden
    c.fillStyle = fadeGrad; c.fillRect(xOf(-1, 1) - 20, geo.horY - 10, geo.hw * 2 * P1 + 40, (geo.hitY - geo.horY) * 0.18 + 10);
    effects(now);
    hud(g, T, st.len, beat);
    countIn(T, beat);
  }

  return {
    init, resize, draw,
    /** Spurenzahl des Lieds, 3 oder 5 (danach resize aufrufen). */
    set lanes(n) { NL = n === 5 ? 5 : 3; order = ORDER[NL]; },
    /** Qualitätsstufe setzen (danach resize aufrufen). */
    set quality(v) { q = v; }, get quality() { return q; }, press, event, reset, laneAt, COL, set labels(v) { labels = { ...labels, ...v }; } };
})();
