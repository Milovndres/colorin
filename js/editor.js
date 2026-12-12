/* Colorín · editor de fotos.
   Recorta una foto para que se vea solo el dibujo (sin la mesa ni lo de alrededor), de dos formas:
   - automática: busca la hoja (o el dibujo) dentro de la foto y propone sus 4 esquinas;
   - a mano: se arrastran las esquinas.
   Si la foto se tomó inclinada, "endereza" la hoja para que quede como vista desde arriba.
   La foto original se conserva: siempre se puede volver a ella o editarla de nuevo.
   Todo ocurre en el teléfono. */
(function () {
  'use strict';
  const Art = window.Art, U = Art.util;
  const { clamp, frame, boxBlur, maxFilter, label8, convexHull } = U;
  const MAX_OUT = 1800;

  /* ================================================================ geometría */
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
  const cross2 = (a, b) => a[0] * b[1] - a[1] * b[0];
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  function polyArea(p) {
    let s = 0;
    for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - a[1] * b[0]; }
    return s / 2;
  }
  function lineHit(p1, p2, p3, p4) { // cruce de las rectas p1-p2 y p3-p4
    const d1 = sub(p2, p1), d2 = sub(p4, p3), den = cross2(d1, d2);
    if (Math.abs(den) < 1e-9) return null;
    const t = cross2(sub(p3, p1), d2) / den;
    return [p1[0] + d1[0] * t, p1[1] + d1[1] * t];
  }
  /* el cuadrilátero más ajustado que contiene a un polígono convexo: se van quitando lados (alargando
     sus dos vecinos hasta que se juntan), empezando siempre por el que menos superficie agrega */
  function enclosingQuad(hull) {
    const P = hull.slice();
    let guard = 0;
    while (P.length > 4 && guard++ < 600) {
      const n = P.length;
      let best = -1, bestA = Infinity, bestX = null;
      for (let i = 0; i < n; i++) {
        const a = P[(i - 1 + n) % n], b = P[i], c = P[(i + 1) % n], d = P[(i + 2) % n];
        const X = lineHit(a, b, d, c);
        if (!X) continue;
        if ((X[0] - b[0]) * (b[0] - a[0]) + (X[1] - b[1]) * (b[1] - a[1]) < 0) continue; // el cruce debe quedar "hacia afuera"
        if ((X[0] - c[0]) * (c[0] - d[0]) + (X[1] - c[1]) * (c[1] - d[1]) < 0) continue;
        const add = Math.abs(cross2(sub(X, b), sub(c, b))) / 2;
        if (add < bestA) { bestA = add; best = i; bestX = X; }
      }
      if (best < 0) return null;
      P[best] = bestX;
      P.splice((best + 1) % n, 1);
    }
    return P.length === 4 ? P : null;
  }
  /* ordena 4 esquinas: arriba-izquierda, arriba-derecha, abajo-derecha, abajo-izquierda */
  function orderQuad(q) {
    const cx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, cy = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4;
    const s = q.slice().sort((a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx));
    let k = 0;
    s.forEach((p, i) => { if (p[0] + p[1] < s[k][0] + s[k][1]) k = i; });
    return [s[k], s[(k + 1) % 4], s[(k + 2) % 4], s[(k + 3) % 4]];
  }
  function quadOK(q, w, h) {
    let sign = 0;
    for (let i = 0; i < 4; i++) {
      const a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4];
      const cr = cross2(sub(b, a), sub(c, b));
      if (Math.abs(cr) < 1e-6) return false;
      if (!sign) sign = Math.sign(cr); else if (Math.sign(cr) !== sign) return false; // tiene que ser convexo
      if (dist(a, b) < Math.min(w, h) * 0.12) return false;
      const u = sub(a, b), v = sub(c, b);
      const ang = Math.acos(clamp((u[0] * v[0] + u[1] * v[1]) / ((Math.hypot(u[0], u[1]) * Math.hypot(v[0], v[1])) || 1), -1, 1)) * 180 / Math.PI;
      if (ang < 48 || ang > 132) return false;
    }
    return Math.abs(polyArea(q)) > w * h * 0.08;
  }
  const isRect = q => Math.abs(q[0][1] - q[1][1]) < 0.004 && Math.abs(q[2][1] - q[3][1]) < 0.004 && Math.abs(q[0][0] - q[3][0]) < 0.004 && Math.abs(q[1][0] - q[2][0]) < 0.004;
  const FULL = () => [[0, 0], [1, 0], [1, 1], [0, 1]];

  /* ================================================================ buscar la hoja (automático) */
  /* src: imagen o lienzo. Devuelve { quad: 4 esquinas entre 0 y 1, kind: 'page' (la hoja completa, se puede
     enderezar) | 'content' (solo se ve papel: se recorta alrededor del dibujo) | 'none' (no se encontró) } */
  async function detect(src) {
    const sw = src.naturalWidth || src.width, sh = src.naturalHeight || src.height;
    const k = Math.min(1, 320 / Math.max(sw, sh));
    const w = Math.max(24, Math.round(sw * k)), h = Math.max(24, Math.round(sh * k)), N = w * h;
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingEnabled = true;
    g.drawImage(src, 0, 0, w, h);
    const px = g.getImageData(0, 0, w, h).data;
    let L = new Float32Array(N), A = new Float32Array(N), B = new Float32Array(N);
    for (let i = 0, j = 0; i < N; i++, j += 4) {
      const lab = U.rgb2lab([px[j] / 255, px[j + 1] / 255, px[j + 2] / 255]);
      L[i] = lab[0]; A[i] = lab[1]; B[i] = lab[2];
    }
    L = boxBlur(L, w, h, 1); A = boxBlur(A, w, h, 1); B = boxBlur(B, w, h, 1);
    await frame();

    // 1) el borde de la foto: ¿se ve un solo material (la mesa, o puro papel) o dos (mesa y hoja)?
    const m = Math.max(2, Math.round(Math.min(w, h) * 0.03)), ring = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x < m || y < m || x >= w - m || y >= h - m) ring.push(y * w + x);
    let lo = ring[0], hi = ring[0];
    ring.forEach(i => { if (L[i] < L[lo]) lo = i; if (L[i] > L[hi]) hi = i; });
    let c1 = [L[lo], A[lo], B[lo]], c2 = [L[hi], A[hi], B[hi]], n1 = 0, n2 = 0;
    const d3 = (i, c) => Math.hypot((L[i] - c[0]) * 0.75, A[i] - c[1], B[i] - c[2]);
    const side = new Uint8Array(ring.length);
    for (let it = 0; it < 8; it++) {
      const s1 = [0, 0, 0], s2 = [0, 0, 0];
      n1 = 0; n2 = 0;
      ring.forEach((i, r) => {
        if (d3(i, c1) <= d3(i, c2)) { side[r] = 0; n1++; s1[0] += L[i]; s1[1] += A[i]; s1[2] += B[i]; } else { side[r] = 1; n2++; s2[0] += L[i]; s2[1] += A[i]; s2[2] += B[i]; }
      });
      if (n1) c1 = s1.map(v => v / n1);
      if (n2) c2 = s2.map(v => v / n2);
    }
    const sep = Math.hypot((c1[0] - c2[0]) * 0.75, c1[1] - c2[1], c1[2] - c2[2]);
    const two = sep >= 0.075 && Math.min(n1, n2) >= ring.length * 0.05;
    const paperish = c => c[0] - 2.2 * Math.hypot(c[1], c[2]);
    // el fondo es el material del borde que NO parece papel (o el único que hay)
    const bgC = !two ? (n1 >= n2 ? c1 : c2) : (paperish(c1) > paperish(c2) ? c2 : c1);
    const otherC = !two ? null : (bgC === c1 ? c2 : c1);

    // 2) el color del fondo en cada punto: se mezcla el de las 4 esquinas (aguanta una luz dispareja)
    const cw = Math.max(3, Math.round(w * 0.1)), ch = Math.max(3, Math.round(h * 0.1));
    const corner = (x0, y0) => {
      const v = [[], [], []];
      for (let y = y0; y < y0 + ch; y++) for (let x = x0; x < x0 + cw; x++) { const i = y * w + x; v[0].push(L[i]); v[1].push(A[i]); v[2].push(B[i]); }
      const med = v.map(a => { a.sort((p, q) => p - q); return a[a.length >> 1]; });
      const dB = Math.hypot((med[0] - bgC[0]) * 0.75, med[1] - bgC[1], med[2] - bgC[2]);
      const dO = otherC ? Math.hypot((med[0] - otherC[0]) * 0.75, med[1] - otherC[1], med[2] - otherC[2]) : Infinity;
      return dB <= dO ? med : null; // esquina que no es fondo (la hoja llega hasta ahí): no sirve como muestra
    };
    const cs = [corner(0, 0), corner(w - cw, 0), corner(0, h - ch), corner(w - cw, h - ch)];
    const good = cs.filter(Boolean);
    const fill = good.length ? [0, 1, 2].map(c => good.reduce((s, v) => s + v[c], 0) / good.length) : bgC;
    const [c00, c10, c01, c11] = cs.map(c => c || fill);
    const D = new Float32Array(N);
    for (let y = 0; y < h; y++) {
      const fy = y / (h - 1);
      for (let x = 0; x < w; x++) {
        const fx = x / (w - 1), i = y * w + x;
        const b0 = (c00[0] * (1 - fx) + c10[0] * fx) * (1 - fy) + (c01[0] * (1 - fx) + c11[0] * fx) * fy;
        const b1 = (c00[1] * (1 - fx) + c10[1] * fx) * (1 - fy) + (c01[1] * (1 - fx) + c11[1] * fx) * fy;
        const b2 = (c00[2] * (1 - fx) + c10[2] * fx) * (1 - fy) + (c01[2] * (1 - fx) + c11[2] * fx) * fy;
        D[i] = Math.hypot((L[i] - b0) * 0.7, A[i] - b1, B[i] - b2);
      }
    }
    // tolerancia: según qué tan parejo es el fondo en el borde
    const rd = [];
    ring.forEach((i, r) => { if (!two || (side[r] === 0) === (bgC === c1)) rd.push(D[i]); });
    rd.sort((p, q) => p - q);
    const tol = clamp((rd.length ? rd[Math.floor(rd.length * 0.92)] : 0.05) * 1.6 + 0.02, 0.05, 0.17);

    // 3) el fondo es lo que se alcanza desde el borde sin cruzar nada distinto
    const solid = new Float32Array(N);
    for (let i = 0; i < N; i++) solid[i] = D[i] > tol ? 1 : 0;
    const gapR = Math.max(1, Math.round(Math.min(w, h) * 0.01));
    const wall = maxFilter(solid, w, h, gapR);
    const bg = new Uint8Array(N), stack = new Int32Array(N);
    let sp = 0;
    const push = i => { if (!bg[i] && wall[i] < 0.5) { bg[i] = 1; stack[sp++] = i; } };
    for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
    for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
    while (sp) {
      const i = stack[--sp], x = i % w;
      if (x > 0) push(i - 1);
      if (x < w - 1) push(i + 1);
      if (i >= w) push(i - w);
      if (i < N - w) push(i + w);
    }
    const bgF = new Float32Array(N);
    for (let i = 0; i < N; i++) bgF[i] = bg[i];
    const grown = maxFilter(bgF, w, h, gapR);
    const fig = new Uint8Array(N);
    for (let i = 0; i < N; i++) fig[i] = bg[i] || (grown[i] > 0.5 && solid[i] < 0.5) ? 0 : 1;
    await frame();

    // 4) piezas: se dejan las grandes (y se descartan manchas del borde, como una sombra en una esquina)
    const comp = label8(fig, w, h), nC = comp.count;
    const area = new Float64Array(nC + 1), edge = new Uint8Array(nC + 1);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const c = comp.lab[y * w + x];
      if (!c) continue;
      area[c]++;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) edge[c] = 1;
    }
    let big = 0;
    for (let c = 1; c <= nC; c++) if (area[c] > area[big] || !big) big = c;
    if (!nC || area[big] < N * 0.01) return { quad: FULL(), kind: 'none' };
    const keep = new Uint8Array(nC + 1);
    for (let c = 1; c <= nC; c++) keep[c] = area[c] >= area[big] * 0.03 && (!edge[c] || edge[big] || area[c] >= area[big] * 0.5) ? 1 : 0;
    let tot = 0, x0 = w, y0 = h, x1 = 0, y1 = 0;
    const pts = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!fig[i] || !keep[comp.lab[i]]) continue;
      tot++;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1 || !fig[i - 1] || !fig[i + 1] || !fig[i - w] || !fig[i + w]) pts.push([x + 0.5, y + 0.5]);
    }
    if (tot < N * 0.04 || tot > N * 0.975) return { quad: FULL(), kind: 'none' };

    // 5) ¿es una hoja (un bloque macizo de 4 lados) o solo el dibujo sobre papel?
    const rectQuad = pad => {
      const px2 = w * pad, py2 = h * pad;
      const ax = clamp((x0 - px2) / w, 0, 1), ay = clamp((y0 - py2) / h, 0, 1), bx = clamp((x1 + 1 + px2) / w, 0, 1), by = clamp((y1 + 1 + py2) / h, 0, 1);
      return [[ax, ay], [bx, ay], [bx, by], [ax, by]];
    };
    const hull = convexHull(pts);
    let q = hull.length >= 4 ? enclosingQuad(polyArea(hull) < 0 ? hull.slice().reverse() : hull) : null;
    if (q) {
      q = orderQuad(q);
      const fit = tot / Math.abs(polyArea(q));
      if (fit >= 0.86 && quadOK(q, w, h)) {
        // un pelito hacia adentro, para no dejar un borde de mesa
        const cx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, cy = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4;
        const out = q.map(p => [clamp((p[0] + (cx - p[0]) * 0.012) / w, 0, 1), clamp((p[1] + (cy - p[1]) * 0.012) / h, 0, 1)]);
        const straight = Math.max(Math.abs(out[0][1] - out[1][1]), Math.abs(out[3][1] - out[2][1]), Math.abs(out[0][0] - out[3][0]), Math.abs(out[1][0] - out[2][0])) < 0.012;
        if (straight) return { quad: rectQuad(-0.008), kind: 'page', straight: true };
        return { quad: out, kind: 'page', straight: false };
      }
    }
    let ringBg = 0;
    ring.forEach(i => { if (bg[i]) ringBg++; });
    if (ringBg < ring.length * 0.8) return { quad: FULL(), kind: 'none' }; // fondo con dibujos o muy desordenado
    return { quad: rectQuad(0.025), kind: 'content' };
  }

  /* ================================================================ enderezar */
  function solve(M, b) { // sistema lineal chico (eliminación de Gauss con pivote)
    const n = b.length, a = M.map((r, i) => r.concat([b[i]]));
    for (let c = 0; c < n; c++) {
      let p = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
      if (Math.abs(a[p][c]) < 1e-12) return null;
      const t = a[c]; a[c] = a[p]; a[p] = t;
      for (let r = c + 1; r < n; r++) {
        const f = a[r][c] / a[c][c];
        for (let k2 = c; k2 <= n; k2++) a[r][k2] -= f * a[c][k2];
      }
    }
    const x = new Array(n);
    for (let r = n - 1; r >= 0; r--) {
      let s = a[r][n];
      for (let k2 = r + 1; k2 < n; k2++) s -= a[r][k2] * x[k2];
      x[r] = s / a[r][r];
    }
    return x;
  }
  /* la transformación que lleva cada punto (u, v) de la foto enderezada a su lugar (x, y) en la foto original */
  function homography(dst, srcQ) {
    const M = [], b = [];
    for (let i = 0; i < 4; i++) {
      const [u, v] = dst[i], [x, y] = srcQ[i];
      M.push([u, v, 1, 0, 0, 0, -u * x, -v * x]); b.push(x);
      M.push([0, 0, 0, u, v, 1, -u * y, -v * y]); b.push(y);
    }
    return solve(M, b);
  }
  /* proporción real (ancho / alto) de una hoja rectangular a partir de cómo se ve en la foto.
     Con la foto inclinada, medir los lados no basta: lo que se aleja se ve más corto.
     Método de Zhang y He ("Whiteboard scanning and image enhancement"): de las 4 esquinas se saca qué tan
     inclinada está la hoja. Necesita saber el "zoom" de la cámara (su distancia focal): se calcula de la misma
     foto cuando la hoja está inclinada hacia dos lados; si no, se usa el de una cámara de teléfono típica. */
  function aspect(q, W, H) {
    const naive = (dist(q[0], q[1]) + dist(q[3], q[2])) / ((dist(q[0], q[3]) + dist(q[1], q[2])) || 1);
    try {
      const cx = W / 2, cy = H / 2, long = Math.max(W, H);
      const m1 = [q[0][0] - cx, q[0][1] - cy, 1], m2 = [q[1][0] - cx, q[1][1] - cy, 1], m3 = [q[3][0] - cx, q[3][1] - cy, 1], m4 = [q[2][0] - cx, q[2][1] - cy, 1];
      const X = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const k2 = dot(X(m1, m4), m3) / dot(X(m2, m4), m3), k3 = dot(X(m1, m4), m2) / dot(X(m3, m4), m2);
      const n2 = [k2 * m2[0] - m1[0], k2 * m2[1] - m1[1], k2 - 1], n3 = [k3 * m3[0] - m1[0], k3 * m3[1] - m1[1], k3 - 1];
      let f2 = 0.8 * long * 0.8 * long; // cámara principal de un teléfono: unos 26 mm
      if (Math.abs(n2[2]) > 1e-4 && Math.abs(n3[2]) > 1e-4) {
        const v = -(n2[0] * n3[0] + n2[1] * n3[1]) / (n2[2] * n3[2]);
        if (v > Math.pow(0.5 * long, 2) && v < Math.pow(2.2 * long, 2)) f2 = v;
      }
      const r = Math.sqrt(((n2[0] * n2[0] + n2[1] * n2[1]) / f2 + n2[2] * n2[2]) / ((n3[0] * n3[0] + n3[1] * n3[1]) / f2 + n3[2] * n3[2]));
      return isFinite(r) && r > naive * 0.7 && r < naive * 1.45 ? r : naive;
    } catch (e) { return naive; }
  }
  /* src: lienzo con la foto (ya girada); quad: 4 esquinas entre 0 y 1. Devuelve un lienzo con el recorte enderezado */
  function warp(src, quad) {
    const sw = src.width, sh = src.height;
    const q = quad.map(p => [p[0] * sw, p[1] * sh]);
    const out = document.createElement('canvas');
    if (isRect(quad)) { // recorte recto: no hace falta enderezar
      const x = Math.round(q[0][0]), y = Math.round(q[0][1]), cw = Math.max(8, Math.round(q[1][0] - q[0][0])), ch = Math.max(8, Math.round(q[3][1] - q[0][1]));
      const k = Math.min(1, MAX_OUT / Math.max(cw, ch));
      out.width = Math.max(8, Math.round(cw * k)); out.height = Math.max(8, Math.round(ch * k));
      const g = out.getContext('2d');
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
      g.drawImage(src, x, y, cw, ch, 0, 0, out.width, out.height);
      return out;
    }
    const H0 = Math.max(dist(q[0], q[3]), dist(q[1], q[2])), W0 = Math.max(dist(q[0], q[1]), dist(q[3], q[2]));
    const r = aspect(q, sw, sh);
    let oh = H0, ow = H0 * r;
    if (ow < W0) { ow = W0; oh = W0 / r; }
    const k = Math.min(1, MAX_OUT / Math.max(ow, oh));
    const W = Math.max(8, Math.round(ow * k)), Hh = Math.max(8, Math.round(oh * k));
    out.width = W; out.height = Hh;
    const hm = homography([[0, 0], [W, 0], [W, Hh], [0, Hh]], q);
    const og = out.getContext('2d');
    if (!hm) { og.drawImage(src, 0, 0, W, Hh); return out; }
    const S = src.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, sw, sh).data;
    const img = og.createImageData(W, Hh), d = img.data;
    for (let v = 0; v < Hh; v++) {
      const vv = v + 0.5;
      let X = hm[1] * vv + hm[2] + hm[0] * 0.5, Y = hm[4] * vv + hm[5] + hm[3] * 0.5, Wd = hm[7] * vv + 1 + hm[6] * 0.5;
      for (let u = 0, j = v * W * 4; u < W; u++, j += 4) {
        let sx = X / Wd - 0.5, sy = Y / Wd - 0.5;
        X += hm[0]; Y += hm[3]; Wd += hm[6];
        if (sx < 0) sx = 0; else if (sx > sw - 1.001) sx = sw - 1.001;
        if (sy < 0) sy = 0; else if (sy > sh - 1.001) sy = sh - 1.001;
        const x0 = sx | 0, y0 = sy | 0, fx = sx - x0, fy = sy - y0, i = (y0 * sw + x0) * 4, i2 = i + sw * 4;
        const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
        d[j] = S[i] * w00 + S[i + 4] * w10 + S[i2] * w01 + S[i2 + 4] * w11;
        d[j + 1] = S[i + 1] * w00 + S[i + 5] * w10 + S[i2 + 1] * w01 + S[i2 + 5] * w11;
        d[j + 2] = S[i + 2] * w00 + S[i + 6] * w10 + S[i2 + 2] * w01 + S[i2 + 6] * w11;
        d[j + 3] = 255;
      }
    }
    og.putImageData(img, 0, 0);
    return out;
  }
  /* la foto girada 0, 90, 180 o 270 grados, en un lienzo */
  function rotated(img, rot) {
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, swap = rot === 90 || rot === 270;
    const c = document.createElement('canvas');
    c.width = swap ? ih : iw; c.height = swap ? iw : ih;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.translate(c.width / 2, c.height / 2);
    g.rotate(rot * Math.PI / 180);
    g.drawImage(img, -iw / 2, -ih / 2);
    return c;
  }

  window.Editor = { detect, warp, rotated, aspect, isRect, FULL };

  /* ================================================================ pantalla del editor */
  const A = window.App;
  if (!A) return; // (en el banco de pruebas no hay app)
  const { Store, Act } = A;
  const $ = (q, r) => (r || document).querySelector(q);
  const Ed = { layer: null, o: null, img: null, rot: 0, work: null, quad: FULL(), free: false, drag: null, busy: false, k: 1 };
  const isFull = q => isRect(q) && q[0][0] < 0.004 && q[0][1] < 0.004 && q[2][0] > 0.996 && q[2][1] > 0.996;
  const round4 = q => q.map(p => [Math.round(p[0] * 10000) / 10000, Math.round(p[1] * 10000) / 10000]);
  function convex(q) {
    let sign = 0;
    const asp = Ed.work ? Ed.work.height / Ed.work.width : 1;
    const P = q.map(p => [p[0], p[1] * asp]);
    for (let i = 0; i < 4; i++) {
      const cr = cross2(sub(P[(i + 1) % 4], P[i]), sub(P[(i + 2) % 4], P[(i + 1) % 4]));
      if (Math.abs(cr) < 0.004) return false;
      if (!sign) sign = Math.sign(cr); else if (Math.sign(cr) !== sign) return false;
      if (dist(P[i], P[(i + 1) % 4]) < 0.09) return false;
    }
    return true;
  }

  /* o: { id: la foto que se ve ahora · orig: su original, si ya estaba editada · ed: última edición { q, r, f } ·
          onDone({ id, orig, ed }) al guardar · onRestore() al volver a la original } */
  async function open(o) {
    if (Ed.layer) A.closeLayer(Ed.layer);
    Object.assign(Ed, { o, img: null, rot: 0, work: null, quad: FULL(), free: false, drag: null, busy: false });
    const edited = !!(o.orig && o.orig !== o.id);
    Ed.layer = A.openLayer(`<div class="ov-top"><button class="icon-btn" data-act="stClose" aria-label="Cerrar">${A.ICON.close}</button>
        <div class="title">Recortar foto<small id="edSub">Buscando el dibujo…</small></div><div style="width:44px"></div></div>
      <div class="ed-wrap"><div class="ed-stage" id="edStage">
        <canvas id="edCv"></canvas>
        <svg id="edSvg" preserveAspectRatio="none" aria-label="Arrastra las esquinas"></svg>
        <canvas id="edLoupe" class="ed-loupe hidden" width="216" height="216"></canvas>
      </div></div>
      <div class="ed-panel">
        <div class="ed-tools">
          <button class="ed-tool" data-act="edAuto"><b>✨</b>Automático</button>
          <button class="ed-tool" data-act="edRotate"><b>↻</b>Girar</button>
          <button class="ed-tool" data-act="edFull"><b>⬜</b>Toda la foto</button>
        </div>
        <label class="ed-switch"><input type="checkbox" id="edFree"><span>📐 <b>Enderezar la hoja</b><small>Mueve cada esquina por separado; queda como vista desde arriba</small></span></label>
        <div class="btn-row">${edited ? '<button class="btn soft" data-act="edRestore">↩️ Original</button>' : ''}<button class="btn" data-act="edDone">Listo ✓</button></div>
      </div>`, { cls: 'studio editor', over: true, bars: ['#3a2f37', '#3a2f37'], onClose: () => { Ed.layer = null; Ed.work = null; Ed.img = null; } });
    const el = Ed.layer.el;
    $('#edFree', el).addEventListener('change', e => {
      Ed.free = e.target.checked;
      if (!Ed.free) Ed.quad = boundsOf(Ed.quad); // recorte recto: se toma el rectángulo que lo contiene
      draw();
    });
    bind();
    try {
      Ed.img = await Art.loadImage(await Platform.photoFull(o.orig || o.id));
    } catch (e) {
      console.error(e);
      if (Ed.layer) { A.closeLayer(Ed.layer); A.toast('No pude abrir esa foto 😿'); }
      return;
    }
    if (!Ed.layer) return;
    const prev = o.ed && Array.isArray(o.ed.q) && o.ed.q.length === 4 ? o.ed : null;
    Ed.rot = prev ? (prev.r || 0) : 0;
    Ed.work = rotated(Ed.img, Ed.rot);
    if (prev) { Ed.quad = prev.q.map(p => p.slice()); Ed.free = !!prev.f; hint('Mueve las esquinas hasta el borde del dibujo'); layout(); draw(); } else { layout(); await auto(true); }
  }
  const boundsOf = q => {
    const xs = q.map(p => p[0]), ys = q.map(p => p[1]);
    const a = Math.min(...xs), b = Math.min(...ys), c = Math.max(...xs), d = Math.max(...ys);
    return [[a, b], [c, b], [c, d], [a, d]];
  };
  function hint(t) { const e = Ed.layer && $('#edSub', Ed.layer.el); if (e) e.textContent = t; }

  /* tamaño de la foto en pantalla (entera, sin tapar los botones) */
  function layout() {
    const el = Ed.layer && Ed.layer.el;
    if (!el || !Ed.work) return;
    const wrap = $('.ed-wrap', el), stage = $('#edStage', el), cv = $('#edCv', el), svg = $('#edSvg', el);
    const maxW = Math.max(160, wrap.clientWidth - 36), maxH = Math.max(160, wrap.clientHeight - 36);
    const k = Math.min(maxW / Ed.work.width, maxH / Ed.work.height);
    const W = Math.round(Ed.work.width * k), H = Math.round(Ed.work.height * k);
    Ed.k = k; Ed.W = W; Ed.H = H;
    stage.style.width = W + 'px'; stage.style.height = H + 'px';
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    const g = cv.getContext('2d');
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(Ed.work, 0, 0, cv.width, cv.height);
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  }
  function draw() {
    const el = Ed.layer && Ed.layer.el;
    if (!el || !Ed.work) return;
    const W = Ed.W, H = Ed.H, P = Ed.quad.map(p => [p[0] * W, p[1] * H]);
    const d = P.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ') + ' Z';
    const lines = [1 / 3, 2 / 3].map(t => {
      const a = [P[0][0] + (P[1][0] - P[0][0]) * t, P[0][1] + (P[1][1] - P[0][1]) * t], b = [P[3][0] + (P[2][0] - P[3][0]) * t, P[3][1] + (P[2][1] - P[3][1]) * t];
      const c = [P[0][0] + (P[3][0] - P[0][0]) * t, P[0][1] + (P[3][1] - P[0][1]) * t], e = [P[1][0] + (P[2][0] - P[1][0]) * t, P[1][1] + (P[2][1] - P[1][1]) * t];
      return `<path d="M${a[0].toFixed(1)} ${a[1].toFixed(1)} L${b[0].toFixed(1)} ${b[1].toFixed(1)} M${c[0].toFixed(1)} ${c[1].toFixed(1)} L${e[0].toFixed(1)} ${e[1].toFixed(1)}" class="ed-grid"/>`;
    }).join('');
    $('#edSvg', el).innerHTML = `<path d="M0 0 H${W} V${H} H0 Z ${d}" fill-rule="evenodd" class="ed-dim"/>${lines}<path d="${d}" class="ed-line"/>` +
      P.map((p, i) => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="13" class="ed-handle ${Ed.drag && Ed.drag.i === i ? 'on' : ''}"/>`).join('');
    $('#edFree', el).checked = Ed.free;
  }
  function loupe(i) {
    const lp = Ed.layer && $('#edLoupe', Ed.layer.el);
    if (!lp) return;
    if (i == null) { lp.classList.add('hidden'); return; }
    const p = Ed.quad[i], sx = p[0] * Ed.work.width, sy = p[1] * Ed.work.height, half = 52 / Ed.k / 2.4;
    const g = lp.getContext('2d');
    g.fillStyle = '#3a2f37'; g.fillRect(0, 0, 216, 216);
    g.imageSmoothingEnabled = true;
    g.drawImage(Ed.work, sx - half, sy - half, half * 2, half * 2, 0, 0, 216, 216);
    g.strokeStyle = '#ff4f8b'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(108, 78); g.lineTo(108, 138); g.moveTo(78, 108); g.lineTo(138, 108); g.stroke();
    lp.classList.toggle('right', p[0] < 0.5 && p[1] < 0.45); // que la lupa no tape la esquina que se mueve
    lp.classList.remove('hidden');
  }
  function bind() {
    const el = Ed.layer.el, svg = $('#edSvg', el);
    const at = e => { const r = svg.getBoundingClientRect(); return [clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1), r]; };
    svg.addEventListener('pointerdown', e => {
      if (Ed.busy || !Ed.work) return;
      const [x, y, r] = at(e);
      let best = -1, bd = 44; // en píxeles de pantalla
      Ed.quad.forEach((p, i) => { const dd = Math.hypot((p[0] - x) * r.width, (p[1] - y) * r.height); if (dd < bd) { bd = dd; best = i; } });
      if (best >= 0) Ed.drag = { i: best, dx: Ed.quad[best][0] - x, dy: Ed.quad[best][1] - y };
      else Ed.drag = { move: true, x, y, q: Ed.quad.map(p => p.slice()) };
      try { svg.setPointerCapture(e.pointerId); } catch (err) { /* nada */ }
      e.preventDefault();
      if (best >= 0) { loupe(best); draw(); }
    });
    svg.addEventListener('pointermove', e => {
      const dg = Ed.drag;
      if (!dg) return;
      const [x, y] = at(e);
      if (dg.move) { // mover el recorte entero
        const xs = dg.q.map(p => p[0]), ys = dg.q.map(p => p[1]);
        const mx = clamp(x - dg.x, -Math.min(...xs), 1 - Math.max(...xs)), my = clamp(y - dg.y, -Math.min(...ys), 1 - Math.max(...ys));
        Ed.quad = dg.q.map(p => [p[0] + mx, p[1] + my]);
      } else {
        const nx = clamp(x + dg.dx, 0, 1), ny = clamp(y + dg.dy, 0, 1), q = Ed.quad.map(p => p.slice()), i = dg.i;
        if (Ed.free) q[i] = [nx, ny];
        else { // recorte recto: la esquina arrastra a sus dos vecinas
          q[i] = [nx, ny];
          q[i === 0 ? 3 : i === 3 ? 0 : i === 1 ? 2 : 1][0] = nx;
          q[i === 0 ? 1 : i === 1 ? 0 : i === 2 ? 3 : 2][1] = ny;
        }
        if (convex(q) && (Ed.free || (q[1][0] - q[0][0] > 0.08 && q[3][1] - q[0][1] > 0.08))) Ed.quad = q;
        loupe(i);
      }
      draw();
    });
    const end = () => { if (!Ed.drag) return; Ed.drag = null; loupe(null); draw(); };
    svg.addEventListener('pointerup', end);
    svg.addEventListener('pointercancel', end);
    window.addEventListener('resize', () => { if (Ed.layer) { layout(); draw(); } });
  }
  /* busca la hoja o el dibujo y deja las esquinas ahí */
  async function auto(first) {
    if (!Ed.work || Ed.busy) return;
    Ed.busy = true;
    hint('Buscando el dibujo…');
    let det = null;
    try { det = await detect(Ed.work); } catch (e) { console.error(e); }
    Ed.busy = false;
    if (!Ed.layer) return;
    if (det && det.kind === 'page') {
      Ed.quad = det.quad; Ed.free = !det.straight;
      hint(det.straight ? '✨ Encontré la hoja. Ajusta las esquinas si hace falta' : '✨ Encontré la hoja y la voy a enderezar. Ajusta si hace falta');
    } else if (det && det.kind === 'content') {
      Ed.quad = det.quad; Ed.free = false;
      hint('✨ Recorté alrededor del dibujo. Ajusta las esquinas si hace falta');
    } else {
      if (!first) A.toast('No encontré el borde de la hoja: mueve las esquinas a mano ✋', 3200);
      Ed.quad = FULL(); Ed.free = false;
      hint('Mueve las esquinas hasta el borde del dibujo');
    }
    draw();
  }
  async function done() {
    const o = Ed.o;
    if (!Ed.work || Ed.busy || !o) return;
    const edited = !!(o.orig && o.orig !== o.id);
    if (isFull(Ed.quad) && Ed.rot === 0) { // nada que recortar
      const layer = Ed.layer;
      if (edited && o.onRestore) o.onRestore();
      A.closeLayer(layer);
      return;
    }
    Ed.busy = true;
    A.busy('Guardando tu foto…');
    await frame();
    let res = null;
    try {
      const out = warp(Ed.work, Ed.quad);
      res = await Platform.saveEdited(out);
      out.width = 0; out.height = 0;
    } catch (e) { console.error(e); }
    A.idle();
    Ed.busy = false;
    if (!res || !res.id) { A.toast('⚠️ No se pudo guardar la foto. Inténtalo de nuevo.'); return; }
    const layer = Ed.layer, ed = { q: round4(Ed.quad), r: Ed.rot, f: Ed.free ? 1 : 0 };
    if (layer) A.closeLayer(layer);
    o.onDone({ id: res.id, orig: o.orig || o.id, ed });
    Platform.haptic('confirm');
    A.toast('✂️ ¡Foto recortada!');
  }

  Object.assign(Act, {
    edAuto() { auto(false); },
    edRotate() {
      if (!Ed.img || Ed.busy) return;
      Ed.rot = (Ed.rot + 90) % 360;
      Ed.work = rotated(Ed.img, Ed.rot);
      Ed.quad = orderQuad(Ed.quad.map(p => [1 - p[1], p[0]])); // las esquinas giran con la foto
      layout(); draw();
    },
    edFull() { Ed.quad = FULL(); Ed.free = false; hint('Mueve las esquinas hasta el borde del dibujo'); draw(); },
    edDone() { done(); },
    edRestore() {
      const o = Ed.o, layer = Ed.layer;
      if (!o || !layer) return;
      A.closeLayer(layer);
      if (o.onRestore) o.onRestore();
      A.toast('↩️ Volviste a la foto original');
    },
  });

  /* ---------- atajos: editar la foto terminada, la foto "antes" o una figura propia ---------- */
  function forPhoto(bookId, n, id, after) {
    const b = Store.book(bookId), r = b && Store.rec(b, n), ph = r && r.ph.find(p => p.id === id);
    if (!ph) return;
    open({
      id: ph.id, orig: ph.orig, ed: ph.ed,
      onDone: res => { Store.replacePhoto(b, n, ph.id, res); A.refreshAll(); if (after) after(res.id); },
      onRestore: () => { const back = Store.restorePhoto(b, n, ph.id); A.refreshAll(); if (after && back) after(back); },
    });
  }
  function forBefore(bookId, n, after) {
    const b = Store.book(bookId), r = b && Store.rec(b, n), bf = r && r.before;
    if (!bf) return;
    open({
      id: bf.id, orig: bf.orig, ed: bf.ed,
      onDone: res => { Store.replaceBefore(b, n, res); A.refreshAll(); if (after) after(res.id); },
      onRestore: () => { const back = Store.restoreBefore(b, n); A.refreshAll(); if (after && back) after(back); },
    });
  }
  function forFig(id, after) {
    const f = Store.figs.find(x => x.id === id);
    if (!f) return;
    open({
      id: f.id, orig: f.orig, ed: f.ed,
      onDone: res => { Store.replaceFig(f.id, res); if (after) after(res.id); },
      onRestore: () => { const back = Store.restoreFig(f.id); if (after && back) after(back); },
    });
  }
  Object.assign(Act, {
    edPhoto(el) {
      const bookId = el.dataset.book, n = +el.dataset.n, id = el.dataset.id;
      forPhoto(bookId, n, id, newId => { // si se estaba hojeando, el visor sigue en la misma foto (ya recortada)
        if (A.UI.overlay === 'viewer') { const it = A.Viewer.items.find(x => x.id === id); if (it) it.id = newId; A.Viewer.paint(); }
      });
    },
    edBefore(el) { forBefore(el.dataset.book, +el.dataset.n); },
  });
  Object.assign(window.Editor, { open, forPhoto, forBefore, forFig });
})();
