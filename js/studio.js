/* Colorín · estudio de arte: ideas de color, dónde van las sombras, antes y después,
   lecciones de sombreado y una luz que se puede mover. Usa el motor de art.js. */
(function () {
  'use strict';
  const A = window.App, Art = window.Art;
  const { Store, Act, Screens, esc, UI } = A;
  const $ = (s, r) => (r || document).querySelector(s);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const CROP_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M18 22V8a2 2 0 0 0-2-2H2"/></svg>';
  const loading = msg => `<div class="st-loading">${Chars.bunny({ expr: 'sparkle' })}<p>${esc(msg)}</p></div>`;
  const top = () => UI.layers[UI.layers.length - 1];

  /* ================================================================ estudio de una página */
  const St = { layer: null, bookId: null, n: 0, tab: 'ideas', ang: 135, seed: 1, fav: -1, an: null, anKey: '', ideas: null, token: 0 };

  function pageRec() {
    const b = Store.book(St.bookId);
    return b ? Store.rec(b, St.n) : null;
  }

  /* abre el estudio; si la página aún no tiene foto "antes", la pide primero (en el mismo toque) */
  function ideasFor(bookId, n, tab) {
    const b = Store.book(bookId);
    if (!b) return;
    const r = Store.rec(b, n);
    if (r && r.before) { A.closeSheet(true); openStudio(bookId, n, tab); return; }
    A.choose({
      char: Chars.bunny({ body: true, item: 'pencil', expr: 'sparkle' }),
      title: 'Primero, una foto del dibujo sin pintar 📸',
      text: 'Sácale una foto a la página <b>antes de colorearla</b>, derechita y con buena luz. Con ella te doy ideas de colores y te muestro dónde van las sombras.',
      buttons: [
        { label: '📷 Elegir la foto', value: true, run: () => A.beforeFlow(bookId, n, tab || 'ideas') },
        { label: 'Ahora no', value: false, cls: 'ghost' },
      ],
    });
  }

  function openStudio(bookId, n, tab) {
    const b = Store.book(bookId), r = b && Store.rec(b, n);
    if (!r || !r.before) { ideasFor(bookId, n, tab); return; }
    if (St.layer) A.closeLayer(St.layer);
    const idea = r.idea || {};
    Object.assign(St, { bookId, n, tab: tab || 'ideas', seed: idea.seed || 1, ang: idea.ang != null ? idea.ang : 135, fav: idea.fav != null ? idea.fav : -1, ideas: null });
    if (St.tab === 'compare' && !r.ph.length) St.tab = 'ideas';
    St.layer = A.openLayer(shell(b, r), {
      cls: 'studio', bars: ['#fff6f9', '#fff6f9'],
      onClose: () => { St.layer = null; St.token++; },
    });
    bindDial();
    show();
  }

  function shell(b, r) {
    return `<div class="ov-top"><button class="icon-btn" data-act="stClose" aria-label="Cerrar">${A.ICON.close}</button>
        <div class="title">Página ${St.n}<small>${esc(b.name)}</small></div>
        <button class="icon-btn" data-act="stCrop" aria-label="Ajustar el recuadro de la foto">${CROP_ICON}</button></div>
      <div class="st-body">
        <div class="seg-tabs" id="stTabs">${tabsHTML(r)}</div>
        <div class="light-row" id="stLight">
          <div class="dial" id="stDial" role="slider" aria-label="Dirección de la luz">
            <svg viewBox="0 0 80 80">
              <circle cx="40" cy="40" r="27" class="dial-ring"/>
              ${[0, 45, 90, 135, 180, 225, 270, 315].map(a => `<circle cx="${(40 + 27 * Math.cos(a * Math.PI / 180)).toFixed(1)}" cy="${(40 - 27 * Math.sin(a * Math.PI / 180)).toFixed(1)}" r="1.8" class="dial-dot"/>`).join('')}
              <rect x="31" y="29" width="18" height="22" rx="3" class="dial-page"/>
              <g id="stSun">${sunSVG()}</g>
            </svg>
          </div>
          <div class="light-txt">☀️ La luz viene de <b id="stLightName"></b><span>Arrastra el sol alrededor de la hoja</span></div>
        </div>
        <div id="stContent"></div>
      </div>`;
  }
  function tabsHTML(r) {
    const tabs = [['ideas', '🎨 Colores'], ['guide', '💡 Sombras']];
    if (r && r.ph.length) tabs.push(['compare', '↔️ Antes y después']);
    return tabs.map(([k, l]) => `<button class="${St.tab === k ? 'on' : ''}" data-act="stTab" data-t="${k}">${l}</button>`).join('');
  }
  function sunSVG() {
    let rays = '';
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      rays += `<line x1="${(Math.cos(a) * 7).toFixed(1)}" y1="${(Math.sin(a) * 7).toFixed(1)}" x2="${(Math.cos(a) * 10).toFixed(1)}" y2="${(Math.sin(a) * 10).toFixed(1)}"/>`;
    }
    return `<g class="sun-rays">${rays}</g><circle r="5.4" class="sun-core"/>`;
  }
  function placeSun(ang) {
    const g = St.layer && $('#stSun', St.layer.el);
    if (!g) return;
    const t = ang * Math.PI / 180;
    g.setAttribute('transform', `translate(${(40 + 27 * Math.cos(t)).toFixed(1)} ${(40 - 27 * Math.sin(t)).toFixed(1)})`);
    const nm = $('#stLightName', St.layer.el);
    if (nm) nm.textContent = Art.lightName(ang).from;
  }
  function bindDial() {
    const dial = $('#stDial', St.layer.el);
    let down = false;
    const angleAt = e => {
      const r = dial.getBoundingClientRect();
      const a = Math.atan2(-(e.clientY - (r.top + r.height / 2)), e.clientX - (r.left + r.width / 2)) * 180 / Math.PI;
      return (Math.round(a / 15) * 15 + 360) % 360;
    };
    dial.addEventListener('pointerdown', e => { down = true; try { dial.setPointerCapture(e.pointerId); } catch (err) { /* nada */ } placeSun(angleAt(e)); });
    dial.addEventListener('pointermove', e => { if (down) placeSun(angleAt(e)); });
    const up = e => {
      if (!down) return;
      down = false;
      const a = angleAt(e);
      if (a !== St.ang) { St.ang = a; saveIdea(); show(); } else placeSun(a);
    };
    dial.addEventListener('pointerup', up);
    dial.addEventListener('pointercancel', up);
    placeSun(St.ang);
  }
  function saveIdea() {
    const b = Store.book(St.bookId);
    if (!b) return;
    const idea = { seed: St.seed, ang: St.ang, fav: St.fav };
    if (St.edits && Object.keys(St.edits).length && St.anKey) { idea.edits = St.edits; idea.key = St.anKey; }
    Store.setIdea(b, St.n, idea);
  }

  async function ensureAnalysis() {
    const r = pageRec();
    const key = r.before.id + '|' + (r.before.crop || []).join(',');
    if (St.an && St.anKey === key) return St.an;
    const url = await Platform.photoFull(r.before.id);
    const img = await Art.loadImage(url);
    St.an = await Art.analyze(img, r.before.crop, 640);
    St.anKey = key;
    St.ideas = null;
    return St.an;
  }

  async function show() {
    if (!St.layer) return;
    const tok = ++St.token;
    const el = St.layer.el, c = $('#stContent', el);
    $('#stTabs', el).innerHTML = tabsHTML(pageRec());
    $('#stLight', el).style.display = St.tab === 'compare' ? 'none' : '';
    placeSun(St.ang);
    try {
      if (St.tab === 'compare') return showCompare(c);
      const fresh = !St.an;
      c.innerHTML = loading(fresh ? 'Mirando tu dibujo…' : St.tab === 'ideas' ? 'Pintando 3 ideas para ti…' : 'Buscando dónde van las sombras…');
      const an = await ensureAnalysis();
      if (tok !== St.token) return;
      if (St.tab === 'guide') {
        const cv = Art.guide(an, St.ang);
        const ln = Art.lightName(St.ang);
        c.innerHTML = `<div class="art-frame" id="stGuideImg" data-act="stZoomCanvas"></div>
          <div class="legend guide-legend"><span><i class="lg lg-soft"></i>Medialuna de sombra</span><span><i class="lg lg-drop"></i>Sombra en el fondo</span><span><i class="lg lg-light"></i>Brillito</span></div>
          <div class="card tip">
            <p>☀️ La luz viene de <b>${ln.from}</b>.</p>
            <ul><li>Pinta una <b>medialuna</b> suave en el lado <b>${ln.shadowSide}</b> de cada forma, con un tono lila, rosado o más oscuro del mismo color (nunca negro).</li>
            <li>Deja un <b>brillito</b> blanco del lado de la luz en las formas redondas.</li>
            <li>No sombrees alrededor de los <b>ojos ni la boca</b>: así se ve tierno ✨</li></ul>
          </div>`;
        $('#stGuideImg', c).appendChild(cv);
        St.zoomCanvas = cv;
        return;
      }
      const saved = (pageRec().idea || {});
      const edits = saved.edits && saved.key === St.anKey && saved.seed === St.seed ? saved.edits : null;
      St.edits = edits ? JSON.parse(JSON.stringify(edits)) : {};
      const list = await Art.ideas(an, St.seed, St.ang, 42, St.edits);
      if (tok !== St.token) return;
      St.ideas = list;
      c.innerHTML = list.map((x, i) => ideaCard(x, i)).join('') +
        `<button class="btn soft block" data-act="stMore">🎲 Otras 3 ideas</button>
         <p class="tiny muted center" style="margin:10px 8px 0">Las ideas se crean en tu teléfono con tu foto. Si algo se ve raro, prueba ✂️ para recortar solo el dibujo.</p>`;
      list.forEach((x, i) => { const h = $('#stImg' + i, c); if (h) h.insertBefore(x.canvas, h.firstChild); });
    } catch (e) {
      console.error(e);
      if (tok === St.token) c.innerHTML = `<div class="card empty">${Chars.bear({ expr: 'sleepy' })}<p>No pude leer esa foto 😿<br>Prueba con otra foto del dibujo, derechita y con buena luz.</p></div>`;
    }
  }

  function swatchHTML(x) {
    return x.swatches.map(s => `<div class="sw-item"><span class="sw-dot" style="background:${s.hex}"></span><span class="sw-name">${esc(s.name)}</span><span class="sw-sh" style="background:${s.shadow}" title="Para sombrear"></span></div>`).join('');
  }
  function ideaCard(x, i) {
    const edited = St.edits && St.edits[i] && Object.keys(St.edits[i]).length;
    return `<div class="idea-card ${St.fav === i ? 'fav' : ''}" id="stCard${i}">
      <div class="idea-top"><div><div class="idea-name">${esc(x.name)}</div><div class="idea-sub">${esc(x.style)}</div></div>
        <div class="idea-btns"><button class="fav-btn" data-act="stZoom" data-i="${i}" aria-label="Ver en grande">🔍</button>
        <button class="fav-btn" data-act="stFav" data-i="${i}" aria-label="Me gusta">${St.fav === i ? '💖' : '🤍'}</button></div></div>
      <div class="art-frame paintable" id="stImg${i}" data-act="stPaint" data-i="${i}"><span class="paint-hint">👆 Toca una zona para cambiarle el color</span></div>
      <div class="sw-list" id="stSw${i}">${swatchHTML(x)}</div>
      <div class="sw-help"><span class="sw-dot" style="background:#f5a3c0"></span> color <span class="sw-sh" style="background:${Art.shadeHex('#f5a3c0', Art.STYLES.media, Art.STYLES.media.tone)}"></span> tono para la medialuna de sombra</div>
      <button class="btn ghost small reset-paint ${edited ? '' : 'hidden'}" id="stReset${i}" data-act="stResetPaint" data-i="${i}">↩️ Volver a los colores de la idea</button>
    </div>`;
  }

  /* ---------------- antes y después ---------------- */
  function showCompare(c) {
    const r = pageRec();
    const after = r.ph[r.ph.length - 1];
    c.innerHTML = `<div class="cmp-stage" id="cmpStage">
        <img class="cmp-img" id="cmpBefore" alt="Antes" draggable="false">
        <div class="cmp-after" id="cmpAfter"><img class="cmp-img" id="cmpAfterImg" alt="Después" draggable="false"></div>
        <div class="cmp-line" id="cmpLine"><span class="cmp-knob">↔</span></div>
        <span class="cmp-tag l">Antes</span><span class="cmp-tag r">Después</span>
      </div>
      <p class="tiny muted center" style="margin-top:10px">Desliza la línea para comparar ✨</p>`;
    Platform.photoFull(r.before.id).then(u => { const i = $('#cmpBefore', c); if (i) i.src = u; });
    Platform.photoFull(after.id).then(u => { const i = $('#cmpAfterImg', c); if (i) i.src = u; });
    const stage = $('#cmpStage', c);
    const set = p => {
      p = clamp(p, 0, 1);
      $('#cmpAfter', c).style.clipPath = `inset(0 0 0 ${(p * 100).toFixed(1)}%)`;
      $('#cmpLine', c).style.left = (p * 100).toFixed(1) + '%';
    };
    let down = false;
    const at = e => { const rr = stage.getBoundingClientRect(); return (e.clientX - rr.left) / rr.width; };
    stage.addEventListener('pointerdown', e => { down = true; try { stage.setPointerCapture(e.pointerId); } catch (err) { /* nada */ } set(at(e)); });
    stage.addEventListener('pointermove', e => { if (down) set(at(e)); });
    stage.addEventListener('pointerup', () => { down = false; });
    stage.addEventListener('pointercancel', () => { down = false; });
    set(0.5);
  }

  /* ---------------- recortar la foto "antes" ---------------- */
  function openCrop() {
    const r = pageRec();
    if (!r || !r.before) return;
    let cr = (r.before.crop || [0, 0, 1, 1]).slice();
    const layer = A.openLayer(`<div class="ov-top"><button class="icon-btn" data-act="stClose" aria-label="Cerrar">${A.ICON.close}</button>
        <div class="title">Recorta el dibujo<small>Deja fuera la mesa, los dedos y la otra página</small></div><div style="width:44px"></div></div>
      <div class="crop-wrap"><div class="crop-stage" id="cropStage">
        <img id="cropImg" alt="" draggable="false">
        <div class="crop-box" id="cropBox"><i data-h="tl"></i><i data-h="tr"></i><i data-h="bl"></i><i data-h="br"></i></div>
      </div></div>
      <div class="btn-row crop-btns"><button class="btn soft" data-act="stCropAll">Toda la foto</button><button class="btn" data-act="stCropSave">Listo ✓</button></div>`,
    { cls: 'studio crop', bars: ['#3a2f37', '#3a2f37'] });
    const el = layer.el, img = $('#cropImg', el), box = $('#cropBox', el), stage = $('#cropStage', el);
    const place = () => {
      box.style.left = cr[0] * 100 + '%'; box.style.top = cr[1] * 100 + '%';
      box.style.width = (cr[2] - cr[0]) * 100 + '%'; box.style.height = (cr[3] - cr[1]) * 100 + '%';
    };
    Platform.photoFull(r.before.id).then(u => { img.src = u; });
    img.onload = place;
    let mode = null, sx = 0, sy = 0, start = null;
    stage.addEventListener('pointerdown', e => {
      const h = e.target.dataset && e.target.dataset.h;
      if (!h && e.target !== box) return;
      mode = h || 'move'; sx = e.clientX; sy = e.clientY; start = cr.slice();
      try { stage.setPointerCapture(e.pointerId); } catch (err) { /* nada */ }
      e.preventDefault();
    });
    stage.addEventListener('pointermove', e => {
      if (!mode) return;
      const rr = stage.getBoundingClientRect();
      const dx = (e.clientX - sx) / rr.width, dy = (e.clientY - sy) / rr.height, m = 0.08;
      const n = start.slice();
      if (mode === 'move') {
        const w = start[2] - start[0], h = start[3] - start[1];
        n[0] = clamp(start[0] + dx, 0, 1 - w); n[1] = clamp(start[1] + dy, 0, 1 - h); n[2] = n[0] + w; n[3] = n[1] + h;
      } else {
        if (mode[1] === 'l') n[0] = clamp(start[0] + dx, 0, start[2] - m);
        if (mode[1] === 'r') n[2] = clamp(start[2] + dx, start[0] + m, 1);
        if (mode[0] === 't') n[1] = clamp(start[1] + dy, 0, start[3] - m);
        if (mode[0] === 'b') n[3] = clamp(start[3] + dy, start[1] + m, 1);
      }
      cr = n; place();
    });
    const end = () => { mode = null; };
    stage.addEventListener('pointerup', end);
    stage.addEventListener('pointercancel', end);
    layer.getCrop = () => cr;
    layer.setCrop = v => { cr = v.slice(); place(); };
  }

  /* ---------------- ver una imagen en grande (doble toque = acercar) ---------------- */
  function zoom(src, caption) {
    const layer = A.openLayer(`<div class="ov-top"><button class="icon-btn" data-act="stClose" aria-label="Cerrar">${A.ICON.close}</button>
        <div class="title">${esc(caption || '')}</div><div style="width:44px"></div></div>
      <div class="zoom-stage" id="zStage"><img id="zImg" alt="" draggable="false"></div>
      <p class="tiny muted center zoom-hint">Toca dos veces para acercar · arrastra para mover</p>`, { cls: 'studio zoom', bars: ['#fdf2f7', '#fdf2f7'] });
    const stage = $('#zStage', layer.el), img = $('#zImg', layer.el);
    img.src = src;
    let k = 1, px = 0, py = 0, last = 0, down = null;
    const ptrs = new Map();
    let pinch = null;
    const apply = () => { img.style.transform = `translate(${px}px, ${py}px) scale(${k})`; };
    stage.addEventListener('pointerdown', e => {
      ptrs.set(e.pointerId, [e.clientX, e.clientY]);
      try { stage.setPointerCapture(e.pointerId); } catch (err) { /* nada */ }
      if (ptrs.size === 2) {
        const p = Array.from(ptrs.values());
        pinch = { d: Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]), k };
      } else down = { x: e.clientX, y: e.clientY, px, py, moved: false };
    });
    stage.addEventListener('pointermove', e => {
      if (!ptrs.has(e.pointerId)) return;
      ptrs.set(e.pointerId, [e.clientX, e.clientY]);
      if (pinch && ptrs.size === 2) {
        const p = Array.from(ptrs.values());
        k = clamp(pinch.k * Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]) / pinch.d, 1, 4);
        apply();
      } else if (down) {
        const dx = e.clientX - down.x, dy = e.clientY - down.y;
        if (Math.abs(dx) + Math.abs(dy) > 6) down.moved = true;
        if (k > 1) { px = down.px + dx; py = down.py + dy; img.style.transition = 'none'; apply(); }
      }
    });
    const up = e => {
      ptrs.delete(e.pointerId);
      if (ptrs.size < 2) pinch = null;
      if (down && !down.moved && ptrs.size === 0) {
        const now = Date.now();
        if (now - last < 320) { k = k > 1 ? 1 : 2.5; px = 0; py = 0; img.style.transition = 'transform .25s ease'; apply(); last = 0; } else last = now;
      }
      if (ptrs.size === 0) { down = null; if (k === 1) { px = 0; py = 0; apply(); } }
    };
    stage.addEventListener('pointerup', up);
    stage.addEventListener('pointercancel', up);
  }

  /* ================================================================ luz y sombras */
  const Ex = { layer: null, style: 'kawaii', shape: 'sphere', ang: 135, elev: 42, zones: true, color: '#F49AC1', pending: false, again: false };
  const SHAPES = {
    kawaii: [['sphere', 'Burbuja'], ['heart', 'Corazón'], ['star', 'Estrella'], ['cloud', 'Nube'], ['bunny', 'Conejita'], ['bear', 'Osito']],
    real: [['sphere', 'Esfera'], ['cube', 'Cubo'], ['cylinder', 'Cilindro']],
  };
  const EX_COLORS = ['#F49AC1', '#9FD3F5', '#A7E3C1', '#FFD27A', '#C8B3F5'];

  function openExplorer(shape) {
    if (shape) Ex.shape = shape;
    Ex.layer = A.openLayer(`<div class="ov-top"><button class="icon-btn" data-act="stClose" aria-label="Cerrar">${A.ICON.close}</button>
        <div class="title">Luz y sombras<small>Mueve el sol con el dedo</small></div><div style="width:44px"></div></div>
      <div class="st-body">
        <div class="seg-tabs" id="exStyle"></div>
        <div class="chips center-chips" id="exShapes"></div>
        <div class="exp-wrap"><canvas id="exCanvas" class="exp-canvas" aria-label="Escena con luz y sombras"></canvas></div>
        <div class="exp-controls">
          <label class="exp-range">🌅 Luz baja<input type="range" id="exElev" min="12" max="78" value="${Ex.elev}">Luz alta ☀️</label>
          <div class="exp-row"><label class="exp-check"><input type="checkbox" id="exZones" ${Ex.zones ? 'checked' : ''}> Mostrar las zonas</label>
          <div class="exp-colors" id="exColors">${EX_COLORS.map(c => `<button class="swatch ${c === Ex.color ? 'on' : ''}" style="background:${c}" data-act="exColor" data-c="${c}" aria-label="Color"></button>`).join('')}</div></div>
        </div>
        <div class="card tip" id="exTip"></div>
      </div>`, { cls: 'studio', bars: ['#fff6f9', '#fff6f9'], onClose: () => { Ex.layer = null; } });
    const el = Ex.layer.el, cv = $('#exCanvas', el);
    $('#exElev', el).addEventListener('input', e => { Ex.elev = +e.target.value; exDraw(); });
    $('#exZones', el).addEventListener('change', e => { Ex.zones = e.target.checked; exDraw(); });
    let down = false;
    const move = e => {
      const r = cv.getBoundingClientRect();
      const x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height * 0.46;
      Ex.ang = (Math.atan2(-y, x) * 180 / Math.PI + 360) % 360;
      exDraw();
    };
    cv.addEventListener('pointerdown', e => { down = true; try { cv.setPointerCapture(e.pointerId); } catch (err) { /* nada */ } move(e); });
    cv.addEventListener('pointermove', e => { if (down) move(e); });
    cv.addEventListener('pointerup', () => { down = false; });
    cv.addEventListener('pointercancel', () => { down = false; });
    exShapes();
    requestAnimationFrame(exDraw);
  }
  function exShapes() {
    const el = Ex.layer && Ex.layer.el;
    if (!el) return;
    $('#exStyle', el).innerHTML = [['kawaii', '✨ Kawaii'], ['real', '📐 Realista']]
      .map(([k, l]) => `<button class="${Ex.style === k ? 'on' : ''}" data-act="exStyle" data-s="${k}">${l}</button>`).join('');
    $('#exShapes', el).innerHTML = SHAPES[Ex.style].map(([k, l]) => `<button class="chip ${Ex.shape === k ? 'on' : ''}" data-act="exShape" data-s="${k}">${l}</button>`).join('');
    const analytic = Ex.shape === 'sphere' || Ex.shape === 'cube' || Ex.shape === 'cylinder';
    $('#exColors', el).style.visibility = analytic ? '' : 'hidden';
  }
  function exDraw() {
    if (!Ex.layer) return;
    if (Ex.pending) { Ex.again = true; return; } // se dibuja al terminar el dibujo en curso (así no se pierde el último movimiento)
    Ex.pending = true;
    requestAnimationFrame(async () => {
      try {
        const cv = Ex.layer && $('#exCanvas', Ex.layer.el);
        if (cv) await Art.scene(cv, Ex.shape, Ex.ang, Ex.elev, Ex.zones, Ex.color, Ex.style);
        exTip();
      } catch (e) { console.error(e); }
      Ex.pending = false;
      if (Ex.again) { Ex.again = false; exDraw(); }
    });
  }
  function exTip() {
    const t = Ex.layer && $('#exTip', Ex.layer.el);
    if (!t) return;
    const ln = Art.lightName(Ex.ang);
    const below = Math.sin(Ex.ang * Math.PI / 180) * Math.cos(Ex.elev * Math.PI / 180) <= 0.06;
    const high = Ex.elev > 55;
    const ground = below ? 'con la luz desde abajo no cae sombra al suelo 🙃 ¡sube el sol!' : `cae hacia el lado contrario de la luz. ${high ? 'Con luz alta es cortita.' : 'Con luz baja es más larga.'}`;
    if (Ex.style === 'kawaii') {
      t.innerHTML = `<p>☀️ La luz viene de <b>${ln.from}</b>${high ? ' y está alta' : Ex.elev < 28 ? ' y está bajita' : ''}.</p>
        <ul>
          <li><b>Medialuna de sombra</b>: suave y de color (lila, rosado o un tono más oscuro), en el lado <b>${ln.shadowSide}</b>.</li>
          <li><b>Brillito</b>: un puntito o curvita blanca del lado de la luz.</li>
          <li><b>Ojitos y boca</b>: nunca se sombrean alrededor. ¡Mira la conejita y el osito!</li>
          <li><b>Sombra en el suelo</b>: lila y suave; ${ground}</li>
        </ul>`;
      return;
    }
    t.innerHTML = `<p>☀️ La luz viene de <b>${ln.from}</b>${high ? ' y está alta' : Ex.elev < 28 ? ' y está bajita' : ''}.</p>
      <ul>
        <li><b>Brillo</b>: el punto más claro, del lado que mira a la luz.</li>
        <li><b>Sombra propia</b>: el lado <b>${ln.shadowSide}</b> de la forma, que no recibe luz.</li>
        <li><b>Luz reflejada</b>: un borde apenas más claro dentro de la sombra (la luz rebota en el suelo).</li>
        <li><b>Sombra proyectada</b>: ${ground}</li>
      </ul>`;
  }

  /* ================================================================ lecciones de técnica */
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

  const LESSONS = [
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

  function openLesson(i) {
    const L = LESSONS[i];
    if (!L) return;
    const prev = top();
    if (prev && prev.lesson != null) A.closeLayer(prev);
    const layer = A.openLayer(`<div class="ov-top"><button class="icon-btn" data-act="stClose" aria-label="Cerrar">${A.ICON.close}</button>
        <div class="title">${L.emoji} ${esc(L.title)}<small>Técnica ${i + 1} de ${LESSONS.length}</small></div><div style="width:44px"></div></div>
      <div class="st-body">
        <div class="lesson-art"><canvas id="lessonCv" class="lesson-canvas"></canvas></div>
        <div class="card tip"><ul>${L.tips.map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>
        ${L.id === 'suelo' || L.id === 'luna' || L.id === 'ojos' ? '<button class="btn lav block" data-act="stExplorer">💡 Probar con la luz</button>' : ''}
        <div class="btn-row" style="margin-top:12px">
          <button class="btn soft" data-act="stLesson" data-i="${i - 1}" ${i === 0 ? 'disabled' : ''}>◀ Anterior</button>
          <button class="btn soft" data-act="stLesson" data-i="${i + 1}" ${i === LESSONS.length - 1 ? 'disabled' : ''}>Siguiente ▶</button>
        </div>
      </div>`, { cls: 'studio', bars: ['#fff6f9', '#fff6f9'] });
    layer.lesson = i;
    requestAnimationFrame(() => {
      const cv = $('#lessonCv', layer.el);
      if (!cv) return;
      Promise.resolve(L.draw(setup(cv), cv)).catch(e => console.error(e));
    });
  }

  /* ================================================================ pestaña "Aprender" */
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
    return `<div class="screen">
      <div class="topbar"><h1>Aprender</h1></div>
      <div class="card learn-hero">
        <div class="lh-char">${Chars.bunny({ body: true, item: 'pencil', expr: 'sparkle' })}</div>
        <div><h3>🎨 Ideas de colores</h3><p>Sube la foto de una página <b>sin pintar</b> y te propongo 3 combinaciones de colores (clara, media y profunda), con sus sombras y brillos.</p></div>
      </div>
      ${befores.length ? `<div class="section-title">Tus dibujos</div><div class="strip">${drawings}</div>` : ''}
      ${wips.length ? `<div class="section-title">Coloreando ahora</div><div class="card list">${wipRows}</div>` : ''}
      ${!befores.length && !wips.length ? '<p class="muted tiny" style="margin:0 6px 6px">Abre un libro, toca una página y usa <b>Foto sin pintar</b> ✏️</p>' : ''}
      <div class="section-title">Luz y sombras</div>
      <button class="card lesson-hero" data-act="stExplorer">
        <span class="le">💡</span><span><b>¿Dónde van las sombras?</b><br><span class="muted">Mueve el sol alrededor de una burbuja, un corazón, una nube o la conejita y mira cómo cambian la medialuna y el brillito.</span></span>
      </button>
      <div class="section-title">Técnicas de sombreado kawaii</div>
      <div class="lessons">${LESSONS.map((l, i) => `<button class="lesson-card" data-act="stLesson" data-i="${i}"><span class="le">${l.emoji}</span><b>${esc(l.title)}</b><span>${esc(l.sub)}</span></button>`).join('')}</div>
    </div>`;
  };

  /* ================================================================ acciones */
  Object.assign(Act, {
    stIdeas(el) { ideasFor(el.dataset.book, +el.dataset.n, 'ideas'); },
    stGuide(el) { ideasFor(el.dataset.book, +el.dataset.n, 'guide'); },
    stCompare(el) {
      if (UI.overlay === 'viewer') A.Viewer.close();
      A.closeSheet(true);
      openStudio(el.dataset.book, +el.dataset.n, 'compare');
    },
    stUpload(el) { A.beforeFlow(el.dataset.book, +el.dataset.n, 'ideas'); },
    stZoomBefore(el) {
      const b = Store.book(el.dataset.book), r = b && Store.rec(b, +el.dataset.n);
      if (r && r.before) Platform.photoFull(r.before.id).then(u => zoom(u, `Página ${el.dataset.n} · sin pintar`));
    },
    stClose() { const l = top(); if (l) l.back(); },
    stTab(el) { St.tab = el.dataset.t; show(); },
    stMore() { St.seed++; St.fav = -1; St.edits = {}; saveIdea(); show(); },
    stFav(el) {
      const i = +el.dataset.i;
      St.fav = St.fav === i ? -1 : i;
      saveIdea();
      if (St.layer) {
        St.layer.el.querySelectorAll('.idea-card').forEach((c, k) => {
          c.classList.toggle('fav', k === St.fav);
          const btn = c.querySelector('.fav-btn');
          if (btn) btn.textContent = k === St.fav ? '💖' : '🤍';
        });
      }
      if (St.fav >= 0) A.toast('💖 ¡Guardada como tu favorita!');
    },
    stPaint(el, e) {
      const i = +el.dataset.i, x = St.ideas && St.ideas[i], cv = x && x.canvas;
      if (!cv || !St.an || !e) return;
      const r = cv.getBoundingClientRect();
      if (!r.width) return;
      const l = Art.regionAt(St.an, (e.clientX - r.left) / r.width * St.an.w, (e.clientY - r.top) / r.height * St.an.h);
      if (!l) return;
      const changed = Art.recolor(St.an, x, l);
      if (!changed.length) return;
      const ed = St.edits[i] || (St.edits[i] = {});
      changed.forEach(m => { if (x.colorOf[m] === x.auto[m]) delete ed[m]; else ed[m] = x.colorOf[m]; });
      if (!Object.keys(ed).length) delete St.edits[i];
      saveIdea();
      Platform.haptic('light');
      const sw = St.layer && $('#stSw' + i, St.layer.el);
      if (sw) sw.innerHTML = swatchHTML(x);
      const rb = St.layer && $('#stReset' + i, St.layer.el);
      if (rb) rb.classList.toggle('hidden', !St.edits[i]);
      el.classList.add('painted');
    },
    stResetPaint(el) {
      const i = +el.dataset.i, x = St.ideas && St.ideas[i];
      if (!x) return;
      x.colorOf.set(x.auto);
      Art.repaint(St.an, x);
      delete St.edits[i];
      saveIdea();
      const sw = St.layer && $('#stSw' + i, St.layer.el);
      if (sw) sw.innerHTML = swatchHTML(x);
      el.classList.add('hidden');
    },
    stZoom(el) {
      const x = St.ideas && St.ideas[+el.dataset.i];
      if (x) zoom(x.canvas.toDataURL('image/jpeg', 0.92), `${x.name} · ${x.style}`);
    },
    stZoomCanvas() { if (St.zoomCanvas) zoom(St.zoomCanvas.toDataURL('image/jpeg', 0.92), 'Dónde van las sombras'); },
    stCrop() { openCrop(); },
    stCropAll() { const l = top(); if (l && l.setCrop) l.setCrop([0, 0, 1, 1]); },
    stCropSave() {
      const l = top();
      if (!l || !l.getCrop) return;
      const c = l.getCrop().map(v => Math.round(v * 1000) / 1000);
      const full = c[0] <= 0.001 && c[1] <= 0.001 && c[2] >= 0.999 && c[3] >= 0.999;
      const b = Store.book(St.bookId);
      if (b) Store.setCrop(b, St.n, full ? null : c);
      A.closeLayer(l);
      St.an = null;
      show();
    },
    stExplorer() { const l = top(); if (l && l.lesson != null) A.closeLayer(l); openExplorer(); },
    exShape(el) { Ex.shape = el.dataset.s; exShapes(); exDraw(); },
    exStyle(el) { Ex.style = el.dataset.s; Ex.shape = SHAPES[Ex.style][0][0]; exShapes(); exDraw(); },
    exColor(el) {
      Ex.color = el.dataset.c;
      if (Ex.layer) Ex.layer.el.querySelectorAll('#exColors .swatch').forEach(s => s.classList.toggle('on', s.dataset.c === Ex.color));
      exDraw();
    },
    stLesson(el) { const i = +el.dataset.i; if (i >= 0 && i < LESSONS.length) openLesson(i); },
  });

  window.Studio = { ideasFor, openStudio, openExplorer, openLesson, zoom, LESSONS };
})();
