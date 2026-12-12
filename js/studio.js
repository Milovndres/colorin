/* Colorín · estudio de arte: ideas de color, dónde van las sombras, antes y después,
   y una luz que se puede mover alrededor de muchas figuras (también las propias). Usa el motor de art.js.
   Las lecciones y la pestaña "Aprender" están en learn.js; la review, en review.js. */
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
  const St = { layer: null, bookId: null, n: 0, tab: 'ideas', ang: 135, seed: 1, fav: -1, an: null, anKey: '', ideas: null, token: 0, brush: null };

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
    Object.assign(St, { bookId, n, tab: tab || 'ideas', seed: idea.seed || 1, ang: idea.ang != null ? idea.ang : 135, fav: idea.fav != null ? idea.fav : -1, ideas: null, brush: null });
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
    if (St.edits && Object.keys(St.edits).length && St.anKey) { idea.edits = St.edits; idea.key = St.anKey; idea.v = Art.VERSION; }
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
      const edits = saved.edits && saved.key === St.anKey && saved.seed === St.seed && saved.v === Art.VERSION ? saved.edits : null;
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
  const brushOf = (x, i) => (St.brush && St.brush.i === i ? x.brushes.find(b => b.c === St.brush.c) || null : null);
  function hintText(x, i) {
    const b = brushOf(x, i);
    return b ? `🖌️ Toca una zona para pintarla de ${esc(b.name.replace(' (sin pintar)', ''))}` : '👆 Toca una zona para cambiarle el color';
  }
  function brushHTML(x, i) {
    const cur = brushOf(x, i);
    return x.brushes.map(b => `<button class="br-dot ${cur && cur.c === b.c ? 'on' : ''}" style="background:${b.hex}" data-act="stBrush" data-i="${i}" data-c="${b.c}" aria-label="Pincel ${esc(b.name)}"></button>`).join('');
  }
  function ideaCard(x, i) {
    const edited = St.edits && St.edits[i] && Object.keys(St.edits[i]).length;
    return `<div class="idea-card ${St.fav === i ? 'fav' : ''}" id="stCard${i}">
      <div class="idea-top"><div><div class="idea-name">${esc(x.name)}</div><div class="idea-sub">${esc(x.style)}</div></div>
        <div class="idea-btns"><button class="fav-btn" data-act="stZoom" data-i="${i}" aria-label="Ver en grande">🔍</button>
        <button class="fav-btn" data-act="stFav" data-i="${i}" aria-label="Me gusta">${St.fav === i ? '💖' : '🤍'}</button></div></div>
      <div class="art-frame paintable" id="stImg${i}" data-act="stPaint" data-i="${i}"><span class="paint-hint" id="stHint${i}">${hintText(x, i)}</span></div>
      <div class="brush-row" id="stBr${i}"><span class="br-lbl">🖌️ Pincel: elige un color y toca una zona</span>${brushHTML(x, i)}</div>
      <div class="sw-list" id="stSw${i}">${swatchHTML(x)}</div>
      <div class="sw-help"><span class="sw-dot" style="background:#f5a3c0"></span> color <span class="sw-sh" style="background:${Art.shadeHex('#f5a3c0', Art.STYLES.media, Art.STYLES.media.tone)}"></span> tono para la medialuna de sombra<br>En las zonas grandes, usa el mismo lápiz pero más suavecito.</div>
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
  const Ex = { layer: null, style: 'kawaii', shape: 'sphere', ang: 135, elev: 42, zones: true, color: '#F49AC1', pending: false, again: false,
    fig: null, figStyle: 'kawaii', figs: new Map() };
  const SHAPES = {
    kawaii: [['sphere', 'Burbuja'], ['heart', 'Corazón'], ['star', 'Estrella'], ['cloud', 'Nube'], ['drop', 'Gotita'], ['mushroom', 'Hongo'], ['cupcake', 'Cupcake'],
      ['ghost', 'Fantasmita'], ['cat', 'Gatito'], ['flower', 'Flor'], ['bunny', ''], ['bear', '']],
    real: [['sphere', 'Esfera'], ['egg', 'Huevo'], ['cube', 'Cubo'], ['cylinder', 'Cilindro'], ['cone', 'Cono'], ['pyramid', 'Pirámide'], ['torus', 'Dona']],
  };
  const shapeName = (k, l) => (k === 'bunny' ? Store.settings.bunny : k === 'bear' ? Store.settings.bear : l);
  const EX_COLORS = ['#F49AC1', '#9FD3F5', '#A7E3C1', '#FFD27A', '#C8B3F5'];

  function openExplorer(shape, style) {
    if (style && SHAPES[style]) Ex.style = style;
    if (shape) { Ex.shape = shape; if (Ex.style === 'mine') Ex.style = 'kawaii'; }
    if (Ex.style !== 'mine' && !SHAPES[Ex.style].some(x => x[0] === Ex.shape)) Ex.shape = SHAPES[Ex.style][0][0];
    Ex.layer = A.openLayer(`<div class="ov-top"><button class="icon-btn" data-act="stClose" aria-label="Cerrar">${A.ICON.close}</button>
        <div class="title">Luz y sombras<small>Mueve el sol con el dedo</small></div><div style="width:44px"></div></div>
      <div class="st-body">
        <div class="seg-tabs" id="exStyle"></div>
        <div class="chips" id="exShapes"></div>
        <div class="exp-wrap"><canvas id="exCanvas" class="exp-canvas" aria-label="Escena con luz y sombras"></canvas><div class="exp-hint hidden" id="exHint"></div></div>
        <div class="fig-bar hidden" id="exFigBar">
          <div class="seg-mini" id="exFigStyle"></div>
          <span class="fig-btns"><button class="btn small soft" data-act="exEditFig">✂️ Recortar</button><button class="btn small ghost" data-act="exDelFig">🗑️ Borrar</button></span>
        </div>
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
    if (Ex.fig && !Store.figs.some(f => f.id === Ex.fig)) Ex.fig = null;
    exShapes();
    if (Ex.style === 'mine' && Ex.fig) exSelectFig(Ex.fig);
    else requestAnimationFrame(exDraw);
  }
  function exShapes() {
    const el = Ex.layer && Ex.layer.el;
    if (!el) return;
    $('#exStyle', el).innerHTML = [['kawaii', '✨ Kawaii'], ['real', '📐 Realista'], ['mine', '📷 Mis figuras']]
      .map(([k, l]) => `<button class="${Ex.style === k ? 'on' : ''}" data-act="exStyle" data-s="${k}">${l}</button>`).join('');
    const box = $('#exShapes', el), mine = Ex.style === 'mine';
    if (mine) {
      box.className = 'fig-strip';
      box.innerHTML = `<button class="fig-add" data-act="exAddFig"><b>＋</b>Subir figura</button>` +
        Store.figs.map(f => `<button class="fig-thumb ${Ex.fig === f.id ? 'on' : ''}" data-act="exFig" data-id="${esc(f.id)}" aria-label="Mi figura"><img src="${esc(Platform.photo(f.id, true))}" alt="" loading="lazy"></button>`).join('');
    } else {
      box.className = 'chips';
      box.innerHTML = SHAPES[Ex.style].map(([k, l]) => `<button class="chip ${Ex.shape === k ? 'on' : ''}" data-act="exShape" data-s="${k}">${esc(shapeName(k, l))}</button>`).join('');
      const on = box.querySelector('.chip.on');
      if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest', inline: 'center' });
    }
    const colored = !mine && (Ex.style === 'real' || Ex.shape === 'sphere');
    $('#exColors', el).style.visibility = colored ? '' : 'hidden';
    $('#exFigBar', el).classList.toggle('hidden', !(mine && Ex.fig));
    $('#exFigStyle', el).innerHTML = [['kawaii', '✨ Sombra suave'], ['real', '📐 Sombra marcada']]
      .map(([k, l]) => `<button class="${Ex.figStyle === k ? 'on' : ''}" data-act="exFigStyle" data-s="${k}">${l}</button>`).join('');
    const hint = $('#exHint', el);
    if (mine && !Ex.fig) { hint.innerHTML = '📷 Sube una foto de tu figura:<br>un dibujo, un juguete, una fruta…'; hint.classList.remove('hidden'); }
    else if (!mine) hint.classList.add('hidden');
  }
  function exDraw() {
    if (!Ex.layer) return;
    if (Ex.pending) { Ex.again = true; return; } // se dibuja al terminar el dibujo en curso (así no se pierde el último movimiento)
    Ex.pending = true;
    requestAnimationFrame(async () => {
      try {
        const cv = Ex.layer && $('#exCanvas', Ex.layer.el);
        if (cv) {
          if (Ex.style === 'mine') {
            const f = Ex.fig && Ex.figs.get(Ex.fig);
            await Art.scene(cv, f ? 'fig' : 'empty', Ex.ang, Ex.elev, Ex.zones, null, Ex.figStyle, f || null);
          } else await Art.scene(cv, Ex.shape, Ex.ang, Ex.elev, Ex.zones, Ex.color, Ex.style);
        }
        exTip();
      } catch (e) { console.error(e); }
      Ex.pending = false;
      if (Ex.again) { Ex.again = false; exDraw(); }
    });
  }
  /* prepara (una sola vez) una figura propia: la separa del fondo y le calcula su volumen */
  async function exSelectFig(id, fresh) {
    Ex.fig = id;
    exShapes();
    const el = Ex.layer && Ex.layer.el;
    if (!el) return;
    const hint = $('#exHint', el);
    if (!Ex.figs.has(id)) { hint.textContent = '✨ Preparando tu figura…'; hint.classList.remove('hidden'); }
    try {
      if (!Ex.figs.has(id)) {
        const img = await Art.loadImage(await Platform.photoFull(id));
        const f = await Art.figureFromImage(img);
        Ex.figs.set(id, f);
        if (fresh && f.edge > 0.22) A.toast('Tip: con un fondo liso y la figura completa sale mejor ✨', 3800);
      }
      if (Ex.fig !== id || !Ex.layer) return;
      hint.classList.add('hidden');
      exDraw();
    } catch (e) {
      if (!e || !e.figure) console.error(e);
      if (fresh) Store.removeFig(id);
      if (Ex.fig === id) Ex.fig = null;
      if (!Ex.layer) return;
      exShapes();
      exDraw();
      A.choose({
        char: Chars.bear({ expr: 'sleepy' }),
        title: 'No pude separar la figura del fondo 😿',
        text: 'Prueba con otra foto: la figura <b>completa</b>, sobre un <b>fondo liso y claro</b> (una hoja blanca o una mesa sin dibujos) y con buena luz.',
        buttons: [{ label: '📷 Elegir otra foto', value: true, run: () => Act.exAddFig() }, { label: 'Ahora no', value: false, cls: 'ghost' }],
      });
    }
  }
  function exTip() {
    const t = Ex.layer && $('#exTip', Ex.layer.el);
    if (!t) return;
    const ln = Art.lightName(Ex.ang);
    const below = Math.sin(Ex.ang * Math.PI / 180) * Math.cos(Ex.elev * Math.PI / 180) <= 0.06;
    const high = Ex.elev > 55;
    const ground = below ? 'con la luz desde abajo no cae sombra al suelo 🙃 ¡sube el sol!' : `cae hacia el lado contrario de la luz. ${high ? 'Con luz alta es cortita.' : 'Con luz baja es más larga.'}`;
    const head = `<p>☀️ La luz viene de <b>${ln.from}</b>${high ? ' y está alta' : Ex.elev < 28 ? ' y está bajita' : ''}.</p>`;
    if (Ex.style === 'mine') {
      t.innerHTML = Ex.fig ? `${head}
        <ul>
          <li><b>Sombra propia</b>: el lado <b>${ln.shadowSide}</b> de tu figura queda más oscuro.</li>
          <li><b>Sombra en el suelo</b>: tiene la forma de tu figura y ${ground}</li>
          <li>Mueve el sol y fíjate cómo cambian las dos sombras a la vez: eso mismo es lo que hay que pintar.</li>
        </ul>` : `<p>📷 <b>Prueba la luz con tus propias figuras.</b></p>
        <ul>
          <li>Sirve un dibujo tuyo, un peluche, una taza, una fruta… lo que quieras pintar.</li>
          <li>Ponlo sobre un <b>fondo liso y claro</b> (una hoja blanca) y que se vea completo.</li>
          <li>La foto se guarda solo en tu teléfono.</li>
        </ul>`;
      return;
    }
    if (Ex.style === 'kawaii') {
      t.innerHTML = `${head}
        <ul>
          <li><b>Medialuna de sombra</b>: suave y de color (lila, rosado o un tono más oscuro), en el lado <b>${ln.shadowSide}</b>.</li>
          <li><b>Brillito</b>: un puntito o curvita blanca del lado de la luz.</li>
          <li><b>Ojitos y boca</b>: nunca se sombrean alrededor.</li>
          <li><b>Sombra en el suelo</b>: lila, suave y con la forma de la figura; ${ground}</li>
        </ul>`;
      return;
    }
    t.innerHTML = `${head}
      <ul>
        <li><b>Brillo</b>: el punto más claro, del lado que mira a la luz.</li>
        <li><b>Sombra propia</b>: el lado <b>${ln.shadowSide}</b> de la forma, que no recibe luz.</li>
        <li><b>Luz reflejada</b>: un borde apenas más claro dentro de la sombra (la luz rebota en el suelo).</li>
        <li><b>Sombra proyectada</b>: ${ground}</li>
      </ul>`;
  }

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
    stMore() { St.seed++; St.fav = -1; St.edits = {}; St.brush = null; saveIdea(); show(); },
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
      const brush = brushOf(x, i);
      const changed = Art.recolor(St.an, x, l, brush ? brush.c : null);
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
      if (!brush) el.classList.add('painted');
    },
    /* elegir (o soltar) un color del pincel: después cada toque pinta con ese color */
    stBrush(el) {
      const i = +el.dataset.i, c = +el.dataset.c, x = St.ideas && St.ideas[i];
      if (!x || !St.layer) return;
      St.brush = St.brush && St.brush.i === i && St.brush.c === c ? null : { i, c };
      St.ideas.forEach((y, k) => {
        const row = $('#stBr' + k, St.layer.el), hint = $('#stHint' + k, St.layer.el), frame = $('#stImg' + k, St.layer.el);
        if (row) row.innerHTML = '<span class="br-lbl">🖌️ Pincel: elige un color y toca una zona</span>' + brushHTML(y, k);
        if (hint) hint.innerHTML = hintText(y, k);
        if (frame) frame.classList.toggle('painted', !brushOf(y, k) && frame.classList.contains('painted'));
      });
      Platform.haptic('light');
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
    stCrop() { if (window.Editor) Editor.forBefore(St.bookId, St.n, () => { St.an = null; show(); }); },
    stExplorer(el) { openExplorer(el && el.dataset ? el.dataset.shape || null : null, el && el.dataset ? el.dataset.style || null : null); },
    exShape(el) { Ex.shape = el.dataset.s; exShapes(); exDraw(); },
    exStyle(el) {
      Ex.style = el.dataset.s;
      if (Ex.style === 'mine') {
        if (!Ex.fig && Store.figs.length) { exSelectFig(Store.figs[0].id); return; }
        exShapes();
        if (Ex.fig) exSelectFig(Ex.fig); else exDraw();
        return;
      }
      Ex.shape = SHAPES[Ex.style][0][0];
      exShapes(); exDraw();
    },
    async exAddFig() {
      const ids = await A.pickPhotos(false);
      if (!ids.length) return;
      ids.slice(1).forEach(id => Platform.del(id));
      Store.addFig(ids[0]);
      if (!Ex.layer) return;
      Ex.style = 'mine';
      exSelectFig(ids[0], true);
    },
    exFig(el) { exSelectFig(el.dataset.id); },
    exEditFig() {
      const old = Ex.fig;
      if (!old || !window.Editor) return;
      Editor.forFig(old, id => { Ex.figs.delete(old); if (Ex.layer) exSelectFig(id); });
    },
    exFigStyle(el) { Ex.figStyle = el.dataset.s; exShapes(); exDraw(); },
    async exDelFig() {
      const id = Ex.fig;
      if (!id) return;
      const ok = await A.ask({ title: '¿Borrar esta figura?', text: 'Se quita de "Mis figuras". Tus libros y páginas no cambian.', ok: 'Sí, borrar', danger: true });
      if (!ok) return;
      Ex.figs.delete(id);
      Store.removeFig(id);
      if (Ex.fig === id) Ex.fig = null;
      exShapes(); exDraw();
    },
    exColor(el) {
      Ex.color = el.dataset.c;
      if (Ex.layer) Ex.layer.el.querySelectorAll('#exColors .swatch').forEach(s => s.classList.toggle('on', s.dataset.c === Ex.color));
      exDraw();
    },
  });

  window.Studio = { ideasFor, openStudio, openExplorer, zoom };
})();
