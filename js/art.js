/* Colorín · motor de arte (estilo kawaii)
   - Lee la foto de un dibujo sin pintar: separa las líneas del papel y encuentra cada zona cerrada.
   - Ojos, boca, nariz y detalles que están DENTRO de una forma se tratan como "calcomanías":
     nunca se sombrea alrededor de ellos (si no, la carita se ve como calavera).
   - Sombras kawaii: una medialuna suave de un tono pastel (lila, rosado, durazno; nunca gris ni negro)
     en el lado contrario a la luz, y un brillito blanco del lado de la luz.
   - Propone 3 ideas de color (clara, media y profunda) y muestra dónde van las sombras.
   Todo ocurre en el teléfono: ninguna foto sale del dispositivo. */
(function () {
  'use strict';

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const WHITE_HEX = '#FFFDF8';

  function mulberry32(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ================================================================ color (OKLab) */
  const hex2rgb = h => { const n = parseInt(h.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
  const lin = c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const gam = c => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
  function rgb2lab(rgb) {
    const r = lin(rgb[0]), g = lin(rgb[1]), b = lin(rgb[2]);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
  }
  function lab2rgb(lab) {
    const l = Math.pow(lab[0] + 0.3963377774 * lab[1] + 0.2158037573 * lab[2], 3);
    const m = Math.pow(lab[0] - 0.1055613458 * lab[1] - 0.0638541728 * lab[2], 3);
    const s = Math.pow(lab[0] - 0.0894841775 * lab[1] - 1.2914855480 * lab[2], 3);
    return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s].map(v => clamp(gam(clamp(v, 0, 1)), 0, 1));
  }
  const DEG = Math.PI / 180;
  const KAWAII_HUE = 318 * DEG; // sombras kawaii: hacia el lila-rosado
  const COOL = 285 * DEG;       // sombras realistas: hacia el azul-violeta
  const WARM = 95 * DEG;        // los brillos se entibian
  function rotToward(h, target, f) {
    let d = target - h;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    return h + d * f;
  }

  /* 64 tonos de un color: 0 = sombra más profunda, 32 = color base, 63 = brillo.
     Las sombras bajan la luz y se corren hacia un tono de color (no hacia el gris). */
  const LEVELS = 64, MID = 32;
  function shadeLut(rgb, st) {
    const base = rgb2lab(rgb);
    const C = Math.hypot(base[1], base[2]), H = Math.atan2(base[2], base[1]);
    const target = st.hueTarget || COOL;
    const out = new Uint8ClampedArray(LEVELS * 3);
    for (let i = 0; i < LEVELS; i++) {
      const k = (i - MID) / MID;
      let L = base[0], c = C, h = H;
      if (k < 0) {
        const t = -k;
        L = base[0] - st.shadowL * t * (0.6 + 0.4 * base[0]);
        c = C * (1 + 0.22 * t) + 0.035 * t; // los blancos y grises toman un tinte suave
        h = rotToward(C < 0.02 ? target : H, target, st.shadowHue * t);
      } else if (k > 0) {
        const t = k;
        L = base[0] + (0.99 - base[0]) * st.lightL * t;
        c = C * (1 - 0.5 * t);
        h = rotToward(H, WARM, 0.2 * t);
      }
      const rgbOut = lab2rgb([clamp(L, 0.06, 0.995), c * Math.cos(h), c * Math.sin(h)]);
      out[i * 3] = rgbOut[0] * 255; out[i * 3 + 1] = rgbOut[1] * 255; out[i * 3 + 2] = rgbOut[2] * 255;
    }
    return out;
  }
  const toHex = rgb => '#' + rgb.map(v => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, '0')).join('');
  function shadeHex(hex, st, level) {
    const lut = shadeLut(hex2rgb(hex), st);
    const i = clamp(Math.round(level), 0, LEVELS - 1) * 3;
    return toHex([lut[i] / 255, lut[i + 1] / 255, lut[i + 2] / 255]);
  }

  /* ================================================================ paletas */
  /* Los primeros colores de cada paleta son los principales; el último es el acento (va en zonas chicas).
     body: tono neutro para el personaje principal (blanco, crema, galleta…), como en los kawaii de verdad. */
  const P = (name, colors, o) => Object.assign({ name, colors: colors.map(([hex, n]) => ({ hex, name: n })) }, o || {});
  const CREMA = { hex: '#FFF6E8', name: 'Crema' }, VAINILLA = { hex: '#FFF1DA', name: 'Vainilla clarita' }, ARENA = { hex: '#EAD7BC', name: 'Arena' };
  const PALETTES = {
    clara: [
      P('Algodón de azúcar', [['#F6B5CE', 'Rosa algodón'], ['#A9D6F2', 'Celeste'], ['#CBB7F0', 'Lila'], ['#B6E5CF', 'Menta'], ['#FDE7A6', 'Vainilla'], ['#FFCBAE', 'Durazno']], { body: CREMA }),
      P('Helado de frutas', [['#F4A6B8', 'Frutilla'], ['#FFD29C', 'Mango'], ['#C6E3A5', 'Pistacho'], ['#B9C4F0', 'Arándano'], ['#E2BCE8', 'Uva'], ['#FFF0C4', 'Crema']], { body: CREMA }),
      P('Mañana de primavera', [['#B9E3B4', 'Brote'], ['#BFE1F6', 'Cielo'], ['#F9C2D1', 'Cerezo'], ['#FFEFA3', 'Pollito'], ['#D8C6F2', 'Lavanda'], ['#FFD6B8', 'Melón']], { body: CREMA }),
      P('Sirenita', [['#A7E3DE', 'Aguamarina'], ['#C5D0F7', 'Perla azul'], ['#D7BDF0', 'Lila marino'], ['#D9F2C8', 'Alga'], ['#FBE5B4', 'Arena'], ['#F3C0DF', 'Concha']], { body: CREMA }),
      P('Macarrón', [['#F8C8DC', 'Rosa macarrón'], ['#A8E6CF', 'Menta'], ['#C3B1E1', 'Lavanda'], ['#FFE9B8', 'Mantequilla'], ['#BFE3F5', 'Cielo'], ['#FFAAA5', 'Coral']], { body: CREMA }),
    ],
    media: [
      P('Jardín vibrante', [['#E8498A', 'Fucsia'], ['#22B0B3', 'Turquesa'], ['#F5C83B', 'Amarillo sol'], ['#4FB660', 'Verde hoja'], ['#8A5BD0', 'Violeta'], ['#F7913D', 'Naranja']], { body: VAINILLA }),
      P('Carnaval', [['#3D6BD6', 'Azul rey'], ['#F58A3A', 'Mandarina'], ['#EFD13A', 'Limón'], ['#2FA66C', 'Esmeralda'], ['#A04FC4', 'Morado'], ['#E2445C', 'Rojo cereza']], { body: VAINILLA }),
      P('Tropical', [['#FF6F61', 'Coral'], ['#1FB5A8', 'Laguna'], ['#FFB347', 'Papaya'], ['#7BC950', 'Lima'], ['#4A90E2', 'Mar'], ['#E05DAF', 'Flamenco']], { body: VAINILLA }),
      P('Dulcería', [['#F25C8F', 'Chicle'], ['#5BC0EB', 'Celeste chicle'], ['#FEDB4C', 'Limonada'], ['#57CC99', 'Menta fuerte'], ['#9B5DE5', 'Uva ácida'], ['#FF9F43', 'Caramelo']], { body: VAINILLA }),
      P('Gomitas', [['#FF77B7', 'Chicle rosado'], ['#7AE7C7', 'Menta dulce'], ['#FFD36E', 'Miel'], ['#6C9BFF', 'Arándano'], ['#C78BFA', 'Uva'], ['#FF8A5B', 'Durazno fuerte']], { body: VAINILLA }),
    ],
    profunda: [
      P('Café con leche', [['#C99A6B', 'Caramelo'], ['#E3A999', 'Rosa viejo'], ['#9CAF88', 'Salvia'], ['#E3C36A', 'Miel'], ['#8FA8C8', 'Azul lavado'], ['#B5654A', 'Terracota']], { body: { hex: '#EBD3B5', name: 'Café con leche' }, cozy: true }),
      P('Tarde acogedora', [['#D98E73', 'Durazno tostado'], ['#A7B58A', 'Verde té'], ['#E0B45C', 'Mostaza suave'], ['#B98BA9', 'Malva'], ['#7FA3A8', 'Eucalipto'], ['#C0584F', 'Frutilla madura']], { body: { hex: '#F0DCC0', name: 'Galleta' }, cozy: true }),
      P('Atardecer mágico', [['#7A3368', 'Ciruela'], ['#34478A', 'Azul noche'], ['#D2642A', 'Naranja quemado'], ['#D9A33A', 'Dorado'], ['#2F6B4F', 'Verde bosque'], ['#B23A5F', 'Frambuesa']], { body: ARENA }),
      P('Bosque encantado', [['#557540', 'Musgo'], ['#2C5A4C', 'Pino'], ['#C79A2E', 'Mostaza'], ['#5E3469', 'Berenjena'], ['#23576B', 'Petróleo'], ['#8A3B2E', 'Caoba']], { body: ARENA }),
      P('Noche estrellada', [['#26366B', 'Medianoche'], ['#40408F', 'Índigo'], ['#63408C', 'Violeta oscuro'], ['#1F7A86', 'Turquesa profundo'], ['#C9A23C', 'Oro'], ['#8E2F59', 'Vino']], { body: ARENA }),
      P('Otoño acogedor', [['#B5532A', 'Óxido'], ['#6B7A2E', 'Oliva'], ['#D08C2E', 'Ámbar'], ['#7A3B2E', 'Canela'], ['#4A3B5C', 'Uva madura'], ['#A63D40', 'Granate']], { body: ARENA }),
    ],
  };
  /* tone: tono de la medialuna de sombra (0-32); cel: qué tan de lado debe estar la forma para sombrearse;
     cast: sombras que una forma deja sobre otra (dentro del dibujo) y sobre el fondo (sticker) */
  const STYLES = {
    clara: { key: 'clara', label: 'Luminosidad clara', shadowL: 0.3, lightL: 0.45, shadowHue: 0.34, hueTarget: KAWAII_HUE, tone: 17, celLo: 0.14, celHi: 0.4, castIn: 0.26, castOut: 0.4, hlLo: 0.968, hlHi: 0.99, hlAlpha: 0.82, grain: 0.045, bgL: 0.955, bgC: 0.35, halo: 0.62, tint: 0.5 },
    media: { key: 'media', label: 'Luminosidad media', shadowL: 0.32, lightL: 0.45, shadowHue: 0.3, hueTarget: KAWAII_HUE, tone: 14, celLo: 0.14, celHi: 0.4, castIn: 0.3, castOut: 0.46, hlLo: 0.968, hlHi: 0.99, hlAlpha: 0.76, grain: 0.045, bgL: 0.93, bgC: 0.45, halo: 0.58, tint: 1 },
    profunda: { key: 'profunda', label: 'Luminosidad profunda', shadowL: 0.34, lightL: 0.5, shadowHue: 0.26, hueTarget: KAWAII_HUE, tone: 11, celLo: 0.14, celHi: 0.4, castIn: 0.34, castOut: 0.52, hlLo: 0.968, hlHi: 0.99, hlAlpha: 0.66, grain: 0.04, bgL: 0.86, bgC: 0.5, bgDark: true, halo: 0.55, tint: 0.85 },
  };
  const SCENE = { shadowL: 0.3, lightL: 0.45, shadowHue: 0.32, hueTarget: KAWAII_HUE, tone: 14, celLo: 0.1, celHi: 0.36, castIn: 0.3, hlLo: 0.968, hlHi: 0.99, hlAlpha: 0.86 };
  const REAL = { shadowL: 0.3, lightL: 0.5, shadowHue: 0.25, hueTarget: COOL };

  /* ================================================================ filtros */
  function maxFilter(src, w, h, r) {
    const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      const o = y * w;
      for (let x = 0; x < w; x++) {
        let m = 0;
        const x1 = Math.min(w - 1, x + r);
        for (let k = Math.max(0, x - r); k <= x1; k++) { const v = src[o + k]; if (v > m) m = v; }
        tmp[o + x] = m;
      }
    }
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) {
        let m = 0;
        const y1 = Math.min(h - 1, y + r);
        for (let k = Math.max(0, y - r); k <= y1; k++) { const v = tmp[k * w + x]; if (v > m) m = v; }
        out[y * w + x] = m;
      }
    }
    return out;
  }
  function boxBlur(src, w, h, r) {
    const tmp = new Float32Array(w * h), out = new Float32Array(w * h), n = 2 * r + 1;
    for (let y = 0; y < h; y++) {
      const o = y * w;
      let acc = 0;
      for (let k = -r; k <= r; k++) acc += src[o + clamp(k, 0, w - 1)];
      for (let x = 0; x < w; x++) {
        tmp[o + x] = acc / n;
        acc += src[o + Math.min(w - 1, x + r + 1)] - src[o + Math.max(0, x - r)];
      }
    }
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let k = -r; k <= r; k++) acc += tmp[clamp(k, 0, h - 1) * w + x];
      for (let y = 0; y < h; y++) {
        out[y * w + x] = acc / n;
        acc += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
      }
    }
    return out;
  }
  function otsu(vals, maxV) {
    const bins = 256, hist = new Float64Array(bins);
    for (let i = 0; i < vals.length; i++) hist[Math.min(bins - 1, Math.floor(vals[i] / maxV * bins))]++;
    let sum = 0;
    for (let i = 0; i < bins; i++) sum += i * hist[i];
    let sumB = 0, wB = 0, best = 0, th = 0;
    const total = vals.length;
    for (let i = 0; i < bins; i++) {
      wB += hist[i];
      if (!wB) continue;
      const wF = total - wB;
      if (!wF) break;
      sumB += i * hist[i];
      const mB = sumB / wB, mF = (sum - sumB) / wF;
      const between = wB * wF * (mB - mF) * (mB - mF);
      if (between > best) { best = between; th = i; }
    }
    return (th + 0.5) / bins * maxV;
  }
  /* grupos de píxeles marcados, conectados con sus 8 vecinos */
  function label8(mask, w, h) {
    const lab = new Int32Array(w * h), stack = new Int32Array(w * h), sizes = [0];
    let count = 0;
    for (let i = 0; i < w * h; i++) {
      if (!mask[i] || lab[i]) continue;
      count++;
      let sp = 0, n = 0;
      stack[sp++] = i; lab[i] = count;
      while (sp) {
        const p = stack[--sp];
        n++;
        const x = p % w, y = (p - x) / w;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= h) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            if (xx < 0 || xx >= w) continue;
            const q = yy * w + xx;
            if (mask[q] && !lab[q]) { lab[q] = count; stack[sp++] = q; }
          }
        }
      }
      sizes.push(n);
    }
    return { lab, count, sizes };
  }
  function dilate(mask, w, h) {
    const out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (!mask[y * w + x]) continue;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= h) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            if (xx >= 0 && xx < w) out[yy * w + xx] = 1;
          }
        }
      }
    }
    return out;
  }
  /* zonas cerradas: grupos de píxeles de papel conectados (4 vecinos) */
  function labelRegions(block, w, h) {
    const label = new Int32Array(w * h), stack = new Int32Array(w * h);
    let count = 0;
    for (let i = 0; i < w * h; i++) {
      if (block[i] || label[i]) continue;
      count++;
      let sp = 0;
      stack[sp++] = i; label[i] = count;
      while (sp) {
        const p = stack[--sp], x = p % w;
        if (x > 0 && !block[p - 1] && !label[p - 1]) { label[p - 1] = count; stack[sp++] = p - 1; }
        if (x < w - 1 && !block[p + 1] && !label[p + 1]) { label[p + 1] = count; stack[sp++] = p + 1; }
        if (p >= w && !block[p - w] && !label[p - w]) { label[p - w] = count; stack[sp++] = p - w; }
        if (p < w * (h - 1) && !block[p + w] && !label[p + w]) { label[p + w] = count; stack[sp++] = p + w; }
      }
    }
    return { label, count };
  }
  /* distancia (chaflán 1/√2) desde los píxeles "semilla"; opcionalmente copia la etiqueta más cercana */
  function chamfer(isSeed, w, h, seedLabel) {
    const INF = 1e9, D = 1.4142;
    const d = new Float32Array(w * h), lab = seedLabel ? new Int32Array(w * h) : null;
    for (let i = 0; i < w * h; i++) {
      if (isSeed(i)) { d[i] = 0; if (lab) lab[i] = seedLabel[i]; } else d[i] = INF;
    }
    const relax = (i, j, c) => { const v = d[j] + c; if (v < d[i]) { d[i] = v; if (lab) lab[i] = lab[j]; } };
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (x > 0) relax(i, i - 1, 1);
        if (y > 0) {
          relax(i, i - w, 1);
          if (x > 0) relax(i, i - w - 1, D);
          if (x < w - 1) relax(i, i - w + 1, D);
        }
      }
    }
    for (let y = h - 1; y >= 0; y--) {
      for (let x = w - 1; x >= 0; x--) {
        const i = y * w + x;
        if (x < w - 1) relax(i, i + 1, 1);
        if (y < h - 1) {
          relax(i, i + w, 1);
          if (x < w - 1) relax(i, i + w + 1, D);
          if (x > 0) relax(i, i + w - 1, D);
        }
      }
    }
    return { d, lab };
  }

  /* ================================================================ análisis del dibujo */
  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('No se pudo abrir la imagen'));
      img.src = src;
    });
  }

  /* img: imagen cargada; crop: [x0,y0,x1,y1] entre 0 y 1 (o null);
     opts.keepColors: color promedio de cada zona · opts.keepPixels: guarda los píxeles originales */
  async function analyze(img, crop, maxSide, opts) {
    opts = opts || {};
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    const c = crop || [0, 0, 1, 1];
    const sx = c[0] * iw, sy = c[1] * ih, sw = Math.max(8, (c[2] - c[0]) * iw), sh = Math.max(8, (c[3] - c[1]) * ih);
    const k = Math.min(1, maxSide / Math.max(sw, sh));
    const w = Math.max(16, Math.round(sw * k)), h = Math.max(16, Math.round(sh * k)), N = w * h;
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, w, h);
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
    const rgba = g.getImageData(0, 0, w, h).data;
    cv.width = 0; cv.height = 0;
    await frame();

    // 1) brillo del papel (aunque la foto tenga luz despareja) y qué tan oscuro es cada píxel respecto a él
    const gray = new Float32Array(N);
    for (let i = 0, j = 0; i < N; i++, j += 4) gray[i] = (0.299 * rgba[j] + 0.587 * rgba[j + 1] + 0.114 * rgba[j + 2]) / 255;
    const r1 = Math.max(3, Math.round(Math.min(w, h) * 0.014));
    const bg = boxBlur(maxFilter(gray, w, h, r1), w, h, r1 * 3);
    const ratio = new Float32Array(N);
    for (let i = 0; i < N; i++) ratio[i] = Math.min(1.3, gray[i] / Math.max(0.06, bg[i]));
    const T = clamp(otsu(ratio, 1.3), 0.5, 0.8);
    await frame();

    // 2) líneas: suaves (para dibujarlas) y binarias (para separar zonas)
    const ink = new Float32Array(N), line = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      const r = ratio[i];
      ink[i] = clamp((T + 0.12 - r) / 0.24, 0, 1);
      line[i] = r < T ? 1 : 0;
    }
    { // borrar manchitas sueltas (textura del papel, ruido de la foto)
      const sp = label8(line, w, h), minSpeck = Math.max(6, Math.round(N * 0.00002));
      for (let i = 0; i < N; i++) if (sp.lab[i] && sp.sizes[sp.lab[i]] < minSpeck) { line[i] = 0; ink[i] *= 0.4; }
    }
    const block = dilate(line, w, h); // cierra huequitos en las líneas
    await frame();

    // 3) zonas cerradas y sus datos
    const { label, count } = labelRegions(block, w, h);
    const area = new Float64Array(count + 1), sxA = new Float64Array(count + 1), syA = new Float64Array(count + 1);
    const edges = new Uint8Array(count + 1), perim = new Float64Array(count + 1);
    const cr = opts.keepColors ? new Float64Array(count + 1) : null, cgA = cr ? new Float64Array(count + 1) : null, cb = cr ? new Float64Array(count + 1) : null;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x, l = label[i];
        if (!l) continue;
        area[l]++; sxA[l] += x; syA[l] += y;
        if (x === 0) edges[l] |= 1;
        if (x === w - 1) edges[l] |= 2;
        if (y === 0) edges[l] |= 4;
        if (y === h - 1) edges[l] |= 8;
        if ((x > 0 && label[i - 1] !== l) || (x < w - 1 && label[i + 1] !== l) || (y > 0 && label[i - w] !== l) || (y < h - 1 && label[i + w] !== l)) perim[l]++;
        if (cr) { cr[l] += rgba[i * 4]; cgA[l] += rgba[i * 4 + 1]; cb[l] += rgba[i * 4 + 2]; }
      }
    }
    const minRegion = Math.max(24, N * 0.00011);
    const regions = [null];
    let drawArea = 0;
    for (let l = 1; l <= count; l++) {
      const a = area[l];
      const sides = (edges[l] & 1) + (edges[l] >> 1 & 1) + (edges[l] >> 2 & 1) + (edges[l] >> 3 & 1);
      let kind = 'region';
      if (a < minRegion) kind = 'tiny';
      else if (sides >= 3 || (sides >= 2 && a > N * 0.3)) kind = 'margin';
      const reg = { id: l, kind, area: a, cx: sxA[l] / a, cy: syA[l] / a, sides, compact: clamp(4 * Math.PI * a / Math.max(1, perim[l] * perim[l]), 0, 1), host: l, feature: false };
      if (cr) reg.rgb = [cr[l] / a / 255, cgA[l] / a / 255, cb[l] / a / 255];
      if (kind === 'region') drawArea += a;
      regions.push(reg);
    }
    await frame();

    // 4) "calcomanías": ojos, boca, nariz, pétalos... que están dentro de UNA sola forma.
    //    La forma que las contiene no se hunde alrededor de ellas (así no aparecen ojeras de calavera).
    const lines = label8(block, w, h), LL = lines.lab, lineCount = lines.count;
    const pairs = new Set(), compBorder = new Uint8Array(lineCount + 1);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x, cc = LL[i];
        if (!cc) continue;
        if (x === 0 || y === 0 || x === w - 1 || y === h - 1) compBorder[cc] = 1;
        if (x > 0 && label[i - 1]) pairs.add(cc * 1048576 + label[i - 1]);
        if (x < w - 1 && label[i + 1]) pairs.add(cc * 1048576 + label[i + 1]);
        if (y > 0 && label[i - w]) pairs.add(cc * 1048576 + label[i - w]);
        if (y < h - 1 && label[i + w]) pairs.add(cc * 1048576 + label[i + w]);
      }
    }
    const touch = Array.from({ length: lineCount + 1 }, () => []), regComps = Array.from({ length: count + 1 }, () => []);
    pairs.forEach(key => { const cc = Math.floor(key / 1048576), l = key % 1048576; touch[cc].push(l); regComps[l].push(cc); });
    const root = l => { let x = l; while (regions[x].host !== x) x = regions[x].host; return x; };
    // zona (no diminuta) más cercana a cada píxel: dos zonas son vecinas si sus "territorios" se tocan
    // a través de la tinta (así una lengua dentro de una boca rellena de negro igual cuenta como calcomanía)
    const nearBig = chamfer(i => label[i] > 0 && regions[label[i]].kind !== 'tiny', w, h, label), NB = nearBig.lab;
    const vn = Array.from({ length: count + 1 }, () => new Set());
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x, a = NB[i];
        if (!a) continue;
        if (x < w - 1) { const b = NB[i + 1]; if (b && b !== a) { vn[a].add(b); vn[b].add(a); } }
        if (y < h - 1) { const b = NB[i + w]; if (b && b !== a) { vn[a].add(b); vn[b].add(a); } }
      }
    }
    for (let it = 0; it < 3; it++) {
      let changed = false;
      for (let l = 1; l <= count; l++) {
        const R = regions[l];
        if (R.kind !== 'region' || R.feature || R.sides) continue;
        let parent = 0, ok = vn[l].size > 0;
        for (const m of vn[l]) {
          const km = regions[m].kind;
          if (km === 'tiny') continue;
          if (km === 'margin') { ok = false; break; }
          const rm = root(m);
          if (rm === l) continue;
          if (!parent) parent = rm; else if (parent !== rm) { ok = false; break; }
        }
        if (ok && parent && regions[parent].kind === 'region' && R.area < regions[parent].area * 0.5) {
          R.host = parent; R.feature = true; changed = true;
        }
      }
      if (!changed) break;
    }
    // cuántos detalles lleva adentro cada forma (2 o más: probablemente una carita)
    for (let l = 1; l <= count; l++) if (regions[l].feature) { const hst = regions[root(l)]; hst.nFeat = (hst.nFeat || 0) + 1; }
    // líneas "de adentro" (todas las zonas que tocan son de la misma forma): boca, ojos rellenos, contornos de calcomanías
    const compHost = new Int32Array(lineCount + 1);
    for (let cc = 1; cc <= lineCount; cc++) {
      if (compBorder[cc]) continue;
      let host = 0, ok = true;
      for (const m of touch[cc]) {
        const km = regions[m].kind;
        if (km === 'tiny') continue;
        if (km === 'margin') { ok = false; break; }
        const rm = root(m);
        if (!host) host = rm; else if (host !== rm) { ok = false; break; }
      }
      if (ok && host) { compHost[cc] = host; if (lines.sizes[cc] >= 6) regions[host].nFeat = (regions[host].nFeat || 0) + 1; }
    }
    // zonas diminutas (brillitos de los ojos) heredan la forma que las contiene
    const tinyHost = new Int32Array(count + 1);
    for (let l = 1; l <= count; l++) {
      if (regions[l].kind !== 'tiny') continue;
      let host = 0, ok = regComps[l].length > 0;
      for (const cc of regComps[l]) {
        const hh = compHost[cc];
        if (!hh) { ok = false; break; }
        if (!host) host = hh; else if (host !== hh) { ok = false; break; }
      }
      if (ok) tinyHost[l] = host;
    }
    // trazos sueltos (pelitos, la línea del hocico, pliegues que salen del contorno): tienen la MISMA forma a los
    // dos lados, así que no son bordes de verdad y no deben hundir la forma (nada de sombras alrededor)
    const rootNB = new Int32Array(N);
    for (let i = 0; i < N; i++) { const l = NB[i]; rootNB[i] = l && regions[l].kind === 'region' ? root(l) : 0; }
    const isEdge = new Uint8Array(N);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x, a = rootNB[i];
        if (x < w - 1 && rootNB[i + 1] !== a) { isEdge[i] = 1; isEdge[i + 1] = 1; }
        if (y < h - 1 && rootNB[i + w] !== a) { isEdge[i] = 1; isEdge[i + w] = 1; }
      }
    }
    const dEdge = chamfer(i => isEdge[i] === 1, w, h).d;
    const hist = new Uint32Array(64);
    let nLine = 0;
    for (let i = 0; i < N; i++) if (!label[i]) { hist[Math.min(63, Math.round(nearBig.d[i]))]++; nLine++; }
    let med = 1;
    for (let k = 0, acc = 0; k < 64; k++) { acc += hist[k]; if (acc >= nLine / 2) { med = k; break; } }
    const edgeReach = clamp(med * 2 + 1.5, 3, 10);
    // forma "anfitriona" de cada píxel (0 = borde de verdad o papel de afuera)
    const hostPix = new Int32Array(N);
    for (let i = 0; i < N; i++) {
      const l = label[i];
      if (l) {
        const R = regions[l];
        hostPix[i] = R.kind === 'region' ? root(l) : R.kind === 'tiny' ? tinyHost[l] : 0;
      } else hostPix[i] = compHost[LL[i]] || (dEdge[i] > edgeReach ? rootNB[i] : 0);
    }
    await frame();

    // 5) cada píxel de línea "pertenece" a la zona más cercana (para que no queden bordes blancos)
    const near = chamfer(i => label[i] > 0, w, h, label).lab;
    // 6) distancias: a los bordes de verdad (para la forma) y a cualquier línea (para las calcomanías)
    const dist = chamfer(i => hostPix[i] === 0 && label[i] === 0, w, h).d;
    const distAny = chamfer(i => label[i] === 0, w, h).d;
    await frame();

    // 7) zonas vecinas (separadas por una línea)
    const adj = new Map();
    const reach = Math.max(4, Math.round(Math.min(w, h) * 0.012) + 3);
    const link = (a, b) => {
      if (!a || !b || a === b || regions[a].kind !== 'region' || regions[b].kind !== 'region') return;
      const key = a < b ? a * 1048576 + b : b * 1048576 + a;
      adj.set(key, (adj.get(key) || 0) + 1);
    };
    for (let y = 0; y < h; y += 2) {
      for (let x = 0; x < w; x += 2) {
        const i = y * w + x;
        if (label[i]) continue;
        let a = 0, b = 0;
        for (let t = 1; t <= reach && !a; t++) if (x - t >= 0 && label[i - t]) a = label[i - t];
        for (let t = 1; t <= reach && !b; t++) if (x + t < w && label[i + t]) b = label[i + t];
        link(a, b);
        a = 0; b = 0;
        for (let t = 1; t <= reach && !a; t++) if (y - t >= 0 && label[i - t * w]) a = label[i - t * w];
        for (let t = 1; t <= reach && !b; t++) if (y + t < h && label[i + t * w]) b = label[i + t * w];
        link(a, b);
      }
    }
    const neighbors = regions.map(() => []);
    adj.forEach((n, key) => {
      if (n < 2) return;
      const a = Math.floor(key / 1048576), b = key % 1048576;
      neighbors[a].push(b); neighbors[b].push(a);
    });

    // 8) volumen de cada forma ("almohadita"): sube suave desde su borde y es plana al centro.
    //    Las calcomanías se apoyan sobre su forma (con una almohadita chiquita propia) y no proyectan sombra.
    const R = Math.max(6, Math.min(w, h) * 0.05), Rf = R * 0.55, lift = R * 0.9;
    const hCast = new Float32Array(N), hShade = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const hp = hostPix[i];
      if (!hp) {
        const reg = regions[near[i]];
        hCast[i] = hShade[i] = (!reg || reg.kind === 'margin') ? 0 : lift; // borde de verdad: valle
        continue;
      }
      const x = Math.min(1, dist[i] / R);
      const base = lift + R * (1 - (1 - x) * (1 - x));
      hCast[i] = base;
      const l = label[i];
      if (l && regions[l].feature) {
        const xf = Math.min(1, distAny[i] / Rf);
        hShade[i] = base + Rf * 0.6 * (1 - (1 - xf) * (1 - xf));
      } else hShade[i] = base;
    }
    const hs = boxBlur(boxBlur(hShade, w, h, 2), w, h, 1);
    const nx = new Float32Array(N), ny = new Float32Array(N), nz = new Float32Array(N);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const gx = (hs[y * w + Math.min(w - 1, x + 1)] - hs[y * w + Math.max(0, x - 1)]) / 2;
        const gy = (hs[Math.min(h - 1, y + 1) * w + x] - hs[Math.max(0, y - 1) * w + x]) / 2;
        const inv = 1 / Math.hypot(gx, gy, 1);
        nx[i] = -gx * inv; ny[i] = -gy * inv; nz[i] = inv;
      }
    }
    // grano de lápiz (siempre el mismo para un mismo dibujo)
    const grain = new Float32Array(N);
    const rnd = mulberry32(w * 7919 + h);
    for (let i = 0; i < N; i++) grain[i] = rnd() - 0.5;
    const grainS = boxBlur(grain, w, h, 1);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      grain[i] = grainS[i] * 2.2 + 0.25 * Math.sin((x + y) * 1.3 + grainS[i] * 4);
    }

    return {
      w, h, N, label, near, regions, neighbors, dist, hCast: boxBlur(hCast, w, h, 1), nx, ny, nz, ink, grain, R,
      drawArea: Math.max(1, drawArea), rgba: opts.keepPixels ? rgba : null, shadeCache: new Map(),
    };
  }

  /* ================================================================ luz y sombras */
  /* ang: de dónde viene la luz, en grados (0 = derecha, 90 = arriba); elev: qué tan alta está (grados) */
  function shading(an, ang, elev) {
    const key = Math.round(ang) + ':' + Math.round(elev);
    if (an.shadeCache.has(key)) return an.shadeCache.get(key);
    const { w, h, N, nx, ny, nz, hCast, R } = an;
    const t = ang * DEG, e = elev * DEG;
    const lx = Math.cos(t), ly = -Math.sin(t); // en la imagen, y crece hacia abajo
    const L = [lx * Math.cos(e), ly * Math.cos(e), Math.sin(e)];
    const Hv = [L[0], L[1], L[2] + 1], hn = Math.hypot(Hv[0], Hv[1], Hv[2]);
    Hv[0] /= hn; Hv[1] /= hn; Hv[2] /= hn;
    const s0 = L[2];
    const form = new Float32Array(N), spec = new Float32Array(N), cast = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const s = nx[i] * L[0] + ny[i] * L[1] + nz[i] * L[2];
      form[i] = s < s0 ? Math.max(-1, (s - s0) / Math.max(0.15, s0)) : Math.min(1, (s - s0) / Math.max(0.15, 1 - s0));
      spec[i] = nx[i] * Hv[0] + ny[i] * Hv[1] + nz[i] * Hv[2];
    }
    // sombras proyectadas: desde cada punto se mira hacia la luz; si una forma más alta la tapa, queda en sombra
    const tanE = Math.tan(Math.max(0.15, e));
    const soft = R * 0.3;
    const steps = [1.5, 3, 5, 8, 12, 17, 23, 30, 38, 48, 60].filter(s => s < R * 3.2);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x, h0 = hCast[i];
        let sh = 0;
        for (let k = 0; k < steps.length; k++) {
          const tt = steps[k];
          const qx = Math.round(x + lx * tt), qy = Math.round(y + ly * tt);
          if (qx < 0 || qy < 0 || qx >= w || qy >= h) break;
          const over = hCast[qy * w + qx] - (h0 + tt * tanE);
          if (over > 0) { const v = over / soft; if (v > sh) sh = v; }
        }
        cast[i] = sh > 1 ? 1 : sh;
      }
    }
    // kawaii: un solo brillito por forma, alrededor de su punto más brillante (sin rayitas sueltas por toda la zona)
    const { label, near, regions, ink } = an, nR = regions.length;
    const best = new Float32Array(nR).fill(-2), bx = new Float32Array(nR), by = new Float32Array(nR), rad = new Float32Array(nR);
    for (let i = 0; i < N; i++) {
      const l = label[i];
      if (l && ink[i] < 0.05 && spec[i] > best[l]) { best[l] = spec[i]; bx[l] = i % w; by[l] = (i - i % w) / w; }
    }
    regions.forEach((r, l) => { if (r && r.kind === 'region' && best[l] > -1) rad[l] = Math.max(3, Math.min(R * 1.4, Math.sqrt(r.area / Math.PI) * 0.32)); });
    for (let i = 0; i < N; i++) {
      const l = near[i];
      if (!rad[l]) continue;
      const x = i % w, d = Math.hypot(x - bx[l], (i - x) / w - by[l]) / rad[l];
      if (d > 0.55) spec[i] *= 1 - 0.12 * Math.min(1, (d - 0.55) / 0.45);
    }
    const res = { ang, elev, form, spec, cast: boxBlur(boxBlur(cast, w, h, 2), w, h, 1) };
    if (an.shadeCache.size > 6) an.shadeCache.delete(an.shadeCache.keys().next().value);
    an.shadeCache.set(key, res);
    return res;
  }

  /* qué tanto se sombrea cada zona: los fondos grandes casi nada (en kawaii los fondos van planos) */
  function zoneWeights(an, isBg) {
    const att = new Float32Array(an.regions.length), hl = new Uint8Array(an.regions.length);
    an.regions.forEach((r, l) => {
      if (!r || r.kind !== 'region') return;
      if (isBg(l)) { att[l] = 0.12; return; }
      att[l] = clamp(1.15 - (r.area / an.drawArea) * 2.5, 0.45, 1);
      if ((r.nFeat || 0) >= 2) att[l] *= 0.68; // una carita: la sombra va más suave todavía
      hl[l] = r.area > an.N * 0.0008 ? 1 : 0;
    });
    return { att, hl };
  }

  /* ================================================================ colores para cada zona */
  /* o.bodyIndex: color neutro para el personaje principal (o -1 para pintarlo con un color de la paleta) */
  function assignColors(an, pal, rng, o) {
    const bodyIndex = o && o.bodyIndex >= 0 ? o.bodyIndex : -1;
    const { regions, neighbors, w, h, drawArea } = an;
    let cx = 0, cy = 0;
    for (const r of regions) if (r && r.kind === 'region') { cx += r.cx * r.area; cy += r.cy * r.area; }
    cx /= drawArea; cy /= drawArea;
    const maxR = Math.hypot(Math.max(cx, w - cx), Math.max(cy, h - cy));
    const rings = 4 + Math.floor(rng() * 4);
    const isBg = r => r.area > drawArea * (r.sides >= 1 ? 0.2 : 0.26);
    const big = r => r.area >= drawArea * 0.08 && !isBg(r);
    // partes que van del mismo color: cabeza + cuerpo, patitas y colas pegadas al cuerpo, pares simétricos
    const parent = new Int32Array(regions.length);
    for (let l = 0; l < regions.length; l++) parent[l] = l;
    const find = x => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
    const unite = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[b] = a; };
    const live = regions.filter(r => r && r.kind === 'region' && !isBg(r));
    live.forEach(r => {
      const mains = neighbors[r.id].filter(m => regions[m].kind === 'region' && big(regions[m]));
      if (big(r)) mains.forEach(m => unite(r.id, m));
      else if (mains.length === 1 && !r.feature && r.area >= drawArea * 0.004 && r.compact < 0.33) unite(mains[0], r.id);
    });
    // pares simétricos (orejitas, ojos, cachetes, manitos): parecidos, a la misma altura y a cada lado
    // del centro del dibujo o de la forma a la que están pegados
    const gA = new Float64Array(regions.length), gX = new Float64Array(regions.length);
    live.forEach(r => { const g = find(r.id); gA[g] += r.area; gX[g] += r.cx * r.area; });
    const rootsOf = r => {
      const out = new Set();
      neighbors[r.id].forEach(m => { const M = regions[m]; if (M && M.kind === 'region' && !isBg(M)) out.add(find(m)); });
      return out;
    };
    const sym = live.filter(r => r.area >= drawArea * 0.0015);
    const roots = sym.map(rootsOf);
    for (let i = 0; i < sym.length; i++) {
      for (let j = i + 1; j < sym.length; j++) {
        const a = sym[i], b = sym[j];
        if (Math.abs(a.cy - b.cy) > h * 0.045 || Math.abs(a.cx - b.cx) < w * 0.06) continue;
        const ra = a.area / b.area;
        if (ra < 0.55 || ra > 1.8 || Math.abs(a.compact - b.compact) > 0.18) continue;
        const lo = Math.min(a.cx, b.cx), hi = Math.max(a.cx, b.cx), mid = (lo + hi) / 2;
        let ok = Math.abs(mid - cx) <= w * 0.03;
        if (!ok) {
          for (const g of roots[i]) {
            if (!roots[j].has(g) || g === find(a.id) || g === find(b.id)) continue;
            const gx = gX[g] / gA[g];
            if (gx > lo && gx < hi && Math.abs(gx - mid) <= (hi - lo) * 0.3) { ok = true; break; }
          }
        }
        if (ok) unite(a.id, b.id);
      }
    }
    const members = new Int32Array(regions.length);
    live.forEach(r => { members[find(r.id)]++; });
    // detalles de un personaje (orejitas por dentro, lengua, hocico, cachetes, almohadillas): zonas chicas y
    // redonditas pegadas solo a una forma grande → todas del mismo color de acento (rosadito si se puede)
    const bigRoot = new Uint8Array(regions.length);
    live.forEach(r => { if (big(r)) bigRoot[find(r.id)] = 1; });
    const cand = new Map();
    live.forEach(r => {
      const g = find(r.id);
      if (bigRoot[g]) return;
      let G = -2;
      if (r.area <= drawArea * 0.02 && r.compact >= 0.33) {
        G = -1;
        for (const m of neighbors[r.id]) {
          const M = regions[m];
          if (!M || M.kind !== 'region' || isBg(M)) continue;
          const gm = find(m);
          if (gm === g) continue;
          if (!bigRoot[gm] || (G >= 0 && G !== gm)) { G = -2; break; }
          G = gm;
        }
        if (G === -1) G = -2;
      }
      const prev = cand.get(g);
      cand.set(g, prev === undefined || prev === G ? G : -2);
    });
    const accentOf = new Int32Array(regions.length).fill(-1);
    live.forEach(r => { const G = cand.get(find(r.id)); if (G >= 0) accentOf[r.id] = G; });
    // el protagonista: el grupo de formas grandes con más superficie
    const grpArea = new Float64Array(regions.length);
    live.forEach(r => { grpArea[find(r.id)] += r.area; });
    let hero = -1;
    live.forEach(r => { const g = find(r.id); if (bigRoot[g] && grpArea[g] >= drawArea * 0.1 && (hero < 0 || grpArea[g] > grpArea[hero])) hero = g; });
    // zonas parecidas (misma distancia al centro, tamaño y forma) forman una "familia" del mismo color:
    // así los dibujos simétricos (mandalas, flores, caritas) quedan parejos
    const fam = new Map();
    for (const r of regions) {
      if (!r || r.kind !== 'region') continue;
      let key;
      if (isBg(r)) key = 'bg';
      else if (accentOf[r.id] >= 0) key = 'acc' + accentOf[r.id];
      else if (find(r.id) === hero) key = 'hero';
      else if (members[find(r.id)] > 1) key = 'u' + find(r.id);
      else {
        const ring = Math.round(Math.hypot(r.cx - cx, r.cy - cy) / maxR * rings);
        const size = Math.round(Math.log2(r.area) * 1.1);
        const shape = r.compact > 0.6 ? 2 : r.compact > 0.32 ? 1 : 0;
        key = ring * 1000 + size * 10 + shape;
      }
      let f = fam.get(key);
      if (!f) { f = { key, regions: [], area: 0, color: -1, maxA: 0 }; fam.set(key, f); }
      f.regions.push(r); f.area += r.area; if (r.area > f.maxA) f.maxA = r.area;
      r.fam = f;
    }
    const fams = Array.from(fam.values()).sort((a, b) => b.area - a.area);
    fams.forEach(f => {
      const set = new Set();
      f.regions.forEach(r => neighbors[r.id].forEach(n => { const g = regions[n].fam; if (g && g !== f) set.add(g); }));
      f.adj = Array.from(set);
    });
    const nC = pal.colors.length;
    const used = new Float64Array(nC);
    const start = Math.floor(rng() * nC);
    // qué tan "rosadito" es cada color (para lengüitas, orejitas y cachetes)
    const pink = pal.colors.map(c => {
      const lab = rgb2lab(hex2rgb(c.hex)), C = Math.hypot(lab[1], lab[2]);
      const hue = Math.atan2(lab[2], lab[1]) * 180 / Math.PI;
      return -Math.abs(((hue + 540) % 360) - 180) / 30 - (C < 0.05 ? 3 : 0);
    });
    let first = true;
    fams.forEach(f => {
      if (f.key === 'bg') { f.color = 'bg'; return; }
      if (f.key === 'hero' && bodyIndex >= 0) { f.color = bodyIndex; return; }
      if (typeof f.key === 'string' && f.key.startsWith('acc')) {
        const host = regions[+f.key.slice(3)].fam, hostC = host ? host.color : -1;
        let best = 0, bs = -1e9;
        for (let c = 0; c < nC; c++) {
          if (c === hostC) continue;
          let sc = pink[c] + rng() * 0.15;
          f.adj.forEach(g => { if (g.color === c) sc -= 4; });
          if (sc > bs) { bs = sc; best = c; }
        }
        f.color = best;
        used[best] += f.area;
        return;
      }
      let best = 0, bestScore = -1e9;
      for (let k = 0; k < nC; k++) {
        const c = (start + k) % nC;
        let score = rng() * 0.9;
        f.adj.forEach(g => { if (g.color === c) score -= 4; });
        score -= used[c] / drawArea * 3.5;
        const bigF = f.area > drawArea * 0.06, small = f.area / f.regions.length < drawArea * 0.004;
        if (bigF && c < 3) score += 0.8;
        if (small && c >= 3) score += 0.7;
        if (c === nC - 1) score += bigF ? -3 : small ? 0.5 : -0.6; // el acento: solo en zonas chicas
        if (first && c === start) score += 1;
        if (score > bestScore) { bestScore = score; best = c; }
      }
      first = false;
      f.color = best;
      used[best] += f.area;
    });
    const colorOf = new Int16Array(regions.length).fill(-1), famOf = new Int32Array(regions.length).fill(-1);
    const tintOf = new Uint8Array(regions.length); // 0 normal · 1 y 2: más suavecito (zonas grandes)
    fams.forEach((f, idx) => { f.idx = idx; });
    regions.forEach((r, l) => {
      if (!r || r.kind !== 'region') return;
      colorOf[l] = r.fam.color === 'bg' ? nC : r.fam.color;
      const m = (r.fam.key === 'hero' || (typeof r.fam.key === 'string' && r.fam.key[0] === 'u') ? r.fam.area : r.fam.maxA) / drawArea;
      tintOf[l] = m > 0.13 ? 2 : m > 0.05 ? 1 : 0;
      // al tocar para cambiar de color: los detalles cambian con su pareja (las dos orejitas), no con todos los detalles
      famOf[l] = accentOf[l] >= 0 ? fams.length + find(l) : r.fam.idx;
    });
    return { colorOf, famOf, tintOf };
  }

  function bgColor(pal, st) {
    const dark = st.bgDark && !pal.cozy;
    let best = pal.colors[0].hex, bl = dark ? 2 : -1;
    pal.colors.forEach(c => {
      const L = rgb2lab(hex2rgb(c.hex))[0];
      if (dark ? L < bl : L > bl) { bl = L; best = c.hex; }
    });
    const lab = rgb2lab(hex2rgb(best));
    return toHex(lab2rgb([pal.cozy ? 0.93 : st.bgL, lab[1] * st.bgC, lab[2] * st.bgC]));
  }
  /* el mismo color, pero más clarito y suave (como pintado con poca presión): para las zonas grandes */
  function tintHex(hex, t) {
    const lab = rgb2lab(hex2rgb(hex));
    return toHex(lab2rgb([lab[0] + (0.95 - lab[0]) * t, lab[1] * (1 - 0.5 * t), lab[2] * (1 - 0.5 * t)]));
  }

  const PAPER = [255, 253, 248], INK = [58, 44, 52], DROP = [184, 164, 218];

  /* pintura kawaii: color base plano + medialuna de sombra pastel + brillito blanco */
  function paint(an, idea, out) {
    const { N, near, ink, grain, regions, dist, R } = an;
    const { sh, colorOf, luts, st, bgIndex, tintOf, tints, nC, halo } = idea;
    const { att, hl: hlOK } = zoneWeights(an, l => colorOf[l] === bgIndex);
    const d = out.data, B = MID * 3, Tn = st.tone * 3;
    for (let i = 0, j = 0; i < N; i++, j += 4) {
      const l = near[i], reg = regions[l], ci = colorOf[l];
      let r, g, b;
      if (ci >= 0 && reg && reg.kind === 'region') {
        const lut = ci < nC && tintOf[l] ? tints[tintOf[l] - 1][ci] : luts[ci];
        let s = smooth(st.celLo, st.celHi, -sh.form[i]) * att[l] + sh.cast[i] * st.castIn;
        if (s > 1) s = 1;
        r = lut[B] + (lut[Tn] - lut[B]) * s;
        g = lut[B + 1] + (lut[Tn + 1] - lut[B + 1]) * s;
        b = lut[B + 2] + (lut[Tn + 2] - lut[B + 2]) * s;
        if (hlOK[l]) {
          const q = smooth(st.hlLo, st.hlHi, sh.spec[i]) * st.hlAlpha * (1 - s);
          if (q > 0) { r += (255 - r) * q; g += (255 - g) * q; b += (253 - b) * q; }
        }
        const gr = grain[i] * st.grain * 128;
        r += gr; g += gr; b += gr;
      } else if (!reg || reg.kind === 'margin') {
        // fondo: un halo de color muy suave que se desvanece al alejarse del dibujo + la sombrita de "sticker"
        const hq = halo ? st.halo * (1 - smooth(R * 0.5, R * 3.6, dist[i])) : 0;
        r = PAPER[0] + (halo ? (halo[0] - PAPER[0]) * hq : 0); g = PAPER[1] + (halo ? (halo[1] - PAPER[1]) * hq : 0); b = PAPER[2] + (halo ? (halo[2] - PAPER[2]) * hq : 0);
        const q = sh.cast[i] * st.castOut;
        r += (DROP[0] - r) * q; g += (DROP[1] - g) * q; b += (DROP[2] - b) * q;
      } else { // zonas diminutas (brillitos de los ojos): papel limpio
        r = PAPER[0]; g = PAPER[1]; b = PAPER[2];
      }
      const a = ink[i];
      d[j] = r + (INK[0] - r) * a;
      d[j + 1] = g + (INK[1] - g) * a;
      d[j + 2] = b + (INK[2] - b) * a;
      d[j + 3] = 255;
    }
  }

  function toCanvas(an, fill) {
    const cv = document.createElement('canvas');
    cv.width = an.w; cv.height = an.h;
    const g = cv.getContext('2d');
    const img = g.createImageData(an.w, an.h);
    fill(img);
    g.putImageData(img, 0, 0);
    return cv;
  }

  /* ================================================================ 3 ideas */
  /* cada tanda ("Otras 3 ideas") avanza una paleta en cada luminosidad, en el orden en que están escritas */
  function pickPalettes(seed) {
    return ['clara', 'media', 'profunda'].map(k => {
      const list = PALETTES[k];
      return { style: STYLES[k], pal: list[(((seed - 1) % list.length) + list.length) % list.length] };
    });
  }

  function swatchesOf(an, idea) {
    const usage = new Float64Array(idea.luts.length);
    an.regions.forEach((r, l) => { if (r && r.kind === 'region' && idea.colorOf[l] >= 0) usage[idea.colorOf[l]] += r.area; });
    return idea.brushes.map(x => ({ c: x.c, hex: x.hex, name: x.name, use: usage[x.c] / an.drawArea }))
      .filter(x => x.use > 0.002).sort((x, y) => y.use - x.use)
      .map(x => ({ c: x.c, hex: x.hex, name: x.name, use: x.use, shadow: shadeHex(x.hex, idea.st, idea.st.tone) }));
  }

  async function ideas(an, seed, ang, elev, edits) {
    const sh = shading(an, ang, elev == null ? 42 : elev);
    const out = [];
    const picks = pickPalettes(seed);
    for (let n = 0; n < picks.length; n++) {
      const { style, pal } = picks[n];
      const rng = mulberry32(seed * 1000 + n * 77 + 5);
      const nC = pal.colors.length, bgIndex = nC, whiteIndex = nC + 1, bodyIndex = nC + 2;
      // el personaje principal va en un tono neutro (crema, galleta…) en una idea sí y otra no, para variar
      const neutralBody = !!pal.body && (pal.cozy || (style.key === 'media' ? seed % 2 === 1 : seed % 2 === 0));
      const { colorOf, famOf, tintOf } = assignColors(an, pal, rng, { bodyIndex: neutralBody ? bodyIndex : -1 });
      const auto = colorOf.slice();
      const fix = edits && edits[n];
      if (fix) Object.keys(fix).forEach(l => { if (colorOf[+l] >= 0) colorOf[+l] = fix[l]; });
      const luts = pal.colors.map(c => shadeLut(hex2rgb(c.hex), style));
      const bgHex = bgColor(pal, style);
      luts.push(shadeLut(hex2rgb(bgHex), style));
      luts.push(shadeLut(hex2rgb(WHITE_HEX), style)); // "blanco": para dejar sin pintar dientes, ojitos, nieve...
      const body = pal.body || { hex: '#FFF6E8', name: 'Crema' };
      luts.push(shadeLut(hex2rgb(body.hex), style));
      const tints = [0.22, 0.42].map(t => pal.colors.map(c => shadeLut(hex2rgb(tintHex(c.hex, t * style.tint)), style)));
      const haloLab = rgb2lab(hex2rgb(pal.colors[1].hex));
      const halo = lab2rgb([0.945, haloLab[1] * 0.42, haloLab[2] * 0.42]).map(v => v * 255);
      const brushes = pal.colors.map((c, i) => ({ c: i, hex: c.hex, name: c.name }))
        .concat([{ c: bodyIndex, hex: body.hex, name: body.name }, { c: whiteIndex, hex: WHITE_HEX, name: 'Blanco (sin pintar)' }]);
      const idea = { name: pal.name, style: style.label, styleKey: style.key, pal, st: style, luts, tints, tintOf, nC, colorOf, auto, famOf, bgIndex, whiteIndex, bodyIndex, bg: bgHex, halo, brushes, sh };
      idea.canvas = toCanvas(an, img => paint(an, idea, img));
      idea.swatches = swatchesOf(an, idea);
      out.push(idea);
      await frame();
    }
    return out;
  }

  /* ¿qué zona hay en (x, y)? (coordenadas del dibujo analizado) */
  function regionAt(an, x, y) {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= an.w || y >= an.h) return 0;
    const l = an.near[y * an.w + x], r = an.regions[l];
    return r && r.kind === 'region' ? l : 0;
  }
  /* cambia el color de una zona y de su "familia" (el personaje completo, los pétalos iguales...):
     al color "to" (el pincel elegido) o, si no se indica, al siguiente de la paleta. Devuelve las zonas que cambiaron */
  function recolor(an, idea, l, to) {
    if (!l || idea.colorOf[l] < 0) return [];
    const next = to != null && to >= 0 && to < idea.luts.length ? to : (idea.colorOf[l] + 1) % idea.luts.length, f = idea.famOf[l], changed = [];
    if (to != null && idea.colorOf[l] === next) return [];
    for (let m = 1; m < idea.colorOf.length; m++) {
      if (m === l || (f >= 0 && idea.famOf[m] === f)) { idea.colorOf[m] = next; changed.push(m); }
    }
    repaint(an, idea);
    return changed;
  }
  function repaint(an, idea) {
    const g = idea.canvas.getContext('2d');
    const img = g.createImageData(an.w, an.h);
    paint(an, idea, img);
    g.putImageData(img, 0, 0);
    idea.swatches = swatchesOf(an, idea);
  }

  /* ================================================================ dónde van las sombras */
  function guide(an, ang, elev) {
    const sh = shading(an, ang, elev == null ? 42 : elev);
    const { N, w, near, ink, regions, drawArea } = an;
    const st = STYLES.media;
    const { att, hl: hlOK } = zoneWeights(an, l => regions[l].area > drawArea * 0.24);
    const SH = [140, 108, 196], HL = [255, 230, 150];
    const cv = toCanvas(an, img => {
      const d = img.data;
      for (let i = 0, j = 0; i < N; i++, j += 4) {
        const x = i % w, y = (i - x) / w;
        const l = near[i], reg = regions[l];
        let r = PAPER[0], g = PAPER[1], b = PAPER[2], a = 0;
        if (reg && reg.kind === 'region') {
          const s = Math.min(1, smooth(st.celLo, st.celHi, -sh.form[i]) * att[l] + sh.cast[i] * 0.45);
          const stripe = ((x + y) % 6) < 2 ? 1 : 0.2;
          a = s * (0.12 + 0.55 * stripe);
          if (hlOK[l]) {
            const q = smooth(st.hlLo - 0.006, st.hlHi, sh.spec[i]) * (1 - s);
            if (q > 0) { r += (HL[0] - r) * q * 0.85; g += (HL[1] - g) * q * 0.85; b += (HL[2] - b) * q * 0.85; }
          }
        } else if (!reg || reg.kind === 'margin') {
          const dot = (x % 4 === 0 && y % 4 === 0) ? 1 : 0.15;
          a = sh.cast[i] * 0.75 * dot;
        }
        r += (SH[0] - r) * a; g += (SH[1] - g) * a; b += (SH[2] - b) * a;
        const k = ink[i];
        d[j] = r + (INK[0] - r) * k; d[j + 1] = g + (INK[1] - g) * k; d[j + 2] = b + (INK[2] - b) * k; d[j + 3] = 255;
      }
    });
    drawSun(cv.getContext('2d'), an.w, an.h, ang);
    return cv;
  }

  /* sol y flecha en el borde del que viene la luz */
  function drawSun(g, w, h, ang) {
    const t = ang * DEG, dx = Math.cos(t), dy = -Math.sin(t);
    const m = Math.min(w, h), rad = m * 0.06;
    const k = Math.min((w / 2 - rad * 1.6) / Math.max(1e-3, Math.abs(dx)), (h / 2 - rad * 1.6) / Math.max(1e-3, Math.abs(dy)));
    const x = w / 2 + dx * k, y = h / 2 + dy * k;
    g.save();
    g.translate(x, y);
    g.strokeStyle = '#f2a516'; g.lineWidth = Math.max(2, m * 0.008); g.lineCap = 'round';
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      g.beginPath(); g.moveTo(Math.cos(a) * rad * 1.25, Math.sin(a) * rad * 1.25); g.lineTo(Math.cos(a) * rad * 1.65, Math.sin(a) * rad * 1.65); g.stroke();
    }
    g.fillStyle = '#ffd35a'; g.beginPath(); g.arc(0, 0, rad, 0, Math.PI * 2); g.fill();
    g.lineWidth = Math.max(1.5, m * 0.005); g.strokeStyle = '#e09a12'; g.stroke();
    // carita del sol (kawaii)
    g.fillStyle = '#7a4b16';
    g.beginPath(); g.arc(-rad * 0.35, -rad * 0.08, rad * 0.11, 0, Math.PI * 2); g.arc(rad * 0.35, -rad * 0.08, rad * 0.11, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#7a4b16'; g.lineWidth = Math.max(1, rad * 0.1);
    g.beginPath(); g.arc(0, rad * 0.1, rad * 0.22, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
    // flecha hacia el centro
    g.strokeStyle = 'rgba(242,165,22,.85)'; g.lineWidth = Math.max(2, m * 0.01);
    const ax = -dx, ay = -dy, s0 = rad * 2.0, s1 = rad * 3.6;
    g.beginPath(); g.moveTo(ax * s0, ay * s0); g.lineTo(ax * s1, ay * s1); g.stroke();
    const px = -ay, py = ax, hd = rad * 0.55;
    g.beginPath();
    g.moveTo(ax * (s1 + hd * 0.6), ay * (s1 + hd * 0.6));
    g.lineTo(ax * s1 + px * hd, ay * s1 + py * hd);
    g.lineTo(ax * s1 - px * hd, ay * s1 - py * hd);
    g.closePath(); g.fillStyle = 'rgba(242,165,22,.9)'; g.fill();
    g.restore();
  }

  const DIRS = ['la derecha', 'arriba a la derecha', 'arriba', 'arriba a la izquierda', 'la izquierda', 'abajo a la izquierda', 'abajo', 'abajo a la derecha'];
  const SIDES = ['izquierdo', 'de abajo a la izquierda', 'de abajo', 'de abajo a la derecha', 'derecho', 'de arriba a la derecha', 'de arriba', 'de arriba a la izquierda'];
  function lightName(ang) {
    const i = ((Math.round(((ang % 360) + 360) % 360 / 45)) % 8);
    return { from: DIRS[i], shadowSide: SIDES[i] };
  }

  /* ================================================================ escenas para aprender */
  function vec(ang, elev) {
    const t = ang * DEG, e = elev * DEG;
    return [Math.cos(t) * Math.cos(e), Math.sin(t) * Math.cos(e), Math.sin(e)]; // x derecha, y arriba, z hacia ti
  }
  const ZONE = { brillo: 62, luz: 46, medio: 30, propia: 3, reflejo: 15 };

  function sceneSetup(canvas, kawaii) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = canvas.clientWidth || 320, Hh = canvas.clientHeight || 260;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(Hh * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(Hh * dpr); }
    const g = canvas.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, Hh);
    const sky = g.createLinearGradient(0, 0, 0, Hh);
    sky.addColorStop(0, kawaii ? '#fff8fb' : '#fffafc'); sky.addColorStop(1, kawaii ? '#fdeef6' : '#fdf1f6');
    g.fillStyle = sky; g.fillRect(0, 0, W, Hh);
    const groundY = Hh * 0.74;
    g.fillStyle = kawaii ? '#f9e8f1' : '#f7e9ef'; g.fillRect(0, groundY, W, Hh - groundY);
    if (kawaii) { // lunares en el suelo
      g.fillStyle = 'rgba(255,255,255,.7)';
      for (let x = 12; x < W; x += 26) for (let y = groundY + 10; y < Hh; y += 18) { g.beginPath(); g.arc(x + ((y / 18) % 2) * 13, y, 2, 0, Math.PI * 2); g.fill(); }
    }
    g.strokeStyle = '#efd8e2'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, groundY); g.lineTo(W, groundY); g.stroke();
    return { g, W, H: Hh, dpr, groundY };
  }

  function castEllipse(g, cx, groundY, r, L, kawaii) {
    if (L[1] <= 0.06) return null; // luz desde abajo: no hay sombra en el suelo
    const off = clamp(-L[0] / L[1] * r * 0.95 * castLen(Math.asin(L[2]) / DEG), -r * 3, r * 3);
    const rx = r * 0.85 + Math.abs(off) * 0.55, ry = r * 0.2;
    const x = cx + off * 0.6;
    g.save(); g.translate(x, groundY); g.scale(1, ry / rx);
    const col = kawaii ? '150,120,205' : '92,70,120';
    const grd = g.createRadialGradient(-off * 0.35, 0, r * 0.15, 0, 0, rx);
    grd.addColorStop(0, `rgba(${col},${kawaii ? 0.42 : 0.62})`); grd.addColorStop(0.7, `rgba(${col},${kawaii ? 0.22 : 0.3})`); grd.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = grd; g.beginPath(); g.arc(0, 0, rx, 0, Math.PI * 2); g.fill(); g.restore();
    return [x, groundY + ry * 0.2];
  }

  function label(g, text, px, py, lx, ly) {
    g.save();
    g.strokeStyle = 'rgba(74,54,64,.55)'; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(px, py); g.lineTo(lx, ly); g.stroke();
    g.fillStyle = '#4a3640'; g.beginPath(); g.arc(px, py, 2.6, 0, Math.PI * 2); g.fill();
    g.font = '800 11.5px Nunito, sans-serif';
    const tw = g.measureText(text).width + 12;
    const bx = clamp(lx - tw / 2, 2, g.canvas.width / (g.getTransform().a || 1) - tw - 2), by = ly - 10;
    g.fillStyle = 'rgba(255,255,255,.94)';
    g.beginPath();
    if (g.roundRect) g.roundRect(bx, by, tw, 20, 10); else g.rect(bx, by, tw, 20);
    g.fill();
    g.fillStyle = '#4a3640'; g.textBaseline = 'middle'; g.fillText(text, bx + 6, by + 10.5);
    g.restore();
  }

  function blit(g, sc, size, fill, x, y) {
    const tmp = document.createElement('canvas');
    tmp.width = size; tmp.height = size;
    const tg = tmp.getContext('2d'), img = tg.createImageData(size, size);
    fill(img.data);
    tg.putImageData(img, 0, 0);
    g.drawImage(tmp, x, y, size / sc.dpr, size / sc.dpr);
  }

  /* esfera kawaii: color plano, medialuna de sombra pastel y brillito */
  function drawSphereKawaii(sc, color, ang, elev, zones) {
    const { g, W, groundY } = sc;
    const L = vec(ang, elev), lut = shadeLut(hex2rgb(color), SCENE);
    const Hh = [L[0], L[1], L[2] + 1], hn = Math.hypot(Hh[0], Hh[1], Hh[2]);
    Hh[0] /= hn; Hh[1] /= hn; Hh[2] /= hn;
    const r = Math.min(W * 0.2, groundY * 0.36), cx = W / 2, cy = groundY - r;
    const cast = castEllipse(g, cx, groundY, r, L, true);
    const size = Math.ceil(r * 2 * sc.dpr) + 2, B = MID * 3, Tn = SCENE.tone * 3;
    blit(g, sc, size, d => {
      for (let py = 0; py < size; py++) {
        for (let px = 0; px < size; px++) {
          const x = px / sc.dpr - r, y = py / sc.dpr - r, rr = (x * x + y * y) / (r * r);
          if (rr > 1) continue;
          const n = [x / r, -y / r, Math.sqrt(1 - rr)];
          const dif = n[0] * L[0] + n[1] * L[1] + n[2] * L[2];
          const s = 1 - smooth(0.05, 0.32, dif);
          let R = lut[B] + (lut[Tn] - lut[B]) * s, G = lut[B + 1] + (lut[Tn + 1] - lut[B + 1]) * s, Bb = lut[B + 2] + (lut[Tn + 2] - lut[B + 2]) * s;
          const q = smooth(0.955, 0.985, n[0] * Hh[0] + n[1] * Hh[1] + n[2] * Hh[2]) * 0.9;
          R += (255 - R) * q; G += (255 - G) * q; Bb += (255 - Bb) * q;
          const j = (py * size + px) * 4;
          d[j] = R; d[j + 1] = G; d[j + 2] = Bb; d[j + 3] = 255 * clamp((1 - rr) * r * 2.2, 0, 1);
        }
      }
    }, cx - r, cy - r);
    g.strokeStyle = '#4a3640'; g.lineWidth = 2.5; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
    if (zones) {
      const l2 = Math.hypot(L[0], L[1]) || 1, ux = L[0] / l2, uy = -L[1] / l2;
      const side = ux > 0 ? -1 : 1;
      const hp = [cx + Hh[0] / Math.hypot(Hh[0], Hh[1], Hh[2]) * r * 0.97, cy - Hh[1] * r * 0.97];
      label(g, 'Brillito', hp[0], hp[1], hp[0] - side * 34, hp[1] - 26);
      label(g, 'Luz', cx + ux * r * 0.2, cy + uy * r * 0.2, cx + ux * r * 0.2 - side * 70, cy + uy * r * 0.2 + 10);
      const cp = [cx - ux * r * 0.8, cy - uy * r * 0.8];
      label(g, 'Medialuna de sombra', cp[0], cp[1], cp[0] + side * 52, cp[1] + (uy > 0 ? -30 : 30));
      if (cast) label(g, 'Sombra en el suelo', cast[0], cast[1], clamp(cast[0], 70, W - 70), groundY + 30);
    }
  }

  /* esfera realista (con las 5 zonas clásicas) */
  function drawSphere(sc, color, ang, elev, zones) {
    const { g, W, groundY } = sc;
    const L = vec(ang, elev);
    const lut = shadeLut(hex2rgb(color), REAL);
    const r = Math.min(W * 0.2, groundY * 0.36), cx = W / 2, cy = groundY - r;
    const cast = castEllipse(g, cx, groundY, r, L, false);
    const Hh = [L[0], L[1], L[2] + 1], hn = Math.hypot(Hh[0], Hh[1], Hh[2]);
    Hh[0] /= hn; Hh[1] /= hn; Hh[2] /= hn;
    const size = Math.ceil(r * 2 * sc.dpr) + 2;
    blit(g, sc, size, d => {
      for (let py = 0; py < size; py++) {
        for (let px = 0; px < size; px++) {
          const x = px / sc.dpr - r, y = py / sc.dpr - r, rr = (x * x + y * y) / (r * r);
          if (rr > 1) continue;
          const n = [x / r, -y / r, Math.sqrt(1 - rr)];
          const dif = n[0] * L[0] + n[1] * L[1] + n[2] * L[2];
          const spec = Math.pow(Math.max(0, n[0] * Hh[0] + n[1] * Hh[1] + n[2] * Hh[2]), 38);
          const refl = Math.max(0, -n[1]) * Math.max(0, -dif) * 0.9;
          let lvl;
          if (zones) lvl = spec > 0.55 ? ZONE.brillo : dif > 0.6 ? ZONE.luz : dif > 0.15 ? ZONE.medio : (refl > 0.12 ? ZONE.reflejo : ZONE.propia);
          else { const v = dif > 0 ? 0.15 + 0.85 * dif : 0.15 + dif * 0.5 + refl * 0.35; lvl = clamp(MID + (v - 0.55) * 60 + spec * 30, 1, 63); }
          const k = (lvl | 0) * 3, j = (py * size + px) * 4;
          d[j] = lut[k]; d[j + 1] = lut[k + 1]; d[j + 2] = lut[k + 2]; d[j + 3] = 255 * clamp((1 - rr) * r * 2.2, 0, 1);
        }
      }
    }, cx - r, cy - r);
    g.strokeStyle = 'rgba(74,54,64,.5)'; g.lineWidth = 1.5; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
    if (zones) {
      const l2 = Math.hypot(L[0], L[1]) || 1, ux = L[0] / l2, uy = -L[1] / l2;
      const pick = (f, s) => [cx + ux * r * f * s, cy + uy * r * f * s];
      const hp = [cx + Hh[0] / Math.hypot(Hh[0], Hh[1], Hh[2]) * r * 0.95, cy - Hh[1] * r * 0.95];
      const side = ux > 0 ? -1 : 1;
      label(g, 'Brillo', hp[0], hp[1], hp[0] - side * 30, hp[1] - 26);
      const lp = pick(0.45, 1); label(g, 'Luz', lp[0], lp[1], lp[0] - side * 62, lp[1] + 4);
      const cp = pick(0.42, -1); label(g, 'Sombra propia', cp[0], cp[1], cp[0] + side * 58, cp[1] - 24);
      const rp = pick(0.86, -1); label(g, 'Luz reflejada', rp[0], rp[1], rp[0] + side * 48, rp[1] + 22);
      if (cast) label(g, 'Sombra proyectada', cast[0], cast[1], clamp(cast[0], 70, W - 70), groundY + 30);
    }
  }

  function poly(g, pts, fill, stroke) {
    g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath();
    g.fillStyle = fill; g.fill();
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = 1.5; g.lineJoin = 'round'; g.stroke(); }
  }
  function lutHex(lut, lvl) { const k = clamp(lvl | 0, 0, 63) * 3; return `rgb(${lut[k]},${lut[k + 1]},${lut[k + 2]})`; }
  function faceLevel(n, L, zones) {
    const dif = n[0] * L[0] + n[1] * L[1] + n[2] * L[2];
    if (zones) return dif > 0.6 ? ZONE.luz : dif > 0.15 ? ZONE.medio : ZONE.propia;
    return clamp(MID + (Math.max(-0.4, dif) - 0.5) * 52, 2, 60);
  }
  function convexHull(pts) {
    const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
    for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
    up.pop(); lo.pop();
    return lo.concat(up);
  }

  function drawCube(sc, color, ang, elev, zones) {
    const { g, W, groundY } = sc;
    const L = vec(ang, elev), lut = shadeLut(hex2rgb(color), REAL);
    const s = Math.min(W * 0.22, groundY * 0.32), cx = W / 2;
    const dx = s * 0.85, dy = s * 0.42, hgt = s * 1.25;
    const base = [cx, groundY - 4];
    const B = [[base[0], base[1]], [base[0] + dx, base[1] - dy], [base[0], base[1] - 2 * dy], [base[0] - dx, base[1] - dy]];
    const T = B.map(p => [p[0], p[1] - hgt]);
    if (L[1] > 0.06) {
      const off = clamp(-L[0] / L[1] * hgt * 0.9 * castLen(elev), -s * 3, s * 3);
      const S = T.map(p => [p[0] + off, p[1] + hgt]);
      const hull = convexHull(B.concat(S));
      g.save(); g.globalAlpha = zones ? 0.5 : 0.38; poly(g, hull, '#5c4678'); g.restore();
      if (zones) label(g, 'Sombra proyectada', base[0] + off * 0.7, base[1] - dy * 0.4, clamp(base[0] + off * 0.7, 70, W - 70), groundY + 32);
    }
    const nTop = [0, 0.94, 0.34], nLeft = [-0.71, 0, 0.71], nRight = [0.71, 0, 0.71];
    poly(g, [B[3], B[0], T[0], T[3]], lutHex(lut, faceLevel(nLeft, L, zones)), 'rgba(74,54,64,.55)');
    poly(g, [B[0], B[1], T[1], T[0]], lutHex(lut, faceLevel(nRight, L, zones)), 'rgba(74,54,64,.55)');
    poly(g, [T[0], T[1], T[2], T[3]], lutHex(lut, faceLevel(nTop, L, zones)), 'rgba(74,54,64,.55)');
    if (zones) {
      const faces = [[nTop, [(T[0][0] + T[2][0]) / 2, (T[0][1] + T[2][1]) / 2]], [nLeft, [(B[3][0] + T[0][0]) / 2, (B[3][1] + T[0][1]) / 2 + 6]], [nRight, [(B[0][0] + T[1][0]) / 2, (B[0][1] + T[1][1]) / 2 + 6]]];
      faces.forEach(([n, p], i) => {
        const dif = n[0] * L[0] + n[1] * L[1] + n[2] * L[2];
        const name = dif > 0.6 ? 'Luz' : dif > 0.15 ? 'Tono medio' : 'Sombra propia';
        label(g, name, p[0], p[1], p[0] + (i === 1 ? -64 : i === 2 ? 64 : 0), p[1] + (i === 0 ? -38 : 0));
      });
    }
  }

  function drawCylinder(sc, color, ang, elev, zones) {
    const { g, W, groundY } = sc;
    const L = vec(ang, elev), lut = shadeLut(hex2rgb(color), REAL);
    const r = Math.min(W * 0.17, groundY * 0.25), hgt = r * 2.3, cx = W / 2, ey = r * 0.32;
    const by = groundY - ey - 2, ty = by - hgt;
    if (L[1] > 0.06) {
      const off = clamp(-L[0] / L[1] * hgt * 0.9 * castLen(elev), -r * 4, r * 4);
      g.save(); g.globalAlpha = zones ? 0.5 : 0.36; g.fillStyle = '#5c4678';
      g.beginPath(); g.ellipse(cx, by, r, ey, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(cx + off, by, r, ey, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.moveTo(cx, by - ey); g.lineTo(cx + off, by - ey); g.lineTo(cx + off, by + ey); g.lineTo(cx, by + ey); g.closePath(); g.fill();
      g.restore();
      if (zones) label(g, 'Sombra proyectada', cx + off * 0.75, by + 2, clamp(cx + off * 0.75, 70, W - 70), groundY + 32);
    }
    const cols = Math.ceil(r * 2);
    for (let i = 0; i < cols; i++) {
      const u = (i + 0.5) / cols * 2 - 1;
      const n = [u, 0, Math.sqrt(Math.max(0, 1 - u * u))];
      const dif = n[0] * L[0] + n[1] * L[1] + n[2] * L[2];
      const refl = Math.max(0, -dif) * 0.25;
      let lvl;
      if (zones) lvl = dif > 0.6 ? ZONE.luz : dif > 0.15 ? ZONE.medio : (refl > 0.06 && Math.abs(u) > 0.7 ? ZONE.reflejo : ZONE.propia);
      else lvl = clamp(MID + (dif > 0 ? dif : dif * 0.5 + refl) * 40 - 14, 2, 60);
      g.fillStyle = lutHex(lut, lvl);
      const x = cx - r + i * (2 * r / cols);
      const yOff = ey * Math.sqrt(Math.max(0, 1 - u * u));
      g.fillRect(x, ty, 2 * r / cols + 0.6, hgt + yOff);
    }
    g.fillStyle = lutHex(lut, faceLevel([0, 0.94, 0.34], L, zones));
    g.beginPath(); g.ellipse(cx, ty, r, ey, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(74,54,64,.55)'; g.lineWidth = 1.5;
    g.beginPath(); g.ellipse(cx, ty, r, ey, 0, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.moveTo(cx - r, ty); g.lineTo(cx - r, by); g.ellipse(cx, by, r, ey, 0, Math.PI, 0, true); g.lineTo(cx + r, ty); g.stroke();
    if (zones) {
      const l2 = Math.hypot(L[0], L[1]) || 1, ux = L[0] / l2;
      label(g, 'Luz', cx + ux * r * 0.55, ty + hgt * 0.45, cx + ux * r * 0.55 + (ux > 0 ? 54 : -54), ty + hgt * 0.3);
      label(g, 'Sombra propia', cx - ux * r * 0.5, ty + hgt * 0.6, cx - ux * r * 0.5 + (ux > 0 ? -64 : 64), ty + hgt * 0.8);
    }
  }

  /* figuras tiernas (corazón, estrella, nube) con carita, y los personajes */
  function face(cx, cy, k) {
    return `<ellipse cx="${cx - 17 * k}" cy="${cy}" rx="${5 * k}" ry="${6.5 * k}" fill="#4a3640"/><ellipse cx="${cx + 17 * k}" cy="${cy}" rx="${5 * k}" ry="${6.5 * k}" fill="#4a3640"/>
      <circle cx="${cx - 15.4 * k}" cy="${cy - 2.6 * k}" r="${1.9 * k}" fill="#fff"/><circle cx="${cx + 18.6 * k}" cy="${cy - 2.6 * k}" r="${1.9 * k}" fill="#fff"/>
      <path d="M${cx - 6 * k} ${cy + 8 * k} Q${cx} ${cy + 13 * k} ${cx + 6 * k} ${cy + 8 * k}" fill="none" stroke="#4a3640" stroke-width="${3 * k}" stroke-linecap="round"/>
      <ellipse cx="${cx - 29 * k}" cy="${cy + 9 * k}" rx="${7 * k}" ry="${4.5 * k}" fill="#ff8fb3" opacity=".65"/><ellipse cx="${cx + 29 * k}" cy="${cy + 9 * k}" rx="${7 * k}" ry="${4.5 * k}" fill="#ff8fb3" opacity=".65"/>`;
  }
  const OUT = 'stroke="#4a3640" stroke-width="6" stroke-linejoin="round"';
  const petals = (() => {
    let p = '';
    for (let i = 0; i < 5; i++) {
      const a = (-90 + i * 72) * DEG;
      p += `<circle cx="${(100 + Math.cos(a) * 46).toFixed(1)}" cy="${(100 + Math.sin(a) * 46).toFixed(1)}" r="31" fill="#FFB3CF" ${OUT}/>`;
    }
    return p;
  })();
  const SHAPE_SVG = {
    heart: `<path d="M100 172 C 34 128 14 92 30 60 C 46 30 84 30 100 58 C 116 30 154 30 170 60 C 186 92 166 128 100 172 Z" fill="#FF9EC4" ${OUT}/>${face(100, 98, 1)}`,
    star: `<path d="M100 20 L123 70 L178 76 L136 114 L148 170 L100 142 L52 170 L64 114 L22 76 L77 70 Z" fill="#FFE07A" stroke="#4a3640" stroke-width="7" stroke-linejoin="round"/>${face(100, 104, 0.85)}`,
    cloud: `<path d="M56 150 C 22 150 18 108 46 100 C 42 66 84 54 100 78 C 110 50 156 54 158 90 C 188 90 194 150 150 150 Z" fill="#CFE8FF" ${OUT}/>${face(104, 118, 0.85)}`,
    drop: `<path d="M100 20 C 126 62 160 92 160 124 A 60 60 0 1 1 40 124 C 40 92 74 62 100 20 Z" fill="#A9DDF7" ${OUT}/>${face(100, 128, 0.95)}`,
    mushroom: `<path d="M74 108 C 66 150 70 178 100 178 C 130 178 134 150 126 108 Z" fill="#FFF1DC" ${OUT}/>
      <path d="M24 108 C 24 44 176 44 176 108 C 176 124 24 124 24 108 Z" fill="#FF9EB8" ${OUT}/>
      <circle cx="64" cy="86" r="11" fill="#fff"/><circle cx="104" cy="72" r="14" fill="#fff"/><circle cx="142" cy="92" r="9" fill="#fff"/>${face(100, 146, 0.6)}`,
    cupcake: `<path d="M56 112 L68 174 Q100 184 132 174 L144 112 Z" fill="#C9B2F5" ${OUT}/>
      <path d="M44 114 C 26 106 34 80 56 82 C 52 56 86 44 100 62 C 114 44 148 56 144 82 C 166 80 174 106 156 114 C 130 124 70 124 44 114 Z" fill="#FFD3E4" ${OUT}/>
      <circle cx="100" cy="44" r="13" fill="#FF7F9E" stroke="#4a3640" stroke-width="5"/>${face(100, 147, 0.6)}`,
    ghost: `<path d="M44 174 L44 96 C 44 22 156 22 156 96 L156 174 L134 156 L112 174 L100 160 L88 174 L66 156 Z" fill="#F3EEFF" ${OUT}/>${face(100, 98, 0.95)}`,
    cat: `<path d="M38 92 L34 30 L80 56 C 92 52 108 52 120 56 L166 30 L162 92 C 176 136 150 174 100 174 C 50 174 24 136 38 92 Z" fill="#FFD9A8" ${OUT}/>
      <path d="M47 50 L68 62 L50 76 Z" fill="#FFB3C7"/><path d="M153 50 L132 62 L150 76 Z" fill="#FFB3C7"/>
      <path d="M30 118 L8 112 M30 130 L10 134 M170 118 L192 112 M170 130 L190 134" fill="none" stroke="#4a3640" stroke-width="4" stroke-linecap="round"/>${face(100, 116, 1)}`,
    flower: `${petals}<circle cx="100" cy="100" r="34" fill="#FFE07A" ${OUT}/>${face(100, 98, 0.62)}`,
  };
  const rasterCache = {};
  async function rasterAnalysis(key) {
    if (rasterCache[key]) return rasterCache[key];
    let svg;
    if (key === 'bunny') svg = window.Chars.bunny({ body: true, item: 'pencil' });
    else if (key === 'bear') svg = window.Chars.bear({ body: true, arms: 'wave' });
    else svg = `<svg viewBox="0 0 200 200">${SHAPE_SVG[key]}</svg>`;
    const dims = key === 'bunny' || key === 'bear' ? 'width="400" height="524"' : 'width="400" height="400"';
    svg = svg.replace('<svg ', `<svg xmlns="http://www.w3.org/2000/svg" ${dims} `);
    const img = await loadImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
    const an = await analyze(img, null, 300, { keepColors: true, keepPixels: true });
    rasterCache[key] = an;
    return an;
  }
  /* sombrea encima de los colores originales del dibujo (conserva cachetes, ojitos, detalles) */
  function paintOver(an, sh, zones, out) {
    const { N, w, near, regions, rgba, label } = an;
    const { att, hl: hlOK } = zoneWeights(an, () => false);
    const d = out.data, st = SCENE, TINT = [168, 136, 214];
    for (let i = 0, j = 0; i < N; i++, j += 4) {
      const reg = regions[near[i]];
      let r = rgba[j], g = rgba[j + 1], b = rgba[j + 2], a = 255;
      if (!reg || reg.kind === 'margin') { a = 0; }
      else if (label[i] && reg.kind === 'region') {
        let s = smooth(st.celLo, st.celHi, -sh.form[i]) * att[near[i]] + sh.cast[i] * st.castIn;
        s = Math.min(1, s) * 0.95;
        r = r * (1 - 0.22 * s) + (TINT[0] - r * (1 - 0.22 * s)) * 0.3 * s;
        g = g * (1 - 0.22 * s) + (TINT[1] - g * (1 - 0.22 * s)) * 0.3 * s;
        b = b * (1 - 0.22 * s) + (TINT[2] - b * (1 - 0.22 * s)) * 0.3 * s;
        if (zones && s > 0.25) {
          const x = i % w, y = (i - x) / w;
          if (((x + y) % 6) < 2) { r *= 0.86; g *= 0.84; b *= 0.92; }
        }
        if (hlOK[near[i]]) {
          const q = smooth(st.hlLo, st.hlHi, sh.spec[i]) * st.hlAlpha * (1 - s);
          if (q > 0) { r += (255 - r) * q; g += (255 - g) * q; b += (255 - b) * q; }
        }
      }
      d[j] = r; d[j + 1] = g; d[j + 2] = b; d[j + 3] = a;
    }
  }
  /* silueta de una figura (alfa) y su caja: sirve para dibujar su sombra en el suelo */
  function figureMask(an) {
    if (an.maskCv) return;
    const { w, h, N, near, regions } = an;
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const g = cv.getContext('2d'), img = g.createImageData(w, h), d = img.data;
    let x0 = w, y0 = h, x1 = 0, y1 = 0;
    for (let i = 0, j = 3; i < N; i++, j += 4) {
      const reg = regions[near[i]];
      if (!reg || reg.kind === 'margin') continue;
      d[j] = 255;
      const x = i % w, y = (i - x) / w;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    g.putImageData(img, 0, 0);
    an.maskCv = cv;
    an.figBox = x1 >= x0 ? [x0, y0, x1 + 1 - x0, y1 + 1 - y0] : [0, 0, w, h];
  }
  /* cuánto se alarga la sombra del suelo: con la luz bajita es larga; con la luz alta, cortita */
  function castLen(elev) { return 1.3 - 0.7 * clamp(((elev == null ? 42 : elev) - 12) / 66, 0, 1); }
  /* sombra en el suelo con la forma de la figura: su silueta "acostada" hacia el lado contrario de la luz.
     mask: lienzo con la silueta; src: [x, y, ancho, alto] de la figura dentro de mask;
     (x0, y0, wid, hgt): dónde está dibujada la figura en la escena. Devuelve el centro de la sombra. */
  function castShape(sc, mask, src, x0, y0, wid, hgt, L, kawaii, elev) {
    if (L[1] <= 0.06) return null; // luz desde abajo: no cae sombra al suelo
    const { g } = sc;
    const kLen = castLen(elev);
    const shear = clamp(-L[0] / L[1], -2.4, 2.4) * kLen, flat = 0.13 + 0.09 * kLen;
    const pad = 6, ext = Math.abs(shear) * hgt, SS = 4; // SS: se dibuja 4 veces más alta y luego se promedia (sin "escalones")
    const sw = Math.ceil(wid + ext) + pad * 2, shh = Math.ceil(hgt * flat) + pad * 2;
    let off = document.createElement('canvas');
    off.width = sw; off.height = shh * SS;
    let o = off.getContext('2d');
    const bx = pad + (shear < 0 ? ext : 0);
    // (u, v) de la figura → sombra: se corre "shear" por cada píxel de altura y se aplasta hacia abajo
    o.setTransform(1, 0, -shear, -flat * SS, bx + shear * hgt, (pad + flat * hgt) * SS);
    o.imageSmoothingEnabled = true;
    o.drawImage(mask, src[0], src[1], src[2], src[3], 0, 0, wid, hgt);
    for (let k = SS; k > 1; k >>= 1) { // a la mitad de alto cada vez: promedia de a 2 filas
      const half = document.createElement('canvas');
      half.width = sw; half.height = shh * (k >> 1);
      const hg = half.getContext('2d');
      hg.imageSmoothingEnabled = true;
      hg.drawImage(off, 0, 0, sw, half.height);
      off = half; o = hg;
    }
    o.setTransform(1, 0, 0, 1, 0, 0);
    o.globalCompositeOperation = 'source-in';
    const col = kawaii ? '150,120,205' : '92,70,120';
    const grd = o.createLinearGradient(0, pad, 0, shh - pad);
    grd.addColorStop(0, `rgba(${col},${kawaii ? 0.5 : 0.62})`); grd.addColorStop(1, `rgba(${col},${kawaii ? 0.2 : 0.26})`);
    o.fillStyle = grd; o.fillRect(0, 0, sw, shh);
    // bordes suaves sin filtros: se achica y se vuelve a agrandar
    const q = 3, small = document.createElement('canvas');
    small.width = Math.ceil(sw / q); small.height = Math.ceil(shh / q);
    const sg = small.getContext('2d');
    sg.imageSmoothingEnabled = true;
    sg.drawImage(off, 0, 0, small.width, small.height);
    g.save();
    g.imageSmoothingEnabled = true;
    g.drawImage(small, x0 - bx, y0 + hgt - pad, small.width * q, small.height * q);
    g.restore();
    return [x0 + wid / 2 + shear * hgt * 0.45, y0 + hgt + flat * hgt * 0.5];
  }
  /* dónde poner una figura en la escena, apoyada en el suelo */
  function placeFigure(sc, fw, fh, tall) {
    const { W, groundY } = sc;
    let hgt = groundY * (tall ? 0.8 : 0.62), wid = hgt * fw / fh;
    const maxW = W * 0.5;
    if (wid > maxW) { hgt *= maxW / wid; wid = maxW; }
    return { x0: W / 2 - wid / 2, y0: groundY - hgt + 3, wid, hgt };
  }
  function figureLabels(sc, P, L, cast, kawaii) {
    const { g, W, groundY } = sc;
    const l2 = Math.hypot(L[0], L[1]) || 1, ux = L[0] / l2, uy = -L[1] / l2, side = ux > 0 ? -1 : 1;
    const cx = P.x0 + P.wid / 2, cy = P.y0 + P.hgt / 2, rr = Math.min(P.wid, P.hgt) * 0.36;
    label(g, kawaii ? 'Medialuna de sombra' : 'Sombra propia', cx - ux * rr, cy - uy * rr, clamp(cx - ux * rr + side * 62, 74, W - 74), cy - uy * rr + (uy > 0 ? -26 : 26));
    label(g, 'Luz', cx + ux * rr * 0.8, cy + uy * rr * 0.8, clamp(cx + ux * rr * 0.8 - side * 56, 30, W - 30), cy + uy * rr * 0.8 - 8);
    if (cast) label(g, kawaii ? 'Sombra en el suelo' : 'Sombra proyectada', cast[0], cast[1], clamp(cast[0], 70, W - 70), Math.min(sc.H - 14, groundY + 44));
  }
  function drawRaster(sc, an, key, ang, elev, zones) {
    const { g } = sc;
    const L = vec(ang, elev);
    figureMask(an);
    const [bx, by, bw, bh] = an.figBox;
    const P = placeFigure(sc, bw, bh, key === 'bunny' || key === 'bear');
    const cast = castShape(sc, an.maskCv, an.figBox, P.x0, P.y0, P.wid, P.hgt, L, true, elev);
    const sh = shading(an, ang, elev);
    const cv = toCanvas(an, img => paintOver(an, sh, zones, img));
    g.drawImage(cv, bx, by, bw, bh, P.x0, P.y0, P.wid, P.hgt);
    if (zones && cast) label(g, 'Sombra en el suelo', cast[0], cast[1], clamp(cast[0], 70, sc.W - 70), Math.min(sc.H - 14, sc.groundY + 44));
  }

  /* ---------------- más cuerpos realistas ---------------- */
  /* cuerpo redondeado cualquiera: o.normal(x, y) da la dirección de la superficie en ese punto (o null si es aire);
     x hacia la derecha, y hacia arriba, medidos desde el centro */
  function drawRound(sc, color, ang, elev, zones, o) {
    const { g, W, groundY } = sc;
    const L = vec(ang, elev), lut = shadeLut(hex2rgb(color), REAL);
    const Hh = [L[0], L[1], L[2] + 1], hn = Math.hypot(Hh[0], Hh[1], Hh[2]);
    Hh[0] /= hn; Hh[1] /= hn; Hh[2] /= hn;
    const cx = W / 2, cy = groundY - o.below;
    let cast = null;
    if (L[1] > 0.06) {
      const kLen = castLen(elev), off = clamp(-L[0] / L[1] * o.castH * 0.9 * kLen, -o.rx * 3.2, o.rx * 3.2);
      const rx = o.castR * 0.85 + Math.abs(off) * 0.5, ry = o.castR * (o.thin ? 0.1 : 0.2), x = cx + off * 0.6;
      g.save(); g.translate(x, groundY); g.scale(1, ry / rx);
      const grd = g.createRadialGradient(-off * 0.35, 0, o.castR * 0.15, 0, 0, rx);
      grd.addColorStop(0, 'rgba(92,70,120,.62)'); grd.addColorStop(0.7, 'rgba(92,70,120,.3)'); grd.addColorStop(1, 'rgba(92,70,120,0)');
      g.fillStyle = grd; g.beginPath(); g.arc(0, 0, rx, 0, Math.PI * 2); g.fill(); g.restore();
      cast = [x, groundY + ry * 0.2];
    }
    const sw = Math.ceil(o.rx * 2 * sc.dpr) + 2, shh = Math.ceil((o.up + o.below) * sc.dpr) + 2;
    const tmp = document.createElement('canvas');
    tmp.width = sw; tmp.height = shh;
    const tg = tmp.getContext('2d'), img = tg.createImageData(sw, shh), d = img.data;
    for (let py = 0; py < shh; py++) {
      for (let px = 0; px < sw; px++) {
        const x = px / sc.dpr - o.rx, y = o.up - py / sc.dpr;
        const n = o.normal(x, y);
        if (!n) continue;
        const dif = n[0] * L[0] + n[1] * L[1] + n[2] * L[2];
        const spec = Math.pow(Math.max(0, n[0] * Hh[0] + n[1] * Hh[1] + n[2] * Hh[2]), 38);
        const refl = Math.max(0, -n[1]) * Math.max(0, -dif) * 0.9;
        let lvl;
        if (zones) lvl = spec > 0.55 ? ZONE.brillo : dif > 0.6 ? ZONE.luz : dif > 0.15 ? ZONE.medio : (refl > 0.12 ? ZONE.reflejo : ZONE.propia);
        else { const v = dif > 0 ? 0.15 + 0.85 * dif : 0.15 + dif * 0.5 + refl * 0.35; lvl = clamp(MID + (v - 0.55) * 60 + spec * 30, 1, 63); }
        const k = (lvl | 0) * 3, j = (py * sw + px) * 4;
        d[j] = lut[k]; d[j + 1] = lut[k + 1]; d[j + 2] = lut[k + 2]; d[j + 3] = 255 * clamp((n[3] == null ? 1 : n[3]), 0, 1);
      }
    }
    tg.putImageData(img, 0, 0);
    g.drawImage(tmp, cx - o.rx, cy - o.up, sw / sc.dpr, shh / sc.dpr);
    g.save(); g.strokeStyle = 'rgba(74,54,64,.5)'; g.lineWidth = 1.5; o.outline(g, cx, cy); g.restore();
    if (zones) {
      const l2 = Math.hypot(L[0], L[1]) || 1, ux = L[0] / l2, uy = -L[1] / l2, side = ux > 0 ? -1 : 1;
      const R = o.labelR;
      const lp = [cx + ux * R * 0.5, cy + uy * R * 0.5 - o.labelDy];
      label(g, 'Luz', lp[0], lp[1], lp[0] - side * 60, lp[1] - 16);
      const cp = [cx - ux * R * 0.5, cy - uy * R * 0.5 - o.labelDy];
      label(g, 'Sombra propia', cp[0], cp[1], cp[0] + side * 58, cp[1] - 24);
      const rp = [cx - ux * R * 0.9, cy - uy * R * 0.9 - o.labelDy];
      label(g, 'Luz reflejada', rp[0], rp[1], rp[0] + side * 48, rp[1] + 22);
      if (cast) label(g, 'Sombra proyectada', cast[0], cast[1], clamp(cast[0], 70, W - 70), groundY + 30);
    }
  }
  function drawEgg(sc, color, ang, elev, zones) {
    const a = Math.min(sc.W * 0.17, sc.groundY * 0.28), bT = a * 1.45, bB = a * 1.0;
    drawRound(sc, color, ang, elev, zones, {
      rx: a + 1, up: bT + 1, below: bB, castR: a, castH: bT + bB, labelR: a, labelDy: (bT - bB) / 2,
      normal(x, y) {
        const b = y >= 0 ? bT : bB, rr = (x * x) / (a * a) + (y * y) / (b * b);
        if (rr > 1) return null;
        const z = Math.sqrt(1 - rr), nx = x / (a * a), ny = y / (b * b), nz = z / a, m = Math.hypot(nx, ny, nz) || 1;
        return [nx / m, ny / m, nz / m, (1 - rr) * a * 2.2];
      },
      outline(g, cx, cy) {
        g.beginPath(); g.ellipse(cx, cy, a, bT, 0, Math.PI, 0); g.ellipse(cx, cy, a, bB, 0, 0, Math.PI); g.closePath(); g.stroke();
      },
    });
  }
  function drawTorus(sc, color, ang, elev, zones) {
    const R = Math.min(sc.W * 0.21, sc.groundY * 0.37), rt = R * 0.34, Rm = R - rt;
    drawRound(sc, color, ang, elev, zones, {
      rx: R + 1, up: R + 1, below: R, castR: R * 0.95, castH: R * 2, labelR: Rm * 1.25, labelDy: 0, thin: true,
      normal(x, y) {
        const rho = Math.hypot(x, y) || 1e-6, dq = rho - Rm;
        if (Math.abs(dq) > rt) return null;
        const z = Math.sqrt(rt * rt - dq * dq);
        return [x / rho * dq / rt, y / rho * dq / rt, z / rt, (rt - Math.abs(dq)) * 1.6];
      },
      outline(g, cx, cy) {
        g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.stroke();
        g.beginPath(); g.arc(cx, cy, Rm - rt, 0, Math.PI * 2); g.stroke();
      },
    });
  }
  function drawCone(sc, color, ang, elev, zones) {
    const { g, W, groundY } = sc;
    const L = vec(ang, elev), lut = shadeLut(hex2rgb(color), REAL);
    const r = Math.min(W * 0.19, groundY * 0.27), hgt = r * 2.5, cx = W / 2, ey = r * 0.3;
    const by = groundY - ey - 2, ty = by - hgt;
    if (L[1] > 0.06) {
      const off = clamp(-L[0] / L[1] * hgt * 0.9 * castLen(elev), -r * 4, r * 4);
      g.save(); g.globalAlpha = zones ? 0.5 : 0.36;
      const pts = [];
      for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI * 2; pts.push([cx + Math.cos(a) * r, by + Math.sin(a) * ey]); }
      pts.push([cx + off, by + ey * 0.2]);
      poly(g, convexHull(pts), '#5c4678');
      g.restore();
      if (zones) label(g, 'Sombra proyectada', cx + off * 0.6, by + 2, clamp(cx + off * 0.6, 70, W - 70), groundY + 32);
    }
    const al = Math.atan2(r, hgt), ca = Math.cos(al), sa = Math.sin(al);
    const rows = Math.ceil(hgt + ey);
    for (let j = 0; j < rows; j++) {
      const y = ty + j + 0.5;
      let half;
      if (y <= by) half = r * (y - ty) / hgt;
      else half = r * Math.sqrt(Math.max(0, 1 - Math.pow((y - by) / ey, 2)));
      if (half < 0.4) continue;
      const cols = Math.max(2, Math.ceil(half * 2));
      for (let i = 0; i < cols; i++) {
        const u = (i + 0.5) / cols * 2 - 1;
        const n = [ca * u, sa, ca * Math.sqrt(Math.max(0, 1 - u * u))];
        const dif = n[0] * L[0] + n[1] * L[1] + n[2] * L[2];
        const refl = Math.max(0, -dif) * 0.25;
        let lvl;
        if (zones) lvl = dif > 0.6 ? ZONE.luz : dif > 0.15 ? ZONE.medio : (refl > 0.06 && Math.abs(u) > 0.7 ? ZONE.reflejo : ZONE.propia);
        else lvl = clamp(MID + (dif > 0 ? dif : dif * 0.5 + refl) * 40 - 14, 2, 60);
        g.fillStyle = lutHex(lut, lvl);
        g.fillRect(cx - half + i * (2 * half / cols), y - 0.5, 2 * half / cols + 0.6, 1.6);
      }
    }
    g.strokeStyle = 'rgba(74,54,64,.55)'; g.lineWidth = 1.5; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(cx - r, by); g.lineTo(cx, ty); g.lineTo(cx + r, by); g.ellipse(cx, by, r, ey, 0, 0, Math.PI); g.stroke();
    if (zones) {
      const l2 = Math.hypot(L[0], L[1]) || 1, ux = L[0] / l2;
      label(g, 'Luz', cx + ux * r * 0.3, ty + hgt * 0.62, cx + ux * r * 0.3 + (ux > 0 ? 60 : -60), ty + hgt * 0.42);
      label(g, 'Sombra propia', cx - ux * r * 0.34, ty + hgt * 0.74, cx - ux * r * 0.34 + (ux > 0 ? -66 : 66), ty + hgt * 0.92);
    }
  }
  function drawPyramid(sc, color, ang, elev, zones) {
    const { g, W, groundY } = sc;
    const L = vec(ang, elev), lut = shadeLut(hex2rgb(color), REAL);
    const s = Math.min(W * 0.24, groundY * 0.34), cx = W / 2;
    const dx = s * 0.9, dy = s * 0.36, hgt = s * 1.7;
    const base = [cx, groundY - 4];
    const B = [[base[0], base[1]], [base[0] + dx, base[1] - dy], [base[0], base[1] - 2 * dy], [base[0] - dx, base[1] - dy]];
    const A = [cx, base[1] - dy - hgt];
    if (L[1] > 0.06) {
      const off = clamp(-L[0] / L[1] * hgt * 0.9 * castLen(elev), -s * 3.2, s * 3.2);
      g.save(); g.globalAlpha = zones ? 0.5 : 0.38; poly(g, convexHull(B.concat([[cx + off, base[1] - dy]])), '#5c4678'); g.restore();
      if (zones) label(g, 'Sombra proyectada', cx + off * 0.6, base[1] - dy * 0.6, clamp(cx + off * 0.6, 70, W - 70), groundY + 32);
    }
    const m = Math.hypot(0.62, 0.46, 0.62), nLeft = [-0.62 / m, 0.46 / m, 0.62 / m], nRight = [0.62 / m, 0.46 / m, 0.62 / m];
    poly(g, [B[3], B[0], A], lutHex(lut, faceLevel(nLeft, L, zones)), 'rgba(74,54,64,.55)');
    poly(g, [B[0], B[1], A], lutHex(lut, faceLevel(nRight, L, zones)), 'rgba(74,54,64,.55)');
    if (zones) {
      [[nLeft, [(B[3][0] + B[0][0] + A[0]) / 3, (B[3][1] + B[0][1] + A[1]) / 3 + 10], -66], [nRight, [(B[0][0] + B[1][0] + A[0]) / 3, (B[0][1] + B[1][1] + A[1]) / 3 + 10], 66]].forEach(([n, p, ox]) => {
        const dif = n[0] * L[0] + n[1] * L[1] + n[2] * L[2];
        label(g, dif > 0.6 ? 'Luz' : dif > 0.15 ? 'Tono medio' : 'Sombra propia', p[0], p[1], p[0] + ox, p[1] - 30);
      });
    }
  }

  /* ---------------- figuras propias (fotos) ----------------
     Separa la figura del fondo (liso y claro idealmente), le calcula un volumen suave a partir de su silueta
     y deja todo listo para iluminarla desde cualquier lado. */
  async function figureFromImage(img) {
    try { return await figureCut(img, 0); } catch (e) {
      // ¿una hoja con marco? se intenta otra vez dejando fuera el borde de la foto
      if (e && e.figure && e.message === 'fondo') return figureCut(img, 0.07);
      throw e;
    }
  }
  async function figureCut(img, inset) {
    const fw = img.naturalWidth || img.width, fh = img.naturalHeight || img.height;
    const ox = Math.round(fw * inset), oy = Math.round(fh * inset), iw = fw - 2 * ox, ih = fh - 2 * oy;
    const k = Math.min(1, 300 / Math.max(iw, ih));
    const w = Math.max(16, Math.round(iw * k)), h = Math.max(16, Math.round(ih * k)), N = w * h;
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
    g.drawImage(img, ox, oy, iw, ih, 0, 0, w, h);
    const rgba = g.getImageData(0, 0, w, h).data;
    let Lc = new Float32Array(N), Ac = new Float32Array(N), Bc = new Float32Array(N);
    for (let i = 0, j = 0; i < N; i++, j += 4) {
      const lab = rgb2lab([rgba[j] / 255, rgba[j + 1] / 255, rgba[j + 2] / 255]);
      Lc[i] = lab[0]; Ac[i] = lab[1]; Bc[i] = lab[2];
    }
    Lc = boxBlur(Lc, w, h, 1); Ac = boxBlur(Ac, w, h, 1); Bc = boxBlur(Bc, w, h, 1);
    await frame();
    // color del fondo: el de las 4 esquinas, mezclado según la posición (aguanta una luz dispareja)
    const cw = Math.max(3, Math.round(w * 0.1)), ch = Math.max(3, Math.round(h * 0.1));
    const corner = (x0, y0) => {
      const vals = [[], [], []];
      for (let y = y0; y < y0 + ch; y++) for (let x = x0; x < x0 + cw; x++) { const i = y * w + x; vals[0].push(Lc[i]); vals[1].push(Ac[i]); vals[2].push(Bc[i]); }
      return vals.map(v => { v.sort((p, q) => p - q); return v[v.length >> 1]; });
    };
    const c00 = corner(0, 0), c10 = corner(w - cw, 0), c01 = corner(0, h - ch), c11 = corner(w - cw, h - ch);
    const D = new Float32Array(N);
    for (let y = 0; y < h; y++) {
      const fy = y / (h - 1);
      for (let x = 0; x < w; x++) {
        const fx = x / (w - 1), i = y * w + x;
        const bg = [0, 1, 2].map(c => (c00[c] * (1 - fx) + c10[c] * fx) * (1 - fy) + (c01[c] * (1 - fx) + c11[c] * fx) * fy);
        D[i] = Math.hypot((Lc[i] - bg[0]) * 0.75, Ac[i] - bg[1], Bc[i] - bg[2]);
      }
    }
    // tolerancia: según qué tan parejo es el borde de la foto
    const ring = [];
    for (let x = 0; x < w; x++) { ring.push(D[x], D[(h - 1) * w + x], D[w + x], D[(h - 2) * w + x]); }
    for (let y = 0; y < h; y++) { ring.push(D[y * w], D[y * w + w - 1], D[y * w + 1], D[y * w + w - 2]); }
    ring.sort((p, q) => p - q);
    const tol = clamp(ring[Math.floor(ring.length * 0.9)] * 1.7 + 0.022, 0.045, 0.15);
    // barrera: lo que no se parece al fondo, engordado un poco para cerrar huecos del contorno
    const solid = new Float32Array(N);
    for (let i = 0; i < N; i++) solid[i] = D[i] > tol ? 1 : 0;
    const gapR = Math.max(1, Math.round(Math.min(w, h) * 0.008));
    const wall = maxFilter(solid, w, h, gapR);
    // el fondo es todo lo que se alcanza desde el borde de la foto sin cruzar la barrera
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
    // se devuelve al fondo la franja que se engordó
    const bgF = new Float32Array(N);
    for (let i = 0; i < N; i++) bgF[i] = bg[i];
    const bgGrown = maxFilter(bgF, w, h, gapR);
    const fig = new Uint8Array(N);
    for (let i = 0; i < N; i++) fig[i] = bgGrown[i] > 0.5 && solid[i] < 0.5 ? 0 : (bg[i] ? 0 : 1);
    await frame();
    // quedarse con las piezas grandes
    const comp = label8(fig, w, h);
    const areas = new Float64Array(comp.count + 1);
    for (let i = 0; i < N; i++) if (comp.lab[i]) areas[comp.lab[i]]++;
    let big = 0;
    for (let c = 1; c <= comp.count; c++) if (areas[c] > big) big = areas[c];
    let area = 0, x0 = w, y0 = h, x1 = 0, y1 = 0, onEdge = 0;
    for (let i = 0; i < N; i++) {
      if (fig[i] && areas[comp.lab[i]] < big * 0.06) fig[i] = 0;
      if (!fig[i]) continue;
      area++;
      const x = i % w, y = (i - x) / w;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) onEdge++;
    }
    const frac = area / N;
    if (frac < 0.025 || frac > 0.9 || x1 - x0 < 8 || y1 - y0 < 8) {
      const err = new Error(frac > 0.9 ? 'fondo' : 'vacio');
      err.figure = true;
      throw err;
    }
    // volumen: una "almohadita" grande que sube desde el borde de la silueta
    const dist = chamfer(i => fig[i] === 0, w, h).d;
    const R = clamp(Math.min(x1 - x0, y1 - y0) * 0.3, 6, 70);
    const hf = new Float32Array(N);
    for (let i = 0; i < N; i++) { const t = Math.min(1, dist[i] / R); hf[i] = fig[i] ? R * (1 - (1 - t) * (1 - t)) : 0; }
    const hs = boxBlur(boxBlur(hf, w, h, 2), w, h, 2);
    const nx = new Float32Array(N), ny = new Float32Array(N), nz = new Float32Array(N);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const gx = (hs[y * w + Math.min(w - 1, x + 1)] - hs[y * w + Math.max(0, x - 1)]) / 2;
        const gy = (hs[Math.min(h - 1, y + 1) * w + x] - hs[Math.max(0, y - 1) * w + x]) / 2;
        const inv = 1 / Math.hypot(gx, gy, 1);
        nx[i] = -gx * inv; ny[i] = -gy * inv; nz[i] = inv;
      }
    }
    // silueta con el borde suavecito
    const figF = new Float32Array(N);
    for (let i = 0; i < N; i++) figF[i] = fig[i];
    const alpha = boxBlur(figF, w, h, 1);
    const mk = document.createElement('canvas');
    mk.width = w; mk.height = h;
    const mg = mk.getContext('2d'), mi = mg.createImageData(w, h);
    for (let i = 0; i < N; i++) mi.data[i * 4 + 3] = 255 * smooth(0.25, 0.75, alpha[i]);
    mg.putImageData(mi, 0, 0);
    return { custom: true, w, h, N, rgba, fig, alpha, nx, ny, nz, maskCv: mk, figBox: [x0, y0, x1 + 1 - x0, y1 + 1 - y0], edge: onEdge / (2 * (w + h)), shadeCache: new Map() };
  }
  function figureShade(f, ang, elev) {
    const key = Math.round(ang) + ':' + Math.round(elev);
    if (f.shadeCache.has(key)) return f.shadeCache.get(key);
    const t = ang * DEG, e = elev * DEG;
    const L = [Math.cos(t) * Math.cos(e), -Math.sin(t) * Math.cos(e), Math.sin(e)]; // en la imagen, y crece hacia abajo
    const Hv = [L[0], L[1], L[2] + 1], hn = Math.hypot(Hv[0], Hv[1], Hv[2]);
    Hv[0] /= hn; Hv[1] /= hn; Hv[2] /= hn;
    const s0 = L[2], form = new Float32Array(f.N), spec = new Float32Array(f.N);
    let best = -2, bi = 0;
    for (let i = 0; i < f.N; i++) {
      const s = f.nx[i] * L[0] + f.ny[i] * L[1] + f.nz[i] * L[2];
      form[i] = s < s0 ? Math.max(-1, (s - s0) / Math.max(0.15, s0)) : Math.min(1, (s - s0) / Math.max(0.15, 1 - s0));
      spec[i] = f.nx[i] * Hv[0] + f.ny[i] * Hv[1] + f.nz[i] * Hv[2];
      if (f.fig[i] && f.alpha[i] > 0.98 && spec[i] > best) { best = spec[i]; bi = i; }
    }
    const res = { form, spec, hx: bi % f.w, hy: (bi - bi % f.w) / f.w };
    if (f.shadeCache.size > 6) f.shadeCache.delete(f.shadeCache.keys().next().value);
    f.shadeCache.set(key, res);
    return res;
  }
  /* el color de cada punto de la figura cuando está en sombra: más oscuro y corrido hacia el lila (kawaii)
     o hacia el azul-violeta (realista), sin volverse gris. Se calcula una sola vez por estilo. */
  function figureShadowColors(f, kawaii) {
    const key = kawaii ? 'shK' : 'shR';
    if (f[key]) return f[key];
    const out = new Uint8ClampedArray(f.N * 3), src = f.rgba;
    const target = kawaii ? KAWAII_HUE : COOL, drop = kawaii ? 0.13 : 0.24, turn = kawaii ? 0.3 : 0.24;
    for (let i = 0, j = 0; i < f.N; i++, j += 4) {
      if (!f.fig[i]) continue;
      const lab = rgb2lab([src[j] / 255, src[j + 1] / 255, src[j + 2] / 255]);
      const C = Math.hypot(lab[1], lab[2]), H = Math.atan2(lab[2], lab[1]);
      const h = rotToward(C < 0.02 ? target : H, target, turn), c = C * 1.12 + 0.03;
      const rgb = lab2rgb([clamp(lab[0] - drop * (0.55 + 0.45 * lab[0]), 0.05, 1), c * Math.cos(h), c * Math.sin(h)]);
      out[i * 3] = rgb[0] * 255; out[i * 3 + 1] = rgb[1] * 255; out[i * 3 + 2] = rgb[2] * 255;
    }
    f[key] = out;
    return out;
  }
  /* pinta la sombra encima de la foto: una medialuna suave (kawaii) o gradual y más marcada (realista) */
  function paintFigure(f, sh, zones, kawaii, out) {
    const d = out.data, src = f.rgba, st = SCENE, w = f.w, dark = figureShadowColors(f, kawaii);
    const hr = Math.max(4, Math.min(f.figBox[2], f.figBox[3]) * 0.1);
    for (let i = 0, j = 0; i < f.N; i++, j += 4) {
      let r = src[j], g = src[j + 1], b = src[j + 2];
      if (f.fig[i]) {
        const s = kawaii ? smooth(st.celLo, st.celHi + 0.1, -sh.form[i]) : smooth(-0.35, 0.95, -sh.form[i]);
        const k = i * 3;
        r += (dark[k] - r) * s; g += (dark[k + 1] - g) * s; b += (dark[k + 2] - b) * s;
        const x = i % w, y = (i - x) / w;
        if (zones && s > 0.3 && ((x + y) % 6) < 2) { r *= 0.9; g *= 0.88; b *= 0.94; }
        const q = smooth(st.hlLo - 0.01, st.hlHi, sh.spec[i]) * (kawaii ? 0.8 : 0.5) * (1 - s) * (1 - smooth(0.6, 1.3, Math.hypot(x - sh.hx, y - sh.hy) / hr));
        if (q > 0) { r += (255 - r) * q; g += (255 - g) * q; b += (255 - b) * q; }
      }
      d[j] = r; d[j + 1] = g; d[j + 2] = b; d[j + 3] = 255 * smooth(0.25, 0.75, f.alpha[i]);
    }
  }
  function drawFigure(sc, f, ang, elev, zones, kawaii) {
    const { g } = sc;
    const L = vec(ang, elev);
    const [bx, by, bw, bh] = f.figBox;
    const P = placeFigure(sc, bw, bh, bh > bw * 1.15);
    const cast = castShape(sc, f.maskCv, f.figBox, P.x0, P.y0, P.wid, P.hgt, L, kawaii, elev);
    const sh = figureShade(f, ang, elev);
    const cv = document.createElement('canvas');
    cv.width = f.w; cv.height = f.h;
    const cg = cv.getContext('2d'), img = cg.createImageData(f.w, f.h);
    paintFigure(f, sh, zones, kawaii, img);
    cg.putImageData(img, 0, 0);
    g.save(); g.imageSmoothingEnabled = true;
    g.drawImage(cv, bx, by, bw, bh, P.x0, P.y0, P.wid, P.hgt);
    g.restore();
    if (zones) figureLabels(sc, P, L, cast, kawaii);
  }

  /* style: 'kawaii' | 'real'; fig: una figura propia ya preparada con figureFromImage (opcional) */
  async function scene(canvas, shape, ang, elev, zones, color, style, fig) {
    const kawaii = style !== 'real';
    const raster = !fig && kawaii && (SHAPE_SVG[shape] || shape === 'bunny' || shape === 'bear');
    // primero se prepara la figura (la primera vez tarda un poquito) y recién entonces se borra el dibujo anterior
    const an = raster ? await rasterAnalysis(shape) : null;
    const sc = sceneSetup(canvas, kawaii);
    const col = color || '#F49AC1';
    if (fig) drawFigure(sc, fig, ang, elev, zones, kawaii);
    else if (shape === 'empty') { /* escena vacía: solo el suelo y el sol */ }
    else if (!kawaii && shape === 'cube') drawCube(sc, col, ang, elev, zones);
    else if (!kawaii && shape === 'cylinder') drawCylinder(sc, col, ang, elev, zones);
    else if (!kawaii && shape === 'cone') drawCone(sc, col, ang, elev, zones);
    else if (!kawaii && shape === 'pyramid') drawPyramid(sc, col, ang, elev, zones);
    else if (!kawaii && shape === 'egg') drawEgg(sc, col, ang, elev, zones);
    else if (!kawaii && shape === 'torus') drawTorus(sc, col, ang, elev, zones);
    else if (!kawaii) drawSphere(sc, col, ang, elev, zones);
    else if (raster) drawRaster(sc, an, shape, ang, elev, zones);
    else drawSphereKawaii(sc, col, ang, elev, zones);
    drawSunScene(sc.g, sc.W, sc.H, ang);
  }
  function drawSunScene(g, W, Hh, ang) {
    const t = ang * DEG, cx = W / 2, cy = Hh * 0.46;
    const R = Math.min(W, Hh) * 0.43;
    const x = cx + Math.cos(t) * R, y = cy - Math.sin(t) * R * 0.95;
    g.save();
    g.translate(x, y);
    g.strokeStyle = '#f2a516'; g.lineWidth = 2.2; g.lineCap = 'round';
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      g.beginPath(); g.moveTo(Math.cos(a) * 15, Math.sin(a) * 15); g.lineTo(Math.cos(a) * 20, Math.sin(a) * 20); g.stroke();
    }
    g.fillStyle = '#ffd35a'; g.beginPath(); g.arc(0, 0, 11.5, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#e09a12'; g.lineWidth = 1.6; g.stroke();
    g.fillStyle = '#7a4b16';
    g.beginPath(); g.arc(-4, -1.2, 1.3, 0, Math.PI * 2); g.arc(4, -1.2, 1.3, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#7a4b16'; g.lineWidth = 1.2; g.beginPath(); g.arc(0, 1.2, 2.6, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
    g.restore();
  }

  window.Art = {
    VERSION: 2, // cambia cuando cambian las paletas o el reparto de colores (los retoques guardados dejan de calzar)
    loadImage, analyze, shading, ideas, guide, lightName, scene, regionAt, recolor, repaint, figureFromImage,
    shadeHex, STYLES, SCENE, PALETTES, rgb2lab, hex2rgb, mulberry32,
    util: { clamp, smooth, frame, boxBlur, maxFilter, dilate, label8, labelRegions, chamfer, rgb2lab, lab2rgb, toHex, convexHull },
  };
})();
