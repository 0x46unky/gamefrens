// Ergebnisbild: Schmidti (lange braune Haare unterm Helm) steht neben seinem Rad. Je mehr Stürze, desto mehr Pflaster, Verbände, Gips und Krücken –
// und desto kaputter das Rad (Kratzer, verbogener Lenker, Acht im Vorderrad, Kette ab, Platten, Panzertape, Rad ab).
// Gezeichnet mit Canvas 2D, leicht animiert (Sternchen, Wackeln), solange das Ergebnis sichtbar ist.
const Portrait = (() => {
  const W = 260, H = 190, GY = 172;
  const C = {
    frame: '#7bd389', frame2: '#4f9e5c', jersey: '#e8577e', pants: '#3a2c5a', skin: '#f2c6a0', helmet: '#f4b942',
    shoe: '#1c1230', tire: '#2b2233', rim: '#cfc6e0', spoke: '#a99bc4', bar: '#2b2233', cast: '#f6f3ee', castLine: '#cfc8bd',
    plaster: '#e8c08a', sling: '#4d8ef0', tape: '#9a9aa8', mud: '#6e4c33', hair: '#7a4a26', hair2: '#5a341a', bruise: '#7a4a9a', star: '#f4b942',
  };
  let raf = 0;

  /** Stufe 0–7 aus der Zahl der Stürze. */
  const level = crashes => Math.max(0, Math.min(7, crashes | 0));

  function line(c, pts, w, col) {
    c.beginPath();
    c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
    c.lineWidth = w; c.strokeStyle = col; c.lineCap = 'round'; c.lineJoin = 'round'; c.stroke();
  }
  function disc(c, x, y, r, col) { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fillStyle = col; c.fill(); }
  function rrect(c, x, y, w, h, r, col) {
    c.beginPath();
    c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
    c.fillStyle = col; c.fill();
  }
  function star(c, x, y, r, rot, col) {
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = rot + i * Math.PI / 5 - Math.PI / 2, rr = i % 2 ? r * 0.45 : r;
      c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    c.closePath(); c.fillStyle = col; c.fill();
  }

  // ---------- Rad (Seitenansicht, nach rechts; Ursprung = Hinterradnabe) ----------
  function wheel(c, x, y, R, o = {}) {
    c.save();
    c.translate(x, y);
    if (o.taco) { c.rotate(0.12); c.scale(0.68, 1); }
    if (o.flat) {
      // platter Reifen: unten breit gedrückt
      c.beginPath(); c.ellipse(0, 4, R + 3, R - 4, 0, 0, Math.PI * 2);
      c.lineWidth = 6; c.strokeStyle = C.tire; c.stroke();
      c.beginPath(); c.ellipse(0, 6, R - 4, R - 9, 0, 0, Math.PI * 2);
      c.lineWidth = 2; c.strokeStyle = C.rim; c.stroke();
      rrect(c, -R - 5, -2, 7, 6, 1.5, C.plaster);   // Flicken
      c.restore();
      return;
    }
    c.beginPath(); c.arc(0, 0, R - 3, 0, Math.PI * 2);
    c.lineWidth = 6; c.strokeStyle = C.tire; c.stroke();
    c.beginPath(); c.arc(0, 0, R - 7, 0, Math.PI * 2);
    c.lineWidth = 2; c.strokeStyle = C.rim; c.stroke();
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4 + (o.spin || 0);
      if (o.taco && (i === 1 || i === 5)) {   // gerissene Speichen stehen ab
        line(c, [[Math.cos(a) * 4, Math.sin(a) * 4], [Math.cos(a + 0.5) * (R + 4), Math.sin(a + 0.5) * (R + 4)]], 1, C.spoke);
        continue;
      }
      line(c, [[0, 0], [Math.cos(a) * (R - 7), Math.sin(a) * (R - 7)]], 1, C.spoke);
    }
    disc(c, 0, 0, 3, C.bar);
    if (o.mud) for (const [a, r] of [[0.4, 3], [2.2, 2.5], [3.9, 3.5], [5.2, 2]]) disc(c, Math.cos(a) * (R - 3), Math.sin(a) * (R - 3), r, C.mud);
    c.restore();
  }

  function bike(c, L, t) {
    const R = 27;
    const RH = [0, 0], FH = [88, 0], BB = [36, 3], ST = [28, -41], HT = [74, -43], HB = [80, -29], BAR = [70, -53];
    c.save();
    c.translate(34, GY - R);
    if (L >= 7) {
      // Vorderrad ab: liegt daneben, die Gabel steckt im Boden
      c.save(); c.translate(112, R - 4); c.scale(1, 0.22); wheel(c, 0, 0, R, { mud: true }); c.restore();
      c.rotate(Math.asin((R - 2) / 88));
    }
    if (L === 5 || L === 6) c.rotate(0.04);   // Platten hinten: Rad sackt nach hinten ab
    wheel(c, RH[0], RH[1] + (L >= 5 ? 0 : 0), R, { flat: L >= 5, mud: L >= 1 });
    if (L < 7) wheel(c, FH[0], FH[1], R, { taco: L >= 3, mud: L >= 1 });

    // Kette
    disc(c, BB[0], BB[1], 7, '#574384');
    if (L >= 4) {
      c.beginPath(); c.moveTo(BB[0] - 2, BB[1] + 7);
      c.quadraticCurveTo(18, R + 8 + Math.sin(t * 2) * 1.5, 2, 5);
      c.lineWidth = 1.5; c.strokeStyle = '#8a8296'; c.stroke();
    } else {
      line(c, [[BB[0], BB[1] - 7], [0, -4]], 1.5, '#8a8296');
      line(c, [[BB[0], BB[1] + 7], [0, 4]], 1.5, '#8a8296');
    }
    // Rahmen
    line(c, [RH, BB], 3.5, C.frame2);
    line(c, [RH, ST], 3, C.frame2);
    line(c, [BB, ST], 5, C.frame);
    if (L >= 6) {
      // Oberrohr gebrochen, mit Panzertape geflickt
      const mid = [(ST[0] + HT[0]) / 2, (ST[1] + HT[1]) / 2];
      line(c, [ST, [mid[0] - 3, mid[1] + 2]], 5, C.frame);
      line(c, [[mid[0] + 3, mid[1] - 2], HT], 5, C.frame);
      c.save(); c.translate(mid[0], mid[1]); c.rotate(0.3);
      rrect(c, -7, -5, 14, 10, 2, C.tape);
      line(c, [[-7, -1], [7, 1]], 1, '#77778a');
      c.restore();
    } else line(c, [ST, HT], 5, C.frame);
    line(c, [BB, HB], 6, C.frame);
    // Gabel (ab Stufe 6 geknickt)
    if (L >= 6) line(c, [HB, [90, -16], FH], 4, C.bar);
    else line(c, [HB, FH], 4, C.bar);
    // Kratzer
    if (L >= 1) {
      for (const [x, y] of [[48, -14], [56, -21], [44, -40], [58, -41]]) line(c, [[x - 3, y - 2], [x + 3, y + 1]], 1.2, '#1c1230');
      for (const [x, y] of [[40, -8], [62, -24], [16, -16]]) disc(c, x, y, 1.8, C.mud);
    }
    // Lenker (ab Stufe 2 nach unten verbogen)
    line(c, [HT, BAR], 4, C.bar);
    if (L >= 2) line(c, [BAR, [79, -49], [82, -38]], 3.5, C.bar);
    else line(c, [[BAR[0] - 5, BAR[1] - 1], [BAR[0] + 9, BAR[1] + 1]], 3.5, C.bar);
    // Sattel (ab Stufe 2 verdreht)
    if (L >= 2) line(c, [[ST[0] - 9, ST[1] + 2], [ST[0] + 9, ST[1] - 7]], 5, C.bar);
    else line(c, [[ST[0] - 10, ST[1] - 3], [ST[0] + 9, ST[1] - 3]], 5, C.bar);
    // Kurbel und Pedale (ab Stufe 4 ein Pedal ab)
    line(c, [BB, [44, 14]], 3, '#574384');
    if (L < 4) line(c, [[40, 14], [50, 14]], 3, C.bar);
    line(c, [BB, [28, -8]], 3, '#574384');
    line(c, [[23, -8], [33, -8]], 3, C.bar);
    c.restore();

    // Rauch über dem Totalschaden
    if (L >= 7) {
      for (let i = 0; i < 3; i++) {
        const p = (t * 0.5 + i / 3) % 1;
        c.globalAlpha = 0.45 * (1 - p);
        disc(c, 100 + Math.sin(p * 6 + i) * 4, GY - 40 - p * 50, 5 + p * 9, '#a99bc4');
      }
      c.globalAlpha = 1;
    }
    // Glitzern am heilen Rad
    if (L === 0) {
      for (const [x, y, ph] of [[80, GY - 75, 0], [128, GY - 50, 1.7], [40, GY - 66, 3.1]]) {
        const s = Math.max(0, Math.sin(t * 3 + ph));
        if (s > 0.05) star(c, x, y, 5 * s, t, '#ffffff');
      }
    }
  }

  // ---------- Schmidti (von vorn) ----------
  function rider(c, L, t) {
    const cx = 196, g = GY;
    c.save();
    // auf Krücken wackelt er ein bisschen
    if (L >= 4) { c.translate(cx, g); c.rotate(Math.sin(t * 2.2) * 0.035); c.translate(-cx, -g); }
    const bob = L === 0 ? Math.abs(Math.sin(t * 5)) * -4 : 0;
    c.translate(0, bob);

    const hipY = g - 56, shY = g - 96, headY = g - 118;
    // Krücken (hinter dem Körper)
    const crutch = (x0, side) => {
      line(c, [[x0, g], [x0 - side * 4, hipY - 30]], 3, '#8a8296');
      line(c, [[x0 - side * 4 - 6, hipY - 31], [x0 - side * 4 + 6, hipY - 31]], 4, '#574384');   // Achselpolster
      line(c, [[x0 - side * 2 - 4, g - 60], [x0 - side * 2 + 4, g - 60]], 3, '#574384');      // Griff
      line(c, [[x0, g], [x0, g - 3]], 4, '#1c1230');
    };
    if (L >= 4) crutch(cx - 34, -1);
    if (L >= 6) crutch(cx + 34, 1);

    // Beine
    const leg = (x, cast, wrap) => {
      if (cast) {
        rrect(c, x - 8, hipY + 6, 16, g - hipY - 8, 6, C.cast);
        for (let y = hipY + 14; y < g - 6; y += 8) line(c, [[x - 6, y], [x + 6, y + 2]], 0.8, C.castLine);
        disc(c, x - 4, g - 2, 2.2, C.skin); disc(c, x, g - 1.5, 2.2, C.skin); disc(c, x + 4, g - 2, 2.2, C.skin);
        return;
      }
      line(c, [[x, hipY], [x, g - 8]], 12, C.pants);
      if (wrap) for (let y = hipY + 10; y < g - 12; y += 7) line(c, [[x - 6, y], [x + 6, y + 4]], 3, C.cast);
      c.beginPath(); c.ellipse(x + (x < cx ? -3 : 3), g - 4, 10, 5, 0, 0, Math.PI * 2); c.fillStyle = C.shoe; c.fill();
    };
    leg(cx - 9, false, L >= 6);
    leg(cx + 9, L >= 4, false);

    // Rumpf
    rrect(c, cx - 18, shY - 6, 36, hipY - shY + 10, 9, C.jersey);
    line(c, [[cx - 18, hipY - 2], [cx + 18, hipY - 2]], 4, C.pants);
    if (L >= 7) for (const y of [shY + 8, shY + 20, shY + 32]) line(c, [[cx - 16, y + 4], [cx + 16, y - 4]], 4, C.cast);   // Bauchverband

    // Arme
    const arm = (side, hand, cast) => {
      const sh = [cx + side * 17, shY];
      const el = [(sh[0] + hand[0]) / 2 + side * 6, (sh[1] + hand[1]) / 2];
      line(c, [sh, el], 9, C.jersey);
      line(c, [el, hand], cast ? 11 : 7, cast ? C.cast : C.skin);
      if (cast) disc(c, hand[0], hand[1], 4, C.skin);
      else disc(c, hand[0], hand[1], 4.5, C.skin);
    };
    // linker Arm (Betrachter links): jubeln / hängen / Krücke
    if (L === 0) arm(-1, [cx - 32, g - 150], false);
    else if (L >= 4) arm(-1, [cx - 36, g - 60], false);
    else arm(-1, [cx - 25, g - 60], false);
    // rechter Arm: jubeln / hängen / Gips in der Schlinge / Gips an der Krücke
    if (L === 0) arm(1, [cx + 32, g - 150], false);
    else if (L >= 6) arm(1, [cx + 36, g - 60], true);
    else if (L >= 3) {
      line(c, [[cx + 17, shY], [cx + 20, shY + 22]], 9, C.jersey);
      line(c, [[cx + 20, shY + 22], [cx - 4, shY + 18]], 11, C.cast);
      disc(c, cx - 6, shY + 18, 4, C.skin);
      c.beginPath(); c.moveTo(cx - 12, shY - 4); c.lineTo(cx + 24, shY + 30); c.lineTo(cx - 10, shY + 26); c.closePath();
      c.globalAlpha = 0.85; c.fillStyle = C.sling; c.fill(); c.globalAlpha = 1;
    } else arm(1, [cx + 25, g - 60], false);

    // Hals, Halskrause
    line(c, [[cx, shY - 6], [cx, headY + 10]], 8, C.skin);
    if (L >= 7) rrect(c, cx - 12, headY + 10, 24, 9, 4, C.cast);

    // lange braune Haare unter dem Helm, bis über die Schultern (hinter dem Kopf)
    for (const sd of [-1, 1]) {
      const sw = Math.sin(t * 2 + (sd > 0 ? 1 : 0)) * 1.5;
      c.beginPath();
      c.moveTo(cx + sd * 17, headY - 4);
      c.quadraticCurveTo(cx + sd * 25, headY + 18, cx + sd * 23 + sw, headY + 34);
      c.lineTo(cx + sd * 12 + sw, headY + 32);
      c.quadraticCurveTo(cx + sd * 12, headY + 14, cx + sd * 10, headY + 6);
      c.closePath(); c.fillStyle = C.hair; c.fill();
    }
    for (const x of [-19, -14, 14, 19]) line(c, [[cx + x, headY + 6], [cx + x * 1.12, headY + 31]], 1, C.hair2);
    if (L >= 5) line(c, [[cx + 14, headY - 4], [cx + 26, headY - 10], [cx + 24, headY - 2]], 2.5, C.hair);   // zerzauste Strähne
    // Kopf
    disc(c, cx, headY, 15, C.skin);
    // Helm
    c.beginPath(); c.arc(cx, headY - 3, 17, Math.PI, Math.PI * 2); c.closePath(); c.fillStyle = C.helmet; c.fill();
    line(c, [[cx - 18, headY - 3], [cx + 18, headY - 3]], 3, '#d49a2a');
    if (L >= 2) {
      line(c, [[cx - 4, headY - 20], [cx - 1, headY - 14], [cx - 6, headY - 10], [cx - 2, headY - 5]], 1.5, '#5a3a1a');   // Riss im Helm
      // Kopfverband unter dem Helm
      rrect(c, cx - 16, headY - 3, 32, 6, 2, C.cast);
      disc(c, cx + 8, headY, 2, '#e8577e');
    }

    // Augen
    const eye = (x, y, mode) => {
      if (mode === 'happy') { c.beginPath(); c.arc(x, y + 2, 4, Math.PI * 1.1, Math.PI * 1.9); c.lineWidth = 2; c.strokeStyle = C.shoe; c.stroke(); return; }
      if (mode === 'dizzy') {
        c.beginPath();
        for (let a = 0; a < Math.PI * 4; a += 0.3) { const r = a * 0.4; c.lineTo(x + Math.cos(a + t * 6) * r, y + Math.sin(a + t * 6) * r); }
        c.lineWidth = 1.3; c.strokeStyle = C.shoe; c.stroke(); return;
      }
      disc(c, x, y, 4, '#ffffff');
      disc(c, x + (mode === 'side' ? 1.5 : 0), y + 0.5, 2, C.shoe);
    };
    const ey = headY + 3, eMode = L === 0 ? 'happy' : L >= 6 ? 'dizzy' : L >= 3 ? 'side' : 'open';
    if (L >= 5) { c.beginPath(); c.arc(cx - 6, ey, 6, 0, Math.PI * 2); c.fillStyle = C.bruise; c.fill(); }   // Veilchen
    eye(cx - 6, ey, eMode); eye(cx + 6, ey, eMode);

    // Mund
    const my = headY + 10;
    if (L === 0) {
      c.beginPath(); c.arc(cx, my - 2, 6, 0, Math.PI); c.closePath(); c.fillStyle = '#8a2a3a'; c.fill();
    } else if (L <= 2) {
      c.beginPath(); c.arc(cx, my - 3, 5, 0.2, Math.PI - 0.2); c.lineWidth = 1.8; c.strokeStyle = C.shoe; c.stroke();
    } else if (L <= 4) {
      line(c, [[cx - 5, my], [cx - 2, my - 1.5], [cx + 1, my], [cx + 4, my - 1.5]], 1.8, C.shoe);   // gequält
    } else {
      // Grinsen mit Zahnlücke
      rrect(c, cx - 6, my - 3, 12, 5, 2, '#ffffff');
      c.fillStyle = C.shoe; c.fillRect(cx - 1, my - 3, 2.5, 5);
      if (L >= 6) { c.beginPath(); c.ellipse(cx + 3, my + 3, 2.5, 3, 0, 0, Math.PI * 2); c.fillStyle = '#e8577e'; c.fill(); }   // Zunge
    }
    // Pflaster
    if (L >= 1) {
      for (const r of [0.7, -0.7]) { c.save(); c.translate(cx + 10, headY + 6); c.rotate(r); rrect(c, -5, -1.5, 10, 3, 1, C.plaster); c.restore(); }
    }
    if (L >= 5) rrect(c, cx - 3, headY + 4, 6, 3, 1, C.plaster);   // Nase

    // Sternchen um den Kopf
    if (L >= 5) {
      for (let i = 0; i < 3; i++) {
        const a = t * 3 + i * Math.PI * 2 / 3;
        star(c, cx + Math.cos(a) * 22, headY - 22 + Math.sin(a) * 5, 4.5, t * 4, C.star);
      }
    }
    c.restore();
  }

  function draw(canvas, crashes, theme, t = 0) {
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const cw = Math.round(canvas.clientWidth * dpr) || W, ch = Math.round(canvas.clientHeight * dpr) || H;
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    const c = canvas.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, cw, ch);
    const s = Math.min(cw / W, ch / H);
    c.translate((cw - W * s) / 2, (ch - H * s) / 2);
    c.scale(s, s);
    // Hintergrund: Himmel und Boden der Landschaft
    const sky = c.createLinearGradient(0, 0, 0, GY);
    sky.addColorStop(0, theme ? theme.sky[0] : '#5aa6dc');
    sky.addColorStop(1, theme ? theme.sky[1] : '#cfe8ef');
    rrect(c, 0, 0, W, H, 14, sky);
    c.save();
    c.beginPath(); c.rect(0, GY, W, H - GY); c.clip();
    rrect(c, 0, 0, W, H, 14, theme ? theme.trail : '#8b6a49');
    c.restore();
    line(c, [[0, GY + 1], [W, GY + 1]], 3, theme ? theme.grass : '#4e9a48');
    const L = level(crashes);
    bike(c, L, t);
    rider(c, L, t);
  }

  /** Zeichnet das Bild und hält es in Bewegung, bis es nicht mehr sichtbar ist. */
  function show(canvas, crashes, theme) {
    cancelAnimationFrame(raf);
    const t0 = performance.now();
    const tick = now => {
      if (!canvas.isConnected) { raf = 0; return; }
      if (canvas.offsetParent !== null) draw(canvas, crashes, theme, (now - t0) / 1000);   // verdeckt: nur warten
      raf = requestAnimationFrame(tick);
    };
    draw(canvas, crashes, theme, 0);
    raf = requestAnimationFrame(tick);
  }

  return { draw, show, level };
})();
