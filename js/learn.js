/* Colorín · Aprender: un camino de 3 niveles (básico, intermedio y avanzado) con técnicas de pintado y
   sombreado para ir mejorando paso a paso. Cada técnica trae un ejemplo dibujado, consejos, un ejercicio
   cortito para practicar en una hoja aparte y un botón para marcarla como practicada. */
(function () {
  'use strict';
  const A = window.App, Art = window.Art;
  const { Store, Act, Screens, esc, UI } = A;
  const $ = (s, r) => (r || document).querySelector(s);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const top = () => UI.layers[UI.layers.length - 1];

  /* ================================================================ herramientas para dibujar los ejemplos */
  let grainCv = null;
  function grain() {
    if (grainCv) return grainCv;
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d'), d = g.createImageData(256, 256);
    for (let i = 0; i < 256 * 256; i++) { const v = Math.random(); d.data[i * 4 + 3] = v > 0.6 ? (v - 0.6) * 520 : 0; }
    g.putImageData(d, 0, 0);
    grainCv = c;
    return c;
  }
  function setup(cv) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = cv.clientWidth || 320, H = cv.clientHeight || 190;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#fffdf8'; g.fillRect(0, 0, W, H);
    return { g, W, H, dpr };
  }
  /* trazos de lápiz de color dentro de una forma; alphaAt(x, y) = presión en cada punto */
  function pencil(sc, clip, color, alphaAt, o) {
    o = o || {};
    const off = document.createElement('canvas');
    off.width = Math.round(sc.W * sc.dpr); off.height = Math.round(sc.H * sc.dpr);
    const q = off.getContext('2d');
    q.scale(sc.dpr, sc.dpr);
    q.save();
    clip(q); q.clip(o.rule || 'nonzero');
    q.strokeStyle = color; q.lineCap = 'round'; q.lineWidth = o.width || 1.3;
    const ang = o.angle != null ? o.angle : -0.95, dx = Math.cos(ang), dy = Math.sin(ang);
    const bb = o.box || [0, 0, sc.W, sc.H];
    const cx = (bb[0] + bb[2]) / 2, cy = (bb[1] + bb[3]) / 2, R = Math.hypot(bb[2] - bb[0], bb[3] - bb[1]) / 2 + 6;
    const step = o.step || 1.6, seg = o.seg || 8;
    for (let s = -R; s <= R; s += step) {
      for (let t = -R; t <= R; t += seg) {
        const x = cx - dy * s + dx * t, y = cy + dx * s + dy * t;
        if (x < bb[0] - 6 || x > bb[2] + 6 || y < bb[1] - 6 || y > bb[3] + 6) continue;
        const a = alphaAt(x, y);
        if (a <= 0.01) continue;
        q.globalAlpha = Math.min(1, a * (0.6 + Math.random() * 0.4));
        const j = (Math.random() - 0.5) * 0.9;
        q.beginPath();
        q.moveTo(x - dx * seg * 0.65, y - dy * seg * 0.65 + j);
        q.lineTo(x + dx * seg * 0.65, y + dy * seg * 0.65 - j);
        q.stroke();
      }
    }
    q.restore();
    q.setTransform(1, 0, 0, 1, 0, 0);
    q.globalCompositeOperation = 'destination-out';
    q.globalAlpha = o.grain != null ? o.grain : 0.5;
    const gr = grain();
    for (let y = 0; y < off.height; y += 256) for (let x = 0; x < off.width; x += 256) q.drawImage(gr, x, y);
    sc.g.drawImage(off, 0, 0, sc.W, sc.H);
  }
  const rect = (x, y, w, h) => q => { q.beginPath(); if (q.roundRect) q.roundRect(x, y, w, h, 10); else q.rect(x, y, w, h); };
  const circle = (x, y, r) => q => { q.beginPath(); q.arc(x, y, r, 0, Math.PI * 2); };
  function text(sc, t, x, y, o) {
    o = o || {};
    const g = sc.g;
    g.font = `${o.weight || 800} ${o.size || 12}px Nunito, sans-serif`;
    g.fillStyle = o.color || '#7f6874'; g.textAlign = o.align || 'center'; g.textBaseline = 'middle';
    g.fillText(t, x, y);
  }
  function outline(sc, clip) { const g = sc.g; g.save(); clip(g); g.strokeStyle = 'rgba(74,54,64,.35)'; g.lineWidth = 1.2; g.stroke(); g.restore(); }

  /* esfera pintada "a lápiz" con su sombra (para comparar negro vs color) */
  function sphereGrad(sc, x, y, r, base, shadow) {
    const g = sc.g;
    const grd = g.createRadialGradient(x - r * 0.38, y - r * 0.42, r * 0.08, x + r * 0.15, y + r * 0.2, r * 1.15);
    grd.addColorStop(0, '#ffffff'); grd.addColorStop(0.18, base); grd.addColorStop(0.62, base); grd.addColorStop(1, shadow);
    g.save(); g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = grd; g.fill();
    g.strokeStyle = 'rgba(74,54,64,.4)'; g.lineWidth = 1.2; g.stroke(); g.restore();
    // grano encima
    g.save(); g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.clip();
    g.globalCompositeOperation = 'destination-out'; g.globalAlpha = 0.18;
    g.drawImage(grain(), x - r, y - r, r * 2, r * 2);
    g.restore();
  }

  const sm01 = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  function sparkle(g, x, y, r, color) {
    g.save(); g.fillStyle = color || '#ffd35a'; g.beginPath();
    g.moveTo(x, y - r); g.quadraticCurveTo(x, y, x + r, y); g.quadraticCurveTo(x, y, x, y + r);
    g.quadraticCurveTo(x, y, x - r, y); g.quadraticCurveTo(x, y, x, y - r); g.fill(); g.restore();
  }
  function miniSun(g, x, y) {
    g.save(); g.strokeStyle = '#f2a516'; g.lineWidth = 1.6; g.lineCap = 'round';
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; g.beginPath(); g.moveTo(x + Math.cos(a) * 9, y + Math.sin(a) * 9); g.lineTo(x + Math.cos(a) * 12, y + Math.sin(a) * 12); g.stroke(); }
    g.fillStyle = '#ffd35a'; g.beginPath(); g.arc(x, y, 6.5, 0, Math.PI * 2); g.fill(); g.restore();
  }
  /* carita redonda kawaii ("mochi") pintada a lápiz.
     o: { color, shade, light (grados), shine, blush, rings (ejemplo de lo que NO hay que hacer), face } */
  function mochi(sc, x, y, r, o) {
    o = o || {};
    const g = sc.g, box = [x - r - 2, y - r - 2, x + r + 2, y + r + 2];
    const la = (o.light != null ? o.light : 135) * Math.PI / 180, lx = Math.cos(la), ly = -Math.sin(la);
    pencil(sc, circle(x, y, r), o.color || '#ffe0ea', () => 0.8, { box, grain: 0.28 });
    if (o.shade) {
      const ox = x + lx * r * 0.34, oy = y + ly * r * 0.34, orr = r * 1.04;
      const cres = q => { q.beginPath(); q.arc(x, y, r, 0, Math.PI * 2); q.clip(); q.beginPath(); q.arc(x, y, r + 2, 0, Math.PI * 2); q.arc(ox, oy, orr, 0, Math.PI * 2); };
      pencil(sc, cres, o.shadeColor || '#d6a2d8', (px, py) => 0.85 * sm01((Math.hypot(px - ox, py - oy) - orr) / (r * 0.2)), { box, rule: 'evenodd', grain: 0.28 });
    }
    if (o.face !== false) {
      const ey = y - r * 0.02, ex = r * 0.36;
      if (o.blush) [-1, 1].forEach(sgn => pencil(sc, q => { q.beginPath(); q.ellipse(x + sgn * r * 0.56, y + r * 0.2, r * 0.17, r * 0.1, 0, 0, Math.PI * 2); }, '#ff7fa8', () => 0.55, { box, grain: 0.25 }));
      if (o.rings) {
        g.save(); if ('filter' in g) g.filter = 'blur(2.5px)';
        g.strokeStyle = 'rgba(80,66,78,.6)'; g.lineWidth = r * 0.12;
        [-1, 1].forEach(sgn => { g.beginPath(); g.ellipse(x + sgn * ex, ey, r * 0.2, r * 0.24, 0, 0, Math.PI * 2); g.stroke(); });
        g.beginPath(); g.ellipse(x, y + r * 0.3, r * 0.2, r * 0.13, 0, 0, Math.PI * 2); g.stroke();
        g.restore();
      }
      g.fillStyle = '#4a3640';
      [-1, 1].forEach(sgn => { g.beginPath(); g.ellipse(x + sgn * ex, ey, r * 0.075, r * 0.1, 0, 0, Math.PI * 2); g.fill(); });
      g.fillStyle = '#ffffff';
      [-1, 1].forEach(sgn => { g.beginPath(); g.arc(x + sgn * ex + r * 0.028, ey - r * 0.035, r * 0.028, 0, Math.PI * 2); g.fill(); });
      g.strokeStyle = '#4a3640'; g.lineWidth = Math.max(1.4, r * 0.04); g.lineCap = 'round';
      const my = y + r * 0.24, mw = r * 0.09;
      g.beginPath(); g.moveTo(x - mw * 2, my); g.quadraticCurveTo(x - mw, my + mw * 1.2, x, my); g.quadraticCurveTo(x + mw, my + mw * 1.2, x + mw * 2, my); g.stroke();
    }
    if (o.shine) {
      g.save(); g.fillStyle = 'rgba(255,255,255,.92)';
      g.beginPath(); g.ellipse(x + lx * r * 0.52, y + ly * r * 0.52, r * 0.17, r * 0.09, Math.atan2(ly, lx) + Math.PI / 2, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(x + lx * r * 0.3 + ly * r * 0.28, y + ly * r * 0.3 - lx * r * 0.28, r * 0.05, 0, Math.PI * 2); g.fill();
      g.restore();
    }
    g.save(); g.strokeStyle = '#4a3640'; g.lineWidth = Math.max(1.6, r * 0.045); g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke(); g.restore();
  }

  /* ================================================================ ejemplos que ya existían */
  const OLD = [
    {
      id: 'kawaii', emoji: '✨', title: 'Sombras kawaii', sub: 'Suaves, de color y con brillito',
      tips: ['En el estilo kawaii las sombras son suaves y de color (lila, rosado, durazno), nunca negras ni grises.', 'Primero pinta todo con el color base, parejito y suave.', 'Después agrega una medialuna de sombra en el lado contrario a la luz, y termina con un brillito blanco.'],
      draw(sc) {
        const r = Math.min(sc.H * 0.3, sc.W * 0.13), y = sc.H * 0.43;
        [[0.19, {}, '1. Color base'], [0.5, { shade: true }, '2. Medialuna'], [0.81, { shade: true, shine: true, blush: true }, '3. ¡Brillito!']].forEach(([fx, o, name], i) => {
          mochi(sc, sc.W * fx, y, r, o);
          text(sc, name, sc.W * fx, sc.H - 18, { color: i === 2 ? '#4a3640' : '#7f6874' });
        });
        miniSun(sc.g, 18, 18);
      },
    },
    {
      id: 'luna', emoji: '🌙', title: 'La medialuna de sombra', sub: 'Siempre al lado contrario de la luz',
      tips: ['Imagina de dónde viene la luz (por ejemplo, arriba a la izquierda).', 'La sombra es una medialuna pegada al borde del lado contrario.', 'Difumina el borde de adentro para que quede suavecito, sin una línea marcada.'],
      draw(sc) {
        const r = Math.min(sc.H * 0.27, sc.W * 0.12), y = sc.H * 0.48;
        [[0.18, 180, 'luz a la izquierda'], [0.5, 90, 'luz arriba'], [0.82, 0, 'luz a la derecha']].forEach(([fx, ang, name]) => {
          const x = sc.W * fx;
          mochi(sc, x, y, r, { shade: true, shine: true, light: ang, face: false, color: '#cfe8ff', shadeColor: '#a99be0' });
          const t = ang * Math.PI / 180;
          miniSun(sc.g, x + Math.cos(t) * r * 1.45, y - Math.sin(t) * r * 1.45);
          text(sc, name, x, sc.H - 16, { size: 11 });
        });
      },
    },
    {
      id: 'ojos', emoji: '👀', title: 'Ojitos y boca sin sombra', sub: 'El secreto para que se vea tierno',
      tips: ['No sombrees alrededor de los ojos ni de la boca: se ve cansado o de calavera.', 'Los ojitos van oscuros y parejos, con 1 o 2 puntitos blancos de brillo.', 'La sombra de la carita va solo en el borde, como una medialuna.'],
      draw(sc) {
        const r = Math.min(sc.H * 0.33, sc.W * 0.19), y = sc.H * 0.45;
        mochi(sc, sc.W * 0.27, y, r, { shade: true, shine: true, blush: true });
        mochi(sc, sc.W * 0.73, y, r, { shade: true, rings: true, color: '#efe6ea' });
        text(sc, 'Así sí ✓', sc.W * 0.27, sc.H - 16, { color: '#2f8f5f', size: 13 });
        text(sc, 'Así no ✗', sc.W * 0.73, sc.H - 16, { color: '#c43b5c', size: 13 });
      },
    },
    {
      id: 'cachetes', emoji: '🌸', title: 'Cachetes rosados', sub: 'El toque más tierno',
      tips: ['Con un rosado o durazno, haz un óvalo suave debajo de cada ojo.', 'Usa muy poca presión y circulitos: tiene que verse como un rubor, no como una mancha.', 'Un puntito blanco encima del cachete lo hace ver brillante.'],
      draw(sc) {
        const r = Math.min(sc.H * 0.33, sc.W * 0.19), y = sc.H * 0.45;
        mochi(sc, sc.W * 0.27, y, r, { shade: true, shine: true, color: '#fff1d6', shadeColor: '#f2b8a0' });
        mochi(sc, sc.W * 0.73, y, r, { shade: true, shine: true, blush: true, color: '#fff1d6', shadeColor: '#f2b8a0' });
        const g = sc.g; g.fillStyle = '#fff';
        [-1, 1].forEach(sgn => { g.beginPath(); g.arc(sc.W * 0.73 + sgn * r * 0.6, y + r * 0.15, r * 0.035, 0, Math.PI * 2); g.fill(); });
        text(sc, 'sin cachetes', sc.W * 0.27, sc.H - 16); text(sc, 'con cachetes 🌸', sc.W * 0.73, sc.H - 16, { color: '#4a3640' });
      },
    },
    {
      id: 'brillos', emoji: '💎', title: 'Brillos y destellos', sub: 'Dejar luz para que brille',
      tips: ['Decide de dónde viene la luz y deja ese pedacito de papel sin pintar.', 'Si se te olvidó, al final usa un lápiz blanco fuerte o un lápiz de gel blanco.', 'Agrega destellos ✦ alrededor de cosas que brillan: dulces, estrellas, gotitas.'],
      draw(sc) {
        const r = Math.min(sc.H * 0.3, sc.W * 0.18), y = sc.H * 0.45;
        [[sc.W * 0.28, 'sin brillo'], [sc.W * 0.72, 'con brillo y destellos']].forEach(([x, name], i) => {
          mochi(sc, x, y, r, { shade: true, shine: i === 1, face: false, color: '#ff9ec4', shadeColor: '#c76aa8' });
          if (i === 1) { sparkle(sc.g, x + r * 1.15, y - r * 0.75, 9); sparkle(sc.g, x - r * 1.2, y + r * 0.3, 6, '#ffb7d0'); sparkle(sc.g, x + r * 0.9, y + r * 0.95, 5, '#b8a2f5'); }
          text(sc, name, x, sc.H - 16, { color: i ? '#4a3640' : '#7f6874' });
        });
      },
    },
    {
      id: 'presion', emoji: '✏️', title: 'Degradado con presión', sub: 'De suave a fuerte con un solo lápiz',
      tips: ['Sostén el lápiz un poco más lejos de la punta para los trazos suaves.', 'Empieza siempre suave y ve apretando de a poco: oscurecer es fácil, aclarar es difícil.', 'Usa trazos cortos en la misma dirección, o circulitos pequeños, para que quede parejo.'],
      draw(sc) {
        const x0 = 18, x1 = sc.W - 18, y0 = 22, y1 = sc.H - 52;
        pencil(sc, rect(x0, y0, x1 - x0, y1 - y0), '#e0457f', (x) => 0.05 + 0.95 * Math.pow((x - x0) / (x1 - x0), 1.25), { box: [x0, y0, x1, y1] });
        outline(sc, rect(x0, y0, x1 - x0, y1 - y0));
        text(sc, 'muy suave', x0 + 34, y1 + 18); text(sc, 'media', (x0 + x1) / 2, y1 + 18); text(sc, 'fuerte', x1 - 26, y1 + 18);
        const g = sc.g; g.strokeStyle = '#b5a1ac'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x0 + 70, y1 + 36); g.lineTo(x1 - 60, y1 + 36); g.stroke();
        g.beginPath(); g.moveTo(x1 - 60, y1 + 36); g.lineTo(x1 - 68, y1 + 31); g.lineTo(x1 - 68, y1 + 41); g.closePath(); g.fillStyle = '#b5a1ac'; g.fill();
        text(sc, 'más presión', (x0 + x1) / 2, y1 + 36, { size: 10.5, weight: 700 });
      },
    },
    {
      id: 'capas', emoji: '🧅', title: 'Capas de color', sub: 'Varias capas suaves en vez de una fuerte',
      tips: ['Varias capas suaves cubren mejor y se ven más lindas que una sola apretada.', 'Empieza por el color más claro y termina con el más oscuro.', 'Mezcla en capas: amarillo + rosado da un durazno precioso.'],
      draw(sc) {
        const n = 4, gap = 10, w = (sc.W - 24 - gap * (n - 1)) / n, y = 22, h = sc.H - 66;
        const boxes = [[['#e0457f', -0.95]], [['#e0457f', -0.95], ['#e0457f', 0.6]], [['#e0457f', -0.95], ['#e0457f', 0.6], ['#e0457f', 0]], [['#f5c400', -0.95], ['#ef6aa0', 0.6]]];
        const names = ['1 capa', '2 capas', '3 capas', 'amarillo + rosa'];
        boxes.forEach((layers, i) => {
          const x = 12 + i * (w + gap);
          layers.forEach(([c, a]) => pencil(sc, rect(x, y, w, h), c, () => 0.42, { angle: a, box: [x, y, x + w, y + h] }));
          outline(sc, rect(x, y, w, h));
          text(sc, names[i], x + w / 2, y + h + 18, { size: i === 3 ? 10.5 : 12 });
        });
      },
    },
    {
      id: 'color', emoji: '🎨', title: 'Sombrea con color, no con negro', sub: 'Tonos de color en vez de gris',
      tips: ['Para sombrear usa un tono más oscuro del mismo color, o un color lila o rosado.', 'El negro y el gris "ensucian" los colores y quitan la ternura.', 'Pares kawaii: blanco → lila o rosado muy suave · rosado → fucsia o lila · amarillo → durazno o naranjo · celeste → lavanda · verde → turquesa · café claro → café rosado.'],
      draw(sc) {
        const r = Math.min(sc.H * 0.32, sc.W * 0.19), y = sc.H * 0.44;
        mochi(sc, sc.W * 0.27, y, r, { shade: true, shadeColor: '#5d5458', color: '#ffd6e4' });
        mochi(sc, sc.W * 0.73, y, r, { shade: true, shine: true, blush: true, color: '#ffd6e4', shadeColor: Art.shadeHex('#ffd6e4', Art.STYLES.media, 4) });
        text(sc, 'Con gris 😕', sc.W * 0.27, sc.H - 16);
        text(sc, 'Con color 😍', sc.W * 0.73, sc.H - 16, { color: '#4a3640' });
      },
    },
    {
      id: 'mezclar', emoji: '🌈', title: 'Difuminar y mezclar', sub: 'Unir dos colores sin cortes',
      tips: ['Colorea los dos colores con presión suave y superpónlos un poco donde se juntan.', 'Pasa un lápiz blanco o un difuminador (blender) encima para unirlos.', 'También sirve el color más claro haciendo circulitos sobre la unión.'],
      draw(sc) {
        const gap = 14, w = (sc.W - 24 - gap) / 2, y = 22, h = sc.H - 66;
        const x1 = 12, x2 = 12 + w + gap;
        pencil(sc, rect(x1, y, w / 2, h), '#f2b705', () => 0.6, { box: [x1, y, x1 + w / 2, y + h] });
        pencil(sc, rect(x1 + w / 2, y, w / 2, h), '#ec5f97', () => 0.6, { box: [x1 + w / 2, y, x1 + w, y + h] });
        pencil(sc, rect(x2, y, w, h), '#f2b705', x => 0.7 * clamp(1.25 - (x - x2) / w * 1.5, 0, 1), { box: [x2, y, x2 + w, y + h] });
        pencil(sc, rect(x2, y, w, h), '#ec5f97', x => 0.7 * clamp((x - x2) / w * 1.5 - 0.25, 0, 1), { angle: 0.6, box: [x2, y, x2 + w, y + h] });
        outline(sc, rect(x1, y, w, h)); outline(sc, rect(x2, y, w, h));
        text(sc, 'sin mezclar', x1 + w / 2, y + h + 18); text(sc, 'mezclado', x2 + w / 2, y + h + 18, { color: '#4a3640' });
      },
    },
    {
      id: 'suelo', emoji: '☁️', title: 'Sombra en el suelo', sub: 'Suave y lila, al lado contrario',
      tips: ['La sombra en el suelo cae hacia el lado contrario de la luz.', 'En kawaii se pinta suave y lila (o celeste), nunca negra.', 'Pegada al objeto es un poquito más oscura y se aclara al alejarse. Pruébalo en "Luz y sombras".'],
      async draw(sc, cv) { await Art.scene(cv, 'heart', 150, 34, false, null, 'kawaii'); },
    },
    {
      id: 'rayado', emoji: '〰️', title: 'Rayado y rayado cruzado', sub: 'Técnica extra: sombras con líneas',
      tips: ['Haz líneas paralelas: mientras más juntas, más oscuro.', 'Cruza otra capa de líneas para las sombras más fuertes.', 'Las líneas pueden seguir la forma (curvas en una pelota) para dar volumen.'],
      draw(sc) {
        const n = 3, gap = 12, w = (sc.W - 24 - gap * (n - 1)) / n, y = 22, h = sc.H - 66;
        const sets = [[[-0.95, 6]], [[-0.95, 3.2]], [[-0.95, 4], [0.95, 4]]];
        const names = ['rayado', 'rayado junto', 'cruzado'];
        sets.forEach((lines, i) => {
          const x = 12 + i * (w + gap);
          lines.forEach(([a, st]) => pencil(sc, rect(x, y, w, h), '#7a5bd0', () => 0.9, { angle: a, step: st, seg: 60, width: 1.2, box: [x, y, x + w, y + h], grain: 0.25 }));
          outline(sc, rect(x, y, w, h));
          text(sc, names[i], x + w / 2, y + h + 18);
        });
      },
    },
    {
      id: 'puntos', emoji: '🫧', title: 'Puntillismo', sub: 'Técnica extra: sombras de puntitos',
      tips: ['Muchos puntitos juntos oscurecen; pocos y separados aclaran.', 'Queda precioso con lápices de punta fina o plumones.', 'Ten paciencia: ¡es muy relajante!'],
      draw(sc) {
        const x0 = 18, x1 = sc.W - 18, y0 = 22, y1 = sc.H - 46, g = sc.g;
        const rnd = Art.mulberry32(7);
        g.fillStyle = '#2f8f86';
        for (let i = 0; i < 1500; i++) {
          const u = Math.pow(rnd(), 0.55);
          const x = x0 + u * (x1 - x0), y = y0 + rnd() * (y1 - y0);
          g.globalAlpha = 0.85; g.beginPath(); g.arc(x, y, 1.25 + rnd() * 0.5, 0, Math.PI * 2); g.fill();
        }
        g.globalAlpha = 1;
        outline(sc, rect(x0, y0, x1 - x0, y1 - y0));
        text(sc, 'pocos puntos = luz', x0 + 60, y1 + 18); text(sc, 'muchos = sombra', x1 - 56, y1 + 18);
      },
    },
  ];

  /* ================================================================ más dibujos de ejemplo */
  const heart = (cx, cy, s) => q => {
    q.beginPath(); q.moveTo(cx, cy + s * 0.9);
    q.bezierCurveTo(cx - s * 1.3, cy + s * 0.05, cx - s * 0.9, cy - s * 0.95, cx, cy - s * 0.35);
    q.bezierCurveTo(cx + s * 0.9, cy - s * 0.95, cx + s * 1.3, cy + s * 0.05, cx, cy + s * 0.9);
    q.closePath();
  };
  const leaf = (cx, cy, w, h) => q => {
    q.beginPath(); q.moveTo(cx, cy - h);
    q.bezierCurveTo(cx + w * 1.25, cy - h * 0.35, cx + w * 0.9, cy + h * 0.7, cx, cy + h);
    q.bezierCurveTo(cx - w * 0.9, cy + h * 0.7, cx - w * 1.25, cy - h * 0.35, cx, cy - h);
    q.closePath();
  };
  function ink(sc, clip, wd) { const g = sc.g; g.save(); clip(g); g.strokeStyle = '#4a3640'; g.lineWidth = wd || 2.4; g.lineJoin = 'round'; g.stroke(); g.restore(); }
  function pencilIcon(g, x, y, grip) { // lapicito con un puntito donde se toma
    g.save(); g.translate(x, y);
    g.fillStyle = '#ffd35a'; g.fillRect(-26, -4, 46, 8);
    g.fillStyle = '#f2b8a0'; g.beginPath(); g.moveTo(-26, -4); g.lineTo(-36, 0); g.lineTo(-26, 4); g.closePath(); g.fill();
    g.fillStyle = '#4a3640'; g.beginPath(); g.moveTo(-32, -1.6); g.lineTo(-36, 0); g.lineTo(-32, 1.6); g.closePath(); g.fill();
    g.fillStyle = '#ff8fb3'; g.fillRect(20, -4, 7, 8);
    g.fillStyle = '#e5508f'; g.beginPath(); g.arc(-22 + grip * 19, 0, 5.5, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#fff'; g.lineWidth = 1.6; g.stroke();
    g.restore();
  }
  const ok = '#2f8f5f', bad = '#c43b5c';

  const NEW = {
    agarre(sc) {
      const gap = 12, w = (sc.W - 24 - gap * 2) / 3, y = 18, h = sc.H - 86;
      [['cerca de la punta', 0.95, 2.7, 0.1, 1.9], ['al medio', 0.62, 1.9, 0.3, 1.4], ['lejos de la punta', 0.36, 1.5, 0.42, 1.3]].forEach(([name, a, step, gr, wd], i) => {
        const x = 12 + i * (w + gap);
        pencil(sc, rect(x, y, w, h), '#8a6ae6', () => a, { box: [x, y, x + w, y + h], step, grain: gr, width: wd });
        outline(sc, rect(x, y, w, h));
        pencilIcon(sc.g, x + w / 2 + 4, y + h + 22, i);
        text(sc, name, x + w / 2, sc.H - 14, { size: 11, color: i === 2 ? '#4a3640' : '#7f6874' });
      });
    },
    parejo(sc) {
      const gap = 16, w = (sc.W - 24 - gap) / 2, y = 18, h = sc.H - 62, x1 = 12, x2 = 12 + w + gap;
      pencil(sc, rect(x1, y, w, h), '#ef6aa0', (x, yy) => 0.3 + 0.65 * Math.abs(Math.sin(yy * 0.42 + x * 0.05)), { box: [x1, y, x1 + w, y + h], angle: 0.1, step: 3.8, seg: 46, width: 1.7, grain: 0.15 });
      [-0.95, 0.6, 0].forEach(a => pencil(sc, rect(x2, y, w, h), '#ef6aa0', () => 0.36, { box: [x2, y, x2 + w, y + h], angle: a }));
      outline(sc, rect(x1, y, w, h)); outline(sc, rect(x2, y, w, h));
      text(sc, 'Una pasada apurada ✗', x1 + w / 2, y + h + 20, { color: bad, size: 12.5 });
      text(sc, '3 capas suaves ✓', x2 + w / 2, y + h + 20, { color: ok, size: 12.5 });
    },
    bordes(sc) {
      const s = Math.min(sc.W * 0.13, sc.H * 0.3), y = sc.H * 0.42;
      [[0.18, 'Borde blanco ✗', bad], [0.5, 'Se salió ✗', bad], [0.82, 'Limpio ✓', ok]].forEach(([fx, name, col], i) => {
        const x = sc.W * fx, box = [x - s * 1.5, y - s * 1.3, x + s * 1.5, y + s * 1.3];
        if (i === 0) pencil(sc, heart(x, y + s * 0.02, s * 0.74), '#ff8fb3', () => 0.8, { box, grain: 0.25 });
        else if (i === 1) pencil(sc, heart(x + s * 0.12, y + s * 0.06, s * 1.12), '#ff8fb3', () => 0.8, { box, grain: 0.25 });
        else pencil(sc, heart(x, y, s), '#ff8fb3', () => 0.8, { box, grain: 0.25 });
        ink(sc, heart(x, y, s), 2.6);
        text(sc, name, x, sc.H - 16, { color: col, size: 12 });
      });
    },
    muestras(sc) {
      const cols = ['#ef6aa0', '#f5a623', '#4fb07a', '#4a9fe0', '#8a6ae6'], rows = [['suave', 0.22], ['media', 0.5], ['fuerte', 0.95]];
      const x0 = 58, gap = 8, w = (sc.W - x0 - 12 - gap * 4) / 5, y0 = 14, h = (sc.H - y0 - 16 - gap * 2) / 3;
      rows.forEach(([name, a], r) => {
        const y = y0 + r * (h + gap);
        text(sc, name, 30, y + h / 2, { size: 11.5 });
        cols.forEach((c, k) => {
          const x = x0 + k * (w + gap);
          pencil(sc, rect(x, y, w, h), c, () => a, { box: [x, y, x + w, y + h] });
          if (r === 2) pencil(sc, rect(x, y, w, h), c, () => 0.5, { box: [x, y, x + w, y + h], angle: 0.6 });
          outline(sc, rect(x, y, w, h));
        });
      });
    },
    tresvalores(sc) {
      const w = Math.min(sc.W * 0.13, 46), h = sc.H * 0.34, y = sc.H * 0.44;
      [[0.27, 'Un solo verde'], [0.73, 'Claro + medio + oscuro']].forEach(([fx, name], i) => {
        const x = sc.W * fx, box = [x - w * 1.4, y - h - 2, x + w * 1.4, y + h + 2], L = leaf(x, y, w, h);
        if (i === 0) pencil(sc, L, '#5cbf7d', () => 0.7, { box, grain: 0.28 });
        else {
          pencil(sc, L, '#d2f2b6', () => 0.85, { box, grain: 0.22 });
          pencil(sc, L, '#4fb07a', (px, py) => 0.9 * sm01(((px - x) / w + (py - y) / h) * 0.7 + 0.42), { box, angle: 0.6, grain: 0.22 });
          pencil(sc, L, '#1f6a4c', (px, py) => 0.95 * sm01(((px - x) / w + (py - y) / h) * 0.9 - 0.22), { box, angle: 0, grain: 0.2 });
        }
        ink(sc, L, 2.4);
        const g = sc.g; g.save(); g.strokeStyle = 'rgba(74,54,64,.55)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x, y - h * 0.8); g.lineTo(x, y + h * 0.9); g.stroke(); g.restore();
        text(sc, name, x, sc.H - 16, { color: i ? '#4a3640' : '#7f6874', size: 12 });
      });
      miniSun(sc.g, 20, 18);
    },
    luzfija(sc) {
      const r = Math.min(sc.H * 0.17, sc.W * 0.075), half = sc.W / 2;
      const cols = [['#ffd6e4', '#d6a2d8'], ['#cfe8ff', '#a99be0'], ['#fff1c9', '#f2b8a0']];
      [[0, [135, 135, 135], 'Una sola luz ✓', ok], [1, [135, 40, 250], 'Cada sombra por su lado ✗', bad]].forEach(([side, lights, name, col]) => {
        const x0 = side * half;
        lights.forEach((la, k) => {
          const x = x0 + half * (0.2 + k * 0.3), y = sc.H * (k === 1 ? 0.36 : 0.5);
          mochi(sc, x, y, r, { shade: true, shine: true, light: la, color: cols[k][0], shadeColor: cols[k][1] });
        });
        if (!side) miniSun(sc.g, x0 + 18, 18);
        text(sc, name, x0 + half / 2, sc.H - 16, { color: col, size: 12 });
      });
      const g = sc.g; g.save(); g.strokeStyle = '#f0dbe6'; g.lineWidth = 1.5; g.setLineDash([4, 5]); g.beginPath(); g.moveTo(half, 14); g.lineTo(half, sc.H - 34); g.stroke(); g.restore();
    },
    paleta(sc) {
      const x0 = 16, x1 = sc.W - 16, y = 20, h = 46, W = x1 - x0;
      const parts = [['#ffc2d6', 0.6, '60% · manda'], ['#b6e5cf', 0.3, '30% · acompaña'], ['#ffd35a', 0.1, '10%']];
      let x = x0;
      parts.forEach(([c, f, name], i) => {
        const w = W * f;
        pencil(sc, rect(x, y, w - 4, h), c, () => 0.85, { box: [x, y, x + w, y + h], grain: 0.22 });
        outline(sc, rect(x, y, w - 4, h));
        text(sc, name, x + (w - 4) / 2, y + h + 14, { size: 11 });
        x += w;
      });
      const n = 10, r = Math.min(13, (W - 9 * 7) / 20), yy = sc.H - 44, seq = [0, 0, 1, 0, 0, 1, 0, 2, 0, 1];
      for (let i = 0; i < n; i++) {
        const cx = x0 + r + i * ((W - 2 * r) / (n - 1));
        pencil(sc, circle(cx, yy, r), parts[seq[i]][0], () => 0.85, { box: [cx - r, yy - r, cx + r, yy + r], grain: 0.22 });
        ink(sc, circle(cx, yy, r), 1.8);
      }
      text(sc, 'un dibujo de 10 partes: 6 · 3 · 1 (el acento)', sc.W / 2, sc.H - 14, { size: 11 });
    },
    rueda(sc) {
      const g = sc.g, cx = sc.W * 0.3, cy = sc.H * 0.5, R = Math.min(sc.H * 0.42, sc.W * 0.24), r0 = R * 0.42;
      for (let i = 0; i < 12; i++) {
        const a0 = (i * 30 - 105) * Math.PI / 180, a1 = a0 + Math.PI / 6;
        g.beginPath(); g.arc(cx, cy, R, a0, a1); g.arc(cx, cy, r0, a1, a0, true); g.closePath();
        g.fillStyle = `hsl(${i * 30}, 82%, 78%)`; g.fill();
        g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke();
      }
      const mark = (i, col) => {
        const a0 = (i * 30 - 105) * Math.PI / 180, a1 = a0 + Math.PI / 6;
        g.beginPath(); g.arc(cx, cy, R + 3, a0, a1); g.arc(cx, cy, r0 - 3, a1, a0, true); g.closePath(); g.strokeStyle = col; g.lineWidth = 3; g.stroke();
      };
      [10, 11, 0].forEach(i => mark(i, '#4a3640'));
      mark(2, bad); mark(8, bad);
      const tx = sc.W * 0.62;
      const row = (y, hs, title, sub, col) => {
        hs.forEach((hh, k) => { g.fillStyle = `hsl(${hh}, 82%, 78%)`; g.beginPath(); g.arc(tx + k * 22, y, 9, 0, Math.PI * 2); g.fill(); g.strokeStyle = col; g.lineWidth = 2; g.stroke(); });
        text(sc, title, tx - 10, y + 24, { align: 'left', size: 12.5, color: '#4a3640' });
        text(sc, sub, tx - 10, y + 39, { align: 'left', size: 10.5, weight: 700 });
      };
      row(sc.H * 0.2, [300, 330, 0], 'Vecinos', 'calma y armonía', '#4a3640');
      row(sc.H * 0.58, [60, 240], 'Opuestos', 'contraste: úsalos poquito', bad);
    },
    async zonas(sc, cv) { await Art.scene(cv, 'egg', 135, 38, true, '#F49AC1', 'real'); },
    valores(sc) {
      const n = 9, x0 = 12, gap = 4, w = (sc.W - 24 - gap * (n - 1)) / n, y = 18, h = 50;
      for (let i = 0; i < n; i++) {
        const x = x0 + i * (w + gap), a = 0.03 + 0.97 * Math.pow(i / (n - 1), 1.35);
        pencil(sc, rect(x, y, w, h), '#6a4fc4', () => a, { box: [x, y, x + w, y + h], grain: 0.3 - i * 0.02 });
        if (i > 4) pencil(sc, rect(x, y, w, h), '#3d2a8a', () => (i - 4) / 4 * 0.75, { box: [x, y, x + w, y + h], angle: 0.6, grain: 0.2 });
        outline(sc, rect(x, y, w, h));
        text(sc, String(i + 1), x + w / 2, y + h + 12, { size: 10.5 });
      }
      text(sc, 'casi blanco', x0 + 32, y + h + 28, { size: 11 }); text(sc, 'lo más oscuro', sc.W - 46, y + h + 28, { size: 11 });
      const r = Math.min(26, sc.H * 0.13), yy = sc.H - r - 26;
      mochi(sc, sc.W * 0.3, yy, r, { color: '#d9ccf7', face: false });
      text(sc, 'todo igual: plano', sc.W * 0.3, sc.H - 12, { size: 11 });
      mochi(sc, sc.W * 0.7, yy, r, { color: '#d9ccf7', shade: true, shadeColor: '#5b41b8', shine: true, face: false });
      text(sc, 'claros y oscuros: volumen', sc.W * 0.7, sc.H - 12, { size: 11, color: '#4a3640' });
    },
    calidofrio(sc) {
      const r = Math.min(sc.H * 0.31, sc.W * 0.18), y = sc.H * 0.44;
      mochi(sc, sc.W * 0.27, y, r, { shade: true, shine: true, blush: true, color: '#fff0b8', shadeColor: '#b9a2ea' });
      mochi(sc, sc.W * 0.73, y, r, { shade: true, color: '#fff0b8', shadeColor: '#8d8378' });
      miniSun(sc.g, 18, 18);
      text(sc, 'Sombra lila: luminosa ✓', sc.W * 0.27, sc.H - 16, { color: ok, size: 12 });
      text(sc, 'Sombra gris: apagada ✗', sc.W * 0.73, sc.H - 16, { color: bad, size: 12 });
    },
    brunido(sc) {
      const gap = 16, w = (sc.W - 24 - gap) / 2, y = 20, h = sc.H - 66, x1 = 12, x2 = 12 + w + gap;
      const two = (x, gr, k) => {
        pencil(sc, rect(x, y, w, h), '#ef6aa0', px => k * clamp(1.2 - (px - x) / w * 1.4, 0, 1), { box: [x, y, x + w, y + h], grain: gr });
        pencil(sc, rect(x, y, w, h), '#8a6ae6', px => k * clamp((px - x) / w * 1.4 - 0.2, 0, 1), { box: [x, y, x + w, y + h], angle: 0.6, grain: gr });
      };
      two(x1, 0.62, 0.62);
      two(x2, 0.04, 0.8); two(x2, 0.04, 0.6);
      const g = sc.g; g.save(); rect(x2, y, w, h)(g); g.clip();
      const sh = g.createLinearGradient(x2, y, x2 + w, y + h); sh.addColorStop(0.3, 'rgba(255,255,255,0)'); sh.addColorStop(0.42, 'rgba(255,255,255,.38)'); sh.addColorStop(0.5, 'rgba(255,255,255,0)');
      g.fillStyle = sh; g.fillRect(x2, y, w, h); g.restore();
      outline(sc, rect(x1, y, w, h)); outline(sc, rect(x2, y, w, h));
      text(sc, 'capas (se ve el grano)', x1 + w / 2, y + h + 18); text(sc, 'bruñido: liso y brillante', x2 + w / 2, y + h + 18, { color: '#4a3640' });
    },
    texturas(sc) {
      const g = sc.g, r = Math.min(sc.H * 0.27, sc.W * 0.13), y = sc.H * 0.44;
      // peludo
      let x = sc.W * 0.18;
      pencil(sc, circle(x, y, r), '#f2c08a', () => 0.7, { box: [x - r, y - r, x + r, y + r], grain: 0.3 });
      const rnd = Art.mulberry32(11);
      g.save(); g.lineCap = 'round';
      for (let i = 0; i < 260; i++) {
        const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * r * 1.02, px = x + Math.cos(a) * d, py = y + Math.sin(a) * d, len = 5 + rnd() * 5;
        const sd = (Math.cos(a) + Math.sin(a)) * d / r; // abajo a la derecha = sombra
        g.strokeStyle = sd > 0.45 ? 'rgba(160,96,58,.75)' : sd < -0.6 ? 'rgba(255,255,255,.8)' : 'rgba(214,150,96,.7)';
        g.lineWidth = 1.3; g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(a) * len * 0.55 + 1.5, py + Math.sin(a) * len * 0.55 + len * 0.5); g.stroke();
      }
      g.restore();
      text(sc, 'peludo', x, sc.H - 16, { size: 12 });
      // brillante
      x = sc.W * 0.5;
      let grd = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.05, x + r * 0.1, y + r * 0.15, r * 1.1);
      grd.addColorStop(0, '#bfe9ff'); grd.addColorStop(0.35, '#4a9fe0'); grd.addColorStop(0.8, '#1f4fa0'); grd.addColorStop(1, '#3a6fc0');
      g.fillStyle = grd; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.ellipse(x - r * 0.38, y - r * 0.42, r * 0.2, r * 0.11, -0.7, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(x - r * 0.08, y - r * 0.62, r * 0.055, 0, Math.PI * 2); g.fill();
      ink(sc, circle(x, y, r), 1.6);
      sparkle(g, x + r * 0.95, y - r * 0.85, 7, '#ffd35a');
      text(sc, 'brillante', x, sc.H - 16, { size: 12 });
      // mate
      x = sc.W * 0.82;
      pencil(sc, circle(x, y, r), '#c9a6ee', () => 0.75, { box: [x - r, y - r, x + r, y + r], grain: 0.34 });
      pencil(sc, circle(x, y, r), '#8a6ae6', (px, py) => 0.55 * sm01(((px - x) + (py - y)) / r * 0.55 + 0.1), { box: [x - r, y - r, x + r, y + r], angle: 0.6, grain: 0.34 });
      outline(sc, circle(x, y, r));
      text(sc, 'mate', x, sc.H - 16, { size: 12 });
    },
    profundidad(sc) {
      const g = sc.g, W = sc.W, H = sc.H, base = H - 30;
      const sky = g.createLinearGradient(0, 0, 0, base); sky.addColorStop(0, '#dff1ff'); sky.addColorStop(1, '#fff7ec'); g.fillStyle = sky; g.fillRect(0, 0, W, base);
      const hill = (cx, top, w) => q => { q.beginPath(); q.moveTo(cx - w, base); q.quadraticCurveTo(cx, top - (base - top), cx + w, base); q.closePath(); };
      [[W * 0.72, base - 86, W * 0.42, '#bcdfe6', 0.5, 0.42, 'lejos: claro y azulado'], [W * 0.36, base - 70, W * 0.4, '#8fd0a8', 0.72, 0.3, ''], [W * 0.62, base - 44, W * 0.46, '#4fae6e', 0.95, 0.2, 'cerca: fuerte y cálido']].forEach(([cx, top, w, c, a, gr, name], i) => {
        pencil(sc, hill(cx, top, w), c, () => a, { box: [cx - w, top - 30, cx + w, base], grain: gr, angle: i ? -0.95 : 0.3 });
        if (i === 2) pencil(sc, hill(cx, top, w), '#e9d24a', (px, py) => 0.3 * sm01((base - py) / 40), { box: [cx - w, top - 30, cx + w, base], angle: 0.6 });
        outline(sc, hill(cx, top, w));
      });
      miniSun(g, 24, 22);
      g.fillStyle = '#fffdf8'; g.fillRect(0, base, W, H - base);
      text(sc, 'lejos: claro, suave y azulado', W * 0.74, 20, { size: 11 });
      text(sc, 'cerca: fuerte, cálido y con detalle', W / 2, H - 14, { size: 11.5, color: '#4a3640' });
    },
    fondo(sc) {
      const g = sc.g, r = Math.min(sc.H * 0.2, sc.W * 0.11), y = sc.H * 0.42, half = sc.W / 2;
      // fondo que acompaña: halo suave, puntitos y sombra en el suelo
      let x = half * 0.5;
      pencil(sc, rect(8, 10, half - 16, sc.H - 48), '#a9d6f2', (px, py) => 0.55 * (1 - sm01((Math.hypot(px - x, py - y) - r) / (r * 1.7))), { box: [8, 10, half - 8, sc.H - 38], grain: 0.4 });
      [[-1.9, -0.9], [1.8, -1.1], [-1.6, 1.0], [2.0, 0.6]].forEach(([dx, dy], k) => sparkle(g, x + dx * r, y + dy * r, k % 2 ? 4 : 6, k % 2 ? '#ffc2d6' : '#ffe07a'));
      g.fillStyle = 'rgba(150,120,205,.32)'; g.beginPath(); g.ellipse(x + r * 0.35, y + r * 1.02, r * 0.9, r * 0.16, 0, 0, Math.PI * 2); g.fill();
      mochi(sc, x, y, r, { shade: true, shine: true, blush: true, color: '#ffd6e4' });
      text(sc, 'Acompaña ✓', x, sc.H - 16, { color: ok, size: 12.5 });
      // fondo que compite: tan fuerte y recargado como el personaje
      x = half * 1.5;
      const box = [half + 8, 10, sc.W - 8, sc.H - 38];
      pencil(sc, rect(half + 8, 10, half - 16, sc.H - 48), '#e0457f', px => (Math.floor((px - half) / 14) % 2 ? 0.95 : 0), { box, grain: 0.12 });
      pencil(sc, rect(half + 8, 10, half - 16, sc.H - 48), '#3d6bd6', px => (Math.floor((px - half) / 14) % 2 ? 0 : 0.95), { box, grain: 0.12, angle: 0.6 });
      mochi(sc, x, y, r, { shade: true, color: '#ffd6e4' });
      text(sc, 'Compite ✗', x, sc.H - 16, { color: bad, size: 12.5 });
    },
    efectos(sc) {
      const g = sc.g, x0 = 12, y0 = 12, w = sc.W - 24, h = sc.H - 24, cx = sc.W * 0.36, cy = sc.H * 0.5;
      pencil(sc, rect(x0, y0, w, h), '#27306e', () => 0.97, { box: [x0, y0, x0 + w, y0 + h], grain: 0.14 });
      pencil(sc, rect(x0, y0, w, h), '#151b47', () => 0.6, { box: [x0, y0, x0 + w, y0 + h], grain: 0.14, angle: 0.6 });
      g.save(); rect(x0, y0, w, h)(g); g.clip();
      const glow = g.createRadialGradient(cx, cy, 4, cx, cy, sc.H * 0.5);
      glow.addColorStop(0, 'rgba(255,253,226,.98)'); glow.addColorStop(0.22, 'rgba(255,224,122,.85)'); glow.addColorStop(0.5, 'rgba(255,150,80,.4)'); glow.addColorStop(1, 'rgba(255,120,90,0)');
      g.fillStyle = glow; g.fillRect(x0, y0, w, h);
      g.restore();
      const star = q => { q.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? 11 : 25; q[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); } q.closePath(); };
      g.save(); star(g); g.fillStyle = '#fffbe0'; g.fill(); g.strokeStyle = '#f2a516'; g.lineWidth = 2; g.lineJoin = 'round'; g.stroke(); g.restore();
      [[0.62, 0.26, 8], [0.78, 0.5, 6], [0.66, 0.76, 5], [0.88, 0.22, 4], [0.9, 0.78, 7]].forEach(([fx, fy, rr]) => sparkle(g, sc.W * fx, sc.H * fy, rr, '#ffffff'));
      const rnd = Art.mulberry32(5);
      g.fillStyle = 'rgba(255,255,255,.9)';
      for (let i = 0; i < 26; i++) { const a = rnd() * Math.PI * 2, d = 30 + rnd() * rnd() * sc.H * 0.6; g.beginPath(); g.arc(cx + Math.cos(a) * d * 1.5, cy + Math.sin(a) * d * 0.8, 0.8 + rnd() * 1.1, 0, Math.PI * 2); g.fill(); }
      g.font = '800 11.5px Nunito, sans-serif'; g.fillStyle = '#fff'; g.textAlign = 'left'; g.textBaseline = 'middle';
      g.fillText('resplandor: centro claro', sc.W * 0.5, sc.H - 44); g.fillText('y destellos de gel blanco', sc.W * 0.5, sc.H - 28);
    },
  };

  /* ================================================================ el camino: 3 niveles */
  const LEVELS = [
    { id: 'basico', emoji: '🌱', name: 'Básico', title: 'Primeros trazos', color: '#bdebd8', ink: '#2f7a5c',
      desc: 'Lo esencial: tomar bien el lápiz, pintar parejo, llegar a la línea sin pasarse y hacer tu primera sombra.',
      reto: 'Pinta una página completa con relleno parejo, bordes limpios y una medialuna de sombra en cada forma. Después súbele la foto y pide una review amistosa ⭐' },
    { id: 'medio', emoji: '🌸', name: 'Intermedio', title: 'Dale vida', color: '#ffc2d6', ink: '#a8325f',
      desc: 'Colores con intención: paletas, mezclas limpias, una sola luz para toda la página, brillos y sombras en el suelo.',
      reto: 'Elige una paleta de 3 colores y 1 acento (puedes usar "Ideas de color"), dibuja un solcito en una esquina y pinta toda la página con esa luz. Luego pide una review objetiva y fíjate en "Una sola luz" ☀️' },
    { id: 'avanzado', emoji: '🌟', name: 'Avanzado', title: 'Toques de artista', color: '#d6c8ff', ink: '#5b41b8',
      desc: 'Lo que hace que una página se vea profesional: toda la escala de claros y oscuros, texturas, profundidad, fondos y efectos.',
      reto: 'Pinta una página con fondo, dos texturas distintas (algo peludo y algo brillante) y luz cálida con sombras lilas. Compárala con una de tus primeras páginas: ¡mira cuánto avanzaste! 🏆' },
  ];
  const old = id => OLD.find(l => l.id === id);
  const fromOld = (id, level, extra) => Object.assign({}, old(id), { level }, extra || {});
  const LESSONS = [
    // ---------- básico
    { id: 'agarre', level: 'basico', emoji: '✏️', title: 'Cómo tomar el lápiz', sub: 'Lejos de la punta, trazo suave', draw: NEW.agarre,
      tips: ['Toma el lápiz más atrás que para escribir: así la mano no aprieta de más y el color queda suave.', 'Acércate a la punta solo para los bordes y los detalles chiquitos.', 'Mantén la punta afilada y gira el lápiz cada tanto: una punta afilada llega a los huequitos del papel.', 'Gira la hoja para que tu mano siempre trabaje cómoda.'],
      practice: 'Pinta 3 cuadraditos con el mismo lápiz: tomándolo cerca de la punta, al medio y casi al final. ¿Cuál quedó más suave y parejo?' },
    fromOld('presion', 'basico', { sub: 'De suave a fuerte con un solo lápiz',
      tips: ['Empieza siempre suave y ve apretando de a poco: oscurecer es fácil, aclarar es difícil.', 'Deja la presión fuerte para el final: si aprietas al principio, el papel se "sella" y ya no recibe más color.', 'Usa trazos cortos en la misma dirección, o circulitos pequeños, para que quede parejo.'],
      practice: 'Haz 5 cuadraditos con un solo lápiz, del más suavecito (apenas rozando el papel) al más fuerte, sin llegar a marcar la hoja.' }),
    { id: 'parejo', level: 'basico', emoji: '🧈', title: 'Relleno parejo', sub: 'Sin rayas ni puntitos blancos', draw: NEW.parejo,
      tips: ['Pinta con circulitos pequeños o trazos cortos que se montan unos sobre otros, con poca presión.', 'Tres o cuatro capas suaves quedan mucho mejor que una sola apretada.', 'En cada capa cambia la dirección del trazo: así tapas lo que la capa anterior dejó sin cubrir.'],
      practice: 'Dos cuadrados: (a) una sola pasada de rayas de lado a lado; (b) tres capas suaves de circulitos, cada una en otra dirección. Compáralos bajo una lámpara.' },
    { id: 'bordes', level: 'basico', emoji: '✂️', title: 'Bordes limpios', sub: 'Llegar a la línea sin pasarse', draw: NEW.bordes,
      tips: ['Con la punta afilada, pinta primero una franjita pegada a la línea por dentro y después rellena hacia el centro.', 'Usa en el borde la misma presión que en el relleno: si aprietas más, queda un marco oscuro.', 'Gira la hoja para que el trazo vaya a lo largo de la línea, no contra ella.', '¿Te saliste? Se disimula con una sombra, con lápiz de gel blanco o repasando la línea con un lápiz negro fino.'],
      practice: 'Dibuja 6 formas chiquitas (círculo, corazón, estrella, hoja, gota y nube). Hazles borde y relleno, y míralas desde lejos: ¿hay huecos blancos, marcos oscuros o salidas?' },
    fromOld('capas', 'basico', { tips: ['Varias capas suaves cubren mejor y se ven más lindas que una sola apretada.', 'Empieza por el color más claro y termina con el más oscuro: agregar color es fácil, quitarlo no.', 'El color de arriba manda: amarillo sobre azul no da el mismo verde que azul sobre amarillo.'],
      practice: 'Con amarillo y azul: un cuadrado amarillo y encima azul; otro azul y encima amarillo (3 capas suaves cada uno). ¿Dan el mismo verde?' }),
    { id: 'muestras', level: 'basico', emoji: '🎴', title: 'Tu carta de colores', sub: 'Conoce tus lápices antes de usarlos', draw: NEW.muestras,
      tips: ['El color del lápiz por fuera engaña: pruébalo siempre en el mismo papel en que vas a pintar.', 'Haz cada muestra con 3 presiones (suave, media y fuerte) y anótale el nombre o el número.', 'Antes de combinar dos colores en tu página, pruébalos juntos en un papelito.'],
      practice: 'Haz una tabla con 10 de tus colores y 3 presiones cada uno. Guárdala dentro del libro: te va a servir siempre.' },
    fromOld('kawaii', 'basico', { practice: 'Tres círculos del mismo color: uno solo con color base, otro con base y medialuna, y otro con base, medialuna y brillito.' }),
    fromOld('luna', 'basico', { try: ['sphere', 'kawaii'], practice: 'Dibuja un solcito arriba a la izquierda y 3 círculos: la medialuna va abajo a la derecha. Repite con el sol a la derecha.' }),
    fromOld('ojos', 'basico', { try: ['bunny', 'kawaii'], practice: 'Dibuja una carita simple. Ponle la sombra solo en el borde y deja los ojos parejos, con un puntito blanco en la misma esquina de los dos.' }),
    fromOld('cachetes', 'basico', { tips: ['Con un rosado o durazno, haz un óvalo suave debajo de cada ojo, un poquito hacia afuera.', 'Usa muy poca presión y circulitos: tiene que verse como un rubor, no como una mancha.', 'Los cachetes van más chicos que los ojos, y un puntito blanco encima los hace brillar.'],
      practice: 'En un papelito, practica el rubor: circulitos muy suaves hasta que casi no se note dónde termina.' }),
    // ---------- intermedio
    fromOld('color', 'medio', { tips: ['Para sombrear usa un tono más oscuro del mismo color, o un lila o rosado suave.', 'El negro y el gris "ensucian" los colores: déjalos solo para detalles muy chiquitos.', 'También sirve una capa suave del color opuesto: verde en la sombra del rojo, violeta en la del amarillo.', 'Pares kawaii: blanco → lila o rosado muy suave · rosado → fucsia o lila · amarillo → durazno o naranjo · celeste → lavanda · verde → turquesa.'],
      practice: 'Tres manchas amarillas: sombrea una con negro, otra con violeta suave y otra con naranjo. ¿Cuál se ve más viva?' }),
    { id: 'tresvalores', level: 'medio', emoji: '🍃', title: 'Tres tonos de un color', sub: 'Claro, medio y oscuro', draw: NEW.tresvalores,
      tips: ['Pon el tono claro en toda la forma, el medio en casi toda y el oscuro solo donde va la sombra.', 'Vuelve a pasar el lápiz claro por las uniones para que se fundan.', 'Con 2 o 3 lápices por mezcla basta. Quédate en la misma familia: todos cálidos o todos fríos.'],
      practice: 'Una hoja con 3 verdes y otra con un solo verde a 3 presiones. ¿Cuál se ve con más profundidad?' },
    fromOld('mezclar', 'medio', { title: 'Degradado de dos colores', sub: 'Unir dos colores sin cortes',
      tips: ['Pinta el primer color fuerte en un extremo y cada vez más suave hacia el otro; haz lo mismo con el segundo desde el otro lado.', 'Donde se juntan, pasa varias veces con poca presión. Un lápiz blanco o un difuminador (blender) ayuda a unirlos.', 'Los colores vecinos (amarillo y naranjo) se mezclan limpio; los opuestos se ponen grisáceos donde se cruzan.'],
      practice: 'Dos barras: una de amarillo a naranjo a rojo, y otra de rosado a celeste. ¿En cuál se nota menos la unión?' }),
    { id: 'luzfija', level: 'medio', emoji: '☀️', title: 'Una sola luz', sub: 'Todas las sombras hacia el mismo lado', draw: NEW.luzfija, try: ['mushroom', 'kawaii'],
      tips: ['Antes de empezar, dibuja suavecito un sol en una esquina de la hoja (arriba a la izquierda es lo más común).', 'Todas las sombras van al lado contrario de ese sol; todos los brillos, del lado del sol.', 'Donde una forma tapa a otra (el gorro sobre la cabeza, el pelo sobre la frente), oscurece un poquito la de abajo.'],
      practice: 'Tres formas distintas con el mismo sol. Revisa que las 3 medialunas miren hacia el mismo lado.' },
    fromOld('suelo', 'medio', { try: ['heart', 'kawaii'],
      tips: ['La sombra en el suelo cae hacia el lado contrario de la luz y tiene la forma de lo que la produce.', 'Pegada al objeto es más oscura y marcada; al alejarse se aclara y se difumina.', 'En kawaii se pinta suave y lila (o del color del suelo, más oscuro), nunca negra. Sin ella, el dibujo parece flotar.'],
      practice: 'Una pelota, una caja y un vasito con la misma luz: las 3 sombras del suelo deben apuntar hacia el mismo lado.' }),
    fromOld('brillos', 'medio', { tips: ['Hay tres formas de lograr un brillo: dejar el papel sin pintar (planéalo antes), sacar color con una goma o agregar blanco encima al final.', 'Lápiz blanco para brillos suaves en cosas mates o peluditas; lápiz de gel para brillos marcados en ojos, vidrio, agua o metal.', 'Van del lado de la luz y son pocos: un óvalo y, si quieres, un puntito más chico al lado.', 'Agrega destellos ✦ alrededor de lo que brilla: dulces, estrellas, gotitas.'],
      practice: 'Tres pelotas rojas: una con el brillo reservado, otra con el brillo sacado con goma y otra con lápiz de gel. ¿Cuál te gusta más?' }),
    { id: 'paleta', level: 'medio', emoji: '🎨', title: 'Elige tu paleta', sub: '3 colores y 1 acento', draw: NEW.paleta,
      tips: ['Antes de empezar, elige de 3 a 5 colores principales y 1 neutro (blanco, crema o café clarito).', 'Regla 60-30-10: un color manda (60%), otro acompaña (30%) y un acento aparece poquito (10%).', 'Repite los mismos colores por toda la página y evita que dos zonas que se tocan tengan el mismo.', 'Para variar, usa versiones más claras y más oscuras de tus colores en vez de sumar colores nuevos.'],
      practice: 'Elige 2 colores vecinos y 1 opuesto. Pinta un dibujito de 10 partes usándolos en 6, 3 y 1 partes.' },
    { id: 'rueda', level: 'medio', emoji: '🎡', title: 'El círculo de colores', sub: 'Vecinos calman, opuestos resaltan', draw: NEW.rueda,
      tips: ['Los colores vecinos en el círculo (rosado, lila, celeste) se ven tranquilos y se mezclan limpio.', 'Los opuestos (amarillo y violeta, rosado y verde) contrastan fuerte: úsalos de a poquito, como acento.', 'Los cálidos (rojo, naranjo, amarillo) se sienten cercanos y alegres; los fríos (azul, verde, violeta), calmados y lejanos.'],
      practice: 'Pinta el mismo dibujito 3 veces: con colores vecinos, con dos opuestos y con tres colores bien separados en el círculo.' },
    fromOld('rayado', 'medio', { sub: 'Sombras hechas con líneas', practice: 'Cinco cuadraditos: rayado separado, rayado junto, cruzado, circulitos y puntitos. Sombréalos de claro a oscuro.' }),
    fromOld('puntos', 'medio', { sub: 'Sombras hechas con puntitos', practice: 'Dibuja una gotita y sombréala solo con puntitos: muchos y juntos en la sombra, pocos y separados en la luz.' }),
    // ---------- avanzado
    { id: 'zonas', level: 'avanzado', emoji: '🔮', title: 'Las zonas de la luz', sub: 'Brillo, luz, sombra y luz reflejada', draw: NEW.zonas, try: ['egg', 'real'],
      tips: ['Un objeto redondo tiene: brillo, luz, medio tono, sombra propia, luz reflejada y, en el suelo, sombra proyectada.', 'La franja más oscura de la sombra propia queda un poco antes del borde, no en el borde mismo.', 'La luz reflejada es un borde apenas más claro dentro de la sombra, pero siempre más oscuro que cualquier parte iluminada.', 'Se logra oscureciendo lo que está al lado, no borrando.'],
      practice: 'Dibuja un huevo, píntalo con sus 6 zonas y escríbele el nombre a cada una.' },
    { id: 'valores', level: 'avanzado', emoji: '🎚️', title: 'Del casi blanco al más oscuro', sub: 'Usar toda la escala de tonos', draw: NEW.valores,
      tips: ['Una página con todos los colores a la misma fuerza se ve plana, por lindos que sean.', 'Haz una escala de 5 pasos (y después de 9) con un solo lápiz, fijando primero los dos extremos.', 'Entrecierra los ojos frente a tu página: si todo se ve del mismo gris, faltan claros y oscuros.', 'Truco: sácale una foto en blanco y negro. Los oscuros más fuertes van cerca de lo más importante del dibujo.'],
      practice: 'Una escala de 9 cuadritos con un solo color, del casi blanco al más oscuro que logres, sin saltos bruscos.' },
    { id: 'calidofrio', level: 'avanzado', emoji: '🌡️', title: 'Luz cálida, sombra fría', sub: 'La temperatura del color', draw: NEW.calidofrio,
      tips: ['Si la luz es cálida (sol, vela), las sombras tiran a frías: lila o azul violeta.', 'Con luz fría (luna, nieve) pasa al revés: las sombras se ven un poco más cálidas.', 'El color de la sombra va en capa suave encima del color base, no en vez de él.', 'El amarillo se sombrea hacia el naranjo; si solo lo oscureces, se pone verdoso.'],
      practice: 'La misma pelota amarilla dos veces: una con sombra lila y otra con sombra café o gris. ¿Cuál se ve más luminosa?' },
    { id: 'brunido', level: 'avanzado', emoji: '🪄', title: 'Bruñido: el acabado liso', sub: 'Que el papel desaparezca', draw: NEW.brunido,
      tips: ['Al final, pasa con presión firme el mismo color, uno más claro, blanco o un blender: el grano del papel se cierra y el color queda liso y brillante.', 'Hazlo solo cuando los tonos ya estén bien: después del bruñido casi nada más se pega.', 'El blanco alisa pero aclara; el mismo color lo deja más intenso; el blender no cambia el tono.', 'Bruñe solo lo importante: lo que brilla o el personaje principal.'],
      practice: 'Tres muestras de 2 colores con 4 capas cada una: bruñe una con blender, otra con blanco y otra con el más claro de los dos.' },
    { id: 'texturas', level: 'avanzado', emoji: '🧶', title: 'Peludo, brillante y mate', sub: 'Que se note de qué está hecho', draw: NEW.texturas,
      tips: ['Pelo: primero las luces y sombras grandes; después trazos cortitos en la dirección en que crece. Los pelitos claros se dejan o se agregan al final con gel.', 'Brillante (vidrio, metal, ojos): mucho contraste, casi blanco al lado de casi negro, y brillos de borde duro.', 'Mate (fieltro, peluche, tela): cambios suaves, poco contraste y brillos difusos.'],
      practice: 'Tres bolitas del mismo tamaño: una peluda, una brillante como canica y una mate como fieltro.' },
    { id: 'profundidad', level: 'avanzado', emoji: '🏞️', title: 'Cerca y lejos', sub: 'Dar profundidad con el color', draw: NEW.profundidad,
      tips: ['Lo que está lejos se pinta más claro, más suave, más azulado y con menos detalle.', 'Lo de adelante lleva los colores más cálidos, el mayor contraste y los bordes más marcados.', 'Cada capa que se aleja va un pasito más clara que la de adelante.'],
      practice: 'Tres cerros que se tapan, con el mismo verde: cada uno más azulado y con menos presión que el de adelante.' },
    { id: 'fondo', level: 'avanzado', emoji: '🌈', title: 'Fondos que acompañan', sub: 'Que el fondo no compita', draw: NEW.fondo,
      tips: ['Lo mínimo: una sombrita en el suelo para que el personaje no flote.', 'El fondo va más claro, menos intenso y con menos detalle que el personaje.', 'Ideas fáciles: un halo de color que se desvanece antes del borde de la hoja, un cielo degradado de 2 o 3 tonos, puntitos o estrellas suaves.', 'Usa para el fondo colores que ya estén en el personaje. Y el blanco, si es a propósito, también vale.'],
      practice: 'El mismo dibujito 3 veces: solo con sombra en el suelo, con un halo de color y con un cielo degradado.' },
    { id: 'efectos', level: 'avanzado', emoji: '🎇', title: 'Resplandor y destellos', sub: 'Efectos para lucirse', draw: NEW.efectos,
      tips: ['Resplandor: centro blanco o amarillo clarito y, hacia afuera, naranjo y rojo suaves. Lo que está cerca se tiñe un poquito de ese color.', 'Destellos: grupitos de puntos de gel blanco, más juntos donde más brilla. Sobre fondo oscuro, los colores se ven más brillantes.', 'Línea marcada: antes de pintar, marca bigotes o venitas con un lápiz sin punta (o un lápiz pasta sin tinta). Al pintar encima con el lápiz de lado, quedan claritos.'],
      practice: 'Una estrellita o una vela sobre fondo azul oscuro, con su resplandor y 3 destellos de gel.' },
  ];
  LESSONS.forEach(l => { if (!l.draw) throw new Error('lección sin dibujo: ' + l.id); });

  const find = id => LESSONS.find(l => l.id === id) || null;
  const level = id => LEVELS.find(l => l.id === id) || null;
  const lessonsOf = lv => LESSONS.filter(l => l.level === lv);
  const doneIn = lv => lessonsOf(lv).filter(l => Store.lessonDone(l.id)).length;
  function nextLesson() {
    for (const lv of LEVELS) { const l = lessonsOf(lv.id).find(x => !Store.lessonDone(x.id)); if (l) return l; }
    return null;
  }

  /* ---------------- una técnica ---------------- */
  function openById(id) {
    const L = find(id);
    if (!L) return;
    const lv = level(L.level), list = lessonsOf(L.level), i = list.indexOf(L);
    const prev = top();
    if (prev && prev.lesson) A.closeLayer(prev);
    const before = list[i - 1], after = list[i + 1];
    const layer = A.openLayer(`<div class="ov-top"><button class="icon-btn" data-act="stClose" aria-label="Cerrar">${A.ICON.close}</button>
        <div class="title">${L.emoji} ${esc(L.title)}<small>Nivel ${esc(lv.name.toLowerCase())} · ${i + 1} de ${list.length}</small></div><div style="width:44px"></div></div>
      <div class="st-body">
        <div class="lesson-art"><canvas id="lessonCv" class="lesson-canvas"></canvas></div>
        <div class="card tip"><ul>${L.tips.map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>
        <div class="card practice"><b>✏️ Para practicar (5 a 10 minutos)</b><p>${esc(L.practice || '')}</p></div>
        ${L.try ? `<button class="btn lav block" style="margin-bottom:10px" data-act="stExplorer" data-shape="${L.try[0]}" data-style="${L.try[1]}">💡 Probar con la luz</button>` : ''}
        <div id="lnDoneBox"></div>
        <div class="btn-row" style="margin-top:12px">
          <button class="btn soft" data-act="lnOpen" data-id="${before ? before.id : ''}" ${before ? '' : 'disabled'}>◀ Anterior</button>
          ${after ? `<button class="btn soft" data-act="lnOpen" data-id="${after.id}">Siguiente ▶</button>` : `<button class="btn soft" data-act="lnLevel" data-id="${lv.id}">${lv.emoji} Ver el nivel</button>`}
        </div>
      </div>`, { cls: 'studio', bars: ['#fff6f9', '#fff6f9'] });
    layer.lesson = L.id;
    paintDone(layer, L);
    requestAnimationFrame(() => {
      const cv = $('#lessonCv', layer.el);
      if (!cv) return;
      Promise.resolve(L.draw(setup(cv), cv)).catch(e => console.error(e));
    });
  }
  function paintDone(layer, L) {
    const box = $('#lnDoneBox', layer.el);
    if (!box) return;
    const done = Store.lessonDone(L.id);
    box.innerHTML = done
      ? `<button class="btn soft block ln-done on" data-act="lnDone" data-id="${L.id}">✅ ¡Practicada! <small>(toca para desmarcar)</small></button>`
      : `<button class="btn block ln-done" data-act="lnDone" data-id="${L.id}">✅ ¡Ya la practiqué!</button>`;
  }

  /* ---------------- un nivel ---------------- */
  function openLevel(id) {
    const lv = level(id);
    if (!lv) return;
    const prev = top();
    if (prev && (prev.lesson || prev.level)) A.closeLayer(prev);
    const layer = A.openLayer(`<div class="ov-top"><button class="icon-btn" data-act="stClose" aria-label="Cerrar">${A.ICON.close}</button>
        <div class="title">${lv.emoji} Nivel ${esc(lv.name.toLowerCase())}<small>${esc(lv.title)}</small></div><div style="width:44px"></div></div>
      <div class="st-body" id="lvBody"></div>`, { cls: 'studio', bars: ['#fff6f9', '#fff6f9'] });
    layer.level = lv.id;
    layer.refresh = () => paintLevel(layer, lv);
    paintLevel(layer, lv);
  }
  function paintLevel(layer, lv) {
    const list = lessonsOf(lv.id), n = doneIn(lv.id), all = n === list.length;
    $('#lvBody', layer.el).innerHTML = `<div class="card lv-intro" style="--lv:${lv.color};--lvink:${lv.ink}">
        <p>${esc(lv.desc)}</p>
        <div class="lv-bar"><i style="width:${Math.round(n / list.length * 100)}%"></i></div>
        <div class="lv-count">${all ? '🏅 ¡Nivel completo!' : `${n} de ${list.length} técnicas practicadas`}</div>
      </div>
      <div class="card list lv-list">${list.map((l, i) => { const d = Store.lessonDone(l.id); return `<button class="lv-item ${d ? 'done' : ''}" data-act="lnOpen" data-id="${l.id}">
          <span class="lv-num">${d ? '✓' : i + 1}</span><span class="le">${l.emoji}</span>
          <span class="lv-txt"><b>${esc(l.title)}</b><span>${esc(l.sub)}</span></span></button>`; }).join('')}</div>
      <div class="card lv-reto"><b>🏆 Reto del nivel</b><p>${esc(lv.reto)}</p></div>`;
  }

  /* ---------------- pestaña "Aprender" ---------------- */
  Screens.learn = function () {
    const befores = Store.beforeList().slice(0, 10);
    const wips = Store.wipList().filter(w => !w.rec.before).slice(0, 5);
    const drawings = befores.map(it => `<button class="polaroid" data-act="stIdeas" data-book="${it.book.id}" data-n="${it.n}">
        <img src="${esc(Platform.photo(it.rec.before.id, true))}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">
        <div class="cap ellipsis">Pág. ${it.n}<span class="ellipsis">${esc(it.book.name)}</span></div></button>`).join('');
    const wipRows = wips.map(w => { const c = Store.cover(w.book); return `<div class="wip-item">
        <span class="wip-badge" style="background:${c.bg};color:${c.ink}"><small>pág.</small><b>${w.n}</b></span>
        <div class="wip-info"><div class="t ellipsis">${esc(w.book.name)}</div><div class="s">Aún sin foto del dibujo</div></div>
        <button class="btn small lav" data-act="stUpload" data-book="${w.book.id}" data-n="${w.n}">✏️ Subir</button></div>`; }).join('');
    const next = nextLesson(), nlv = next && level(next.level);
    const total = LESSONS.length, doneAll = LESSONS.filter(l => Store.lessonDone(l.id)).length;
    return `<div class="screen">
      <div class="topbar"><h1>Aprender</h1></div>
      <div class="section-title">Tu camino paso a paso <span class="st-count">${doneAll} de ${total}</span></div>
      ${next ? `<button class="card next-lesson" data-act="lnOpen" data-id="${next.id}">
          <span class="le">${next.emoji}</span>
          <span class="nl-txt"><small>${doneAll ? 'Sigue con' : 'Empieza por aquí'} · nivel ${esc(nlv.name.toLowerCase())}</small><b>${esc(next.title)}</b><span>${esc(next.sub)}</span></span>
          <span class="nl-go">▶</span></button>`
        : `<div class="card next-lesson done"><span class="le">🏆</span><span class="nl-txt"><b>¡Completaste los 3 niveles!</b><span>Sigue practicando tus técnicas favoritas.</span></span></div>`}
      <div class="levels">${LEVELS.map(lv => { const list = lessonsOf(lv.id), n = doneIn(lv.id); return `<button class="level-card" style="--lv:${lv.color};--lvink:${lv.ink}" data-act="lnLevel" data-id="${lv.id}">
          <span class="lv-emoji">${n === list.length ? '🏅' : lv.emoji}</span>
          <b>${esc(lv.name)}</b><span class="lv-sub">${esc(lv.title)}</span>
          <span class="lv-bar"><i style="width:${Math.round(n / list.length * 100)}%"></i></span>
          <span class="lv-count">${n}/${list.length}</span></button>`; }).join('')}</div>
      <div class="section-title">Luz y sombras</div>
      <button class="card lesson-hero" data-act="stExplorer">
        <span class="le">💡</span><span><b>¿Dónde van las sombras?</b><br><span class="muted">Mueve el sol alrededor de muchas figuras, o sube una foto de tu propia figura, y mira cómo cambian las sombras.</span></span>
      </button>
      <div class="section-title">Ideas de colores</div>
      <div class="card learn-hero">
        <div class="lh-char">${Chars.bunny({ body: true, item: 'pencil', expr: 'sparkle' })}</div>
        <div><p>Sube la foto de una página <b>sin pintar</b> y te propongo 3 combinaciones de colores, con sus sombras y brillos. Y cuando la termines, pide tu <b>review</b> ⭐ desde la página.</p></div>
      </div>
      ${befores.length ? `<div class="section-title">Tus dibujos</div><div class="strip">${drawings}</div>` : ''}
      ${wips.length ? `<div class="section-title">Coloreando ahora</div><div class="card list">${wipRows}</div>` : ''}
      ${!befores.length && !wips.length ? '<p class="muted tiny" style="margin:6px 6px 6px">Abre un libro, toca una página y usa <b>Foto sin pintar</b> ✏️</p>' : ''}
    </div>`;
  };

  /* ---------------- acciones ---------------- */
  Object.assign(Act, {
    lnOpen(el) { if (el.dataset.id) openById(el.dataset.id); },
    lnLevel(el) { openLevel(el.dataset.id); },
    lnDone(el) {
      const L = find(el.dataset.id);
      if (!L) return;
      const now = !Store.lessonDone(L.id);
      Store.setLessonDone(L.id, now);
      const layer = top();
      if (layer && layer.lesson === L.id) paintDone(layer, L);
      UI.layers.forEach(l => { if (l.refresh) l.refresh(); });
      A.render();
      if (!now) return;
      Platform.haptic('confirm');
      const lv = level(L.level), list = lessonsOf(L.level);
      if (doneIn(L.level) === list.length) {
        A.FX.burst();
        const nx = LEVELS[LEVELS.indexOf(lv) + 1];
        A.choose({
          char: Chars.bear({ body: true, arms: 'up', expr: 'happy' }),
          title: `¡Nivel ${lv.name.toLowerCase()} completo! 🏅`,
          text: `Practicaste las ${list.length} técnicas. <b>Tu reto:</b> ${esc(lv.reto)}`,
          buttons: nx ? [{ label: `${nx.emoji} Ir al nivel ${nx.name.toLowerCase()}`, value: 'next' }, { label: '¡Gracias! 💖', value: null, cls: 'soft' }] : [{ label: '¡Gracias! 💖', value: null }],
        }).then(v => { if (v === 'next') openLevel(nx.id); });
      } else A.toast('✅ ¡Técnica practicada! Sigue así 💪');
    },
  });

  window.Learn = { LEVELS, LESSONS, find, level, openById, openLevel, openNext() { const n = nextLesson(); if (n) openById(n.id); else openLevel('avanzado'); } };
})();
