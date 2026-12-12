/* Colorín · lógica de pantallas, sorteos, fotos y progreso */
(function () {
  'use strict';

  /* =================== utilidades =================== */
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.prototype.slice.call((r || document).querySelectorAll(s));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const trunc = (s, n) => (s.length > n ? s.slice(0, n - 1).trim() + '…' : s);
  const pctStr = x => (x > 0 && x < 0.01 ? '<1%' : Math.round(x * 100) + '%');
  const heroNum = x => (x > 0 && x < 0.01 ? '&lt;1' : String(Math.round(x * 100)));
  /* reparte 100% entre las partes: la primera (terminadas) redondea igual que la cifra grande,
     el resto por mayor residuo, para que las etiquetas sumen 100 */
  function partPcts(vals, total) {
    const raw = vals.map(v => v / total * 100);
    const out = raw.map(Math.floor);
    out[0] = Math.round(raw[0]);
    let left = 100 - out.reduce((a, b) => a + b, 0);
    const order = raw.map((r, i) => [r - Math.floor(r), i]).filter(x => x[1] > 0).sort((a, b) => b[0] - a[0]);
    for (let k = 0; left > 0 && order.length; k = (k + 1) % order.length, left--) out[order[k][1]]++;
    return out.map((v, i) => (vals[i] > 0 && v === 0 ? '<1%' : v + '%'));
  }
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

  function randInt(n) {
    if (n <= 1) return 0;
    const buf = new Uint32Array(1);
    const limit = Math.floor(0x100000000 / n) * n;
    let x;
    do { crypto.getRandomValues(buf); x = buf[0]; } while (x >= limit);
    return x % n;
  }

  const DAY = 86400000;
  function rel(ts) {
    if (!ts) return '';
    const a = new Date(); a.setHours(0, 0, 0, 0);
    const b = new Date(ts); b.setHours(0, 0, 0, 0);
    const days = Math.round((a - b) / DAY);
    if (days <= 0) return 'hoy';
    if (days === 1) return 'ayer';
    if (days < 7) return `hace ${days} días`;
    return 'el ' + new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short' }).format(ts);
  }
  function greeting() {
    const h = new Date().getHours();
    return h < 5 ? '¡Buenas noches' : h < 12 ? '¡Buenos días' : h < 20 ? '¡Buenas tardes' : '¡Buenas noches';
  }
  function mix(hexA, hexB, t) {
    const p = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
    const a = p(hexA), b = p(hexB);
    return '#' + a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0')).join('');
  }

  /* =================== íconos =================== */
  const sv = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICON = {
    home: sv('<path d="M4 11.5 12 5l8 6.5"/><path d="M6.5 10v8.5A1.5 1.5 0 0 0 8 20h8a1.5 1.5 0 0 0 1.5-1.5V10"/><path d="M10.2 20v-4.6h3.6V20"/>'),
    books: sv('<rect x="4" y="4.5" width="4.5" height="15" rx="1.2"/><rect x="9.8" y="4.5" width="4.5" height="15" rx="1.2"/><path d="m15.8 6.2 3.4-.9 3 13.4-3.4.9z"/>'),
    chart: sv('<path d="M5 20v-7"/><path d="M12 20V5"/><path d="M19 20v-10"/><path d="M3 20h18"/>'),
    gear: sv('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/>'),
    learn: sv('<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.3 0 1.9-.8 1.9-1.7 0-.9-.6-1.3-.6-2.1 0-1 .8-1.7 1.8-1.7h1.7a3.9 3.9 0 0 0 3.9-3.9C20.7 7 16.9 3.5 12 3.5z"/><circle cx="7.6" cy="11.4" r="1.1"/><circle cx="10" cy="7.6" r="1.1"/><circle cx="14.6" cy="7.6" r="1.1"/>'),
    back: sv('<path d="M15 5l-7 7 7 7"/>'),
    left: sv('<path d="M15 5l-7 7 7 7"/>'),
    right: sv('<path d="M9 5l7 7-7 7"/>'),
    edit: sv('<path d="M4 20l4.2-1 10.4-10.4a2.1 2.1 0 0 0-3-3L5.2 16z"/><path d="M13.5 7.5l3 3"/>'),
    close: sv('<path d="M6 6l12 12M18 6 6 18"/>'),
  };

  /* =================== estado de la interfaz =================== */
  const UI = {
    tab: 'home', stack: [], sheet: null, overlay: null, dialog: null, busyOn: false,
    filters: {}, scrolls: {}, anim: null, layers: [],
    ob: { step: 0, name: '', count: 3, names: [], pages: [] },
  };

  /* =================== portadas y piezas =================== */
  function coverArt(b) {
    const W = 'rgba(255,255,255,.88)';
    const m = b.color % 4;
    if (m === 0) return `<svg viewBox="0 0 100 100" aria-hidden="true">${Chars.heart(50, 50, 21, W)}</svg>`;
    if (m === 1) return `<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M50 16 L60 39 L85 41 L66 57 L72 82 L50 69 L28 82 L34 57 L15 41 L40 39 Z" fill="${W}" stroke="${W}" stroke-width="7" stroke-linejoin="round"/></svg>`;
    if (m === 2) {
      let p = '';
      for (let i = 0; i < 5; i++) { const a = (i * 72 - 90) * Math.PI / 180; p += `<circle cx="${(50 + Math.cos(a) * 19).toFixed(1)}" cy="${(50 + Math.sin(a) * 19).toFixed(1)}" r="15" fill="${W}"/>`; }
      return `<svg viewBox="0 0 100 100" aria-hidden="true">${p}<circle cx="50" cy="50" r="11" fill="rgba(255,255,255,.55)"/></svg>`;
    }
    return `<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M27 70a15 15 0 0 1 1-30 19 19 0 0 1 36-7 15 15 0 0 1 9 37z" fill="${W}"/></svg>`;
  }

  function coverHTML(b, o) {
    o = o || {};
    const c = Store.cover(b), last = Store.lastPhoto(b), s = Store.stats(b);
    const inner = last
      ? `<img src="${esc(Platform.photo(last.id, true))}" alt="" loading="lazy" onerror="this.remove()">`
      : `<div class="cover-art">${coverArt(b)}</div>`;
    const pct = o.pct && s.known ? `<span class="cover-pct">${pctStr(s.pct)}</span>` : '';
    const title = o.title && !last ? `<span class="cover-title">${esc(b.name)}</span>` : '';
    return `<div class="cover" style="background:${c.bg}">${inner}${pct}${title}</div>`;
  }

  function segbar(s) {
    if (!s.total) return '';
    const parts = [['done', s.done, 'Terminadas'], ['wip', s.wip, 'Coloreando'], ['todo', s.avail, 'Por pintar']].filter(p => p[1] > 0);
    const pc = s.done > 0 ? partPcts(parts.map(p => p[1]), s.total) : partPcts([0].concat(parts.map(p => p[1])), s.total).slice(1);
    const aria = parts.map((p, i) => `${p[2]}: ${p[1]} (${pc[i]})`).join(', ');
    return `<div class="segbar" role="img" aria-label="${esc(aria)}">${parts.map((p, i) =>
      `<div class="seg ${p[0]}" style="flex:${p[1]} 1 0px" title="${p[2]}: ${p[1]} de ${s.total}"><span class="lbl">${pc[i]}</span></div>`).join('')}</div>`;
  }

  function thinbar(s) {
    if (!s.total) return '<div class="thinbar"></div>';
    const w = v => (v / s.total * 100).toFixed(2) + '%';
    return `<div class="thinbar" role="img" aria-label="${s.done} terminadas, ${s.wip} coloreando, ${s.avail} por pintar">${s.done ? `<div class="seg done" style="width:${w(s.done)}"></div>` : ''}${s.wip ? `<div class="seg wip" style="width:${w(s.wip)}"></div>` : ''}</div>`;
  }

  function legend(s) {
    return `<div class="legend">
      <span><i style="background:var(--done)"></i>Terminadas <b>${s.done}</b></span>
      <span><i style="background:var(--wip)"></i>Coloreando <b>${s.wip}</b></span>
      <span><i style="background:var(--track);box-shadow:inset 0 0 0 1.5px #efc7d7"></i>Por pintar <b>${s.avail}</b></span>
      ${s.skip ? `<span>Omitidas <b>${s.skip}</b></span>` : ''}</div>`;
  }

  /* oculta las etiquetas que no caben dentro de su bloque (se mide, no se adivina) */
  function fitLabels(root) {
    $$('.segbar .seg', root).forEach(seg => {
      const lbl = $('.lbl', seg);
      if (!lbl) return;
      lbl.classList.remove('off');
      if (lbl.offsetWidth + 14 > seg.clientWidth) lbl.classList.add('off');
    });
  }

  const STATE = {
    avail: { label: 'Por pintar', ico: '⚪' },
    wip: { label: 'Coloreando', ico: '🖍️' },
    done: { label: 'Terminada', ico: '💖' },
    skip: { label: 'Omitida', ico: '🚫' },
  };

  /* =================== pantallas =================== */
  const Screens = {};

  Screens.home = function () {
    const st = Store.settings, t = Store.totals(), wips = Store.wipList();
    const recent = Store.photoItems().sort((a, b) => b.t - a.t).slice(0, 12);
    const today = new Intl.DateTimeFormat('es', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());

    const wipHTML = wips.length
      ? `<div class="card list">${wips.map(w => {
        const c = Store.cover(w.book);
        const attrs = `data-book="${w.book.id}" data-n="${w.n}"`;
        return `<div class="wip-item">
            <button class="wip-badge" style="background:${c.bg};color:${c.ink};border:0" data-act="page" ${attrs} aria-label="Abrir página ${w.n}"><small>pág.</small><b>${w.n}</b></button>
            <div class="wip-info" data-act="page" ${attrs}><div class="t ellipsis">${esc(w.book.name)}</div><div class="s">🖍️ La empezaste ${rel(w.rec.start || w.rec.t)}</div></div>
            <div class="wip-actions">
              <button class="round-btn" data-act="addPhoto" ${attrs} aria-label="Subir foto">📷</button>
              <button class="round-btn lav" data-act="finish" ${attrs} aria-label="Marcar terminada">✓</button>
              <button class="round-btn mint" data-act="stIdeas" ${attrs} aria-label="Ideas de colores">🎨</button>
            </div></div>`;
      }).join('')}</div>`
      : `<div class="card empty">${Chars.bear({ expr: 'sleepy' })}<p>Aún no estás pintando ninguna página.<br><b>¡Sortea una!</b> 🎲</p></div>`;

    let progressHTML;
    if (!t.books) {
      progressHTML = `<div class="card empty">${Chars.bunny({ expr: 'sparkle' })}<p>Agrega tus libros para empezar. <b>📚</b></p></div>`;
    } else if (!t.known) {
      progressHTML = `<div class="card empty">${Chars.bunny({ expr: 'wink' })}<p>Cuando sortees o abras un libro te preguntaré cuántas páginas tiene y aquí verás tu avance.</p></div>`;
    } else {
      progressHTML = `<button class="card" data-act="tab" data-tab="progress" style="display:block;width:100%;border:0;text-align:left">
          <div style="display:flex;align-items:baseline;justify-content:space-between;gap:10px">
            <div><div class="fig-label">Progreso total</div><div style="font-weight:900;font-size:34px;line-height:1.1">${pctStr(t.pct)}</div></div>
            <div class="muted tiny" style="text-align:right">${t.done} de ${t.total} páginas<br>terminadas</div>
          </div>
          <div style="margin-top:10px">${thinbar({ total: t.total, done: t.done, wip: t.wip, avail: t.avail })}</div>
        </button>`;
    }

    const recentHTML = recent.length
      ? `<div class="section-title">Tus últimas obras</div><div class="strip">${recent.map((p, i) =>
        `<button class="polaroid" data-act="viewRecent" data-i="${i}"><img src="${esc(Platform.photo(p.id, true))}" alt="Página ${p.n}" loading="lazy" onerror="this.style.visibility='hidden'"><div class="cap ellipsis">Pág. ${p.n}<span class="ellipsis">${esc(p.book.name)}</span></div></button>`).join('')}</div>`
      : '';

    return `<div class="screen">
      <div class="hello"><h1>${st.name ? `${greeting()}, <span class="nowrap">${esc(st.name)}! ${Chars.flower(24)}</span>` : `${greeting()}! ${Chars.flower(24)}`}</h1><div class="date">${esc(today)}</div></div>
      <div class="hero">
        <div class="hero-chars">${Chars.bunny({ body: true, item: 'pencil' })}<svg class="float-heart" viewBox="0 0 40 40" aria-hidden="true">${Chars.heart(20, 21, 10, '#ff6f9f')}</svg>${Chars.bear({ body: true, arms: 'wave' })}</div>
        <div class="bubble">¿Qué pintamos hoy?</div>
        <button class="btn big block" data-act="raffle">🎲 ¡Sortear qué pintar!</button>
      </div>
      <div class="section-title">Coloreando ahora</div>
      ${wipHTML}
      <div class="section-title">Tu progreso ${t.known ? '<button class="link" data-act="tab" data-tab="progress">Ver gráficos</button>' : ''}</div>
      ${progressHTML}
      ${recentHTML}
    </div>`;
  };

  Screens.books = function () {
    const books = Store.books;
    const cards = books.map(b => {
      const s = Store.stats(b);
      return `<button class="book-card" data-act="openBook" data-book="${b.id}">
        ${coverHTML(b, { pct: true })}
        <div class="bname">${esc(b.name)}</div>
        ${s.known ? `${thinbar(s)}<div class="bmeta">${s.done} de ${s.total} terminadas${s.complete ? ' · ¡completo! 🎉' : ''}</div>` : '<div class="bmeta">📏 Falta el nº de páginas</div>'}
      </button>`;
    }).join('');
    return `<div class="screen">
      <div class="topbar"><h1>Mis libros</h1><button class="btn small" data-act="addBook">＋ Agregar</button></div>
      ${books.length
        ? `<div class="books-grid">${cards}<button class="add-card" data-act="addBook"><span class="plus">＋</span>Agregar libro</button></div>
           <p class="muted tiny center" style="margin-top:18px">Toca un libro para abrirlo y ver tus páginas 📖</p>`
        : `<div class="card empty-big">${Chars.bunny({ body: true, arms: 'hold', item: 'book', expr: 'sparkle' })}<h3>Aún no tienes libros</h3><p>Agrega tus libros para colorear y empecemos a sortear.</p><button class="btn block" data-act="addBook">＋ Agregar mi primer libro</button></div>`}
    </div>`;
  };

  Screens.book = function (id) {
    const b = Store.book(id);
    if (!b) { UI.stack.pop(); return Screens[UI.tab](); }
    const s = Store.stats(b);
    const head = `<div class="topbar">
        <button class="icon-btn" data-act="back" aria-label="Volver">${ICON.back}</button>
        <h1 class="ellipsis">${esc(b.name)}</h1>
        <button class="icon-btn" data-act="editBook" data-book="${b.id}" aria-label="Editar libro">${ICON.edit}</button>
      </div>`;

    if (!s.known) {
      return `<div class="screen">${head}
        <div class="card ask-pages pad-lg">
          ${Chars.bunny({ body: true, arms: 'hold', item: 'book', expr: 'sparkle' })}
          <h3 style="font-size:21px;margin:6px 0">¿Cuántas páginas tiene este libro?</h3>
          <p class="muted" style="margin:0 0 14px">Solo te lo pregunto una vez y lo recuerdo para siempre 💕</p>
          <input class="input num" id="bookPages" type="number" inputmode="numeric" min="1" max="5000" placeholder="0" data-enter="bookPagesBtn" style="max-width:190px;margin:0 auto 14px;display:block">
          <button class="btn block" id="bookPagesBtn" data-act="savePages" data-book="${b.id}">Guardar</button>
        </div></div>`;
    }

    const f = UI.filters[b.id] || 'all';
    const counts = { all: b.pages, avail: s.avail, wip: s.wip, done: s.done };
    const chips = [['all', 'Todas'], ['avail', 'Por pintar'], ['wip', 'Coloreando'], ['done', 'Terminadas']]
      .map(([k, l]) => `<button class="chip ${f === k ? 'on' : ''}" data-act="filter" data-book="${b.id}" data-f="${k}">${l} <span class="n">${counts[k]}</span></button>`).join('');

    let tiles = '';
    for (let n = 1; n <= b.pages; n++) {
      const r = Store.rec(b, n), st = Store.state(b, n);
      if (f !== 'all' && st !== f) continue;
      const ph = r && r.ph.length ? r.ph[r.ph.length - 1] : null;
      const bf = !ph && r && r.before ? r.before : null;
      const ico = st === 'wip' ? '<span class="pg-ico">🖍️</span>' : (st === 'done' && !ph ? '<span class="pg-ico">✓</span>' : (bf ? '<span class="pg-ico">✏️</span>' : ''));
      const img = ph ? `<img src="${esc(Platform.photo(ph.id, true))}" alt="" loading="lazy" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover" onerror="this.remove()">`
        : bf ? `<img class="pg-before" src="${esc(Platform.photo(bf.id, true))}" alt="" loading="lazy" onerror="this.remove()">` : '';
      tiles += `<button class="pg s-${st}${ph ? ' has-photo' : ''}${bf ? ' has-before' : ''}" data-act="page" data-book="${b.id}" data-n="${n}" aria-label="Página ${n}: ${STATE[st].label}">${img}<span class="pg-n">${n}</span>${ico}</button>`;
    }
    if (!tiles) tiles = `<div class="card empty" style="grid-column:1/-1">${Chars.bunny({ expr: 'wink' })}<p>No hay páginas en este grupo todavía.</p></div>`;

    return `<div class="screen${UI.anim === 'book' ? ' book-open' : ''}">${head}
      <div class="card">
        <div class="book-summary">${coverHTML(b)}
          <div class="info"><div class="fig-label">Terminado</div><div class="hero-fig">${heroNum(s.pct)}<small>%</small></div><div class="fig-sub">${s.done} de ${s.total} páginas${s.complete ? ' · ¡completo! 🎉' : ''}</div></div>
        </div>
        ${segbar(s)}
        ${legend(s)}
        <button class="btn big block" style="margin-top:16px" data-act="rafflePage" data-book="${b.id}" ${s.avail ? '' : 'disabled'}>🎲 Sortear página</button>
        <div class="btn-row" style="margin-top:12px">
          <button class="btn soft" data-act="flip" data-book="${b.id}" ${s.photos ? '' : 'disabled'}>📖 Hojear</button>
          <button class="btn lav" data-act="bulk" data-book="${b.id}">📷 Subir fotos</button>
        </div>
        <p class="tiny muted" style="margin:10px 2px 0">¿Ya tenías páginas pintadas? Con <b>Subir fotos</b> eliges varias fotos y les pones su número de página.</p>
      </div>
      <div class="chips">${chips}</div>
      <div class="pages-grid">${tiles}</div>
      <p class="muted tiny center" style="margin-top:16px">Toca una página para subirle fotos o cambiar su estado.</p>
    </div>`;
  };

  Screens.progress = function () {
    const t = Store.totals();
    if (!t.books || !t.known) {
      return `<div class="screen"><div class="topbar"><h1>Tu progreso</h1></div>
        <div class="card empty-big">${Chars.bear({ body: true, arms: 'hold', item: 'heart', expr: 'love' })}<h3>Aquí verás tus gráficos</h3>
        <p>${t.books ? 'Cuando un libro tenga su número de páginas, aquí aparecerá tu avance.' : 'Agrega tus libros y empieza a colorear.'}</p>
        <button class="btn block" data-act="tab" data-tab="books">📚 Ir a mis libros</button></div></div>`;
    }
    const all = { total: t.total, done: t.done, wip: t.wip, avail: t.avail, skip: 0 };
    const rows = Store.books.map(b => {
      const s = Store.stats(b), c = Store.cover(b);
      return `<button class="meter-row" data-act="openBook" data-book="${b.id}">
        <div class="meter-head"><span class="dot" style="background:${c.bg}"></span><span class="name ellipsis">${esc(b.name)}</span><span class="pct">${s.known ? pctStr(s.pct) : '—'}</span></div>
        ${s.known ? thinbar(s) : ''}
        <div class="meter-foot">${s.known ? `${s.done} de ${s.total} terminadas${s.wip ? ` · ${s.wip} coloreando` : ''}${s.complete ? ' · ¡completo! 🎉' : ''}` : 'Falta el número de páginas'}</div>
      </button>`;
    }).join('');

    return `<div class="screen">
      <div class="topbar"><h1>Tu progreso</h1></div>
      <div class="card pad-lg">
        <div class="fig-label">Progreso total · todos tus libros</div>
        <div class="hero-fig" style="margin-top:4px">${heroNum(t.pct)}<small>%</small></div>
        <div class="fig-sub">${t.done} de ${t.total} páginas terminadas</div>
        ${segbar(all)}
        ${legend(all)}
        ${t.unknown ? `<div class="note">📏 ${plural(t.unknown, 'libro aún no tiene', 'libros aún no tienen')} número de páginas, así que no ${t.unknown === 1 ? 'cuenta' : 'cuentan'} en el total.</div>` : ''}
      </div>
      <div class="tiles">
        <div class="tile"><div class="lab"><i style="background:var(--done)"></i>Terminadas</div><div class="val">${t.done}</div></div>
        <div class="tile"><div class="lab"><i style="background:var(--wip)"></i>Coloreando</div><div class="val">${t.wip}</div></div>
        <div class="tile"><div class="lab">📷 Fotos</div><div class="val">${t.photos}</div></div>
      </div>
      <div class="card">
        <h3>Por libro</h3>
        <p style="margin:2px 0 4px" class="muted tiny">Porcentaje de páginas terminadas en cada libro. Toca uno para abrirlo.</p>
        ${rows}
      </div>
    </div>`;
  };

  Screens.settings = function () {
    const st = Store.settings;
    return `<div class="screen">
      <div class="topbar"><h1>Ajustes</h1></div>
      <div class="card">
        <h3>Nombres 💕</h3>
        <p>Ponle nombre a la conejita y al osito: aparecen en los mensajitos de la app.</p>
        <div class="set-row">${Chars.bunny({})}<div class="field"><label for="setBunny">Nombre de la conejita</label><input class="input" id="setBunny" maxlength="24" value="${esc(st.bunny)}" placeholder="Conejita" data-set="bunny" autocomplete="off"></div></div>
        <div class="set-row">${Chars.bear({})}<div class="field"><label for="setBear">Nombre del osito</label><input class="input" id="setBear" maxlength="24" value="${esc(st.bear)}" placeholder="Osito" data-set="bear" autocomplete="off"></div></div>
        <div class="field" style="margin:14px 0 0"><label for="setName">Tu nombre (para saludarte)</label><input class="input" id="setName" maxlength="24" value="${esc(st.name)}" placeholder="Opcional" data-set="name" autocomplete="off"></div>
      </div>
      <div class="card">
        <h3>Copia de seguridad</h3>
        <p>Guarda todo (libros, páginas y fotos) en un archivo .zip, por ejemplo en Google Drive, iCloud o Archivos. Sirve para cambiar de teléfono, incluso de Android a iPhone o al revés.</p>
        <div class="btn-col">
          <button class="btn lav block" data-act="export">💾 Guardar copia</button>
          <button class="btn soft block" data-act="import">📂 Restaurar una copia</button>
        </div>
      </div>
      <div class="card">
        <h3>¿Cómo funciona?</h3>
        <ul class="howto" style="margin-top:10px">
          <li><span class="pill s-avail">⚪ Por pintar</span><span>Participa en el sorteo.</span></li>
          <li><span class="pill s-wip">🖍️ Coloreando</span><span>La confirmaste en el sorteo. Ya no vuelve a salir.</span></li>
          <li><span class="pill s-done">💖 Terminada</span><span>Tiene foto (o la marcaste lista). Cuenta en tu progreso.</span></li>
          <li><span class="pill s-skip">🚫 Omitida</span><span>Páginas que no se pintan. No salen ni cuentan.</span></li>
        </ul>
      </div>
      <div class="card">
        <h3>Empezar de cero</h3>
        <p>Borra todos los libros, páginas y fotos guardadas en la app.</p>
        <button class="btn danger block" data-act="resetAll">🗑️ Borrar todo</button>
      </div>
      <div class="about"><span style="display:inline-flex;gap:2px">${Chars.bunny({ expr: 'wink' })}${Chars.bear({ expr: 'happy' })}</span><br>Colorín ${esc(Platform.version())} para ${Platform.platformName()} · hecho con 💕<br>Fuentes Nunito y Fredoka (SIL Open Font License)</div>
    </div>`;
  };

  /* ---------- iPhone: instalar desde Safari ---------- */
  const SHARE_IOS = '<svg class="ios-share" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-label="Compartir"><path d="M12 3v12"/><path d="M8 7l4-4 4 4"/><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg>';
  Screens.install = function () {
    return `<div class="onb">
      <div class="chars">${Chars.bunny({ body: true, arms: 'up', expr: 'happy' })}${Chars.bear({ body: true, arms: 'wave' })}</div>
      <h1>Instala Colorín en tu iPhone 📲</h1>
      <p class="lead">Así funciona como una app más: con su ícono, sin internet y con tus fotos guardadas en el teléfono.</p>
      <ol class="install-steps">
        <li><span class="num">1</span><span>Toca el botón <b>Compartir</b> ${SHARE_IOS} de Safari.</span></li>
        <li><span class="num">2</span><span>Elige <b>Agregar a pantalla de inicio</b> (si no aparece, desliza hacia abajo o toca <b>Más</b>).</span></li>
        <li><span class="num">3</span><span>Toca <b>Agregar</b> y abre <b>Colorín</b> desde su ícono.</span></li>
      </ol>
      <button class="btn ghost block" data-act="skipInstall">Usarla en Safari por ahora</button>
      <p class="hint" style="margin-top:6px">Ojo: lo que guardes en Safari no pasa a la app instalada.</p>
    </div>`;
  };

  /* ---------- bienvenida ---------- */
  Screens.onboarding = function () {
    const ob = UI.ob;
    if (ob.step === 0) {
      return `<div class="onb">
        <div class="chars">${Chars.bunny({ body: true, arms: 'up', expr: 'happy' })}${Chars.bear({ body: true, arms: 'wave' })}</div>
        <h1>¡Bienvenida a Colorín! 🌸</h1>
        <p class="lead">Te ayudamos a decidir qué pintar, guardamos tus obras y vemos juntos cuánto has avanzado.</p>
        <div class="field" style="text-align:left"><label for="obName">¿Cómo te llamas?</label>
          <input class="input" id="obName" maxlength="24" placeholder="Tu nombre (opcional)" value="${esc(ob.name)}" data-enter="obNext0" autocomplete="off"></div>
        <div class="field" style="text-align:left"><label>¿Y a nosotros? Ponnos nombre si quieres</label>
          <div class="ob-names">
            <div class="ob-name">${Chars.bunny({})}<input class="input" id="obBunny" maxlength="24" placeholder="Conejita" value="${esc(ob.bunny || '')}" autocomplete="off"></div>
            <div class="ob-name">${Chars.bear({})}<input class="input" id="obBear" maxlength="24" placeholder="Osito" value="${esc(ob.bear || '')}" autocomplete="off"></div>
          </div>
          <div class="hint">También puedes cambiarlos después en Ajustes.</div></div>
        <button class="btn big block" id="obNext0" data-act="obNext">Siguiente</button>
      </div>`;
    }
    if (ob.step === 1) {
      return `<div class="onb">
        <div class="chars">${Chars.bunny({ body: true, arms: 'hold', item: 'book', expr: 'sparkle' })}</div>
        <h1>¿Cuántos libros para colorear tienes?</h1>
        <p class="lead">Después puedes agregar o quitar libros cuando quieras.</p>
        <div class="stepper">
          <button class="round-btn" data-act="obCount" data-d="-1" aria-label="Menos">−</button>
          <input class="input num" id="obCount" type="number" inputmode="numeric" min="1" max="60" value="${ob.count}" data-enter="obNext1">
          <button class="round-btn" data-act="obCount" data-d="1" aria-label="Más">＋</button>
        </div>
        <div style="height:22px"></div>
        <button class="btn big block" id="obNext1" data-act="obNext">Siguiente</button>
        <button class="btn ghost block" data-act="obBack" style="margin-top:6px">Atrás</button>
      </div>`;
    }
    let rows = '';
    for (let i = 0; i < ob.count; i++) {
      const c = Store.COVERS[i % Store.COVERS.length];
      rows += `<div class="book-input"><span class="dot" style="background:${c.bg};color:${c.ink}">${i + 1}</span>
        <input class="input" data-ob-name="${i}" maxlength="60" placeholder="Libro ${i + 1}" value="${esc(ob.names[i] || '')}" autocomplete="off">
        <input class="input pages" data-ob-pages="${i}" type="number" inputmode="numeric" min="1" max="5000" placeholder="Págs." value="${esc(ob.pages[i] || '')}"></div>`;
    }
    return `<div class="onb">
      <h1>Ponle nombre a tus libros 📚</h1>
      <p class="lead">Si no sabes cuántas páginas tiene alguno, déjalo vacío: te lo preguntaré cuando salga sorteado.</p>
      <div class="book-inputs">${rows}</div>
      <button class="btn big block" data-act="obFinish">¡Empezar! 🎉</button>
      <button class="btn ghost block" data-act="obBack" style="margin-top:6px">Atrás</button>
    </div>`;
  };

  /* =================== render principal =================== */
  function render() {
    const view = $('#view');
    const top = UI.stack[UI.stack.length - 1];
    const install = needsInstall();
    const onboarding = !Store.settings.onboarded;
    const key = install ? 'install' : onboarding ? 'onb' : top ? `book:${top.id}` : `tab:${UI.tab}`;
    const prevKey = view.dataset.key;
    if (prevKey && prevKey !== key) UI.scrolls[prevKey] = view.scrollTop;
    const keep = prevKey === key ? view.scrollTop : (UI.scrolls[key] || 0);

    let html;
    if (install) html = Screens.install();
    else if (onboarding) html = Screens.onboarding();
    else if (top && top.type === 'book') html = Screens.book(top.id);
    else html = Screens[UI.tab]();
    view.innerHTML = html;
    view.dataset.key = key;
    view.scrollTop = keep;
    UI.anim = null;
    renderTabbar();
    requestAnimationFrame(() => fitLabels(view));
    sync();
  }

  function renderTabbar() {
    const tb = $('#tabbar');
    const show = !!Store.settings.onboarded && !needsInstall();
    tb.classList.toggle('hidden', !show);
    $('#view').classList.toggle('no-tabbar', !show);
    if (!show) { tb.innerHTML = ''; return; }
    const active = UI.stack.length ? 'books' : UI.tab;
    tb.innerHTML = [['home', 'Inicio', ICON.home], ['books', 'Libros', ICON.books], ['learn', 'Aprender', ICON.learn], ['progress', 'Progreso', ICON.chart], ['settings', 'Ajustes', ICON.gear]]
      .map(([k, l, ic]) => `<button class="tab ${active === k ? 'on' : ''}" data-act="tab" data-tab="${k}" aria-label="${l}"><span class="tab-ico">${ic}</span>${l}</button>`).join('');
  }

  function needsInstall() {
    return !UI.skipInstall && Platform.isWeb() && Platform.isIOS() && !Platform.isInstalled();
  }

  function canGoBack() {
    if (UI.busyOn || UI.dialog || UI.sheet || UI.overlay || UI.layers.length) return true;
    if (needsInstall()) return false;
    if (!Store.settings.onboarded) return UI.ob.step > 0;
    return UI.stack.length > 0 || UI.tab !== 'home';
  }

  function sync() {
    Platform.setBack(canGoBack());
    let top = '#fff6f9';
    let bottom = Store.settings.onboarded && !needsInstall() ? '#ffffff' : '#fff6f9';
    if (UI.overlay === 'raffle') { top = '#fff0f6'; bottom = '#f3ecff'; }
    if (UI.overlay === 'viewer') { top = '#fdf2f7'; bottom = '#fdf2f7'; }
    const layer = UI.layers[UI.layers.length - 1];
    if (layer && layer.bars) { top = layer.bars[0]; bottom = layer.bars[1]; }
    if (UI.sheet && !(layer && layer.over)) { top = mix(top, '#4a3640', 0.38); bottom = '#ffffff'; }
    if (UI.dialog) { top = mix(top, '#4a3640', 0.38); bottom = mix(bottom, '#4a3640', 0.38); }
    Platform.setBars(top, bottom);
  }

  window.__onBack = function () {
    if (UI.busyOn) return true;
    if (UI.dialog) { UI.dialog.cancel(); return true; }
    const topLayer = UI.layers[UI.layers.length - 1];
    if (UI.sheet && topLayer && !topLayer.over) { closeSheet(); return true; } // la hoja está encima de la capa
    if (topLayer) { topLayer.back(); return true; }
    if (UI.sheet) { closeSheet(); return true; }
    if (UI.overlay === 'viewer') { Viewer.close(); return true; }
    if (UI.overlay === 'raffle') { Raffle.back(); return true; }
    if (!Store.settings.onboarded) {
      if (UI.ob.step > 0) { captureOnboarding(); UI.ob.step--; render(); return true; }
      return false;
    }
    if (UI.stack.length) { UI.stack.pop(); render(); return true; }
    if (UI.tab !== 'home') { UI.tab = 'home'; render(); return true; }
    return false;
  };

  /* =================== hojas, diálogos, avisos =================== */
  const SHEET_TOP = `<div class="handle"></div><button class="sheet-x" data-act="closeSheet" aria-label="Cerrar">${ICON.close}</button>`;
  function openSheet(html, opts) {
    opts = opts || {};
    const root = $('#sheet-root');
    const replacing = !!UI.sheet && !opts.animate;
    UI.sheet = { onClose: opts.onClose || null, refresh: opts.refresh || null };
    root.innerHTML = `<div class="backdrop" data-act="closeSheet"></div><div class="sheet" role="dialog" aria-modal="true" style="${replacing ? 'animation:none' : ''}">${SHEET_TOP}${html}</div>`;
    sync();
  }
  function setSheetContent(html) {
    const sh = $('#sheet-root .sheet');
    if (!sh) return;
    const y = sh.scrollTop;
    sh.innerHTML = `${SHEET_TOP}${html}`;
    sh.scrollTop = y;
  }
  function closeSheet(silent) {
    if (!UI.sheet) return;
    const s = UI.sheet;
    UI.sheet = null;
    const root = $('#sheet-root');
    $$('.sheet, .backdrop', root).forEach(el => el.classList.add('out'));
    setTimeout(() => { if (!UI.sheet) root.innerHTML = ''; }, 230);
    if (s.onClose && !silent) s.onClose();
    sync();
  }

  /* diálogo con botones; resuelve con el "value" del botón elegido (o null si se cancela) */
  function choose(o) {
    return new Promise(resolve => {
      const root = $('#dialog-root');
      const finish = v => {
        if (!UI.dialog) return;
        UI.dialog = null;
        const d = $('.dialog', root);
        if (d) d.classList.add('out');
        setTimeout(() => { if (!UI.dialog) root.innerHTML = ''; }, 160);
        sync();
        resolve(v);
      };
      UI.dialog = { cancel: () => finish(null), pick: v => finish(v), buttons: o.buttons };
      const btns = o.buttons.map((b, i) => `<button class="btn block ${b.cls || ''}" data-act="dialogPick" data-i="${i}">${b.label}</button>`).join('');
      root.innerHTML = `<div class="dialog-wrap"><div class="backdrop" data-act="dialogCancel"></div>
        <div class="dialog" role="alertdialog" aria-modal="true">${o.char || ''}${o.media || ''}<h3>${o.title}</h3>${o.text ? `<p>${o.text}</p>` : ''}<div class="btn-col">${btns}</div></div></div>`;
      sync();
    });
  }
  function ask(o) {
    return choose({
      title: o.title, text: o.text, char: o.char,
      buttons: [{ label: o.ok || 'Sí', value: true, cls: o.danger ? 'danger' : '' }, { label: o.cancel || 'Cancelar', value: false, cls: 'ghost' }],
    }).then(v => v === true);
  }

  function toast(msg, ms) {
    const root = $('#toast-root');
    const t = document.createElement('div');
    t.className = 'toast';
    t.textContent = msg;
    root.appendChild(t);
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 320); }, ms || 2600);
  }

  let busyEl = null;
  function busy(msg) {
    UI.busyOn = true;
    if (!busyEl) {
      busyEl = document.createElement('div');
      busyEl.className = 'busy';
      document.body.appendChild(busyEl);
    }
    busyEl.innerHTML = `<div class="box">${Chars.bunny({ expr: 'sparkle' })}${esc(msg || 'Un momentito…')}</div>`;
    sync();
  }
  function idle() {
    UI.busyOn = false;
    if (busyEl) { busyEl.remove(); busyEl = null; }
    sync();
  }

  /* =================== confeti =================== */
  const FX = (function () {
    const cv = $('#fx');
    const ctx = cv.getContext('2d');
    const COLORS = ['#ff8fb8', '#ec5f97', '#b8a2f5', '#9fe3c8', '#ffe58f', '#a8d8ff', '#ffb38a'];
    let parts = [], raf = 0, dpr = 1;
    function resize() {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.round(innerWidth * dpr);
      cv.height = Math.round(innerHeight * dpr);
    }
    window.addEventListener('resize', resize);
    resize();
    function heart(r) {
      ctx.beginPath();
      ctx.moveTo(0, r * 0.9);
      ctx.bezierCurveTo(-r * 1.7, -r * 0.2, -r * 0.8, -r * 1.4, 0, -r * 0.45);
      ctx.bezierCurveTo(r * 0.8, -r * 1.4, r * 1.7, -r * 0.2, 0, r * 0.9);
    }
    function star(r) {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = (i * 36 - 90) * Math.PI / 180, rr = i % 2 ? r * 0.45 : r;
        if (i) ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); else ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath();
    }
    function tick() {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      parts = parts.filter(p => p.life < p.max && p.y < innerHeight + 40);
      for (const p of parts) {
        p.life++;
        p.vx *= 0.985; p.vy = p.vy * 0.985 + p.g;
        p.x += p.vx; p.y += p.vy; p.rot += p.vr;
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, (p.max - p.life) / 25));
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        if (p.shape === 0) heart(p.r);
        else if (p.shape === 1) star(p.r);
        else if (p.shape === 2) { ctx.beginPath(); ctx.arc(0, 0, p.r * 0.55, 0, Math.PI * 2); }
        else { ctx.beginPath(); ctx.rect(-p.r * 0.35, -p.r * 0.8, p.r * 0.7, p.r * 1.6); }
        ctx.fill();
        ctx.restore();
      }
      if (parts.length) raf = requestAnimationFrame(tick);
      else { raf = 0; ctx.clearRect(0, 0, innerWidth, innerHeight); }
    }
    function burst(o) {
      o = o || {};
      const x = o.x != null ? o.x : innerWidth / 2;
      const y = o.y != null ? o.y : innerHeight * 0.38;
      const n = o.count || 110;
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, sp = 3 + Math.random() * 9;
        parts.push({
          x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 7, g: 0.24 + Math.random() * 0.1,
          r: 5 + Math.random() * 6, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3,
          shape: i % 4, color: COLORS[i % COLORS.length], life: 0, max: 100 + Math.random() * 60,
        });
      }
      if (!raf) raf = requestAnimationFrame(tick);
    }
    function sparkle(el) {
      const r = el.getBoundingClientRect();
      burst({ x: r.left + r.width / 2, y: r.top + r.height / 2, count: 40 });
    }
    return { burst, sparkle };
  })();

  /* =================== fotos =================== */
  async function pickPhotos(multiple) {
    const res = await Platform.pick(multiple);
    idle();
    if (res.error) { toast('No pude abrir la galería 😿'); return []; }
    if (res.failed) toast(`⚠️ ${plural(res.failed, 'foto no se pudo', 'fotos no se pudieron')} leer`);
    return res.ids || [];
  }

  async function addPhotoFlow(bookId, n) {
    const b = Store.book(bookId);
    if (!b) return;
    const ids = await pickPhotos(true);
    if (!ids.length) return;
    const wasDone = Store.state(b, n) === 'done';
    Store.addPhotos(b, n, ids);
    Platform.haptic('confirm');
    refreshAll();
    if (wasDone) { toast(ids.length === 1 ? '📷 ¡Foto agregada!' : `📷 ¡${ids.length} fotos agregadas!`); return; }
    celebrate(b, n, ids[0]);
  }

  function celebrate(b, n, photoId) {
    FX.burst();
    const st = Store.settings;
    const msgs = ['¡te quedó preciosa!', '¡qué colores tan lindos!', '¡eres una artista!', '¡me encanta cómo quedó!', '¡está hermosa!'];
    const media = photoId
      ? `<div class="polaroid" style="width:130px;margin:0 auto 12px;transform:rotate(-3deg)"><img src="${esc(Platform.photo(photoId, true))}" alt=""></div>`
      : '';
    choose({
      char: photoId ? '' : Chars.bear({ body: true, arms: 'up', expr: 'happy' }),
      media,
      title: `¡Página ${n} terminada! 🎉`,
      text: `${esc(randInt(2) ? st.bear : st.bunny)} dice: ${msgs[randInt(msgs.length)]} 💕<br><span class="tiny">${esc(b.name)} · ${pctStr(Store.stats(b).pct)} completado</span>`,
      buttons: photoId
        ? [{ label: '⭐ Ver mi review', value: 'review', run: () => window.Review && Review.start(b.id, n, photoId) },
          { label: '✂️ Recortar la foto', value: 'crop', cls: 'lav', run: () => window.Editor && Editor.forPhoto(b.id, n, photoId) },
          { label: '¡Gracias! 💖', value: true, cls: 'soft' }]
        : [{ label: '¡Gracias! 💖', value: true }],
    });
  }

  async function finishFlow(bookId, n) {
    const b = Store.book(bookId);
    if (!b) return;
    const v = await choose({
      char: Chars.bunny({ expr: 'sparkle' }),
      title: `¿Terminaste la página ${n}?`,
      text: 'Súbele una foto para guardarla en la biblioteca del libro.',
      buttons: [
        { label: '📷 Sí, subir foto', value: 'photo', run: () => addPhotoFlow(bookId, n) },
        { label: '✓ Sí, sin foto por ahora', value: 'nophoto', cls: 'soft' },
        { label: 'Todavía no', value: null, cls: 'ghost' },
      ],
    });
    if (v === 'nophoto') {
      Store.setState(b, n, 'done');
      Platform.haptic('confirm');
      refreshAll();
      celebrate(b, n, null);
    }
  }

  /* foto del dibujo sin pintar (no marca la página como terminada) */
  async function beforeFlow(bookId, n, thenIdeas) {
    const b = Store.book(bookId);
    if (!b) return;
    const ids = await pickPhotos(false);
    if (!ids.length) return;
    Store.setBefore(b, n, ids[0]);
    ids.slice(1).forEach(id => Platform.del(id));
    refreshAll();
    if (thenIdeas && window.Studio) { closeSheet(true); Studio.openStudio(bookId, n, thenIdeas === true ? 'ideas' : thenIdeas); }
    else toast('✏️ ¡Foto del dibujo guardada!');
  }

  async function bulkFlow(bookId) {
    const b = Store.book(bookId);
    if (!b) return;
    if (b.pages == null) { toast('Primero dime cuántas páginas tiene 📏'); return; }
    const ids = await pickPhotos(true);
    if (!ids.length) return;
    Sheets.bulk(b, ids);
  }

  function refreshAll() {
    render();
    if (UI.sheet && UI.sheet.refresh) UI.sheet.refresh();
  }

  /* =================== hojas (sheets) =================== */
  const Sheets = {};

  Sheets.page = function (bookId, n) {
    const build = () => {
      const b = Store.book(bookId);
      if (!b) return '';
      const r = Store.rec(b, n), s = Store.state(b, n), photos = r ? r.ph : [], before = r && r.before ? r.before : null;
      const info = s === 'wip' ? `la empezaste ${rel(r.start || r.t)}` : s === 'done' ? `terminada ${rel(r.t)}` : s === 'skip' ? 'no participa en el sorteo' : 'participa en el sorteo';
      const A = `data-book="${b.id}" data-n="${n}"`;
      let actions = '';
      if (s === 'avail') {
        actions = `<button class="btn lav block" data-act="setState" data-s="wip" ${A}>🖍️ La estoy pintando</button>
          <button class="btn soft block" data-act="setState" data-s="done" ${A}>✓ Ya está terminada (sin foto)</button>
          <button class="btn ghost block" data-act="setState" data-s="skip" ${A}>🚫 Esta página no se pinta</button>`;
      } else if (s === 'wip') {
        actions = `<button class="btn block" data-act="finish" ${A}>✓ ¡La terminé!</button>
          <button class="btn ghost block" data-act="setState" data-s="avail" ${A}>↩️ Devolverla al sorteo</button>`;
      } else if (s === 'done') {
        actions = `${photos.length ? '' : `<button class="btn lav block" data-act="setState" data-s="wip" ${A}>🖍️ Aún la estoy pintando</button>`}
          <button class="btn ghost block" data-act="setState" data-s="avail" ${A}>↩️ Devolverla al sorteo</button>`;
      } else {
        actions = `<button class="btn soft block" data-act="setState" data-s="avail" ${A}>↩️ Volver a incluirla en el sorteo</button>`;
      }
      const thumbs = photos.map(p => `<div class="ph"><img src="${esc(Platform.photo(p.id, true))}" alt="Foto de la página ${n}" data-act="viewPhoto" ${A} data-id="${esc(p.id)}" onerror="this.outerHTML='<div class=&quot;missing&quot;>Foto no disponible</div>'"><button class="del" data-act="delPhoto" ${A} data-id="${esc(p.id)}" aria-label="Borrar foto">✕</button><button class="edit" data-act="edPhoto" ${A} data-id="${esc(p.id)}" aria-label="Recortar foto">✂️</button></div>`).join('');
      const beforeHTML = before
        ? `<div class="ph before"><img src="${esc(Platform.photo(before.id, true))}" alt="Dibujo sin pintar" data-act="stZoomBefore" ${A} onerror="this.outerHTML='<div class=&quot;missing&quot;>Foto no disponible</div>'"><button class="del" data-act="delBefore" ${A} aria-label="Borrar foto del dibujo sin pintar">✕</button><button class="edit" data-act="edBefore" ${A} aria-label="Recortar foto">✂️</button></div>`
        : `<button class="ph add before" data-act="addBefore" ${A}><span class="big">✏️</span>Foto sin pintar</button>`;
      const art = before
        ? `<div class="btn-row" style="margin:4px 0 10px"><button class="btn lav" data-act="stIdeas" ${A}>🎨 Ideas de color</button><button class="btn soft" data-act="stGuide" ${A}>💡 Sombras</button></div>
           ${photos.length ? `<button class="btn soft block" style="margin-bottom:10px" data-act="stCompare" ${A}>↔️ Ver antes y después</button>` : ''}`
        : '<p class="tiny muted" style="margin:0 2px 12px">✏️ Sube una foto del dibujo <b>sin pintar</b> para ver el antes y después, y para pedir ideas de colores y sombras.</p>';
      return `<div class="sheet-head"><h2>Página ${n}</h2><span class="pill s-${s}">${STATE[s].ico} ${STATE[s].label}</span></div>
        <p class="muted" style="margin:-6px 0 12px">${esc(b.name)} · ${info}</p>
        ${s === 'skip' ? '' : `<div class="ba-grid">
          <div class="ba-col"><div class="ba-lbl">Antes</div>${beforeHTML}</div>
          <div class="ba-col grow"><div class="ba-lbl">Después ${photos.length ? '' : '<span>(terminada)</span>'}</div>
            <div class="photos-row">${thumbs}<button class="ph add" data-act="addPhoto" ${A}><span class="big">📷</span>${photos.length ? 'Otra foto' : 'Subir foto'}</button></div></div>
        </div>
        ${s !== 'done' ? '<p class="tiny muted" style="margin:-2px 2px 10px">Al subir una foto en <b>Después</b>, la página queda terminada y no vuelve a salir en el sorteo.</p>' : ''}
        ${photos.length ? `<button class="btn block rv-cta" style="margin:2px 0 10px" data-act="rvStart" ${A}>⭐ Review de mi coloring</button>` : ''}
        ${art}`}
        <div class="btn-col">${actions}</div>`;
    };
    openSheet(build(), { animate: true, refresh: () => setSheetContent(build()) });
  };

  function colorSwatches(sel, attr) {
    return `<div class="swatches">${Store.COVERS.map((c, i) => `<button class="swatch ${i === sel ? 'on' : ''}" style="background:${c.bg}" data-act="pickColor" data-${attr}="${i}" aria-label="Color ${i + 1}"></button>`).join('')}</div>`;
  }

  Sheets.addBook = function () {
    const color = Store.books.length % Store.COVERS.length;
    openSheet(`<div class="sheet-head"><h2>Agregar libro</h2></div>
      <div class="field"><label for="nbName">Nombre del libro</label><input class="input" id="nbName" maxlength="60" placeholder="Libro ${Store.books.length + 1}" autocomplete="off" data-enter="nbSave"></div>
      <div class="field"><label for="nbPages">Número de páginas (opcional)</label><input class="input" id="nbPages" type="number" inputmode="numeric" min="1" max="5000" placeholder="Si no lo sabes, déjalo vacío" data-enter="nbSave"></div>
      <div class="field"><label>Color de portada</label>${colorSwatches(color, 'c')}</div>
      <input type="hidden" id="nbColor" value="${color}">
      <button class="btn big block" id="nbSave" data-act="saveNewBook">＋ Agregar</button>`, { animate: true });
  };

  Sheets.editBook = function (bookId) {
    const b = Store.book(bookId);
    if (!b) return;
    const s = Store.stats(b);
    openSheet(`<div class="sheet-head"><h2>Editar libro</h2></div>
      <div class="field"><label for="ebName">Nombre</label><input class="input" id="ebName" maxlength="60" value="${esc(b.name)}" autocomplete="off" data-enter="ebSave"></div>
      <div class="field"><label for="ebPages">Número de páginas</label><input class="input" id="ebPages" type="number" inputmode="numeric" min="1" max="5000" value="${b.pages || ''}" placeholder="Aún no lo sé" data-enter="ebSave"></div>
      <div class="field"><label>Color de portada</label>${colorSwatches(b.color, 'c')}</div>
      <input type="hidden" id="nbColor" value="${b.color}">
      <div class="btn-col">
        <button class="btn big block" id="ebSave" data-act="saveBook" data-book="${b.id}">Guardar</button>
        <button class="btn danger block" data-act="deleteBook" data-book="${b.id}">🗑️ Borrar libro${s.photos ? ` y sus ${s.photos} fotos` : ''}</button>
      </div>`, { animate: true });
  };

  Sheets.bulk = function (b, ids) {
    let saved = false;
    const rows = ids.map((id, i) => `<div class="bulk-item" style="display:flex;gap:12px;align-items:center;margin-bottom:10px">
        <img src="${esc(Platform.photo(id, true))}" alt="Foto ${i + 1}" style="width:66px;aspect-ratio:3/4;object-fit:cover;border-radius:10px;box-shadow:var(--shadow-sm);flex:none">
        <div style="flex:1"><label class="tiny muted" for="bk${i}" style="font-weight:800">Foto ${i + 1} · página</label>
        <input class="input" id="bk${i}" data-bulk="${esc(id)}" type="number" inputmode="numeric" min="1" max="${b.pages}" placeholder="1 a ${b.pages}" style="text-align:center;font-weight:900"></div></div>`).join('');
    openSheet(`<div class="sheet-head"><h2>¿Qué página es cada foto?</h2></div>
      <p class="muted" style="margin:-4px 0 14px">${esc(b.name)} · escribe el número de página de cada foto. Las que dejes vacías no se guardan.</p>
      ${rows}
      <div class="btn-col" style="margin-top:6px"><button class="btn big block" data-act="saveBulk" data-book="${b.id}">Guardar</button>
      <button class="btn ghost block" data-act="closeSheet">Cancelar</button></div>`, {
      animate: true,
      onClose: () => { if (!saved) ids.forEach(id => Platform.del(id)); },
    });
    UI.sheet.markSaved = () => { saved = true; };
  };

  /* =================== sorteo =================== */
  const Raffle = {
    st: null,

    open(bookId) {
      if (!Store.books.length) { toast('Primero agrega tus libros 📚'); UI.stack = []; UI.tab = 'books'; render(); return; }
      const eligible = Store.books.filter(b => Store.canRaffle(b));
      if (bookId) {
        const b = Store.book(bookId);
        if (!b) return;
        if (b.pages != null && !Store.availablePages(b).length) { toast('No quedan páginas por sortear en este libro 🎉'); return; }
      } else if (!eligible.length) {
        choose({
          char: Chars.bear({ body: true, arms: 'hold', item: 'heart', expr: 'love' }),
          title: '¡No quedan páginas por sortear! 🎉',
          text: 'Todas tus páginas están terminadas o en proceso. ¡Termina las que estás pintando o agrega un libro nuevo!',
          buttons: [{ label: '¡Genial!', value: true }],
        });
        return;
      }
      this.st = {
        step: 'book', fromWheel: !bookId, bookId: null, include: new Set(eligible.map(b => b.id)),
        rot: 0, spinning: false, rolling: false, result: null, page: null, rejected: new Set(),
      };
      if (bookId) this.toBook(bookId);
      UI.overlay = 'raffle';
      this.render();
      sync();
    },

    toBook(id) {
      const b = Store.book(id);
      this.st.bookId = id;
      this.st.page = null;
      this.st.rejected = new Set();
      this.st.step = b.pages == null ? 'pages' : 'page';
    },

    close() {
      UI.overlay = null;
      const o = $('#overlay');
      o.className = 'overlay';
      o.innerHTML = '';
      this.st = null;
      sync();
      render();
    },

    back() {
      const st = this.st;
      if (!st || st.spinning || st.rolling) return;
      if (st.step === 'done') return this.close();
      if ((st.step === 'page' || st.step === 'pages') && st.fromWheel) {
        st.step = 'book'; st.result = null; st.page = null;
        this.render();
        return;
      }
      this.close();
    },

    eligible() { return Store.books.filter(b => Store.canRaffle(b)); },

    wheel(books) {
      const n = books.length, cx = 150, cy = 150, R = 146, s = 360 / n;
      const pt = (deg, r) => { const a = deg * Math.PI / 180; return `${(cx + r * Math.sin(a)).toFixed(2)} ${(cy - r * Math.cos(a)).toFixed(2)}`; };
      const max = 16;
      const fs = n > 10 ? 11 : n > 6 ? 12.5 : 14;
      let slices = '', labels = '';
      books.forEach((b, i) => {
        const c = Store.cover(b), a0 = i * s, a1 = (i + 1) * s, mid = a0 + s / 2;
        slices += `<path d="M${cx} ${cy} L${pt(a0, R)} A${R} ${R} 0 ${s > 180 ? 1 : 0} 1 ${pt(a1, R)} Z" fill="${c.bg}" stroke="#fff" stroke-width="3"/>`;
        const flip = mid > 180;
        const rot = flip ? mid + 90 : mid - 90;
        const x = flip ? cx - R * 0.635 : cx + R * 0.635;
        labels += `<text transform="rotate(${rot.toFixed(2)} ${cx} ${cy})" x="${x.toFixed(2)}" y="${cy}" dy="0.36em" text-anchor="middle" font-family="Nunito, sans-serif" font-weight="800" font-size="${fs}" fill="${c.ink}">${esc(trunc(b.name, max))}</text>`;
      });
      return `<div class="wheel-wrap">
        <svg class="pointer" viewBox="0 0 44 44" aria-hidden="true"><path d="M22 41 C3 27 6 9 16 9 C19 9 21 11 22 13 C23 11 25 9 28 9 C38 9 41 27 22 41 Z" fill="#ec5f97" stroke="#fff" stroke-width="3" stroke-linejoin="round"/></svg>
        <svg class="wheel" viewBox="0 0 300 300" role="img" aria-label="Ruleta de libros">
          <circle cx="150" cy="150" r="149" fill="#fff"/>
          <g class="rot" id="wheelRot" style="transform:rotate(${this.st.rot}deg)">${slices}${labels}</g>
          <circle cx="150" cy="150" r="146" fill="none" stroke="#fff" stroke-width="6"/>
        </svg>
        <div class="hub">${Chars.bunny({ expr: this.st.spinning ? 'happy' : 'normal', flower: false })}</div>
      </div>`;
    },

    render() {
      const st = this.st;
      if (!st) return;
      const o = $('#overlay');
      o.className = 'overlay show raffle';
      const steps = st.fromWheel ? ['book', 'page', 'done'] : ['page', 'done'];
      const cur = st.step === 'pages' ? 'page' : st.step;
      const dots = steps.map(k => `<i class="${k === cur ? 'on' : ''}"></i>`).join('');
      o.innerHTML = `<div class="ov-top">
          <button class="icon-btn" data-act="rClose" aria-label="Cerrar">${ICON.close}</button>
          <div class="title"><div class="steps">${dots}</div></div>
          <div style="width:44px"></div>
        </div>
        <div class="ov-body" id="rBody">${this.body()}</div>`;
      this.after();
      requestAnimationFrame(() => {
        const inp = $('#rPages');
        if (inp) inp.focus();
      });
    },

    paintBody() {
      const body = $('#rBody');
      if (!body) return;
      body.innerHTML = this.body();
      this.after();
    },

    /* comprime los nombres largos para que quepan entre el centro y el borde */
    after() {
      const fit = () => $$('#wheelRot text').forEach(t => {
        const maxL = 146 * (0.93 - 0.34);
        t.removeAttribute('textLength');
        t.removeAttribute('lengthAdjust');
        if (t.getComputedTextLength() > maxL) {
          t.setAttribute('textLength', maxL.toFixed(1));
          t.setAttribute('lengthAdjust', 'spacingAndGlyphs');
        }
      });
      fit();
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
    },

    body() {
      const st = this.st;
      if (st.step === 'book') {
        const el = this.eligible();
        const inc = el.filter(b => st.include.has(b.id));
        if (el.length === 1) {
          const b = el[0];
          return `<div class="r-title">¡Solo queda un libro con páginas por pintar!</div>
            <div class="r-chars" style="margin:6px 0 4px">${Chars.bunny({ body: true, arms: 'hold', item: 'book', expr: 'sparkle' })}</div>
            <div class="result-card"><div class="solo-book">${coverHTML(b)}<div><div class="lbl">Te toca</div><div class="big">${esc(b.name)}</div></div></div></div>
            <button class="btn big block" data-act="rToPage" data-book="${b.id}">✨ Sortear página</button>`;
        }
        const chips = el.map(b => `<button class="chip ${st.include.has(b.id) ? '' : 'off'}" data-act="rInc" data-book="${b.id}"><span class="sw" style="background:${Store.cover(b).bg}"></span>${esc(trunc(b.name, 18))}</button>`).join('');
        const done = Store.books.length - el.length;
        let main;
        if (inc.length >= 2) main = this.wheel(inc);
        else if (inc.length === 1) main = `<div class="result-card" style="margin-top:16px"><div class="solo-book">${coverHTML(inc[0])}<div><div class="lbl">Solo participa</div><div class="big">${esc(inc[0].name)}</div></div></div></div>`;
        else main = `<div class="result-card" style="margin-top:16px"><div class="lbl">Elige al menos un libro arriba 👆</div></div>`;
        let action = '';
        if (st.result) {
          const b = Store.book(st.result);
          action = `<div class="result-card"><div class="lbl">¡Te tocó!</div><div class="big">${esc(b ? b.name : '')}</div></div>
            <div class="btn-col"><button class="btn big block" data-act="rToPage" data-book="${st.result}">✨ Sortear página</button>
            <button class="btn soft block" data-act="rSpin">🎡 Girar otra vez</button></div>`;
        } else if (inc.length >= 2) {
          action = `<button class="btn big block" id="spinBtn" data-act="rSpin" ${st.spinning ? 'disabled' : ''}>🎡 ¡Girar la ruleta!</button>`;
        } else if (inc.length === 1) {
          action = `<button class="btn big block" data-act="rToPage" data-book="${inc[0].id}">✨ Sortear página</button>`;
        }
        return `<div class="r-title">¿Qué libro pintamos hoy?</div>
          <div class="r-sub">${plural(inc.length, 'libro participa', 'libros participan')}${done ? ` · ${plural(done, 'ya no tiene', 'ya no tienen')} páginas libres` : ''}<br><span class="tiny">Toca un libro para sacarlo o meterlo a la ruleta</span></div>
          <div class="include">${chips}</div>
          ${main}${action}`;
      }

      const b = Store.book(st.bookId);
      if (!b) return '';

      if (st.step === 'pages') {
        return `<div class="r-chars" style="margin-top:6px">${Chars.bunny({ body: true, arms: 'hold', item: 'book', expr: 'sparkle' })}</div>
          <div class="r-title">${esc(b.name)}</div>
          <div class="r-sub">Es la primera vez que sale este libro.<br>¿Cuántas páginas tiene?</div>
          <input class="input num" id="rPages" type="number" inputmode="numeric" min="1" max="5000" placeholder="0" data-enter="rPagesBtn" style="max-width:200px;margin:4px auto 16px;display:block">
          <button class="btn big block" id="rPagesBtn" data-act="rSavePages">Guardar y seguir</button>
          <p class="tiny muted" style="margin-top:12px">Lo guardo para siempre (puedes cambiarlo desde el libro).</p>`;
      }

      if (st.step === 'page') {
        const avail = Store.availablePages(b), s = Store.stats(b);
        const ask = st.page
          ? `<div class="ask-box"><div class="q">¿Vas a pintar la página ${st.page}?</div>
              <div class="btn-col"><button class="btn big block" data-act="rYes">💖 ¡Sí, la pinto!</button>
              <button class="btn soft block" data-act="rRoll" ${avail.length <= 1 ? 'disabled' : ''}>🔄 Mejor otra</button>
              <button class="btn ghost block" data-act="rClose">Ahora no</button></div></div>`
          : (st.rolling ? '' : `<button class="btn big block" data-act="rRoll">🎲 ¡Sortear página!</button>
              <div class="r-chars" style="margin-top:18px;gap:6px">${Chars.bunny({ body: true, item: 'pencil', expr: 'sparkle' })}${Chars.bear({ body: true, arms: 'up', expr: 'happy' })}</div>`);
        return `<div class="r-title">${esc(b.name)}</div>
          <div class="r-sub">${plural(avail.length, 'página disponible', 'páginas disponibles')} de ${s.total}</div>
          <div class="ticket"><div class="t-lbl">Página</div><div class="t-num${st.page ? '' : ' rolling'}" id="tnum">${st.page || '?'}</div><div class="t-of">de ${b.pages}</div></div>
          <div id="rAsk">${ask}</div>`;
      }

      // listo
      const set = Store.settings;
      return `<div class="r-chars" style="margin-top:8px">${Chars.bunny({ body: true, arms: 'up', expr: 'happy' })}${Chars.bear({ body: true, arms: 'up', expr: 'happy' })}</div>
        <div class="r-title">¡A colorear${set.name ? ', ' + esc(set.name) : ''}! 🖍️</div>
        <div class="r-sub">Página <b>${st.page}</b> de <b>${esc(b.name)}</b>.<br>${esc(set.bunny)} y ${esc(set.bear)} quieren ver cómo te queda 💕</div>
        <div class="result-card" style="text-align:left"><div class="lbl">Cuando la termines</div><div style="margin-top:4px">Súbele una foto desde <b>Inicio</b> o desde el libro y quedará guardada en tu biblioteca 📷</div></div>
        <div class="btn-col"><button class="btn lav block" data-act="rIdeas">🎨 Ideas de colores y sombras</button>
        <button class="btn big block" data-act="rGoBook">📖 Ver el libro</button>
        <button class="btn ghost block" data-act="rClose">¡Listo!</button></div>`;
    },

    async spin() {
      const st = this.st;
      if (!st || st.spinning) return;
      const books = this.eligible().filter(b => st.include.has(b.id));
      if (books.length < 2) return;
      st.spinning = true;
      st.result = null;
      this.paintBody();
      const n = books.length, s = 360 / n, k = randInt(n);
      const jitter = (Math.random() - 0.5) * s * 0.6;
      const target = -((k + 0.5) * s) + jitter;
      const curMod = ((st.rot % 360) + 360) % 360;
      const tgtMod = ((target % 360) + 360) % 360;
      let delta = tgtMod - curMod;
      if (delta < 0) delta += 360;
      const final = st.rot + 360 * 5 + delta;
      const g = $('#wheelRot');
      const dur = 4800;
      // vibración suave cada vez que el puntero cruza un borde
      let lastSlice = null, lastTick = 0, running = true;
      const watch = () => {
        if (!running) return;
        const m = getComputedStyle(g).transform;
        if (m && m !== 'none') {
          const v = m.split('(')[1].split(')')[0].split(',').map(parseFloat);
          const ang = ((Math.atan2(v[1], v[0]) * 180 / Math.PI) + 360) % 360;
          const slice = Math.floor(((360 - ang) % 360) / s);
          const now = performance.now();
          if (lastSlice !== null && slice !== lastSlice && now - lastTick > 45) { Platform.haptic('tick'); lastTick = now; }
          lastSlice = slice;
        }
        requestAnimationFrame(watch);
      };
      void g.getBoundingClientRect();
      g.style.transition = `transform ${dur}ms cubic-bezier(.12,.66,.1,1)`;
      g.style.transform = `rotate(${final}deg)`;
      requestAnimationFrame(watch);
      await new Promise(res => {
        let doneFlag = false;
        const fin = () => { if (!doneFlag) { doneFlag = true; res(); } };
        g.addEventListener('transitionend', fin, { once: true });
        setTimeout(fin, dur + 300);
      });
      running = false;
      st.rot = final;
      st.spinning = false;
      if (this.st !== st) return;
      st.result = books[k].id;
      Platform.haptic('confirm');
      this.paintBody();
      const card = $('#rBody .result-card');
      if (card) FX.sparkle(card);
    },

    async roll() {
      const st = this.st;
      if (!st || st.rolling) return;
      const b = Store.book(st.bookId);
      if (!b) { this.close(); return; } // el libro ya no existe
      const all = Store.availablePages(b);
      if (!all.length) { toast('No quedan páginas por sortear 🎉'); return; }
      if (st.page) st.rejected.add(st.page);
      let pool = all.filter(n => !st.rejected.has(n));
      if (!pool.length) { st.rejected = new Set(); pool = all; }
      const pick = pool[randInt(pool.length)];
      st.rolling = true;
      st.page = null;
      this.paintBody();
      const el = $('#tnum');
      if (pool.length > 1) {
        let delay = 45, last = -1;
        while (delay < 280) {
          let v;
          do { v = pool[randInt(pool.length)]; } while (v === last && pool.length > 1);
          last = v;
          el.textContent = v;
          Platform.haptic('tick');
          await sleep(delay);
          delay *= 1.13;
          if (this.st !== st) return;
        }
      } else {
        await sleep(400);
      }
      st.rolling = false;
      st.page = pick;
      this.paintBody();
      const t = $('#tnum');
      t.classList.add('land');
      Platform.haptic('confirm');
      FX.sparkle(t);
    },

    confirm() {
      const st = this.st;
      const b = Store.book(st.bookId);
      if (!b || !st.page) return;
      Store.setState(b, st.page, 'wip');
      st.step = 'done';
      Platform.haptic('confirm');
      this.render();
      FX.burst({ count: 140 });
    },
  };

  /* =================== visor para hojear =================== */
  const Viewer = {
    items: [], i: 0, title: '', zoom: 1, px: 0, py: 0,

    open(items, index, title) {
      if (!items.length) return;
      this.items = items;
      this.i = Math.max(0, Math.min(items.length - 1, index || 0));
      this.title = title || '';
      UI.overlay = 'viewer';
      const o = $('#overlay');
      o.className = 'overlay show viewer';
      o.innerHTML = `<div class="ov-top"><button class="icon-btn" data-act="vClose" aria-label="Cerrar">${ICON.close}</button>
          <div class="title ellipsis">${esc(this.title)}</div><div style="width:44px"></div></div>
        <div class="viewer-stage" id="vStage"><div class="viewer-track" id="vTrack"></div></div>
        <div class="viewer-bottom">
          <button class="icon-btn" data-act="vGo" data-d="-1" aria-label="Anterior">${ICON.left}</button>
          <div class="meta" id="vMeta"></div>
          <button class="icon-btn" data-act="vGo" data-d="1" aria-label="Siguiente">${ICON.right}</button>
        </div>`;
      this.paint();
      this.bind();
      sync();
    },

    close() {
      UI.overlay = null;
      const o = $('#overlay');
      o.className = 'overlay';
      o.innerHTML = '';
      sync();
    },

    slide(k) {
      const x = this.items[k];
      if (!x) return '<div class="viewer-slide"></div>';
      return `<div class="viewer-slide"><div class="viewer-frame"><img src="${esc(Platform.photo(x.id))}" data-full="${esc(x.id)}" alt="Página ${x.n}" draggable="false" style="max-height:calc(100vh - 230px - env(safe-area-inset-bottom) - env(safe-area-inset-top))" onerror="this.outerHTML='<div class=&quot;missing&quot; style=&quot;padding:40px 20px&quot;>Foto no disponible</div>'"><div class="vf-cap">Página ${x.n}</div></div></div>`;
    },

    paint() {
      const track = $('#vTrack');
      if (!track) return;
      this.zoom = 1; this.px = 0; this.py = 0;
      track.style.transition = 'none';
      track.innerHTML = this.slide(this.i - 1) + this.slide(this.i) + this.slide(this.i + 1);
      track.style.transform = 'translateX(-100%)';
      const x = this.items[this.i];
      const rb = x.book && Store.rec(x.book, x.n);
      const cmp = rb && rb.before && rb.ph.length ? `<button class="btn small soft" data-act="stCompare" data-book="${x.book.id}" data-n="${x.n}">↔️ Ver el antes</button>` : '';
      const rev = `<button class="btn small lav" data-act="rvStart" data-book="${x.book.id}" data-n="${x.n}" data-id="${esc(x.id)}">⭐ Review</button>`;
      const cut = `<button class="btn small soft" data-act="edPhoto" data-book="${x.book.id}" data-n="${x.n}" data-id="${esc(x.id)}">✂️ Recortar</button>`;
      $('#vMeta').innerHTML = `<b>Página ${x.n}</b><span>${esc(trunc(x.book.name, 26))} · ${this.i + 1} de ${this.items.length}</span><div class="v-actions">${rev}${cut}${cmp}</div>`;
    },

    go(d) {
      const ni = this.i + d;
      const track = $('#vTrack');
      if (!track) return;
      if (ni < 0 || ni >= this.items.length) {
        track.style.transition = 'transform .25s ease';
        track.style.transform = 'translateX(-100%)';
        return;
      }
      track.style.transition = 'transform .28s ease';
      track.style.transform = `translateX(${-100 - d * 100}%)`;
      setTimeout(() => { this.i = ni; this.paint(); }, 290);
    },

    curImg() { return $('#vTrack .viewer-slide:nth-child(2) img'); },

    applyZoom() {
      const img = this.curImg();
      if (img) img.style.transform = `translate(${this.px}px, ${this.py}px) scale(${this.zoom})`;
    },

    bind() {
      const stage = $('#vStage'), self = this;
      let down = false, x0 = 0, y0 = 0, dx = 0, dy = 0, lastTap = 0, moved = false, startPx = 0, startPy = 0;
      stage.addEventListener('pointerdown', e => {
        down = true; moved = false; x0 = e.clientX; y0 = e.clientY; dx = 0; dy = 0;
        startPx = self.px; startPy = self.py;
        const tr = $('#vTrack');
        if (tr) tr.style.transition = 'none';
        try { stage.setPointerCapture(e.pointerId); } catch (err) { /* nada */ }
      });
      stage.addEventListener('pointermove', e => {
        if (!down) return;
        dx = e.clientX - x0; dy = e.clientY - y0;
        if (Math.abs(dx) > 6 || Math.abs(dy) > 6) moved = true;
        if (self.zoom > 1) {
          const img = self.curImg();
          if (img) { img.style.transition = 'none'; }
          self.px = startPx + dx; self.py = startPy + dy;
          self.applyZoom();
          return;
        }
        const tr = $('#vTrack');
        if (tr) tr.style.transform = `translateX(calc(-100% + ${dx}px))`;
      });
      const up = () => {
        if (!down) return;
        down = false;
        if (self.zoom > 1) {
          const img = self.curImg();
          if (img) img.style.transition = '';
          if (!moved) tapCheck();
          return;
        }
        if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy)) self.go(dx < 0 ? 1 : -1);
        else {
          const tr = $('#vTrack');
          if (tr) { tr.style.transition = 'transform .2s ease'; tr.style.transform = 'translateX(-100%)'; }
          if (!moved) tapCheck();
        }
      };
      function tapCheck() {
        const now = Date.now();
        if (now - lastTap < 320) {
          self.zoom = self.zoom > 1 ? 1 : 2.4;
          self.px = 0; self.py = 0;
          self.applyZoom();
          lastTap = 0;
        } else lastTap = now;
      }
      stage.addEventListener('pointerup', up);
      stage.addEventListener('pointercancel', up);
    },
  };

  /* =================== acciones =================== */
  function captureOnboarding() {
    const ob = UI.ob;
    const nm = $('#obName');
    if (nm) ob.name = nm.value.trim();
    const nb = $('#obBunny'), nr = $('#obBear');
    if (nb) ob.bunny = nb.value.trim();
    if (nr) ob.bear = nr.value.trim();
    const ct = $('#obCount');
    if (ct) ob.count = Math.max(1, Math.min(60, parseInt(ct.value, 10) || 1));
    $$('[data-ob-name]').forEach(i => { ob.names[+i.dataset.obName] = i.value; });
    $$('[data-ob-pages]').forEach(i => { ob.pages[+i.dataset.obPages] = i.value; });
  }

  function readPages(input) {
    const v = parseInt(input && input.value, 10);
    if (!v || v < 1) return null;
    return Math.min(5000, v);
  }

  const Act = {
    tab(el) {
      const t = el.dataset.tab;
      if (UI.stack.length) { UI.scrolls[`book:${UI.stack[UI.stack.length - 1].id}`] = 0; }
      UI.stack = [];
      UI.tab = t;
      render();
    },
    back() { window.__onBack(); },
    raffle() { Raffle.open(); },
    rafflePage(el) { Raffle.open(el.dataset.book); },

    openBook(el) {
      UI.stack = [{ type: 'book', id: el.dataset.book }];
      UI.scrolls[`book:${el.dataset.book}`] = 0;
      UI.anim = 'book';
      render();
    },
    filter(el) { UI.filters[el.dataset.book] = el.dataset.f; render(); },
    page(el) { Sheets.page(el.dataset.book, +el.dataset.n); },
    addPhoto(el) { addPhotoFlow(el.dataset.book, +el.dataset.n); },
    addBefore(el) { beforeFlow(el.dataset.book, +el.dataset.n, false); },
    async delBefore(el) {
      const b = Store.book(el.dataset.book), n = +el.dataset.n;
      const ok = await ask({ title: '¿Borrar la foto del dibujo sin pintar?', text: 'También se olvidan las ideas de color de esta página.', ok: 'Sí, borrar', danger: true });
      if (!ok) return;
      Store.removeBefore(b, n);
      refreshAll();
      toast('Foto borrada');
    },
    finish(el) { finishFlow(el.dataset.book, +el.dataset.n); },
    bulk(el) { bulkFlow(el.dataset.book); },
    flip(el) {
      const b = Store.book(el.dataset.book);
      const items = Store.photoItems(b.id).sort((a, c) => a.n - c.n || a.t - c.t);
      Viewer.open(items, 0, b.name);
    },
    viewRecent(el) {
      const items = Store.photoItems().sort((a, b) => b.t - a.t).slice(0, 12);
      Viewer.open(items, +el.dataset.i, 'Tus últimas obras');
    },
    viewPhoto(el) {
      const b = Store.book(el.dataset.book);
      const items = Store.photoItems(b.id).sort((a, c) => a.n - c.n || a.t - c.t);
      const idx = items.findIndex(x => x.id === el.dataset.id);
      Viewer.open(items, Math.max(0, idx), b.name);
    },
    async delPhoto(el) {
      const b = Store.book(el.dataset.book), n = +el.dataset.n;
      const ok = await ask({ title: '¿Borrar esta foto?', text: 'La página seguirá marcada como terminada.', ok: 'Sí, borrar', danger: true });
      if (!ok) return;
      Store.removePhoto(b, n, el.dataset.id);
      refreshAll();
      toast('Foto borrada');
    },
    async setState(el) {
      const b = Store.book(el.dataset.book), n = +el.dataset.n, s = el.dataset.s;
      const r = Store.rec(b, n);
      if (s === 'avail' && r && r.ph.length) {
        const ok = await ask({ title: '¿Devolver la página al sorteo?', text: r.ph.length === 1 ? 'Se borrará la foto de esta página.' : `Se borrarán las ${r.ph.length} fotos de esta página.`, ok: 'Sí, devolver', danger: true });
        if (!ok) return;
      }
      Store.setState(b, n, s);
      Platform.haptic('light');
      refreshAll();
      if (s === 'done') { closeSheet(); celebrate(b, n, null); }
      else toast({ wip: '🖍️ ¡A pintar! Ya no saldrá en el sorteo', avail: '↩️ Volvió al sorteo', skip: '🚫 No saldrá en el sorteo' }[s]);
    },
    async savePages(el) {
      const b = Store.book(el.dataset.book);
      const v = readPages($('#bookPages'));
      if (!v) { toast('Escribe un número de páginas 📏'); return; }
      Store.setPages(b, v);
      render();
      toast('📏 ¡Guardado!');
    },

    addBook() { Sheets.addBook(); },
    pickColor(el) {
      $$('.swatch', el.parentNode).forEach(s => s.classList.remove('on'));
      el.classList.add('on');
      const h = $('#nbColor');
      if (h) h.value = el.dataset.c;
    },
    saveNewBook() {
      const name = $('#nbName').value.trim();
      const pages = readPages($('#nbPages'));
      const color = parseInt($('#nbColor').value, 10) || 0;
      Store.addBook(name, pages, color);
      Store.save();
      closeSheet(true);
      UI.stack = [];
      UI.tab = 'books';
      render();
      toast('📚 ¡Libro agregado!');
    },
    editBook(el) { Sheets.editBook(el.dataset.book); },
    saveBook(el) {
      const b = Store.book(el.dataset.book);
      const name = $('#ebName').value.trim();
      const raw = $('#ebPages').value.trim();
      const color = parseInt($('#nbColor').value, 10);
      if (!name) { toast('El libro necesita un nombre ✏️'); return; }
      const maxUsed = Store.maxUsedPage(b);
      let pages = b.pages;
      if (raw === '') {
        if (maxUsed > 0) { toast('Este libro ya tiene progreso: necesita su número de páginas'); return; }
        pages = null;
      } else {
        pages = readPages($('#ebPages'));
        if (!pages) { toast('Escribe un número de páginas válido'); return; }
        if (pages < maxUsed) { toast(`La página ${maxUsed} ya tiene progreso: el libro necesita al menos ${maxUsed} páginas`, 3600); return; }
      }
      b.name = name;
      b.pages = pages;
      if (Number.isInteger(color)) b.color = color;
      Store.save();
      closeSheet(true);
      render();
      toast('✨ ¡Cambios guardados!');
    },
    async deleteBook(el) {
      const b = Store.book(el.dataset.book);
      const s = Store.stats(b);
      const ok = await ask({
        char: Chars.bunny({ expr: 'sleepy' }),
        title: `¿Borrar «${esc(b.name)}»?`,
        text: s.photos ? `También se borrarán sus ${s.photos} fotos. No se puede deshacer.` : 'No se puede deshacer.',
        ok: 'Sí, borrar libro', danger: true,
      });
      if (!ok) return;
      Store.deleteBook(b);
      closeSheet(true);
      UI.stack = [];
      UI.tab = 'books';
      render();
      toast('Libro borrado');
    },
    saveBulk(el) {
      const b = Store.book(el.dataset.book);
      const byPage = {};
      let bad = null, assigned = 0;
      const unassigned = [];
      $$('[data-bulk]').forEach(inp => {
        inp.style.borderColor = '';
        const raw = inp.value.trim();
        if (!raw) { unassigned.push(inp.dataset.bulk); return; }
        const n = parseInt(raw, 10);
        if (!n || n < 1 || n > b.pages) { bad = bad || inp; inp.style.borderColor = '#e5508f'; return; }
        (byPage[n] = byPage[n] || []).push(inp.dataset.bulk);
        assigned++;
      });
      if (bad) { toast(`Las páginas van del 1 al ${b.pages} 📏`); bad.focus(); return; }
      if (!assigned) { toast('Escribe el número de página de al menos una foto'); return; }
      const pages = Object.keys(byPage);
      pages.forEach(n => Store.addPhotos(b, +n, byPage[n]));
      unassigned.forEach(id => Platform.del(id));
      if (UI.sheet && UI.sheet.markSaved) UI.sheet.markSaved();
      closeSheet(true);
      render();
      FX.burst();
      toast(`💖 ${plural(pages.length, 'página marcada', 'páginas marcadas')} como terminada${pages.length === 1 ? '' : 's'}`, 3200);
    },

    closeSheet() { closeSheet(); },
    dialogCancel() { if (UI.dialog) UI.dialog.cancel(); },
    dialogPick(el) {
      if (!UI.dialog) return;
      const b = UI.dialog.buttons[+el.dataset.i];
      if (b && b.run) { try { b.run(); } catch (err) { console.error(err); } }
      UI.dialog.pick(b ? b.value : null);
    },

    // sorteo
    rClose() { Raffle.close(); },
    rSpin() { Raffle.spin(); },
    rInc(el) {
      const st = Raffle.st;
      if (!st || st.spinning) return;
      const id = el.dataset.book;
      if (st.include.has(id)) st.include.delete(id); else st.include.add(id);
      st.result = null;
      Raffle.paintBody();
    },
    rToPage(el) { Raffle.toBook(el.dataset.book); Raffle.render(); },
    rSavePages() {
      const st = Raffle.st;
      const b = Store.book(st.bookId);
      const v = readPages($('#rPages'));
      if (!v) { toast('Escribe un número de páginas 📏'); return; }
      Store.setPages(b, v);
      st.step = 'page';
      Raffle.render();
    },
    rRoll() { Raffle.roll(); },
    rYes() { Raffle.confirm(); },
    rIdeas() {
      const st = Raffle.st;
      if (!st) return;
      const id = st.bookId, n = st.page;
      Raffle.close();
      if (window.Studio) Studio.ideasFor(id, n, 'ideas');
    },
    rGoBook() {
      const id = Raffle.st && Raffle.st.bookId;
      Raffle.close();
      if (id) { UI.stack = [{ type: 'book', id }]; UI.anim = 'book'; UI.filters[id] = 'all'; render(); }
    },

    // visor
    vClose() { Viewer.close(); },
    vGo(el) { Viewer.go(+el.dataset.d); },

    // ajustes
    async export() {
      const r = await Platform.exportBackup();
      idle();
      if (!r.ok) { if (r.info !== 'cancel') toast('No se pudo preparar la copia 😿'); return; }
      const n = plural(+r.info || 0, 'foto', 'fotos');
      if (!Platform.isWeb()) { toast(`💾 ¡Copia guardada! (${n})`, 3200); return; }
      // iPhone/web: compartir necesita un toque nuevo, así que la copia se entrega con un botón
      choose({
        char: Chars.bunny({ expr: 'sparkle' }),
        title: '¡Tu copia está lista! 💾',
        text: `Incluye tus libros y ${n}. Guárdala en Archivos, iCloud o Google Drive.`,
        buttons: [
          { label: '📤 Guardar copia', value: true, run: () => Platform.shareBackup() },
          { label: 'Ahora no', value: false, cls: 'ghost' },
        ],
      });
    },
    async import() {
      let started = null;
      const ok = await choose({
        char: Chars.bear({ expr: 'normal' }),
        title: '¿Restaurar una copia?',
        text: 'Se reemplazarán los libros, páginas y fotos que tienes ahora por los de la copia.',
        buttons: [
          { label: 'Elegir archivo .zip', value: true, run: () => { started = Platform.importBackup(); } },
          { label: 'Cancelar', value: false, cls: 'ghost' },
        ],
      });
      if (!ok || !started) return;
      const r = await started;
      idle();
      if (r.ok) {
        Store.load();
        UI.stack = []; UI.tab = 'home';
        render();
        FX.burst();
        toast('📂 ¡Copia restaurada!', 3000);
      } else if (r.info !== 'cancel') toast('Ese archivo no parece una copia de Colorín 😿', 3200);
    },
    async resetAll() {
      const ok = await ask({ char: Chars.bunny({ expr: 'sleepy' }), title: '¿Borrar todo?', text: 'Se borrarán todos tus libros, páginas y fotos de la app.', ok: 'Sí, borrar todo', danger: true });
      if (!ok) return;
      const ok2 = await ask({ title: '¿Segura, segura?', text: 'Esto no se puede deshacer.', ok: 'Borrar definitivamente', danger: true });
      if (!ok2) return;
      Store.resetAll();
      UI.stack = []; UI.tab = 'home';
      UI.ob = { step: 0, name: Store.settings.name || '', bunny: '', bear: '', count: 3, names: [], pages: [] };
      render();
    },

    skipInstall() { UI.skipInstall = true; render(); },

    // bienvenida
    obNext() {
      captureOnboarding();
      UI.ob.step = Math.min(2, UI.ob.step + 1);
      render();
    },
    obBack() { captureOnboarding(); UI.ob.step = Math.max(0, UI.ob.step - 1); render(); },
    obCount(el) {
      captureOnboarding();
      UI.ob.count = Math.max(1, Math.min(60, UI.ob.count + (+el.dataset.d)));
      const inp = $('#obCount');
      if (inp) inp.value = UI.ob.count;
    },
    obFinish() {
      captureOnboarding();
      const ob = UI.ob;
      Store.settings.name = ob.name || '';
      if (ob.bunny) Store.settings.bunny = ob.bunny;
      if (ob.bear) Store.settings.bear = ob.bear;
      for (let i = 0; i < ob.count; i++) {
        const p = parseInt(ob.pages[i], 10);
        Store.addBook((ob.names[i] || '').trim() || `Libro ${i + 1}`, p > 0 ? p : null, i % Store.COVERS.length);
      }
      Store.settings.onboarded = true;
      Store.save();
      UI.tab = 'home';
      UI.stack = [];
      render();
      FX.burst({ count: 150 });
      toast(`¡Listo${Store.settings.name ? ', ' + Store.settings.name : ''}! A colorear 🎨`, 3000);
    },
  };

  /* =================== eventos =================== */
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]');
    if (!el || UI.busyOn) return;
    const fn = Act[el.dataset.act];
    if (!fn) return;
    e.preventDefault();
    try { fn(el, e); } catch (err) { console.error(err); toast('Ups, algo falló 😿'); }
  });

  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    const t = e.target;
    if (!t || !t.dataset || !t.dataset.enter) return;
    e.preventDefault();
    const btn = document.getElementById(t.dataset.enter);
    if (btn) btn.click();
  });

  let setTimer = 0;
  document.addEventListener('input', e => {
    const k = e.target && e.target.dataset && e.target.dataset.set;
    if (!k) return;
    Store.settings[k] = e.target.value.trim() || ({ bunny: 'Conejita', bear: 'Osito' }[k] || '');
    clearTimeout(setTimer);
    setTimer = setTimeout(() => Store.save(), 400);
  });

  window.addEventListener('resize', () => fitLabels($('#view')));

  /* =================== arranque =================== */
  async function boot() {
    if (window.__webReady) { try { await window.__webReady; } catch (e) { /* nada */ } }
    Store.load();
    if (!Store.settings.onboarded && Store.books.length) Store.settings.onboarded = true;
    render();
  }

  /* capas a pantalla completa (estudio de arte), encima del sorteo y del visor */
  function openLayer(html, opts) {
    opts = opts || {};
    const el = document.createElement('div');
    el.className = 'layer ' + (opts.cls || '');
    el.innerHTML = html;
    document.body.appendChild(el);
    // over: la capa va encima de las hojas (por ejemplo, el editor de fotos abierto desde la ficha de una página)
    const layer = { el, bars: opts.bars || ['#fff6f9', '#fff6f9'], onClose: opts.onClose || null, over: !!opts.over };
    if (layer.over) el.classList.add('over');
    layer.back = opts.back || (() => closeLayer(layer));
    UI.layers.push(layer);
    sync();
    return layer;
  }
  function closeLayer(layer) {
    const i = UI.layers.indexOf(layer);
    if (i < 0) return;
    UI.layers.splice(i, 1);
    layer.el.classList.add('out');
    setTimeout(() => layer.el.remove(), 220);
    if (layer.onClose) layer.onClose();
    sync();
  }

  window.App = {
    toast, busy, idle, render, UI, Store, Act, Screens, ICON, esc, rel, plural, trunc, sleep, randInt,
    openSheet, setSheetContent, closeSheet, choose, ask, FX, Viewer, pickPhotos, beforeFlow, refreshAll, sync,
    openLayer, closeLayer,
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
