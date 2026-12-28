// Die Rechenaufgaben. Jede ist fest (gleiche Daten, gleiche Menge auf jedem Gerät) und liefert eine Prüfsumme.
// Nur + − × ÷ und Wurzel: die rechnet jeder Browser bitgenau gleich (Math.sin u. ä. nicht), daher stimmt `expect` überall.
// setup() legt die Daten an (zählt nicht mit), das zurückgegebene run() rechnet die Aufgabe einmal.
// ref = Millisekunden je Durchgang auf dem Referenzgerät (Ryzen 7 7800X3D, ein Kern, Chrome) = 1000 Punkte.
// Aufgaben oder ref ändern heißt: REV erhöhen, sonst sind Ergebnisse nicht mehr vergleichbar.
const Tests = (() => {
  const REV = 2;

  /** Zufallszahlen 0…2³²−1 mit festem Startwert. */
  function rng(seed) {
    let s = seed >>> 0;
    return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return (t ^ (t >>> 14)) >>> 0; };
  }
  function fnv(words) {
    let h = 0x811c9dc5;
    for (let i = 0; i < words.length; i++) h = Math.imul(h ^ words[i], 0x01000193);
    return h >>> 0;
  }
  const hashFloats = f => fnv(new Uint32Array(f.buffer, f.byteOffset, f.byteLength >> 2));

  // ---------- Ganzzahlen ----------

  /** Sieb des Eratosthenes: Primzahlen bis 16 Millionen zählen. */
  function primes() {
    const N = 16e6, half = N / 2, comp = new Uint8Array(half);   // nur ungerade Zahlen: Platz i steht für 2i+1
    return () => {
      comp.fill(0);
      for (let i = 1; (2 * i + 1) * (2 * i + 1) < N; i++) {
        if (comp[i]) continue;
        const p = 2 * i + 1;
        for (let j = (p * p - 1) >> 1; j < half; j += p) comp[j] = 1;
      }
      let n = 1;                                                // die 2
      for (let i = 1; i < half; i++) n += 1 - comp[i];
      return n;
    };
  }

  const K = new Int32Array(64);
  {
    // Rundenkonstanten: Nachkommastellen der Kubikwurzeln der ersten 64 Primzahlen, exakt mit ganzen Zahlen
    let n = 0;
    for (let p = 2; n < 64; p++) {
      let prime = true;
      for (let q = 2; q * q <= p; q++) if (p % q === 0) { prime = false; break; }
      if (!prime) continue;
      const t = BigInt(p) << 96n;
      let lo = 0n, hi = 1n << 36n;
      while (hi - lo > 1n) { const m = (lo + hi) >> 1n; if (m * m * m <= t) lo = m; else hi = m; }
      K[n++] = Number(BigInt.asIntN(32, lo));
    }
  }
  const W = new Int32Array(64);
  /** SHA-256 über Daten, deren Länge ein Vielfaches von 64 ist; Ergebnis als 8 Wörter. */
  function sha256(d) {
    const H = new Int32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
    const end = new Uint8Array(64);
    end[0] = 0x80;
    new DataView(end.buffer).setUint32(56, Math.floor(d.length / 0x20000000));
    new DataView(end.buffer).setUint32(60, d.length * 8 >>> 0);
    for (let o = 0; o < d.length; o += 64) block(H, d, o);
    block(H, end, 0);
    return H;
  }
  function block(H, d, o) {
    for (let i = 0; i < 16; i++, o += 4) W[i] = d[o] << 24 | d[o + 1] << 16 | d[o + 2] << 8 | d[o + 3];
    for (let i = 16; i < 64; i++) {
      const x = W[i - 15], y = W[i - 2];
      W[i] = W[i - 16] + W[i - 7] + ((x >>> 7 | x << 25) ^ (x >>> 18 | x << 14) ^ x >>> 3) + ((y >>> 17 | y << 15) ^ (y >>> 19 | y << 13) ^ y >>> 10) | 0;
    }
    let a = H[0], b = H[1], c = H[2], e = H[4], f = H[5], g = H[6], h = H[7], dd = H[3];
    for (let i = 0; i < 64; i++) {
      const t1 = h + ((e >>> 6 | e << 26) ^ (e >>> 11 | e << 21) ^ (e >>> 25 | e << 7)) + (e & f ^ ~e & g) + K[i] + W[i] | 0;
      const t2 = ((a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10)) + (a & b ^ a & c ^ b & c) | 0;
      h = g; g = f; f = e; e = dd + t1 | 0; dd = c; c = b; b = a; a = t1 + t2 | 0;
    }
    H[0] += a; H[1] += b; H[2] += c; H[3] += dd; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
  }
  /** Verschlüsselungstechnik: SHA-256 über 8 MB. */
  function sha() {
    const d = new Uint8Array(1 << 20), r = rng(7);
    for (let i = 0; i < d.length; i++) d[i] = r();
    return () => {
      let h = 0;
      for (let k = 0; k < 8; k++) { d[0] = k; h = Math.imul(h, 31) + sha256(d)[0] | 0; }
      return h >>> 0;
    };
  }

  /** Text packen (LZ77 mit Hash-Ketten) und wieder entpacken. */
  function pack() {
    const N = 1 << 20, src = new Uint8Array(N), r = rng(42), words = [];
    for (let i = 0; i < 3000; i++) words.push(Array.from({ length: 2 + r() % 9 }, () => 97 + Math.min(r() % 26, r() % 26)));
    for (let p = 0; p < N;) {
      const w = words[Math.min(r() % 3000, r() % 3000, r() % 3000)];   // häufige und seltene Wörter
      for (let i = 0; i < w.length && p < N; i++) src[p++] = w[i];
      if (p < N) src[p++] = r() % 12 ? 32 : 10;
    }
    const out = new Uint8Array(N * 2), back = new Uint8Array(N), head = new Int32Array(1 << 15), prev = new Int32Array(N);
    const hash = i => Math.imul(src[i] | src[i + 1] << 8 | src[i + 2] << 16, 0x9E3779B1) >>> 17;
    return () => {
      head.fill(-1);
      let o = 0;
      for (let i = 0; i < N;) {
        let best = 0, dist = 0;
        if (i + 3 <= N) {
          const h = hash(i), max = Math.min(255, N - i);
          for (let c = head[h], tries = 24; c >= 0 && i - c < 65536 && tries > 0; c = prev[c], tries--) {
            if (src[c + best] !== src[i + best]) continue;
            let l = 0;
            while (l < max && src[c + l] === src[i + l]) l++;
            if (l > best) { best = l; dist = i - c; if (l === max) break; }
          }
          prev[i] = head[h]; head[h] = i;
        }
        if (best >= 4) {
          out[o++] = 0; out[o++] = best; out[o++] = dist & 255; out[o++] = dist >> 8;
          for (let e = Math.min(i + best, N - 2), j = i + 1; j < e; j++) { const h = hash(j); prev[j] = head[h]; head[h] = j; }
          i += best;
        } else out[o++] = src[i++];                              // im Text kommt keine 0 vor
      }
      let p = 0;
      for (let i = 0; i < o;) {
        if (out[i]) { back[p++] = out[i++]; continue; }
        let l = out[i + 1], from = p - (out[i + 2] | out[i + 3] << 8);
        i += 4;
        while (l-- > 0) back[p++] = back[from++];
      }
      for (let i = 0; i < N; i++) if (back[i] !== src[i]) return -1;
      return o;
    };
  }

  /** Navigation: kürzester Weg durch ein Netz aus 360 000 Kreuzungen (Dijkstra mit Heap). */
  function route() {
    const S = 600, n = S * S, cost = new Uint8Array(n), r = rng(5);
    for (let i = 0; i < n; i++) cost[i] = 1 + r() % 60;
    const dist = new Int32Array(n), heapD = new Int32Array(n * 4), heapN = new Int32Array(n * 4);
    return () => {
      dist.fill(0x7fffffff);
      let size = 0;
      const push = (d, v) => {
        let i = size++;
        while (i > 0) { const p = (i - 1) >> 1; if (heapD[p] <= d) break; heapD[i] = heapD[p]; heapN[i] = heapN[p]; i = p; }
        heapD[i] = d; heapN[i] = v;
      };
      dist[0] = 0; push(0, 0);
      while (size > 0) {
        const d = heapD[0], v = heapN[0];
        if (--size > 0) {
          const ld = heapD[size], lv = heapN[size];
          let i = 0;
          for (;;) {
            let c = 2 * i + 1;
            if (c >= size) break;
            if (c + 1 < size && heapD[c + 1] < heapD[c]) c++;
            if (heapD[c] >= ld) break;
            heapD[i] = heapD[c]; heapN[i] = heapN[c]; i = c;
          }
          heapD[i] = ld; heapN[i] = lv;
        }
        if (d > dist[v]) continue;
        const x = v % S;
        for (let k = 0; k < 4; k++) {
          const w = k === 0 ? (x > 0 ? v - 1 : -1) : k === 1 ? (x < S - 1 ? v + 1 : -1) : k === 2 ? v - S : v + S;
          if (w < 0 || w >= n) continue;
          const nd = d + cost[w];
          if (nd < dist[w]) { dist[w] = nd; push(nd, w); }
        }
      }
      return fnv(dist);
    };
  }

  // ---------- Gleitkomma ----------

  /** Zwei Matrizen mit 320 × 320 Zahlen malnehmen. */
  function matrix() {
    const n = 320, A = new Float64Array(n * n), B = new Float64Array(n * n), C = new Float64Array(n * n), r = rng(11);
    for (let i = 0; i < n * n; i++) { A[i] = r() / 4294967296 - 0.5; B[i] = r() / 4294967296 - 0.5; }
    return () => {
      C.fill(0);
      for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) {
        const a = A[i * n + k], ci = i * n, bk = k * n;
        for (let j = 0; j < n; j++) C[ci + j] += a * B[bk + j];
      }
      return hashFloats(C);
    };
  }

  /** Apfelmännchen: 320 × 240 Punkte, bis 600 Schritte je Punkt. */
  function mandel() {
    const w = 320, h = 240, img = new Uint16Array(w * h);
    return () => {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const cr = -2.2 + 3.2 * x / w, ci = -1.2 + 2.4 * y / h;
        let a = 0, b = 0, aa = 0, bb = 0, i = 0;
        while (i < 600 && aa + bb <= 4) { b = 2 * a * b + ci; a = aa - bb + cr; aa = a * a; bb = b * b; i++; }
        img[y * w + x] = i;
      }
      return fnv(img);
    };
  }

  /** Schwerkraft: 100 Himmelskörper ziehen sich gegenseitig an, 1000 Zeitschritte. */
  function gravity() {
    const n = 100, start = new Float64Array(n * 7), s = new Float64Array(n * 7), r = rng(3);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 6; k++) start[i * 7 + k] = (r() / 4294967296 - 0.5) * (k < 3 ? 20 : 0.5);
      start[i * 7 + 6] = 0.2 + r() / 4294967296;
    }
    return () => {
      s.set(start);
      const dt = 0.005;
      for (let step = 0; step < 1000; step++) {
        for (let i = 0; i < n * 7; i += 7) {
          const x = s[i], y = s[i + 1], z = s[i + 2], m = s[i + 6];
          let vx = s[i + 3], vy = s[i + 4], vz = s[i + 5];
          for (let j = i + 7; j < n * 7; j += 7) {
            const dx = s[j] - x, dy = s[j + 1] - y, dz = s[j + 2] - z;
            const q = dx * dx + dy * dy + dz * dz + 0.05, f = dt / (q * Math.sqrt(q)), fj = f * s[j + 6], fi = f * m;
            vx += dx * fj; vy += dy * fj; vz += dz * fj;
            s[j + 3] -= dx * fi; s[j + 4] -= dy * fi; s[j + 5] -= dz * fi;
          }
          s[i + 3] = vx; s[i + 4] = vy; s[i + 5] = vz;
        }
        for (let i = 0; i < n * 7; i += 7) { s[i] += dt * s[i + 3]; s[i + 1] += dt * s[i + 4]; s[i + 2] += dt * s[i + 5]; }
      }
      return hashFloats(s);
    };
  }

  /** Raytracing: spiegelnde Kugeln über einem Schachbrett, 480 × 300 Punkte, bis vier Spiegelungen. */
  function ray() {
    const w = 480, h = 300, img = new Float64Array(w * h), r = rng(21), n = 24, S = new Float64Array(n * 5);
    for (let i = 0; i < n; i++) {
      const rad = 0.3 + r() / 4294967296 * 0.7;
      S.set([(i % 6 - 2.5) * 1.9 + r() / 4294967296 * 0.5, rad, 4 + (i / 6 | 0) * 2 + r() / 4294967296 * 0.5, rad, 0.3 + r() / 4294967296 * 0.7], i * 5);
    }
    const L = 1 / Math.sqrt(0.6 * 0.6 + 1 + 0.5 * 0.5), lx = -0.6 * L, ly = L, lz = -0.5 * L;
    let hit = -1;
    /** Nächste Kugel auf dem Strahl: Entfernung, Nummer in hit. */
    function sphere(ox, oy, oz, dx, dy, dz) {
      let t = 1e9;
      hit = -1;
      for (let i = 0; i < n * 5; i += 5) {
        const px = S[i] - ox, py = S[i + 1] - oy, pz = S[i + 2] - oz;
        const b = px * dx + py * dy + pz * dz, q = b * b - (px * px + py * py + pz * pz) + S[i + 3] * S[i + 3];
        if (q <= 0) continue;
        const d = b - Math.sqrt(q);
        if (d > 1e-4 && d < t) { t = d; hit = i; }
      }
      return t;
    }
    return () => {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let ox = 0, oy = 1.6, oz = -3, dx = (x - w / 2) / h, dy = (h / 2 - y) / h - 0.1, dz = 1;
        const l = 1 / Math.sqrt(dx * dx + dy * dy + 1);
        dx *= l; dy *= l; dz *= l;
        let light = 0, power = 1;
        for (let depth = 0; depth < 5; depth++) {
          let t = sphere(ox, oy, oz, dx, dy, dz);
          const k = hit;
          const floor = dy < 0 ? -oy / dy : 1e9;
          if (k < 0 && floor >= 1e9) { light += power * (0.4 + 0.5 * dy); break; }
          let nx = 0, ny = 1, nz = 0, col, mirror;
          if (floor < t) {
            t = floor;
            col = (Math.floor(ox + dx * t) + Math.floor(oz + dz * t)) % 2 ? 0.9 : 0.25; mirror = 0.2;
          } else { col = S[k + 4]; mirror = 0.6; }
          ox += dx * t; oy += dy * t; oz += dz * t;
          if (t !== floor) { const q = 1 / S[k + 3]; nx = (ox - S[k]) * q; ny = (oy - S[k + 1]) * q; nz = (oz - S[k + 2]) * q; }
          let sh = nx * lx + ny * ly + nz * lz;
          if (sh > 0) { sphere(ox, oy, oz, lx, ly, lz); if (hit >= 0) sh = 0; } else sh = 0;
          light += power * (1 - mirror) * col * (0.15 + 0.85 * sh);
          power *= mirror;
          const dn = 2 * (dx * nx + dy * ny + dz * nz);
          dx -= dn * nx; dy -= dn * ny; dz -= dn * nz;
        }
        img[y * w + x] = light;
      }
      return hashFloats(img);
    };
  }

  const LIST = [
    { id: 'primes', kind: 'int', setup: primes, ref: 11.1, expect: 1031130 },
    { id: 'sha', kind: 'int', setup: sha, ref: 28.9, expect: 35404031 },
    { id: 'pack', kind: 'int', setup: pack, ref: 22.8, expect: 610908 },
    { id: 'route', kind: 'int', setup: route, ref: 26, expect: 3953755889 },
    { id: 'matrix', kind: 'float', setup: matrix, ref: 23.8, expect: 510080077 },
    { id: 'mandel', kind: 'float', setup: mandel, ref: 20, expect: 1925483452 },
    { id: 'gravity', kind: 'float', setup: gravity, ref: 19.7, expect: 991955597 },
    { id: 'ray', kind: 'float', setup: ray, ref: 18.2, expect: 3262458648 },
  ];
  return { REV, LIST, sha256 };
})();
if (typeof module !== 'undefined') module.exports = Tests;
