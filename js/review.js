/* Colorín · review de un coloring terminado.
   Mira la foto (todo ocurre en el teléfono) y mide lo que se puede ver: cuánto está pintado, qué tan parejo
   quedó el relleno, si hay sombras y si van todas hacia el mismo lado, cómo quedaron los bordes y qué paleta
   se usó. Con eso arma dos reviews: una amistosa y una objetiva.
   No reconoce qué es cada cosa del dibujo: solo mide, así que es una guía y no un juicio. */
(function () {
  'use strict';
  const Art = window.Art, U = Art.util;
  const { clamp, smooth, frame, boxBlur, maxFilter, dilate, label8, labelRegions, chamfer, lab2rgb, toHex } = U;
  const MAX = 560;
  const LIN = new Float32Array(256);
  for (let i = 0; i < 256; i++) { const c = i / 255; LIN[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  const dE = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);

  /* ================================================================ medir la foto */
  async function analyze(img, crop) {
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    const c = crop || [0, 0, 1, 1];
    const sx = c[0] * iw, sy = c[1] * ih, sW = Math.max(1, (c[2] - c[0]) * iw), sH = Math.max(1, (c[3] - c[1]) * ih);
    const k = Math.min(1, MAX / Math.max(sW, sH));
    const w = Math.max(48, Math.round(sW * k)), h = Math.max(48, Math.round(sH * k)), N = w * h;
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
    g.drawImage(img, sx, sy, sW, sH, 0, 0, w, h);
    const px = g.getImageData(0, 0, w, h).data;
    const L = new Float32Array(N), a = new Float32Array(N), b = new Float32Array(N);
    for (let i = 0, j = 0; i < N; i++, j += 4) {
      const r = LIN[px[j]], gg = LIN[px[j + 1]], bb = LIN[px[j + 2]];
      const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * gg + 0.0514459929 * bb);
      const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * gg + 0.1073969566 * bb);
      const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * gg + 0.6299787005 * bb);
      L[i] = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
      a[i] = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
      b[i] = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
    }
    await frame();

    // 1) el papel (lo más claro y sin color): sirve para corregir el tono de la foto y la luz dispareja
    const hist = new Uint32Array(256);
    let nNeutral = 0;
    for (let i = 0; i < N; i++) {
      if (a[i] * a[i] + b[i] * b[i] < 0.0025 && L[i] > 0.5) { hist[Math.min(255, (L[i] * 255) | 0)]++; nNeutral++; }
    }
    const paperOK = nNeutral > N * 0.012;
    let Lp = 0.95;
    if (paperOK) {
      let acc = 0;
      for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= nNeutral * 0.85) { Lp = v / 255; break; } }
    } else {
      const hh = new Uint32Array(256);
      for (let i = 0; i < N; i++) hh[Math.min(255, (L[i] * 255) | 0)]++;
      let acc = 0;
      for (let v = 255; v >= 0; v--) { acc += hh[v]; if (acc >= N * 0.01) { Lp = v / 255; break; } }
    }
    Lp = clamp(Lp, 0.45, 1);
    let pn = 0, pX = 0, pY = 0, pL = 0, pXX = 0, pYY = 0, pXY = 0, pXL = 0, pYL = 0, pA = 0, pB = 0;
    if (paperOK) {
      for (let y = 0; y < h; y += 2) {
        for (let x = 0; x < w; x += 2) {
          const i = y * w + x;
          if (a[i] * a[i] + b[i] * b[i] >= 0.0025 || L[i] < Lp - 0.09) continue;
          pn++; pX += x; pY += y; pL += L[i]; pXX += x * x; pYY += y * y; pXY += x * y; pXL += x * L[i]; pYL += y * L[i]; pA += a[i]; pB += b[i];
        }
      }
    }
    let p0 = Lp, p1 = 0, p2 = 0, mx = w / 2, my = h / 2, ap = 0, bp = 0;
    if (pn > 40) {
      mx = pX / pn; my = pY / pn; p0 = pL / pn; ap = pA / pn; bp = pB / pn;
      const vxx = pXX / pn - mx * mx, vyy = pYY / pn - my * my, vxy = pXY / pn - mx * my;
      const cxl = pXL / pn - mx * p0, cyl = pYL / pn - my * p0, det = vxx * vyy - vxy * vxy;
      if (pn > N * 0.01 && vxx > Math.pow(0.16 * w, 2) && vyy > Math.pow(0.16 * h, 2) && det > 1e-6) {
        p1 = clamp((cxl * vyy - cyl * vxy) / det, -0.3 / w, 0.3 / w);
        p2 = clamp((cyl * vxx - cxl * vxy) / det, -0.3 / h, 0.3 / h);
      }
    }
    const Ln = new Float32Array(N), C = new Float32Array(N);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x, plane = Math.max(0.3, p0 + p1 * (x - mx) + p2 * (y - my));
        const t = clamp(L[i] / plane, 0, 1.1);
        Ln[i] = clamp(t * 0.98, 0, 1.06);
        a[i] -= ap * t; b[i] -= bp * t;
        C[i] = Math.hypot(a[i], b[i]);
      }
    }
    await frame();

    // 2) las líneas del dibujo: oscuras y sin color
    const ink = new Uint8Array(N), Lmax = maxFilter(Ln, w, h, 4), Cmax = maxFilter(C, w, h, 3);
    let nInk = 0;
    for (let i = 0; i < N; i++) {
      const v = Ln[i], ch = C[i];
      if ((v < 0.44 && ch < 0.065) || (v < 0.7 && v < 0.76 * Lmax[i] && ch < Math.max(0.075, 0.62 * Cmax[i]))) ink[i] = 1;
    }
    const comp = label8(ink, w, h);
    for (let i = 0; i < N; i++) { if (ink[i] && comp.sizes[comp.lab[i]] < 5) ink[i] = 0; else if (ink[i]) nInk++; }
    const block = dilate(ink, w, h);
    const { label, count } = labelRegions(block, w, h);
    const dInk = chamfer(i => block[i] === 1, w, h).d;
    await frame();

    // 3) versiones suavizadas (sin mezclar con las líneas)
    const mk = new Float32Array(N), Lm = new Float32Array(N), am = new Float32Array(N), bm = new Float32Array(N);
    for (let i = 0; i < N; i++) if (!block[i]) { mk[i] = 1; Lm[i] = Ln[i]; am[i] = a[i]; bm[i] = b[i]; }
    const m1 = boxBlur(mk, w, h, 1), l1 = boxBlur(Lm, w, h, 1), a1 = boxBlur(am, w, h, 1), b1 = boxBlur(bm, w, h, 1);
    const m5 = boxBlur(boxBlur(mk, w, h, 3), w, h, 2), l5 = boxBlur(boxBlur(Lm, w, h, 3), w, h, 2);
    const m3 = boxBlur(mk, w, h, 3), l3 = boxBlur(Lm, w, h, 3);
    const Lf = new Float32Array(N), Lb = new Float32Array(N), Ls = new Float32Array(N), white = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      if (block[i]) continue;
      const q = m1[i] > 0.05 ? 1 / m1[i] : 0;
      Lf[i] = q ? l1[i] * q : Ln[i];
      Lb[i] = m5[i] > 0.05 ? l5[i] / m5[i] : Ln[i];
      Ls[i] = m3[i] > 0.05 ? l3[i] / m3[i] : Ln[i];
      const cf = q ? Math.hypot(a1[i] * q, b1[i] * q) : C[i];
      if (Lf[i] > 0.9 && cf < 0.042) white[i] = 1; // papel sin pintar (o pintado casi blanco)
    }
    await frame();

    // 4) datos de cada zona
    const n1 = count + 1;
    const area = new Float64Array(n1), sides = new Uint8Array(n1);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const l = label[y * w + x];
        if (!l) continue;
        area[l]++;
        if (x === 0) sides[l] |= 1; if (x === w - 1) sides[l] |= 2; if (y === 0) sides[l] |= 4; if (y === h - 1) sides[l] |= 8;
      }
    }
    const minRegion = Math.max(24, N * 0.00014);
    const kind = new Uint8Array(n1); // 0 diminuta, 1 zona, 2 margen
    for (let l = 1; l <= count; l++) {
      const s = (sides[l] & 1) + (sides[l] >> 1 & 1) + (sides[l] >> 2 & 1) + (sides[l] >> 3 & 1);
      kind[l] = area[l] < minRegion ? 0 : (s >= 3 || (s >= 2 && area[l] > N * 0.3)) ? 2 : 1;
    }
    const F = () => new Float64Array(n1);
    const nInt = F(), nWh = F(), nSolid = F(), nP = F(), sL = F(), sA = F(), sB = F(), sC = F(), sGr = F(), sSt = F();
    const nBand = F(), nBandWh = F(), wX = F(), wY = F();
    const rX = F(), rY = F(), rL = F(), rXX = F(), rYY = F(), rXY = F(), rXL = F(), rYL = F(), rLL = F(), rD = F(), rDD = F(), rDL = F();
    const sAA = F(), sBB = F(), sTx = F();
    const BINS = 48, lh = new Uint32Array(n1 * BINS);
    // en el margen: ¿qué tan pintado está alrededor de cada punto? Un pasto o un suelo abierto y pintado es denso;
    // un color que se escapó de la línea es solo un hilito pegado al contorno
    const mAll = new Float32Array(N), mNW = new Float32Array(N);
    for (let i = 0; i < N; i++) { const l = label[i]; if (l && kind[l] === 2) { mAll[i] = 1; if (!white[i]) mNW[i] = 1; } }
    const dA = boxBlur(mAll, w, h, 8), dN = boxBlur(mNW, w, h, 8), mDense = new Float32Array(N);
    for (let i = 0; i < N; i++) mDense[i] = dA[i] > 0.02 ? dN[i] / dA[i] : 0;
    let farM = 0, farMP = 0, nearM = 0, nearMP = 0;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x, l = label[i];
        if (!l) continue;
        const d = dInk[i];
        if (kind[l] === 2) { // margen: ¿fondo pintado?, ¿color fuera del dibujo?
          if (d > 14) { farM++; if (!white[i]) farMP++; } else if (d >= 2 && d <= 6) { nearM++; if (!white[i] && mDense[i] < 0.35) nearMP++; }
          continue;
        }
        if (kind[l] !== 1) continue;
        if (d < 2.5) continue; // pegado a la línea: se mide aparte (borde blanco)
        nInt[l]++;
        if (white[i]) {
          nWh[l]++; wX[l] += x; wY[l] += y;
          let nb = 0;
          if (white[i - 1]) nb++; if (white[i + 1]) nb++; if (white[i - w]) nb++; if (white[i + w]) nb++;
          if (white[i - w - 1]) nb++; if (white[i - w + 1]) nb++; if (white[i + w - 1]) nb++; if (white[i + w + 1]) nb++;
          if (nb >= 6) nSolid[l]++;
          continue;
        }
        nP[l]++; sL[l] += Ln[i]; sA[l] += a[i]; sB[l] += b[i]; sC[l] += C[i];
        const q1 = m1[i] > 0.05 ? 1 / m1[i] : 0, af = q1 ? a1[i] * q1 : a[i], bf = q1 ? b1[i] * q1 : b[i];
        sAA[l] += af * af; sBB[l] += bf * bf;
        const gr = Ln[i] - Lf[i], st = Lf[i] - Ls[i], tx = Ln[i] - Ls[i]; // grano fino · trazos · textura total (hasta ~6 px)
        sGr[l] += gr * gr; sSt[l] += st * st; sTx[l] += tx * tx;
        const v = Lb[i], dd = d > 12 ? 12 : d;
        lh[l * BINS + Math.min(BINS - 1, Math.max(0, (v * BINS) | 0))]++;
        rX[l] += x; rY[l] += y; rL[l] += v; rXX[l] += x * x; rYY[l] += y * y; rXY[l] += x * y; rXL[l] += x * v; rYL[l] += y * v; rLL[l] += v * v;
        rD[l] += dd; rDD[l] += dd * dd; rDL[l] += dd * v;
      }
    }
    // borde blanco junto a las líneas: se mira una franjita justo afuera del borde real de cada línea
    // (el borde real = donde la línea está a medio camino entre su parte más oscura y lo que tiene al lado)
    const negL = new Float32Array(N);
    for (let i = 0; i < N; i++) negL[i] = -Ln[i];
    const nMin = maxFilter(negL, w, h, 2); // = -(mínimo local)
    const dSolid = chamfer(i => ink[i] === 1 && (Ln[i] < 0.45 || Ln[i] <= (Lmax[i] - nMin[i]) * 0.5), w, h).d;
    const nearL = chamfer(i => label[i] > 0 && kind[label[i]] !== 0, w, h, label).lab;
    for (let i = 0; i < N; i++) {
      const ds = dSolid[i];
      if (ds < 1.3 || ds > 2.9) continue;
      const l = nearL[i];
      if (!l || kind[l] !== 1) continue;
      nBand[l]++;
      if (Ln[i] > 0.9 && C[i] < 0.045) nBandWh[l]++;
    }
    await frame();

    const regs = [];
    let drawArea = 0;
    for (let l = 1; l <= count; l++) {
      if (kind[l] !== 1 || nInt[l] < 12) continue;
      const n = nInt[l], p = nP[l], pf = p / n;
      const R = { l, n, p, pf, area: area[l], cx: 0, cy: 0, lab: [0.98, 0, 0], chroma: 0, grain: 0, streak: 0, tex: 0, multi: false, range: 0, r2: 0, dir: null, edge: 0,
        halo: nBand[l] >= 16 ? nBandWh[l] / nBand[l] : 0, band: nBand[l], solid: nSolid[l], white: nWh[l], hl: null };
      if (p >= 12) {
        R.lab = [sL[l] / p, sA[l] / p, sB[l] / p]; R.chroma = sC[l] / p;
        R.grain = Math.sqrt(sGr[l] / p); R.streak = Math.sqrt(sSt[l] / p); R.tex = Math.sqrt(sTx[l] / p);
        R.cx = rX[l] / p; R.cy = rY[l] / p;
        // ¿hay más de un color en la zona? (dos colores vecinos sin línea entre medio, un degradado de dos colores…)
        R.multi = Math.sqrt(Math.max(0, sAA[l] / p - R.lab[1] * R.lab[1]) + Math.max(0, sBB[l] / p - R.lab[2] * R.lab[2])) > 0.045;
      }
      if (p >= 90) {
        let acc = 0, lo = 0, hi = 1, gotLo = false;
        for (let v = 0; v < BINS; v++) {
          acc += lh[l * BINS + v];
          if (!gotLo && acc >= p * 0.1) { lo = (v + 0.5) / BINS; gotLo = true; }
          if (acc >= p * 0.9) { hi = (v + 0.5) / BINS; break; }
        }
        R.range = Math.max(0, hi - lo);
        const mx2 = rX[l] / p, my2 = rY[l] / p, mL = rL[l] / p;
        const vxx = rXX[l] / p - mx2 * mx2, vyy = rYY[l] / p - my2 * my2, vxy = rXY[l] / p - mx2 * my2;
        const cxl = rXL[l] / p - mx2 * mL, cyl = rYL[l] / p - my2 * mL, vll = rLL[l] / p - mL * mL, det = vxx * vyy - vxy * vxy;
        if (det > 1e-6 && vll > 1e-7) {
          const gx = (cxl * vyy - cyl * vxy) / det, gy = (cyl * vxx - cxl * vxy) / det;
          R.r2 = clamp((gx * cxl + gy * cyl) / vll, 0, 1);
          const m = Math.hypot(gx, gy);
          if (m > 0) R.dir = [gx / m, gy / m]; // hacia dónde se aclara (hacia la luz)
        }
        const mD = rD[l] / p, vdd = rDD[l] / p - mD * mD, cdl = rDL[l] / p - mD * mL;
        if (vdd > 1e-6 && vll > 1e-7) R.edge = cdl / Math.sqrt(vdd * vll); // >0: más claro al centro (sombra en los bordes)
      }
      if (nSolid[l] >= Math.max(4, n * 0.003) && nSolid[l] <= n * 0.1 && pf >= 0.85 && nWh[l] > 0) R.hl = [wX[l] / nWh[l], wY[l] / nWh[l]];
      regs.push(R);
      drawArea += n;
    }
    // un fondo grande dejado en blanco (hojas con marco) se trata como el margen: no cuenta como "sin pintar"
    let bgBlank = false;
    const biggest = regs.reduce((m, r) => (!m || r.n > m.n ? r : m), null);
    if (biggest && biggest.pf < 0.12 && biggest.n > drawArea * 0.3) {
      bgBlank = true;
      drawArea -= biggest.n;
      regs.splice(regs.indexOf(biggest), 1);
      kind[biggest.l] = 2;
    }
    const regOf = new Map(regs.map(r => [r.l, r]));

    // 5) ¿el color cruza las líneas? Se mira alrededor de cada tramo de línea que separa dos zonas distintas
    const marginPainted = farM > 200 ? farMP / farM : 0;
    const meanOf = l => {
      if (kind[l] === 2) return marginPainted > 0.5 ? null : [0.98, 0, 0];
      const R = regOf.get(l);
      if (!R) return null;
      if (R.pf < 0.2) return [0.98, 0, 0];
      return R.pf >= 0.7 && !R.multi ? R.lab : null; // zonas a medias o de varios colores: no se sabe cuál era su color
    };
    let bleedHit = 0, bleedTot = 0;
    const spots = [], dbgHits = window.__REVIEW_DEBUG ? [] : null;
    const RW = 4;
    for (let y = RW + 1; y < h - RW - 1; y += 3) {
      for (let x = RW + 1; x < w - RW - 1; x += 3) {
        const i = y * w + x;
        if (!ink[i]) continue;
        let A = 0, B = 0, multi = false;
        for (let dy = -RW; dy <= RW && !multi; dy++) {
          for (let dx = -RW; dx <= RW; dx++) {
            const l = label[i + dy * w + dx];
            if (!l || kind[l] === 0) continue;
            if (!A) A = l; else if (l !== A) { if (!B) B = l; else if (l !== B) { multi = true; break; } }
          }
        }
        if (multi || !A || !B) continue;
        const mA = meanOf(A), mB = meanOf(B);
        if (!mA || !mB || dE(mA, mB) < 0.11) continue;
        let hit = 0, tot = 0;
        for (let dy = -RW; dy <= RW; dy++) {
          for (let dx = -RW; dx <= RW; dx++) {
            const j = i + dy * w + dx, l = label[j];
            if (l !== A && l !== B) continue;
            if (dInk[j] > 3.2 || (kind[l] === 2 && mDense[j] > 0.4)) continue;
            const own = l === A ? mA : mB, other = l === A ? mB : mA, q = [Lf[j], a1[j] / (m1[j] || 1), b1[j] / (m1[j] || 1)];
            const dOwn = dE(q, own), dOther = dE(q, other);
            tot++;
            if (dOther + 0.04 < dOwn && dOther < 0.085) { hit++; if (dbgHits) dbgHits.push(j); }
          }
        }
        if (tot < 8) continue;
        bleedTot += tot; bleedHit += hit;
        if (hit / tot > 0.3 && hit >= 6) spots.push([x, y, hit / tot]);
      }
    }
    // juntar marcas cercanas
    const marks = [];
    spots.sort((p, q) => q[2] - p[2]).forEach(s => { if (marks.length < 8 && !marks.some(m => Math.hypot(m[0] - s[0], m[1] - s[1]) < Math.max(w, h) * 0.07)) marks.push(s); });
    await frame();

    // 6) resumen
    let pInt = 0, blank = 0, partial = 0, full = 0, eligN = 0, shadedN = 0, stW = 0, stS = 0, grS = 0, txS = 0, speckN = 0, fullN = 0, haloN = 0, haloD = 0, hlCount = 0, hlElig = 0;
    const lights = [], gaps = [], flats = [], halos = [];
    let vx = 0, vy = 0, vw = 0;
    regs.forEach(R => {
      pInt += R.p;
      const share = R.n / drawArea;
      if (R.pf < 0.12) blank += share;
      else if (R.pf < 0.85) { partial += share; gaps.push(R); } else full += share;
      if (R.pf >= 0.6 && R.p >= 90) {
        stW += R.p; stS += R.streak * R.p; grS += R.grain * R.p; txS += R.tex * R.p;
        if (R.pf >= 0.85) { fullN += R.n; speckN += Math.max(0, R.white - R.solid); }
        if (R.n >= drawArea * 0.004 && !R.multi) {
          eligN += R.n;
          R.shaded = R.range >= 0.055 && (R.r2 >= 0.12 || R.edge >= 0.25);
          if (R.shaded) {
            shadedN += R.n;
            if (R.dir && R.r2 >= 0.15) {
              const wt = Math.sqrt(R.n) * Math.sqrt(R.r2);
              vx += R.dir[0] * wt; vy += R.dir[1] * wt; vw += wt;
              lights.push(R);
            }
          } else flats.push(R);
          hlElig++;
          if (R.hl) hlCount++;
        }
      }
      if (R.pf >= 0.85 && R.band >= 16) { haloN += R.halo * R.band; haloD += R.band; if (R.halo > 0.45 && R.n >= drawArea * 0.004) halos.push(R); }
    });
    const lightLen = vw > 0 ? Math.hypot(vx, vy) / vw : 0;
    const lightAng = vw > 0 ? (Math.atan2(-vy, vx) * 180 / Math.PI + 360) % 360 : null;

    // paleta: se agrupan los colores parecidos de las zonas pintadas
    const cols = [];
    regs.filter(R => R.pf >= 0.5 && R.p >= 20 && !R.multi).sort((p, q) => q.p - p.p).forEach(R => {
      let best = null, bd = 0.065;
      for (const c2 of cols) { const d = dE(c2.lab, R.lab); if (d < bd) { bd = d; best = c2; } }
      if (best) {
        const t = R.p / (best.w + R.p);
        best.lab = [best.lab[0] + (R.lab[0] - best.lab[0]) * t, best.lab[1] + (R.lab[1] - best.lab[1]) * t, best.lab[2] + (R.lab[2] - best.lab[2]) * t];
        best.w += R.p; best.n++;
      } else cols.push({ lab: R.lab.slice(), w: R.p, n: 1 });
    });
    cols.sort((p, q) => q.w - p.w);
    const totalW = cols.reduce((s, c2) => s + c2.w, 0) || 1;
    const palette = cols.filter(c2 => c2.w >= totalW * 0.02).slice(0, 8).map(c2 => {
      const ch = Math.hypot(c2.lab[1], c2.lab[2]);
      return { hex: toHex(lab2rgb(c2.lab)), share: c2.w / totalW, n: c2.n, L: c2.lab[0], C: ch, hue: (Math.atan2(c2.lab[2], c2.lab[1]) * 180 / Math.PI + 360) % 360 };
    });
    const bins = new Float64Array(12);
    let chW = 0, mL = 0, mC = 0, mC2 = 0, mW = 0;
    palette.forEach(c2 => {
      mL += c2.L * c2.share; mC += c2.C * c2.share; mC2 += c2.C * c2.C * c2.share; mW += c2.share;
      if (c2.C >= 0.035) { const wgt = c2.share * Math.min(1, c2.C / 0.1); bins[Math.floor(((c2.hue + 15) % 360) / 30)] += wgt; chW += wgt; }
    });
    const fams = [];
    for (let k2 = 0; k2 < 12; k2++) if (chW > 0 && bins[k2] / chW >= 0.07) fams.push(k2);
    let arc = 0; // el arco más chico del círculo de color que contiene a todas las familias
    if (fams.length > 1) {
      let gap = 0;
      for (let k2 = 0; k2 < fams.length; k2++) { const nx = fams[(k2 + 1) % fams.length], d = ((nx - fams[k2] + 12) % 12) || 12; if (d > gap) gap = d; }
      arc = (12 - gap) * 30;
    }
    if (mW > 0) { mL /= mW; mC /= mW; mC2 = Math.sqrt(Math.max(0, mC2 / mW - mC * mC)); }

    const inkFrac = nInk / N;
    const dbg = window.__REVIEW_DEBUG ? { white, block, ink, label, kind, dInk, Ln, Lf, C, hits: dbgHits, regs } : null;
    return {
      dbg,
      w, h, N, ok: inkFrac > 0.004 && inkFrac < 0.4 && regs.length >= 4 && drawArea > N * 0.05,
      paperOK, inkFrac, regions: regs.length, drawArea,
      coverage: drawArea ? pInt / drawArea : 0, blank, partial, full,
      streak: stW ? stS / stW : 0, grain: stW ? grS / stW : 0, tex: stW ? txS / stW : 0, speck: fullN ? speckN / fullN : 0, evenOK: stW > drawArea * 0.1,
      shadeElig: eligN / (drawArea || 1), shaded: eligN ? shadedN / eligN : 0,
      lightN: lights.length, lightLen, lightAng,
      halo: haloD ? haloN / haloD : 0, bleed: bleedTot > 200 ? bleedHit / bleedTot : 0, bleedSeen: bleedTot > 200,
      marginPainted, bgBlank, margin: farM / N, outside: nearM > 120 && marginPainted < 0.5 ? nearMP / nearM : 0,
      highlights: hlElig ? hlCount / hlElig : 0, hlCount,
      palette, fams: fams.length, arc, meanL: mL, meanC: mC, spreadC: mC2,
      marks: {
        gaps: gaps.sort((p, q) => q.n - p.n).slice(0, 6).map(R => [R.cx || 0, R.cy || 0, Math.sqrt(R.area / Math.PI)]).filter(m => m[0] > 0),
        flats: flats.sort((p, q) => q.n - p.n).slice(0, 6).map(R => [R.cx, R.cy, Math.sqrt(R.area / Math.PI)]),
        halos: halos.sort((p, q) => q.n - p.n).slice(0, 6).map(R => [R.cx, R.cy, Math.sqrt(R.area / Math.PI)]),
        bleed: marks.map(m => [m[0], m[1]]),
        lights: lights.sort((p, q) => q.n - p.n).slice(0, 10).map(R => [R.cx, R.cy, R.dir[0], R.dir[1], Math.sqrt(R.area / Math.PI)]),
        hl: regs.filter(R => R.hl).sort((p, q) => q.n - p.n).slice(0, 8).map(R => R.hl),
      },
    };
  }

  /* ================================================================ poner nota a cada criterio (0 a 100) */
  const CRIT = [
    { key: 'cobertura', emoji: '🖍️', name: 'Cobertura', w: 1.2 },
    { key: 'parejo', emoji: '🧈', name: 'Relleno parejo', w: 1.3 },
    { key: 'sombras', emoji: '🌙', name: 'Sombras y volumen', w: 1.2 },
    { key: 'luz', emoji: '☀️', name: 'Una sola luz', w: 0.8 },
    { key: 'bordes', emoji: '✂️', name: 'Bordes', w: 1.2 },
    { key: 'color', emoji: '🎨', name: 'Paleta de colores', w: 1 },
    { key: 'detalles', emoji: '✨', name: 'Brillos y fondo', w: 0.6 },
  ];
  function judge(R) {
    const s = {};
    s.cobertura = clamp(100 - R.partial * 130 - Math.max(0, R.blank - 0.4) * 70, 30, 100);
    s.parejo = R.evenOK ? clamp(100 - smooth(0.016, 0.07, R.tex) * 58 - smooth(0.01, 0.12, R.speck) * 30, 30, 100) : null;
    // el color plano es un estilo válido en kawaii: sin sombras la nota queda "a medio camino", no reprobada
    s.sombras = R.shadeElig > 0.12 ? 60 + 40 * smooth(0.05, 0.6, R.shaded) : null;
    s.luz = R.lightN >= 3 ? 40 + 60 * smooth(0.3, 0.8, R.lightLen) : null;
    s.bordes = clamp(100 - smooth(0.06, 0.45, R.halo) * 40 - smooth(0.012, 0.12, R.bleed) * 40 - smooth(0.04, 0.3, R.outside) * 25, 30, 100);
    let col = 72;
    if (R.fams >= 2 && R.fams <= 6) col += 10;
    if (R.spreadC <= 0.045) col += 9;
    if (R.palette.filter(c => c.n >= 2).length >= Math.min(2, R.palette.length)) col += 9;
    if (R.fams <= 1 && R.palette.length <= 2) col -= 14;
    if (R.fams >= 9 && R.spreadC > 0.05) col -= 12;
    s.color = R.palette.length ? clamp(col, 40, 100) : null;
    s.detalles = clamp(58 + 27 * Math.min(1, R.highlights / 0.25) + 15 * (R.marginPainted > 0.5 ? 1 : 0), 40, 100);
    let sum = 0, wt = 0;
    const list = CRIT.map(c => {
      const v = s[c.key];
      if (v != null) { sum += v * c.w; wt += c.w; }
      return { key: c.key, emoji: c.emoji, name: c.name, score: v == null ? null : Math.round(v), level: v == null ? 'na' : v >= 85 ? 'top' : v >= 66 ? 'ok' : 'low' };
    });
    return { list, by: Object.fromEntries(list.map(x => [x.key, x])), overall: wt ? Math.round(sum / wt) : 0 };
  }

  /* ================================================================ escribir la review */
  const Fr = window.Frases;
  const pct = v => Math.round(v * 100) + '%';
  function paletteWords(R) {
    const tone = R.meanL >= 0.8 && R.meanC <= 0.1 ? 'pastel' : R.meanL <= 0.6 ? 'profundos' : R.meanC >= 0.12 ? 'vivos' : 'suaves';
    let scheme = 'variada';
    if (R.fams <= 1) scheme = 'de un solo color';
    else if (R.arc <= 90) scheme = 'de colores vecinos';
    else if (R.fams === 2) scheme = 'de dos colores que contrastan';
    else if (R.fams >= 6) scheme = 'arcoíris';
    return { tone, scheme };
  }
  /* nombre común de un color medido en la foto (c: { L, C, hue } en OKLCh) */
  function colorName(c) {
    const L = c.L, C = c.C, h = c.hue;
    if (C < 0.03) return L > 0.9 ? 'blanco' : L < 0.35 ? 'negro' : 'gris';
    if (L > 0.86 && C < 0.06 && h >= 40 && h < 115) return 'crema';
    if (h >= 25 && h < 95 && L < 0.62 && C < 0.13) return 'café';
    if (h >= 345 || h < 18) return L >= 0.62 ? 'rosado' : 'rojo';
    if (h < 45) return L >= 0.74 ? 'durazno' : 'rojo';
    if (h < 80) return L >= 0.84 && C < 0.1 ? 'durazno' : 'naranjo';
    if (h < 115) return L < 0.66 ? 'mostaza' : 'amarillo';
    if (h < 165) return 'verde';
    if (h < 215) return 'turquesa';
    if (h < 250) return L >= 0.7 ? 'celeste' : 'azul';
    if (h < 285) return L >= 0.8 ? 'celeste' : 'azul';
    if (h < 325) return L >= 0.7 ? 'lila' : 'morado';
    return C >= 0.14 && L < 0.72 ? 'fucsia' : L >= 0.7 ? 'rosado' : 'morado';
  }
  /* los datos de esta página que pueden aparecer dentro de una frase (ver frases.js).
     o: { what: qué es el dibujo · ctx: { book, page, done, left } el libro, la página y cuántas lleva pintadas / le faltan } */
  function facts(R, J, o) {
    o = o || {};
    const ln = R.lightAng != null && R.lightN >= 3 && R.lightLen >= 0.55 ? Art.lightName(R.lightAng) : null;
    const pw = paletteWords(R), p = Math.round(R.coverage * 100);
    // colores por nombre: dos tonos del mismo color (un naranjo claro y otro oscuro) suman juntos; el blanco no cuenta
    const names = [];
    (R.palette || []).forEach(c => {
      if (c.L > 0.92 && c.C < 0.035) return;
      const nm = colorName(c), e = names.find(x => x.name === nm);
      if (e) e.share += c.share; else names.push({ name: nm, share: c.share });
    });
    names.sort((a, b) => b.share - a.share);
    const n = R.marks.gaps.length, nb = R.marks.bleed.length, cx = o.ctx || {};
    const pages = (k, one, many) => k === 1 ? '1 ' + one : k + ' ' + many;
    return {
      pct: p, resto: p < 97 ? 100 - p : null, blanco: R.blank > 0.02 ? Math.round(R.blank * 100) : null, parcial: Math.round(R.partial * 100),
      n: n || null, zonasMedias: n ? (n === 1 ? 'una zona' : n + ' zonas') : 'alguna zona', nZonas: n ? (n === 1 ? 'una zona' : n + ' zonas') : null,
      zonas: R.regions || null, colores: R.palette && R.palette.length > 1 ? R.palette.length : null, fams: R.fams || null,
      color: names[0] ? names[0].name : null, color2: names[1] ? names[1].name : null, pc: names[0] ? Math.round(names[0].share * 100) : null,
      tono: pw.tone, esquema: pw.scheme,
      sombras: Math.round(R.shaded * 100), de: ln ? ln.from : null, lado: ln ? ln.shadowSide : null,
      borde: Math.round(R.halo * 100), lugares: nb ? (nb === 1 ? '1 lugar' : nb + ' lugares') : null, brillos: R.hlCount || null,
      brillosTxt: R.hlCount ? (R.hlCount === 1 ? '1 zona con brillito' : R.hlCount + ' zonas con brillito') : null,
      // condiciones para las frases que afirman algo absoluto
      si_gaps: n > 0, si_lights: R.marks.lights.length > 0, si_sinSombra: R.shaded < 0.06, si_algoSombra: R.shaded >= 0.06,
      si_muyBlanco: R.blank >= 0.5, si_muchoHalo: R.halo >= 0.4, si_variasSalidas: nb >= 3 || R.bleed > 0.08,
      si_sinSalidas: nb === 0 && R.bleed <= 0.012 && R.outside <= 0.04,
      tema: (o.what || '').trim() || null,
      libro: (cx.book || '').trim() || null, pag: cx.page || null,
      hechasTxt: cx.done > 0 ? pages(cx.done, 'página pintada', 'páginas pintadas') : null, faltanTxt: cx.left > 0 ? pages(cx.left, 'página', 'páginas') : null,
    };
  }
  /* completa los datos de una frase; devuelve null si le falta alguno */
  function fillLine(t, F) {
    let ok = true;
    const out = t.replace(/\{(\w+)\}/g, (m, k) => {
      const v = F[k];
      if (k.slice(0, 3) === 'si_') { if (!v) ok = false; return ''; } // condición: no escribe nada
      if (v == null || v === '') { ok = false; return ''; }
      return v;
    });
    return ok ? out.replace(/^[a-záéíóúñ]/, c => c.toUpperCase()) : null; // si empieza con un dato ("rosado por aquí…")
  }
  /* elige frases al azar (con semilla) sin repetir ninguna dentro de la misma review;
     avoid: frases dichas hace poco (rondas anteriores), que se evitan mientras queden otras */
  function chooser(seed, avoid) {
    const rnd = Art.mulberry32((seed | 0) * 2654435761 + 97), used = new Set();
    const one = (pool, F, vars) => {
      const vv = vars ? Object.assign({}, F, vars) : F;
      const all = (pool || []).map(t => fillLine(t, vv)).filter(t => t && !used.has(t));
      const fresh = avoid ? all.filter(t => !avoid.has(t)) : all;
      const list = fresh.length ? fresh : all;
      if (!list.length) return null;
      const t = list[Math.floor(rnd() * list.length)];
      used.add(t);
      return t;
    };
    one.rnd = rnd;
    return one;
  }
  /* ¿la foto muestra un fondo alrededor del dibujo? (si el dibujo llena toda la hoja, no hay fondo del que hablar) */
  const hasBg = R => R.margin > 0.03 || R.bgBlank;
  /* tone: 'amistosa' | 'objetiva'. o: { name, seed, what }.
     Devuelve { title, lead, good: [..], tips: [{ key, title, text, fix, lesson, mark }], rows (objetiva), note } */
  function compose(R, J, tone, o) {
    o = o || {};
    const name = (o.name || '').trim(), friendly = tone !== 'objetiva';
    const one = chooser((o.seed || 0) * 31 + (friendly ? 7 : 13)), F = facts(R, J, o);
    const P = friendly ? Fr.A : Fr.O;
    const ln = F.de ? { from: F.de } : null;
    const pw = paletteWords(R), by = J.by;
    const nBleed = R.marks.bleed.length;
    const out = { tone, overall: J.overall, good: [], tips: [], rows: [], palette: R.palette, paletteWords: pw, facts: F };

    if (!R.ok) {
      out.limited = true;
      out.title = friendly ? '¡Gracias por mostrarme tu página! 💕' : 'No pude analizar bien esta foto';
      out.lead = friendly
        ? 'Esta vez no logré distinguir bien las líneas del dibujo, así que no puedo darte consejos detallados. Prueba con una foto derechita, con buena luz y recortada justo al dibujo (usa ✂️).'
        : 'No se distinguen las líneas del dibujo (foto oscura, borrosa, muy inclinada o sin contornos). Repite la foto con buena luz, de frente, y recórtala al dibujo con ✂️.';
      return out;
    }

    // ---------- lo que salió bien
    const G = key => { const t = one(P.good[key], F); if (t) out.good.push({ key, text: t }); };
    if (by.cobertura.level === 'top') G('cobertura');
    if (by.parejo.level === 'top') G('parejo');
    if (by.sombras.level === 'top') G('sombras');
    if (by.luz.level === 'top' && F.de) G('luz');
    if (by.bordes.level === 'top') G('bordes');
    if (by.color.level === 'top') G('color');
    if (R.highlights >= 0.2) G('brillos');
    if (R.marginPainted > 0.5) G('fondo');
    // la versión amistosa siempre tiene al menos 2 cosas lindas que decir (y que son verdad)
    for (let i = 0; i < 6 && out.good.length < (friendly ? 2 : 1); i++) { const t = one(P.extra, F); if (t) out.good.push({ key: 'extra', text: t }); }
    if (friendly) out.good = out.good.slice(0, 5);

    // ---------- lo que se puede mejorar
    const T = (key, title, pool, fix, lesson, mark) => {
      const text = one(P.tip[pool], F);
      if (text) out.tips.push({ key, score: by[key] ? by[key].score : 60, title, text, fix, lesson, mark });
    };
    if (R.partial > 0.05 && by.cobertura.level !== 'top') {
      T('cobertura', friendly ? 'Zonas por terminar' : 'Zonas a medio pintar', 'medias',
        'Complétalas con capas suaves, de afuera hacia adentro. Si las quieres blancas, déjalas limpias y dales solo una sombrita lila.', 'parejo', 'gaps');
    } else if (R.blank > 0.45) {
      T('cobertura', 'Mucho papel en blanco', 'blanco',
        'Si son zonas blancas a propósito (nieve, nubes, un conejito), dales una medialuna lila muy suave para que tengan volumen.', 'kawaii', null);
    }
    if (by.parejo.level === 'low' || (by.parejo.level === 'ok' && by.parejo.score < 76)) {
      T('parejo', friendly ? 'Un relleno más parejito' : 'Relleno disparejo', !friendly && R.speck > 0.04 ? 'parejoMotas' : 'parejo',
        'Pinta con circulitos pequeños o trazos cortos en una misma dirección, y usa 2 o 3 capas suaves en vez de una sola apretada.', 'parejo', null);
    }
    if (by.sombras.level !== 'na' && by.sombras.level !== 'top') {
      const low = by.sombras.level === 'low';
      T('sombras', friendly ? '¿Le damos volumen?' : (low ? 'Color plano, sin volumen' : 'Sombreado parcial'), low ? 'plano' : 'pocaSombra',
        'Elige de dónde viene la luz y agrega una medialuna de un tono más oscuro (o lila) en el lado contrario de cada forma. Nunca con negro.', 'luna', 'flats');
    }
    if (by.luz.level === 'low' || (by.luz.level === 'ok' && by.luz.score < 74)) {
      T('luz', friendly ? 'Un solo solcito' : 'Sombras en lados distintos', 'luz',
        'Antes de empezar, dibuja suavecito un sol en una esquina de la hoja. Todas las sombras van al lado contrario de ese sol.', 'luzfija', 'lights');
    }
    if (R.halo > 0.16 && by.bordes.level !== 'top') {
      T('bordes', friendly ? 'Llegar hasta la línea' : 'Bordes blancos junto a las líneas', 'halo',
        'Con la punta bien afilada, repasa primero pegadito a la línea por dentro y después rellena el centro.', 'bordes', 'halos');
    }
    if ((R.bleed > 0.03 || R.outside > 0.1) && by.bordes.level !== 'top') {
      T('bordes', friendly ? 'Colores que se escapan' : 'Color fuera de la línea', !friendly && !nBleed ? 'fueraVarios' : 'fuera',
        'Contornea primero por dentro de la línea y rellena hacia el centro. Gira la hoja para que tu mano trabaje cómoda y sin apuro.', 'bordes', nBleed ? 'bleed' : null);
    }
    if (by.color.level !== 'na' && by.color.level !== 'top' && by.color.score < 80) {
      if (R.fams >= 8) {
        T('color', friendly ? 'Tres colores favoritos' : 'Demasiados colores sin relación', 'muchos',
          'Elige 3 colores principales y 1 de acento antes de empezar, y repítelos por toda la página (regla 60-30-10).', 'paleta', null);
      } else if (R.fams <= 1) {
        T('color', friendly ? 'Un toque de otro color' : 'Paleta de un solo color', 'mono',
          'Agrega un color de acento (por ejemplo, el opuesto en el círculo de colores) en detalles pequeños: cachetes, moños, estrellitas.', 'rueda', null);
      } else if (R.spreadC > 0.045) {
        T('color', friendly ? 'Colores que conversan' : 'Intensidades disparejas', 'disparejo',
          'Decide un "volumen" para toda la página (pastel, medio o intenso) y lleva todos los colores a ese nivel con capas.', 'paleta', null);
      }
    }
    if (R.highlights < 0.1 && R.shadeElig > 0.12) {
      T('detalles', friendly ? (R.hlCount ? 'Más brillitos' : 'Un brillito final') : (R.hlCount ? 'Pocos brillos' : 'Sin brillos'), R.hlCount ? 'pocosBrillos' : 'brillos',
        'Deja un pedacito de papel sin pintar del lado de la luz, o agrégalo al final con lápiz de gel blanco.', 'brillos', null);
    }
    if (R.marginPainted < 0.15 && R.paperOK && hasBg(R) && out.tips.length < 4) {
      T('detalles', friendly ? '¿Y el fondo?' : 'Fondo sin trabajar', 'fondo',
        'Pinta un halo suave de un color pastel alrededor de la figura, o al menos su sombra lila hacia el lado contrario de la luz.', 'fondo', null);
    }
    out.tips.sort((p, q) => p.score - q.score);
    if (friendly) out.tips = out.tips.slice(0, 3);

    // ---------- encabezado
    if (friendly) {
      const t = (F.tema && one.rnd() < 0.5 ? one(Fr.A.titleTema, F) : null) || one(Fr.A.title, F) || '¡qué linda quedó tu página! 💕';
      out.title = name ? name + ', ' + t : t.replace(/^(¡?)(.)/, (m, a, b) => a + b.toUpperCase());
      out.lead = one(out.tips.length ? Fr.A.lead : Fr.A.leadNone, F);
      if (!out.tips.length) out.challenge = one(Fr.A.reto, F);
    } else {
      const sc = J.overall;
      out.title = `Nota general: ${(sc / 10).toFixed(1).replace('.', ',')} de 10`;
      const band = sc >= 85 ? 'top' : sc >= 70 ? 'bien' : sc >= 55 ? 'medio' : 'inicial';
      out.lead = (F.tema && one.rnd() < 0.5 ? one(Fr.O.leadTema[band], F) : null) || one(Fr.O.lead[band], F);
      out.levelHint = sc >= 82 ? 'avanzado' : sc >= 64 ? 'medio' : 'basico';
      out.rows = J.list.map(x => ({ key: x.key, emoji: x.emoji, name: x.name, score: x.score, level: x.level, fact: factLine(x.key, R, ln, pw) }));
    }
    out.note = 'Esta review es automática: mide lo que se ve en la foto (cobertura, relleno, sombras, bordes y colores), pero no sabe qué representa cada parte del dibujo. Tómala como una guía.';
    return out;
  }
  function factLine(key, R, ln, pw) {
    if (key === 'cobertura') return `${pct(R.coverage)} del dibujo pintado${R.partial > 0.03 ? `, ${pct(R.partial)} a medias` : ''}${R.blank > 0.05 ? `, ${pct(R.blank)} en blanco` : ''}.`;
    if (key === 'parejo') return !R.evenOK ? 'No hay suficientes zonas pintadas para medirlo.' : R.tex < 0.024 ? 'Relleno liso, casi sin trazos visibles.' : R.tex < 0.042 ? 'Se notan algunos trazos.' : 'Se notan bastante los trazos y los cambios de presión.';
    if (key === 'sombras') return R.shadeElig > 0.12 ? `${pct(R.shaded)} de las zonas pintadas tiene sombreado.` : 'No hay suficientes zonas pintadas para medirlo.';
    if (key === 'luz') return R.lightN < 3 ? 'Hay muy pocas sombras para saber de dónde viene la luz.' : R.lightLen >= 0.62 && ln ? `Las sombras apuntan a una luz que viene de ${ln.from}.` : 'Las sombras apuntan a lados distintos.';
    if (key === 'bordes') {
      const parts = [];
      if (R.halo > 0.16) parts.push(`borde blanco en ~${pct(R.halo)} del contorno`);
      if (R.bleed > 0.03 || R.outside > 0.1) parts.push('color que cruza la línea');
      return parts.length ? parts.join(' y ').replace(/^./, ch => ch.toUpperCase()) + '.' : 'El color llega a la línea sin cruzarla.';
    }
    if (key === 'color') return R.palette.length ? `Paleta ${pw.scheme}, tonos ${pw.tone}: ${R.palette.length} colores en ${R.fams || 1} ${R.fams > 1 ? 'familias' : 'familia'}.` : 'No hay colores suficientes para medirlo.';
    if (key === 'detalles') return `Brillos: ${R.hlCount ? 'en ' + R.hlCount + (R.hlCount === 1 ? ' zona' : ' zonas') : 'no se ven'}. Fondo: ${R.marginPainted > 0.5 ? 'pintado' : R.marginPainted > 0.15 ? 'pintado en parte' : 'en blanco'}.`;
    return '';
  }

  /* ================================================================ review "hater": puro humor
     Los personajes, disfrazados de diablitos, dicen pesadeces exageradas y sarcásticas sobre la página.
     No es una crítica real: es un juego para reírse. Las bromas apuntan siempre al dibujo, nunca a la persona,
     y la pantalla lo deja claro arriba y abajo, donde además se cuenta lo que de verdad quedó lindo.
     Cada broma habla de algo que la app vio en ESA foto (por eso lleva una etiqueta: los colores, los bordes…):
     el color que más se usó, cuánto quedó pintado, las zonas a medias, hacia dónde caen las sombras, etc.
     Las frases están en frases.js. */
  const TAG = { pintado: '🖍️ Lo que pintaste', relleno: '🧈 El relleno', sombras: '🌙 Las sombras', luz: '☀️ La luz', bordes: '✂️ Los bordes', color: '🎨 Los colores', detalles: '✨ Los detalles', dibujo: '🖼️ El dibujo' };
  /* Devuelve { lines: [{ who: 'bunny'|'bear', text, tag, mark }] }.
     o: { what: qué es el dibujo, si se escribió · ctx: libro y página · avoid: frases de rondas anteriores, para no repetirlas } */
  function roast(R, J, seed, o) {
    const one = chooser((seed | 0) * 7919 + 101, o && o.avoid), rnd = one.rnd, H = Fr.H, F = facts(R, J, o);
    const lines = [];
    const say = (text, tag, mark) => { if (text) lines.push({ who: lines.length % 2 ? 'bear' : 'bunny', text, tag: tag || null, mark: mark || null }); };
    if (!R.ok) { say(one(H.blind, F)); say(one(H.close, F)); return { lines, limited: true }; }
    const by = J.by;
    // "no encontré nada malo" solo vale si de verdad no hay nada grande de qué burlarse
    const great = J.overall >= 88 && R.blank <= 0.3 && R.partial <= 0.05;

    // 1) para empezar: lo que se sabe del dibujo (qué es, de qué libro y página) o un dato medido en la foto
    const r0 = rnd();
    let opened = false;
    const open = (pool, tag) => { if (!opened) { const t = one(pool, F); if (t) { say(t, tag); opened = true; } } };
    if (F.tema && r0 < 0.5) open(H.tema, TAG.dibujo);
    else if (F.libro && r0 < (F.tema ? 0.7 : 0.38)) open(H.libro, TAG.dibujo);
    else if (r0 < (F.tema ? 0.85 : 0.7)) open(H.openData);
    open(H.open);
    const temaSaid = lines.length && F.tema && lines[0].text.indexOf('«' + F.tema + '»') >= 0;

    // 2) de qué burlarse: lo que salió más flojo primero. key = el criterio, para no decir después lo contrario
    const flaws = [];
    const add = (key, score, pool, tag, mark) => flaws.push({ key, score, pool, tag, mark });
    if (R.partial > 0.05 && by.cobertura.level !== 'top') add('cobertura', by.cobertura.score, H.medias, TAG.pintado, 'gaps');
    if (R.blank > 0.3) add('cobertura', by.cobertura.score - (R.blank > 0.45 ? 15 : -8), H.blanco, TAG.pintado, null);
    if (by.parejo.level === 'low' || (by.parejo.score != null && by.parejo.score < 76)) add('parejo', by.parejo.score, H.rayas, TAG.relleno, null);
    if (by.sombras.level === 'low') add('sombras', by.sombras.score, H.plano, TAG.sombras, 'flats');
    else if (by.sombras.level === 'ok') add('sombras', by.sombras.score, H.pocaSombra, TAG.sombras, 'flats');
    if (by.luz.level === 'low') add('luz', by.luz.score, H.luces, TAG.luz, 'lights');
    if (R.halo > 0.16) add('bordes', by.bordes.score, H.halo, TAG.bordes, 'halos');
    if (R.bleed > 0.03 || R.outside > 0.1) add('bordes', by.bordes.score - 1, H.fuera, TAG.bordes, R.marks.bleed.length ? 'bleed' : null);
    if (R.fams >= 8) add('color', 62, H.muchos, TAG.color, null);
    else if (R.fams <= 1 && R.palette.length) add('color', 62, H.mono, TAG.color, null);
    else if (R.spreadC > 0.05) add('color', 70, H.disparejo, TAG.color, null);
    if (R.palette.length && R.meanC < 0.055 && R.meanL > 0.82) add('color', 60, H.palido, TAG.color, null);
    else if (R.palette.length && R.meanL < 0.5) add('color', 72, H.oscuro, TAG.color, null);
    if (R.highlights < 0.1 && R.shadeElig > 0.12) add('brillos', 80, R.hlCount ? H.pocosBrillos : H.sinBrillos, TAG.detalles, null);
    if (R.marginPainted < 0.15 && hasBg(R)) add('fondo', 82, H.fondoBlanco, TAG.detalles, null);
    flaws.sort((p, q) => p.score - q.score);
    // siempre se habla de lo más flojo; los otros temas cambian en cada ronda (en una página muy buena, uno solo y al azar)
    const maxF = great ? 1 : 3, sel = great ? [] : flaws.slice(0, 1), rest = flaws.slice(sel.length);
    while (sel.length < maxF && rest.length) sel.push(rest.splice(Math.floor(rnd() * rest.length), 1)[0]);
    sel.sort((p, q) => p.score - q.score);
    sel.forEach(f => say(one(f.pool, F), f.tag, f.mark && R.marks[f.mark] && R.marks[f.mark].length ? f.mark : null));

    // 3) el color que más se usó en esta página, con su nombre. La broma depende de cuánto domina de verdad:
    //    "tanto rosado…" solo si el rosado manda en la página; si no, solo se nombran los dos colores más usados
    if (F.color && !flaws.some(f => f.pool === H.mono)) {
      const own = H.porColor[F.color], strong = F.pc >= 40 && R.coverage >= 0.5, clear = F.pc >= 33 && R.coverage >= 0.45;
      let t = null;
      if (strong && own && rnd() < 0.7) t = one(own, F);
      if (!t && clear) t = one(H.dominante, F);
      if (!t && F.color2) t = one(H.favoritos, F);
      say(t, TAG.color);
    }
    // si se sabe qué es el dibujo, casi siempre se habla de él (al empezar o aquí)
    if (F.tema && !temaSaid && rnd() < 0.65) say(one(H.tema, F), TAG.dibujo);
    // 4) a veces, el tamaño del dibujo
    if (rnd() < 0.4) {
      if (R.regions <= 12) say(one(H.simple, F), TAG.dibujo);
      else if (R.regions >= 80) say(one(H.detallado, F), TAG.dibujo);
    }
    // 5) lo que salió bien también recibe su queja, de mala gana (nunca sobre algo de lo que ya se burlaron)
    const bad = new Set(flaws.map(f => f.key)), goods = [];
    const good = (key, pool, tag) => { if (!bad.has(key)) goods.push([pool, tag]); };
    if (by.cobertura.level === 'top' && R.coverage >= 0.95) good('cobertura', H.coberturaOk, TAG.pintado);
    if (by.parejo.level === 'top') good('parejo', H.parejoOk, TAG.relleno);
    if (by.sombras.level === 'top') good('sombras', by.luz.level === 'low' ? H.sombrasSinRumbo : H.sombrasOk, TAG.sombras);
    if (by.luz.level === 'top' && F.de) good('luz', H.luzOk, TAG.luz);
    if (by.bordes.level === 'top') good('bordes', H.bordesOk, TAG.bordes);
    if (by.color.level === 'top') good('color', H.colorOk, TAG.color);
    if (R.highlights >= 0.2) good('brillos', H.brillosOk, TAG.detalles);
    if (R.marginPainted > 0.5) good('fondo', H.fondoOk, TAG.detalles);
    for (let k = goods.length - 1; k > 0; k--) { const j = Math.floor(rnd() * (k + 1)); const t = goods[k]; goods[k] = goods[j]; goods[j] = t; }
    goods.slice(0, clamp(6 - lines.length, 1, great ? 3 : 2)).forEach(g => say(one(g[0], F), g[1]));
    if (great) say(one(H.great, F));
    say(one(great ? H.closeGreat : H.close, F));
    return { lines, great };
  }

  window.Review = { analyze, judge, compose, roast, facts, colorName, CRIT };

  /* ================================================================ pantalla de la review */
  const A = window.App;
  if (!A) return; // (en el banco de pruebas no hay app)
  const { Store, Act, esc } = A;
  const $ = (q, r) => (r || document).querySelector(q);
  const Rv = { layer: null, bookId: null, n: 0, id: null, tone: 'amistosa', R: null, J: null, img: null, crop: null, mark: null, token: 0, prev: null, jokes: 1 };
  const MARK_NAME = { gaps: 'zonas a medio pintar', flats: 'zonas de color plano', halos: 'bordes blancos', bleed: 'color fuera de la línea', lights: 'hacia dónde va cada sombra', hl: 'brillitos' };

  function photoRec() {
    const b = Store.book(Rv.bookId), r = b && Store.rec(b, Rv.n);
    return r ? r.ph.find(p => p.id === Rv.id) || null : null;
  }
  /* lo que la persona escribió que es el dibujo ("conejo de pascua"…): hace que las frases hablen de él */
  function what() {
    const b = Store.book(Rv.bookId), r = b && Store.rec(b, Rv.n);
    return r && r.what ? String(r.what) : '';
  }
  /* el libro y la página de esta foto: datos que la app ya tiene y que las frases pueden nombrar */
  function ctx() {
    const b = Store.book(Rv.bookId);
    if (!b) return {};
    const st = Store.stats(b);
    return { book: b.name, page: Rv.n, done: st.done, left: st.known ? st.avail : 0 };
  }
  function whatChip() {
    const el = Rv.layer && $('#rvWhat', Rv.layer.el);
    if (!el) return;
    const w = what();
    el.innerHTML = w ? `✏️ Dibujo: <b>${esc(w)}</b>` : '✏️ ¿Qué es este dibujo? <span>Dímelo y las frases hablarán de él</span>';
    el.classList.toggle('set', !!w);
  }
  /* pregunta el tono y abre la review de la foto terminada (la más nueva si no se indica cuál) */
  function start(bookId, n, photoId) {
    const b = Store.book(bookId), r = b && Store.rec(b, n);
    if (!r || !r.ph.length) { A.toast('Primero sube la foto de la página terminada 📷'); return; }
    const id = photoId && r.ph.some(p => p.id === photoId) ? photoId : r.ph[r.ph.length - 1].id;
    A.choose({
      char: Chars.bunny({ body: true, item: 'pencil', expr: 'sparkle' }),
      title: '¿Cómo quieres tu review? ⭐',
      text: 'Miro la foto de tu página terminada y te cuento qué quedó lindo y qué se puede mejorar.<br><span class="tiny">Puedes cambiar de una a otra cuando quieras.</span>',
      buttons: [
        { label: '💕 Amistosa: con mucho cariño', value: 'amistosa' },
        { label: '🔍 Objetiva: directa y al grano', value: 'objetiva', cls: 'lav' },
        { label: '😈 Hater: de mentira, para reírse', value: 'hater', cls: 'devil' },
        { label: 'Ahora no', value: null, cls: 'ghost' },
      ],
    }).then(tone => {
      if (tone === 'hater') haterOK().then(yes => { if (yes) open(bookId, n, id, 'hater'); });
      else if (tone) open(bookId, n, id, tone);
    });
  }
  /* la review hater es una broma: la primera vez se explica y se pregunta antes de mostrarla */
  function haterOK() {
    if (Store.settings.hater) return Promise.resolve(true);
    return A.choose({
      media: `<div class="hater-duo">${Chars.bunny({ body: true, costume: 'devil', expr: 'smirk' })}${Chars.bear({ body: true, costume: 'devil', expr: 'smirk', item: 'trident' })}</div>`,
      title: 'La review hater es una broma 🎭',
      text: `${esc(Store.settings.bunny)} y ${esc(Store.settings.bear)} se disfrazan de diablitos y dicen puras pesadeces exageradas para hacerte reír. <b>Nada de lo que digan es verdad</b> ni es una crítica real a tu trabajo.<br><span class="tiny">Si quieres saber cómo quedó de verdad, usa la amistosa o la objetiva.</span>`,
      buttons: [{ label: '😈 ¡Dale, a reírse!', value: true, cls: 'devil' }, { label: 'Mejor no', value: false, cls: 'ghost' }],
    }).then(v => {
      if (v !== true) return false;
      Store.settings.hater = 1;
      Store.save();
      return true;
    });
  }
  function open(bookId, n, id, tone) {
    const b = Store.book(bookId);
    if (!b) return;
    if (A.UI.overlay === 'viewer') A.Viewer.close();
    A.closeSheet(true);
    if (Rv.layer) A.closeLayer(Rv.layer);
    Object.assign(Rv, { bookId, n, id, tone: tone || (Rv.tone === 'hater' ? 'amistosa' : Rv.tone), R: null, J: null, img: null, mark: null, jokes: 1 + Math.floor(Math.random() * 1000),
      salt: Math.floor(Math.random() * 1000), said: [], saidFor: id, saidRound: null, script: null });
    const ph = photoRec();
    Rv.crop = ph && ph.crop ? ph.crop : null;
    Rv.prev = ph && ph.rev ? ph.rev : null;
    Rv.layer = A.openLayer(`<div class="ov-top"><button class="icon-btn" data-act="stClose" aria-label="Cerrar">${A.ICON.close}</button>
        <div class="title">Review ⭐<small>Página ${n} · ${esc(b.name)}</small></div>
        <button class="icon-btn" data-act="rvCrop" aria-label="Recortar la foto"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M18 22V8a2 2 0 0 0-2-2H2"/></svg></button></div>
      <div class="st-body">
        <div class="seg-tabs" id="rvTone"></div>
        <div class="rv-photo"><canvas id="rvCanvas"></canvas><div class="rv-markcap hidden" id="rvCap"></div></div>
        <button class="rv-what" id="rvWhat" data-act="rvWhat"></button>
        <div id="rvBody"></div>
      </div>`, { cls: 'studio review', bars: ['#fff6f9', '#fff6f9'], onClose: () => { Rv.layer = null; Rv.token++; } });
    run();
  }
  function toneTabs() {
    const el = Rv.layer && $('#rvTone', Rv.layer.el);
    if (el) el.innerHTML = [['amistosa', '💕 Amistosa'], ['objetiva', '🔍 Objetiva'], ['hater', '😈 Hater']].map(([k, l]) => `<button class="${Rv.tone === k ? 'on' : ''}" data-act="rvTone" data-t="${k}">${l}</button>`).join('');
  }
  async function run() {
    if (!Rv.layer) return;
    const tok = ++Rv.token, el = Rv.layer.el, body = $('#rvBody', el);
    toneTabs();
    body.innerHTML = Rv.tone === 'hater'
      ? `<div class="st-loading">${Chars.bear({ costume: 'devil', expr: 'smirk' })}<p>Los diablitos están afilando la lengua…</p></div>`
      : `<div class="st-loading">${Chars.bunny({ expr: 'sparkle' })}<p>${Rv.tone === 'objetiva' ? 'Midiendo tu página…' : 'Mirando tu página con cariño…'}</p></div>`;
    try {
      if (!Rv.img) Rv.img = await Art.loadImage(await Platform.photoFull(Rv.id));
      if (tok !== Rv.token) return;
      drawPhoto();
      if (!Rv.R) {
        Rv.R = await analyze(Rv.img, Rv.crop);
        Rv.J = judge(Rv.R);
        if (tok !== Rv.token) return;
        if (Rv.R.ok) { // se guarda la nota para ver el avance la próxima vez
          const b = Store.book(Rv.bookId);
          if (b) Store.setPhotoReview(b, Rv.n, Rv.id, { s: Rv.J.overall, t: Date.now() });
        }
      }
      render();
    } catch (e) {
      console.error(e);
      if (tok === Rv.token) body.innerHTML = `<div class="card empty">${Chars.bear({ expr: 'sleepy' })}<p>No pude abrir esa foto 😿</p></div>`;
    }
  }
  function drawPhoto() {
    const cv = Rv.layer && $('#rvCanvas', Rv.layer.el), img = Rv.img;
    if (!cv || !img) return;
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, c = Rv.crop || [0, 0, 1, 1];
    const sx = c[0] * iw, sy = c[1] * ih, sw = (c[2] - c[0]) * iw, sh = (c[3] - c[1]) * ih;
    const W = cv.parentElement.clientWidth || 320, H = Math.round(W * sh / sw), dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.style.height = H + 'px';
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.drawImage(img, sx, sy, sw, sh, 0, 0, W, H);
    const R = Rv.R, cap = $('#rvCap', Rv.layer.el);
    if (!R || !Rv.mark || !R.marks[Rv.mark] || !R.marks[Rv.mark].length) { if (cap) cap.classList.add('hidden'); return; }
    const k = W / R.w, M = R.marks[Rv.mark];
    g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(0, 0, W, H);
    g.lineWidth = 3; g.lineCap = 'round';
    const ring = (x, y, r, col, dash) => {
      g.save(); g.setLineDash(dash || []); g.strokeStyle = '#fff'; g.lineWidth = 6; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke();
      g.strokeStyle = col; g.lineWidth = 3; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke(); g.restore();
    };
    if (Rv.mark === 'lights') {
      M.forEach(m => {
        const x = m[0] * k, y = m[1] * k, len = clamp(m[4] * k * 0.9, 16, 46), ex = x + m[2] * len, ey = y + m[3] * len;
        const arrow = (col, wd) => {
          g.strokeStyle = col; g.fillStyle = col; g.lineWidth = wd;
          g.beginPath(); g.moveTo(x - m[2] * len * 0.5, y - m[3] * len * 0.5); g.lineTo(ex, ey); g.stroke();
          const a = Math.atan2(m[3], m[2]);
          g.beginPath(); g.moveTo(ex + Math.cos(a) * 7, ey + Math.sin(a) * 7); g.lineTo(ex + Math.cos(a + 2.5) * 9, ey + Math.sin(a + 2.5) * 9); g.lineTo(ex + Math.cos(a - 2.5) * 9, ey + Math.sin(a - 2.5) * 9); g.closePath(); g.fill();
        };
        arrow('#fff', 7); arrow('#f29a00', 3.5);
      });
    } else if (Rv.mark === 'bleed') M.forEach(m => ring(m[0] * k, m[1] * k, 13, '#e0245e'));
    else if (Rv.mark === 'hl') M.forEach(m => ring(m[0] * k, m[1] * k, 12, '#f2a516'));
    else M.forEach(m => ring(m[0] * k, m[1] * k, clamp(m[2] * k * 1.05, 14, W * 0.3), Rv.mark === 'flats' ? '#8a6ae6' : '#e0245e', [8, 7]));
    if (cap) {
      cap.textContent = Rv.mark === 'lights' ? '☀️ Cada flecha apunta hacia donde esa zona recibe la luz' : '👀 Marcado: ' + MARK_NAME[Rv.mark];
      cap.classList.remove('hidden');
    }
  }

  function tipCard(t, friendly) {
    const canMark = t.mark && Rv.R.marks[t.mark] && Rv.R.marks[t.mark].length;
    const lesson = window.Learn && Learn.find(t.lesson);
    return `<div class="card rv-tip">
      <h4>${esc(t.title)}</h4>
      <p>${esc(t.text)}</p>
      <p class="rv-fix"><b>${friendly ? '💡 Truquito:' : '🔧 Corrección:'}</b> ${esc(t.fix)}</p>
      <div class="rv-btns">
        ${canMark ? `<button class="btn small soft ${Rv.mark === t.mark ? 'on' : ''}" data-act="rvMark" data-m="${t.mark}">👀 ${Rv.mark === t.mark ? 'Quitar marcas' : 'Ver en la foto'}</button>` : ''}
        ${lesson ? `<button class="btn small lav" data-act="rvLesson" data-id="${esc(t.lesson)}">📚 ${esc(lesson.title)}</button>` : ''}
      </div></div>`;
  }
  function paletteCard(out) {
    if (!out.palette || !out.palette.length) return '';
    return `<div class="section-title">Tu paleta 🎨</div>
      <div class="card rv-pal"><div class="rv-sw">${out.palette.map(c => `<span style="background:${c.hex}" title="${c.hex}"></span>`).join('')}</div>
      <p>Paleta <b>${esc(out.paletteWords.scheme)}</b>, de tonos <b>${esc(out.paletteWords.tone)}</b>.</p></div>`;
  }
  function render() {
    if (!Rv.layer) return;
    toneTabs();
    drawPhoto();
    const body = $('#rvBody', Rv.layer.el), R = Rv.R, J = Rv.J, friendly = Rv.tone !== 'objetiva';
    Rv.layer.el.classList.toggle('hater', Rv.tone === 'hater');
    // las palabras cambian cada vez que se abre la review (lo que se midió en la foto, no); dentro de una misma visita se mantienen
    const seed0 = (Rv.id || '').length + Rv.n * 7 + (Rv.id || 'x').charCodeAt((Rv.id || 'x').length - 1) + (Rv.salt || 0) * 13;
    whatChip();
    if (Rv.tone === 'hater') { body.innerHTML = haterHTML(R, J, seed0); return; }
    const out = compose(R, J, Rv.tone, { name: Store.settings.name, seed: seed0, what: what(), ctx: ctx() });
    const note = `<p class="tiny muted rv-note">${esc(out.note || '')}</p>`;
    if (out.limited) {
      body.innerHTML = `<div class="card rv-head ${friendly ? 'friendly' : 'objective'}">${friendly ? Chars.bunny({ expr: 'happy' }) : Chars.bear({})}<div><h3>${esc(out.title)}</h3><p>${esc(out.lead)}</p></div></div>
        <button class="btn soft block" data-act="rvCrop">✂️ Recortar la foto al dibujo</button>`;
      return;
    }
    const prev = Rv.prev && Math.abs(Rv.prev.s - J.overall) >= 1 && Date.now() - Rv.prev.t > 60000
      ? `<p class="tiny muted" style="margin:6px 0 0">Tu review anterior de esta foto: ${(Rv.prev.s / 10).toFixed(1).replace('.', ',')}</p>` : '';
    if (friendly) {
      body.innerHTML = `<div class="card rv-head friendly">${Chars.bunny({ expr: 'sparkle' })}<div><h3>${esc(out.title)}</h3><p>${esc(out.lead)}</p></div></div>
        <div class="section-title">Lo que más me gustó ✨</div>
        <div class="card rv-good">${out.good.map(x => `<div class="rv-li"><span>💗</span><p>${esc(x.text)}</p></div>`).join('')}</div>
        ${out.tips.length ? `<div class="section-title">Consejitos con cariño 💌</div>${out.tips.map(t => tipCard(t, true)).join('')}`
          : `<div class="card rv-tip"><h4>🌟 ¡Página redondita!</h4><p>${esc(out.challenge || '')}</p><div class="rv-btns"><button class="btn small lav" data-act="rvLearn">📚 Ver técnicas nuevas</button></div></div>`}
        ${paletteCard(out)}
        <button class="btn soft block" style="margin-top:14px" data-act="rvTone" data-t="objetiva">🔍 Ver también la review objetiva</button>
        ${note}`;
      return;
    }
    const lvl = window.Learn && Learn.level(out.levelHint);
    body.innerHTML = `<div class="card rv-head objective">${Chars.bear({})}<div><div class="rv-score">${(J.overall / 10).toFixed(1).replace('.', ',')}<small> / 10</small></div><p>${esc(out.lead)}</p>${prev}</div></div>
      <div class="section-title">Criterio por criterio</div>
      <div class="card rv-rows">${out.rows.map(r => `<div class="rv-row">
          <div class="rv-row-top"><span class="rv-name">${r.emoji} ${esc(r.name)}</span><span class="rv-num ${r.level}">${r.score == null ? '—' : (r.score / 10).toFixed(1).replace('.', ',')}</span></div>
          <div class="rv-bar"><i class="${r.level}" style="width:${r.score == null ? 0 : r.score}%"></i></div>
          <p>${esc(r.fact)}</p></div>`).join('')}</div>
      ${out.tips.length ? `<div class="section-title">Qué corregir (de más a menos importante)</div>${out.tips.map(t => tipCard(t, false)).join('')}` : '<div class="card rv-tip"><h4>Sin correcciones importantes</h4><p>No se detectaron errores que valga la pena corregir en esta página.</p></div>'}
      <div class="section-title">Puntos fuertes</div>
      <div class="card rv-good">${out.good.map(x => `<div class="rv-li"><span>✔️</span><p>${esc(x.text)}</p></div>`).join('')}</div>
      ${paletteCard(out)}
      ${lvl ? `<button class="btn lav block" style="margin-top:14px" data-act="rvLevel" data-id="${lvl.id}">📚 Para practicar: nivel ${esc(lvl.name.toLowerCase())}</button>` : ''}
      <button class="btn soft block" style="margin-top:10px" data-act="rvTone" data-t="amistosa">💕 Ver también la review amistosa</button>
      ${note}`;
  }

  /* la review de humor: aviso arriba, frases de los diablitos y, al final, lo que de verdad quedó lindo */
  function haterHTML(R, J, seed0) {
    if (!Rv.said || Rv.saidFor !== Rv.id) { Rv.said = []; Rv.saidFor = Rv.id; }
    const st = Store.settings;
    // al pedir "otra ronda" se evitan las frases ya dichas; al volver a dibujar la misma ronda, se repite igual
    if (Rv.saidRound !== Rv.jokes) { Rv.saidRound = Rv.jokes; Rv.script = roast(R, J, Rv.jokes, { what: what(), ctx: ctx(), avoid: new Set(Rv.said) }); Rv.said = Rv.said.concat(Rv.script.lines.map(l => l.text)).slice(-90); }
    const script = Rv.script;
    const names = { bunny: st.bunny, bear: st.bear };
    const faces = { bunny: Chars.bunny({ costume: 'devil', expr: 'smirk' }), bear: Chars.bear({ costume: 'devil', expr: 'smirk' }) };
    const truth = R.ok ? compose(R, J, 'amistosa', { name: '', seed: seed0, what: what(), ctx: ctx() }).good.slice(0, 2) : [];
    return `<div class="hater-banner">🎭 <b>Esto es una broma.</b> Los diablitos exageran todo para hacer reír: nada de lo que dicen es verdad ni es una crítica real.</div>
      <div class="card rv-head hater">
        <div class="hater-duo">${Chars.bunny({ body: true, costume: 'devil', expr: 'smirk' })}${Chars.bear({ body: true, costume: 'devil', expr: 'smirk', item: 'trident' })}</div>
        <div><h3>Los diablitos opinan 😈</h3><p>${esc(st.bunny)} y ${esc(st.bear)} amanecieron pesados. Agárrate.</p></div>
      </div>
      ${script.lines.map((l, i) => `<div class="hb ${l.who === 'bear' ? 'r' : 'l'}" style="animation-delay:${(i * 0.09).toFixed(2)}s">
          <div class="hb-face">${faces[l.who]}</div>
          <div class="hb-txt"><b>${esc(names[l.who])} 😈</b>${l.tag ? `<span class="hb-tag">${esc(l.tag)}</span>` : ''}<p>${esc(l.text)}</p>
            ${l.mark ? `<button class="hb-where ${Rv.mark === l.mark ? 'on' : ''}" data-act="rvMark" data-m="${l.mark}">👀 ${Rv.mark === l.mark ? 'Quitar marcas' : '¿Dónde? Ver en la foto'}</button>` : ''}</div></div>`).join('')}
      <button class="btn devil block" style="margin-top:6px" data-act="rvJokes">🎲 Otra ronda de pesadeces</button>
      <div class="card rv-truth">
        <div class="rv-truth-top">${Chars.bunny({ expr: 'happy' })}<div><h4>😇 Ya, hablando en serio</h4><p>Todo lo de arriba era actuación: se quitan los cuernitos y te dicen la verdad.</p></div>${Chars.bear({ expr: 'happy' })}</div>
        ${truth.map(x => `<div class="rv-li"><span>💗</span><p>${esc(x.text)}</p></div>`).join('')}
        ${script.limited ? '<p class="tiny muted" style="margin:8px 0 0">En serio: no se distinguen bien las líneas del dibujo en esta foto. Prueba con otra, derechita y con buena luz, o recórtala con ✂️.</p>' : ''}
        <div class="rv-btns"><button class="btn small" data-act="rvTone" data-t="amistosa">💕 Ver la review amistosa</button><button class="btn small lav" data-act="rvTone" data-t="objetiva">🔍 Ver la objetiva</button></div>
      </div>
      <p class="tiny muted rv-note">La review hater es solo un juego de humor: sus frases son bromas inventadas y no miden la calidad de tu trabajo.</p>`;
  }

  Object.assign(Act, {
    rvStart(el) { start(el.dataset.book, +el.dataset.n, el.dataset.id || null); },
    rvTone(el) {
      const t = el.dataset.t;
      if (Rv.tone === t) return;
      const go = () => {
        Rv.tone = t; Rv.mark = null;
        if (Rv.R) { render(); if (Rv.layer) Rv.layer.el.scrollTop = 0; } else run();
      };
      if (t === 'hater') haterOK().then(yes => { if (yes && Rv.layer) go(); }); else go();
    },
    rvJokes() {
      Rv.jokes++; Rv.mark = null;
      render();
      Platform.haptic('light');
      // se vuelve al comienzo de la ronda nueva, con el aviso de que es una broma a la vista
      const h = Rv.layer && Rv.layer.el.querySelector('.hater-banner');
      if (h && h.scrollIntoView) h.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    rvWhat() {
      if (!Rv.layer) return;
      A.openSheet(`<div class="sheet-head"><h2>¿Qué es este dibujo?</h2></div>
        <p class="muted" style="margin:-6px 0 12px">Escríbelo en pocas palabras (por ejemplo: <b>conejo de pascua</b>, <b>mandala de flores</b>, <b>gatito con taza</b>). La app no reconoce dibujos: con esto las frases de la review pueden hablar de él.</p>
        <div class="field"><label for="rvWhatIn">El dibujo es…</label><input class="input" id="rvWhatIn" maxlength="40" value="${esc(what())}" placeholder="Es opcional" autocomplete="off" data-enter="rvWhatOk"></div>
        <div class="btn-col"><button class="btn big block" id="rvWhatOk" data-act="rvWhatSave">Guardar</button>${what() ? '<button class="btn ghost block" data-act="rvWhatClear">Quitar</button>' : ''}</div>`, { animate: true });
      setTimeout(() => { const i = document.getElementById('rvWhatIn'); if (i) { try { i.focus(); } catch (e) { /* nada */ } } }, 250);
    },
    rvWhatSave() {
      const i = document.getElementById('rvWhatIn'), b = Store.book(Rv.bookId);
      if (b) Store.setWhat(b, Rv.n, i ? i.value : '');
      A.closeSheet(true);
      Rv.saidRound = null; // las bromas se rehacen: ahora saben qué es el dibujo
      if (Rv.layer && Rv.R) render();
    },
    rvWhatClear() {
      const b = Store.book(Rv.bookId);
      if (b) Store.setWhat(b, Rv.n, '');
      A.closeSheet(true);
      Rv.saidRound = null;
      if (Rv.layer && Rv.R) render();
    },
    rvMark(el) {
      Rv.mark = Rv.mark === el.dataset.m ? null : el.dataset.m;
      render();
      if (Rv.mark && Rv.layer) Rv.layer.el.scrollTo({ top: 0, behavior: 'smooth' });
    },
    rvLesson(el) { if (window.Learn) Learn.openById(el.dataset.id); },
    rvLevel(el) { if (window.Learn) Learn.openLevel(el.dataset.id); },
    rvLearn() { if (window.Learn) Learn.openNext(); },
    rvCrop() {
      if (!Rv.layer || !window.Editor) return;
      Editor.forPhoto(Rv.bookId, Rv.n, Rv.id, id => { // la review se rehace con la foto ya recortada
        Object.assign(Rv, { id, img: null, crop: null, R: null, J: null, mark: null, prev: null, saidRound: null, script: null });
        run();
      });
    },
  });
  window.Review.start = start;
  window.Review.open = open;
})();
