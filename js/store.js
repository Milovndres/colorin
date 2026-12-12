/* Datos de Colorín: libros, páginas, fotos y ajustes.
   Se guardan en el teléfono (archivo data.json de la app) cada vez que algo cambia. */
(function () {
  'use strict';

  /* ---------- puente con Android ---------- */
  const N = () => window.Android;
  const pending = new Map();
  let seq = 0;

  function call(start) {
    return new Promise(resolve => {
      const rid = ++seq;
      pending.set(rid, resolve);
      try { start(rid); } catch (e) { pending.delete(rid); resolve({ error: String(e) }); }
    });
  }

  window.__native = function (event, rid, a, b) {
    if (event === 'pickStart') { window.App && App.busy(a === 1 ? 'Guardando tu foto…' : `Guardando ${a} fotos…`); return; }
    if (event === 'exportStart') { window.App && App.busy('Preparando tu copia…'); return; }
    if (event === 'importStart') { window.App && App.busy('Restaurando tu copia…'); return; }
    const resolve = pending.get(rid);
    if (!resolve) return;
    pending.delete(rid);
    if (event === 'pick') resolve({ ids: Array.isArray(a) ? a : [], failed: b || 0 });
    else if (event === 'save') resolve({ id: a ? String(a) : null });
    else resolve({ ok: !!a, info: b });
  };

  const Platform = {
    load() { try { return N().loadData() || ''; } catch (e) { console.error(e); return ''; } },
    save(json) { try { return N().saveData(json) !== false; } catch (e) { console.error(e); return false; } },
    photo(id, thumb) {
      const n = N();
      if (n && n.photoUrl) return n.photoUrl(id, !!thumb);
      return (thumb ? 'thumbs/' : 'photos/') + id + '.jpg';
    },
    /* foto en calidad completa (en iPhone se carga aparte de la miniatura) */
    photoFull(id) {
      const n = N();
      if (n && n.fullUrl) return n.fullUrl(id);
      return Promise.resolve(this.photo(id, false));
    },
    pick(multiple) { return call(rid => N().pickPhotos(rid, !!multiple)); },
    del(id) { try { N().deletePhoto(String(id)); } catch (e) { console.error(e); } },
    /* guarda como foto nueva un lienzo ya editado (recortado / enderezado); devuelve { id } */
    saveEdited(canvas) {
      return call(rid => {
        const n = N();
        if (n.saveCanvas) n.saveCanvas(rid, canvas);                    // iPhone: se guarda directo
        else n.saveEdited(rid, canvas.toDataURL('image/jpeg', 0.9));   // Android: viaja como texto
      });
    },
    exportBackup() { return call(rid => N().exportBackup(rid)); },
    importBackup() { return call(rid => N().importBackup(rid)); },
    /* solo en iPhone/web: abre el menú Compartir con la copia ya preparada (debe llamarse dentro de un toque) */
    shareBackup() { try { return N().shareBackup(); } catch (e) { return false; } },
    setBack(on) { try { N().setBackEnabled(!!on); } catch (e) { /* sin puente */ } },
    setBars(top, bottom) { try { N().setBarColors(top, bottom); } catch (e) { /* sin puente */ } },
    haptic(kind) { try { N().haptic(kind || 'light'); } catch (e) { /* sin puente */ } },
    version() { try { return N().appVersion(); } catch (e) { return '1.0'; } },
    isWeb() { return !!(N() && N().__web); },
    isIOS() { try { return !!N().isIOS(); } catch (e) { return false; } },
    isInstalled() { try { return N().isInstalled ? !!N().isInstalled() : true; } catch (e) { return true; } },
    platformName() { return this.isWeb() ? (this.isIOS() ? 'iPhone' : 'web') : 'Android'; },
  };

  /* ---------- colores de portada ---------- */
  const COVERS = [
    { bg: '#ffc2d6', ink: '#a8325f' }, // rosa
    { bg: '#d6c8ff', ink: '#5b41b8' }, // lila
    { bg: '#bdebd8', ink: '#2f7a5c' }, // menta
    { bg: '#ffd6bd', ink: '#a24e1b' }, // durazno
    { bg: '#c3e3ff', ink: '#2b67a3' }, // celeste
    { bg: '#fff0a6', ink: '#8a6a00' }, // limón
    { bg: '#ffc0b8', ink: '#a63b2c' }, // coral
    { bg: '#ecd0ff', ink: '#8336a8' }, // lavanda
  ];

  const LIVE = { wip: 1, done: 1, skip: 1 };
  /* borra una foto y, si estaba editada (recortada), también su original */
  const delPh = x => { if (!x) return; Platform.del(x.id); if (x.orig && x.orig !== x.id) Platform.del(x.orig); };
  /* pone la versión editada en lugar de la que había (la original se conserva para poder volver) */
  function swapIn(x, res) {
    if (x.orig && x.orig !== x.id && x.id !== res.id) Platform.del(x.id); // la edición anterior ya no sirve
    x.id = res.id; x.orig = res.orig; x.ed = res.ed;
    if (x.orig === x.id) { delete x.orig; delete x.ed; }
    delete x.crop; delete x.rev;
  }
  function swapBack(x) {
    if (!x.orig || x.orig === x.id) return null;
    Platform.del(x.id);
    x.id = x.orig;
    delete x.orig; delete x.ed; delete x.crop; delete x.rev;
    return x.id;
  }

  /* ---------- almacén ---------- */
  const Store = {
    d: null,
    COVERS,

    defaults() {
      return { v: 2, createdAt: Date.now(), settings: { name: '', bunny: 'Conejita', bear: 'Osito', onboarded: false }, books: [], figs: [], learn: {} };
    },

    load() {
      const raw = Platform.load();
      let d = null;
      if (raw) {
        try { d = JSON.parse(raw); } catch (e) {
          console.error('data.json ilegible', e);
          try { localStorage.setItem('colorin.corrupt.' + Date.now(), raw); } catch (_) { /* nada */ }
        }
      }
      if (!d || typeof d !== 'object' || !Array.isArray(d.books)) d = this.defaults();
      // v1 guardaba en "bunny" el nombre de la persona (se preguntaba "¿Cómo te llamas?")
      if (!(d.v >= 2) && d.settings && d.settings.name == null) {
        const old = String(d.settings.bunny || '').trim();
        d.settings.name = old && old !== 'Conejita' ? old : '';
        d.settings.bunny = 'Conejita';
      }
      d.v = 2;
      d.settings = Object.assign(this.defaults().settings, d.settings || {});
      d.books = d.books.filter(b => b && typeof b === 'object').map((b, i) => ({
        id: String(b.id || ('b' + i + Date.now().toString(36))),
        name: String(b.name || `Libro ${i + 1}`),
        pages: b.pages == null || b.pages === '' ? null : (parseInt(b.pages, 10) || null),
        color: Number.isInteger(b.color) ? b.color % COVERS.length : i % COVERS.length,
        createdAt: b.createdAt || Date.now(),
        p: (b.p && typeof b.p === 'object') ? b.p : {},
      }));
      for (const b of d.books) {
        for (const k of Object.keys(b.p)) {
          const r = b.p[k];
          if (!r || typeof r !== 'object') { delete b.p[k]; continue; }
          r.ph = Array.isArray(r.ph) ? r.ph.filter(x => x && x.id) : [];
          if (r.before && !r.before.id) delete r.before;
          if (!LIVE[r.s]) {
            delete r.s; delete r.t; delete r.start;
            if (!r.ph.length && !r.before) { delete b.p[k]; continue; }
          }
        }
      }
      // figuras propias para "Luz y sombras" y técnicas ya practicadas
      d.figs = Array.isArray(d.figs) ? d.figs.filter(x => x && x.id) : [];
      d.learn = d.learn && typeof d.learn === 'object' && !Array.isArray(d.learn) ? d.learn : {};
      this.d = d;
      return d;
    },

    save() {
      this.d.updatedAt = Date.now();
      const ok = Platform.save(JSON.stringify(this.d));
      if (!ok && window.App) App.toast('⚠️ No se pudo guardar. Inténtalo de nuevo.');
      return ok;
    },

    /* ---- consultas ---- */
    get settings() { return this.d.settings; },
    get books() { return this.d.books; },
    book(id) { return this.d.books.find(b => b.id === id) || null; },
    cover(b) { return COVERS[(b && b.color) % COVERS.length] || COVERS[0]; },
    rec(b, n) { return b.p[String(n)] || null; },
    state(b, n) { const r = this.rec(b, n); return r && LIVE[r.s] ? r.s : 'avail'; },

    stats(b) {
      let done = 0, wip = 0, skip = 0, photos = 0;
      for (const [k, r] of Object.entries(b.p)) {
        const n = +k;
        if (b.pages != null && n > b.pages) continue;
        if (r.s === 'done') done++;
        else if (r.s === 'wip') wip++;
        else if (r.s === 'skip') skip++;
        photos += r.ph.length;
      }
      const known = b.pages != null;
      const total = known ? Math.max(0, b.pages - skip) : 0;
      const avail = known ? Math.max(0, total - done - wip) : 0;
      return { known, pages: b.pages, total, done, wip, skip, avail, photos, pct: total ? done / total : 0, complete: known && total > 0 && done >= total };
    },

    totals() {
      const t = { books: this.d.books.length, known: 0, unknown: 0, total: 0, done: 0, wip: 0, avail: 0, photos: 0, complete: 0 };
      for (const b of this.d.books) {
        const s = this.stats(b);
        t.photos += s.photos;
        t.wip += s.wip;
        if (!s.known) { t.unknown++; continue; }
        t.known++; t.total += s.total; t.done += s.done; t.avail += s.avail;
        if (s.complete) t.complete++;
      }
      t.pct = t.total ? t.done / t.total : 0;
      return t;
    },

    availablePages(b) {
      const out = [];
      if (b.pages == null) return out;
      for (let n = 1; n <= b.pages; n++) { const r = b.p[n]; if (!r || !LIVE[r.s]) out.push(n); }
      return out;
    },

    canRaffle(b) { return b.pages == null || this.availablePages(b).length > 0; },

    wipList() {
      const out = [];
      for (const b of this.d.books) for (const [k, r] of Object.entries(b.p)) {
        if (r.s === 'wip' && (b.pages == null || +k <= b.pages)) out.push({ book: b, n: +k, rec: r });
      }
      return out.sort((a, c) => (a.rec.start || a.rec.t || 0) - (c.rec.start || c.rec.t || 0));
    },

    /* fotos de páginas terminadas: [{book, n, id, t}] */
    photoItems(bookId) {
      const out = [];
      for (const b of this.d.books) {
        if (bookId && b.id !== bookId) continue;
        for (const [k, r] of Object.entries(b.p)) {
          if (b.pages != null && +k > b.pages) continue;
          for (const ph of r.ph) out.push({ book: b, n: +k, id: ph.id, t: ph.t || r.t || 0 });
        }
      }
      return out;
    },

    lastPhoto(b) {
      let best = null;
      for (const [k, r] of Object.entries(b.p)) {
        if (b.pages != null && +k > b.pages) continue;
        for (const ph of r.ph) if (!best || (ph.t || 0) > (best.t || 0)) best = ph;
      }
      return best;
    },

    /* ---- cambios ---- */
    newId(prefix) { return (prefix || '') + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); },

    addBook(name, pages, color) {
      const used = this.d.books.length;
      const b = {
        id: this.newId('b'), name: (name || '').trim() || `Libro ${used + 1}`,
        pages: pages ? Math.max(1, Math.min(5000, parseInt(pages, 10))) : null,
        color: Number.isInteger(color) ? color : used % COVERS.length, createdAt: Date.now(), p: {},
      };
      this.d.books.push(b);
      return b;
    },

    deleteBook(b) {
      for (const r of Object.values(b.p)) {
        for (const ph of r.ph) delPh(ph);
        delPh(r.before);
      }
      this.d.books = this.d.books.filter(x => x.id !== b.id);
      this.save();
    },

    maxUsedPage(b) {
      let m = 0;
      for (const k of Object.keys(b.p)) m = Math.max(m, +k);
      return m;
    },

    setPages(b, pages) {
      b.pages = Math.max(1, Math.min(5000, parseInt(pages, 10)));
      this.save();
    },

    setState(b, n, s) {
      const key = String(n);
      const r = b.p[key];
      if (!s || s === 'avail') {
        if (r) {
          for (const ph of r.ph) delPh(ph);
          r.ph = [];
          delete r.s; delete r.t; delete r.start;
          if (!r.before) delete b.p[key]; // la foto "antes" (y sus ideas) se conservan
        }
      } else {
        const rec = r || (b.p[key] = { ph: [] });
        rec.s = s;
        rec.t = Date.now();
        if (s === 'wip') rec.start = Date.now();
      }
      this.save();
    },

    addPhotos(b, n, ids) {
      const key = String(n);
      const rec = b.p[key] || (b.p[key] = { ph: [] });
      const now = Date.now();
      ids.forEach((id, i) => rec.ph.push({ id, t: now + i }));
      if (rec.s !== 'done') { rec.s = 'done'; rec.t = now; }
      this.save();
    },

    /* foto del dibujo sin pintar: no cambia el estado de la página */
    setBefore(b, n, id) {
      const key = String(n);
      const rec = b.p[key] || (b.p[key] = { ph: [] });
      if (rec.before && rec.before.id !== id) delPh(rec.before);
      rec.before = { id, t: Date.now(), crop: null };
      delete rec.idea;
      this.save();
    },
    removeBefore(b, n) {
      const key = String(n), rec = b.p[key];
      if (!rec || !rec.before) return;
      delPh(rec.before);
      delete rec.before; delete rec.idea;
      if (!LIVE[rec.s] && !rec.ph.length) delete b.p[key];
      this.save();
    },
    setCrop(b, n, crop) {
      const rec = this.rec(b, n);
      if (!rec || !rec.before) return;
      rec.before.crop = crop;
      this.save();
    },
    setIdea(b, n, idea) {
      const rec = this.rec(b, n);
      if (!rec) return;
      if (idea) rec.idea = idea; else delete rec.idea;
      this.save();
    },
    beforeList() {
      const out = [];
      for (const b of this.d.books) for (const [k, r] of Object.entries(b.p)) {
        if (r.before && (b.pages == null || +k <= b.pages)) out.push({ book: b, n: +k, rec: r });
      }
      return out.sort((a, c) => (c.rec.before.t || 0) - (a.rec.before.t || 0));
    },

    /* qué es el dibujo de una página, con las palabras de la persona (lo usan las frases de la review) */
    setWhat(b, n, text) {
      const rec = this.rec(b, n);
      if (!rec) return;
      const t = String(text || '').replace(/[«»<>{}]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);
      if (t) rec.what = t; else delete rec.what;
      this.save();
    },

    /* foto terminada: su recorte (para la review) y la última nota que obtuvo */
    setPhotoCrop(b, n, id, crop) {
      const rec = this.rec(b, n), ph = rec && rec.ph.find(p => p.id === id);
      if (!ph) return;
      if (crop) ph.crop = crop; else delete ph.crop;
      delete ph.rev;
      this.save();
    },
    setPhotoReview(b, n, id, rev) {
      const rec = this.rec(b, n), ph = rec && rec.ph.find(p => p.id === id);
      if (!ph) return;
      ph.rev = rev;
      this.save();
    },

    removePhoto(b, n, id) {
      const rec = this.rec(b, n);
      if (!rec) return;
      const gone = rec.ph.find(p => p.id === id);
      rec.ph = rec.ph.filter(p => p.id !== id);
      if (gone) delPh(gone); else Platform.del(id);
      this.save();
    },

    /* ---- fotos editadas (recortadas / enderezadas): res = { id, orig, ed } ---- */
    replacePhoto(b, n, id, res) {
      const rec = this.rec(b, n), ph = rec && rec.ph.find(p => p.id === id);
      if (!ph) return;
      swapIn(ph, res);
      this.save();
    },
    restorePhoto(b, n, id) {
      const rec = this.rec(b, n), ph = rec && rec.ph.find(p => p.id === id);
      const back = ph ? swapBack(ph) : null;
      if (back) this.save();
      return back;
    },
    replaceBefore(b, n, res) {
      const rec = this.rec(b, n);
      if (!rec || !rec.before) return;
      swapIn(rec.before, res);
      rec.before.crop = null;
      this.save();
    },
    restoreBefore(b, n) {
      const rec = this.rec(b, n);
      const back = rec && rec.before ? swapBack(rec.before) : null;
      if (back) { rec.before.crop = null; this.save(); }
      return back;
    },
    replaceFig(id, res) {
      const f = this.d.figs.find(x => x.id === id);
      if (!f) return;
      swapIn(f, res);
      this.save();
    },
    restoreFig(id) {
      const f = this.d.figs.find(x => x.id === id);
      const back = f ? swapBack(f) : null;
      if (back) this.save();
      return back;
    },

    /* ---- figuras propias (fotos) para jugar con la luz ---- */
    get figs() { return this.d.figs; },
    addFig(id) {
      this.d.figs.unshift({ id, t: Date.now() });
      while (this.d.figs.length > 12) delPh(this.d.figs.pop());
      this.save();
    },
    removeFig(id) {
      const gone = this.d.figs.find(f => f.id === id);
      this.d.figs = this.d.figs.filter(f => f.id !== id);
      if (gone) delPh(gone); else Platform.del(id);
      this.save();
    },

    /* ---- técnicas practicadas ---- */
    lessonDone(id) { return !!this.d.learn[id]; },
    setLessonDone(id, on) {
      if (on) this.d.learn[id] = Date.now(); else delete this.d.learn[id];
      this.save();
    },

    resetAll() {
      for (const b of this.d.books) for (const r of Object.values(b.p)) {
        for (const ph of r.ph) delPh(ph);
        delPh(r.before);
      }
      for (const f of this.d.figs) delPh(f);
      const keep = { name: this.d.settings.name, bunny: this.d.settings.bunny, bear: this.d.settings.bear };
      this.d = this.defaults();
      Object.assign(this.d.settings, keep);
      this.save();
    },
  };

  window.Platform = Platform;
  window.Store = Store;
})();
