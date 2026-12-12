/* Colorín en iPhone (o en cualquier navegador): este archivo hace lo mismo que MainActivity.java
   hace en Android, pero guardando todo dentro del teléfono con IndexedDB.
   En la APK de Android no se usa: ahí window.Android ya existe y este archivo no hace nada. */
(function () {
  'use strict';
  if (window.Android) return;

  const APP_VERSION = '1.6';
  const LS_KEY = 'colorin.data';
  const DB_NAME = 'colorin';
  const SAFE_JPG = /^[A-Za-z0-9_-]{1,64}\.jpg$/;
  const thumbs = new Map(); // id -> URL de la miniatura
  const fulls = new Map();  // id -> URL de la foto grande
  const loadingFull = new Set();
  let db = null;
  let dataCache = '';
  let pendingBackup = null;

  const isLocal = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  const ua = navigator.userAgent || '';
  const devFlag = f => isLocal && new RegExp('[?&]' + f + '=1\\b').test(location.search);
  const IOS = devFlag('ios') || /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const MOBILE = IOS || /Android/i.test(ua);
  const installed = () => devFlag('standalone') || window.navigator.standalone === true ||
    !!(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);

  /* ------------------------------------------------------------ IndexedDB */
  function openDb() {
    return new Promise((resolve, reject) => {
      const r = indexedDB.open(DB_NAME, 1);
      r.onupgradeneeded = () => {
        const d = r.result;
        ['kv', 'photos', 'thumbs'].forEach(n => { if (!d.objectStoreNames.contains(n)) d.createObjectStore(n); });
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
      r.onblocked = () => reject(new Error('IndexedDB bloqueada'));
    });
  }
  function run(stores, mode, fn) {
    return new Promise((resolve, reject) => {
      const t = db.transaction(stores, mode);
      let out;
      const rq = fn(t);
      if (rq) rq.onsuccess = () => { out = rq.result; };
      t.oncomplete = () => resolve(out);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error || new Error('transacción cancelada'));
    });
  }
  const idbGet = (store, key) => run(store, 'readonly', t => t.objectStore(store).get(key));
  const idbPut = (store, key, val) => run(store, 'readwrite', t => t.objectStore(store).put(val, key));
  const idbKeys = store => run(store, 'readonly', t => t.objectStore(store).getAllKeys());
  const asBlob = v => (v instanceof Blob ? v : new Blob([v], { type: 'image/jpeg' }));

  async function putPhoto(id, full, thumb) {
    const write = (f, t) => run(['photos', 'thumbs'], 'readwrite', tx => {
      tx.objectStore('photos').put(f, id);
      tx.objectStore('thumbs').put(t, id);
    });
    try {
      await write(full, thumb);
    } catch (e) {
      // navegadores antiguos que no guardan Blob: se guardan los bytes
      await write(await full.arrayBuffer(), await thumb.arrayBuffer());
    }
  }
  function delPhoto(id) {
    return run(['photos', 'thumbs'], 'readwrite', tx => {
      tx.objectStore('photos').delete(id);
      tx.objectStore('thumbs').delete(id);
    });
  }
  function loadThumbs() {
    return new Promise(resolve => {
      const c = db.transaction('thumbs').objectStore('thumbs').openCursor();
      c.onsuccess = () => {
        const cur = c.result;
        if (!cur) return resolve();
        thumbs.set(String(cur.key), URL.createObjectURL(asBlob(cur.value)));
        cur.continue();
      };
      c.onerror = () => resolve();
    });
  }
  function forgetUrls() {
    thumbs.forEach(u => URL.revokeObjectURL(u));
    fulls.forEach(u => URL.revokeObjectURL(u));
    thumbs.clear();
    fulls.clear();
  }

  /* ------------------------------------------------------------ datos */
  const stamp = s => { try { const o = JSON.parse(s); return o.updatedAt || o.createdAt || 0; } catch (e) { return -1; } };

  async function readData() {
    let a = null, b = null;
    try { a = await idbGet('kv', 'data'); } catch (e) { /* sin IndexedDB */ }
    try { b = localStorage.getItem(LS_KEY); } catch (e) { /* sin localStorage */ }
    if (a && b) return stamp(b) > stamp(a) ? b : a;
    return a || b || '';
  }
  function writeData(s) {
    dataCache = s;
    let ok = false;
    try { localStorage.setItem(LS_KEY, s); ok = true; } catch (e) { /* lleno o desactivado */ }
    if (db) {
      const p = idbPut('kv', 'data', s);
      p.catch(e => console.error('No se pudo guardar en IndexedDB', e));
      return { ok: true, done: p };
    }
    return { ok, done: Promise.resolve() };
  }

  /* ------------------------------------------------------------ fotos */
  function loadImg(blob) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => resolve({ img, url });
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('No es una imagen que el teléfono pueda leer')); };
      img.src = url;
    });
  }
  function scaledCanvas(src, w0, h0, max) {
    const k = Math.min(1, max / Math.max(w0, h0));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w0 * k));
    c.height = Math.max(1, Math.round(h0 * k));
    const g = c.getContext('2d');
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, c.width, c.height);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(src, 0, 0, c.width, c.height);
    return c;
  }
  function canvasBlob(c, q) {
    return new Promise((resolve, reject) => c.toBlob(b => (b ? resolve(b) : reject(new Error('toBlob'))), 'image/jpeg', q));
  }
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  /* La foto se achica a 1800 px (más una miniatura de 480 px), igual que en Android. */
  async function storeImage(blob) {
    const { img, url } = await loadImg(blob);
    let full, small;
    try {
      full = scaledCanvas(img, img.naturalWidth, img.naturalHeight, 1800);
      const fullBlob = await canvasBlob(full, 0.88);
      small = scaledCanvas(full, full.width, full.height, 480);
      const thumbBlob = await canvasBlob(small, 0.82);
      const id = newId();
      await putPhoto(id, fullBlob, thumbBlob);
      thumbs.set(id, URL.createObjectURL(thumbBlob));
      fulls.set(id, URL.createObjectURL(fullBlob));
      return id;
    } finally {
      URL.revokeObjectURL(url);
      [full, small].forEach(c => { if (c) { c.width = 0; c.height = 0; } }); // Safari libera la memoria
    }
  }
  async function thumbFrom(blob) {
    const { img, url } = await loadImg(blob);
    try {
      const c = scaledCanvas(img, img.naturalWidth, img.naturalHeight, 480);
      const b = await canvasBlob(c, 0.82);
      c.width = 0; c.height = 0;
      return b;
    } finally { URL.revokeObjectURL(url); }
  }
  function loadFull(id) {
    if (loadingFull.has(id) || !db) return;
    loadingFull.add(id);
    idbGet('photos', id).then(v => {
      if (!v) return;
      const u = URL.createObjectURL(asBlob(v));
      fulls.set(id, u);
      document.querySelectorAll('img[data-full]').forEach(img => { if (img.dataset.full === id) img.src = u; });
    }).catch(() => { /* se queda con la miniatura */ }).then(() => loadingFull.delete(id));
  }

  /* Imagen de prueba (solo en el PC, para pruebas automáticas sin abrir la galería). */
  function synthetic(seed) {
    const c = document.createElement('canvas');
    c.width = 600; c.height = 800;
    const g = c.getContext('2d');
    const pal = ['#ff8fb8', '#b8a2f5', '#9fe3c8', '#ffe58f', '#a8d8ff', '#ffb38a'];
    g.fillStyle = '#fffaf2'; g.fillRect(0, 0, 600, 800);
    g.translate(300, 400);
    for (let r = 9; r > 0; r--) {
      for (let i = 0; i < 12; i++) {
        g.save(); g.rotate((i / 12) * Math.PI * 2 + r * 0.2 + seed);
        g.fillStyle = pal[(i + r + seed) % pal.length];
        g.beginPath(); g.ellipse(0, r * 28, 18 + r * 2, 34 + r * 3, 0, 0, Math.PI * 2); g.fill();
        g.lineWidth = 3; g.strokeStyle = '#4a3640'; g.stroke(); g.restore();
      }
    }
    return canvasBlob(c, 0.9);
  }

  function fileInput(accept, multiple) {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = !!multiple;
    input.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0';
    document.body.appendChild(input);
    return input;
  }

  /* ------------------------------------------------------------ zip (copias de seguridad) */
  const CRC = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(bytes) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  /* Zip sin compresión (las fotos JPEG ya vienen comprimidas). Lo lee también la app de Android. */
  async function makeZip(files) {
    const enc = new TextEncoder();
    const now = new Date();
    const dtime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
    const ddate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    const parts = [], central = [];
    let offset = 0, cdSize = 0;
    for (const [name, blob] of files) {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const crc = crc32(bytes), size = bytes.length, nm = enc.encode(name);
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0, true); lh.setUint16(8, 0, true);
      lh.setUint16(10, dtime, true); lh.setUint16(12, ddate, true); lh.setUint32(14, crc, true);
      lh.setUint32(18, size, true); lh.setUint32(22, size, true); lh.setUint16(26, nm.length, true); lh.setUint16(28, 0, true);
      parts.push(lh.buffer, nm, blob);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0, true);
      ch.setUint16(10, 0, true); ch.setUint16(12, dtime, true); ch.setUint16(14, ddate, true); ch.setUint32(16, crc, true);
      ch.setUint32(20, size, true); ch.setUint32(24, size, true); ch.setUint16(28, nm.length, true);
      ch.setUint16(30, 0, true); ch.setUint16(32, 0, true); ch.setUint16(34, 0, true); ch.setUint16(36, 0, true);
      ch.setUint32(38, 0, true); ch.setUint32(42, offset, true);
      central.push(ch.buffer, nm);
      offset += 30 + nm.length + size;
      cdSize += 46 + nm.length;
    }
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, cdSize, true); end.setUint32(16, offset, true); end.setUint16(20, 0, true);
    return new Blob(parts.concat(central, [end.buffer]), { type: 'application/zip' });
  }
  /* Lee un zip (hecho aquí o por la app de Android). */
  async function readZip(file) {
    const size = file.size;
    const tailLen = Math.min(size, 65557);
    const tail = new DataView(await file.slice(size - tailLen).arrayBuffer());
    let eocd = -1;
    for (let i = tailLen - 22; i >= 0; i--) if (tail.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('no es un zip');
    const count = tail.getUint16(eocd + 10, true);
    const cdSize = tail.getUint32(eocd + 12, true), cdOff = tail.getUint32(eocd + 16, true);
    const cd = new DataView(await file.slice(cdOff, cdOff + cdSize).arrayBuffer());
    const dec = new TextDecoder();
    const entries = [];
    let p = 0;
    for (let i = 0; i < count; i++) {
      if (cd.getUint32(p, true) !== 0x02014b50) throw new Error('zip dañado');
      const nlen = cd.getUint16(p + 28, true), elen = cd.getUint16(p + 30, true), clen = cd.getUint16(p + 32, true);
      entries.push({
        method: cd.getUint16(p + 10, true), csize: cd.getUint32(p + 20, true), loff: cd.getUint32(p + 42, true),
        name: dec.decode(new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nlen)),
      });
      p += 46 + nlen + elen + clen;
    }
    async function blob(e, type) {
      const lh = new DataView(await file.slice(e.loff, e.loff + 30).arrayBuffer());
      if (lh.getUint32(0, true) !== 0x04034b50) throw new Error('zip dañado');
      const start = e.loff + 30 + lh.getUint16(26, true) + lh.getUint16(28, true);
      const raw = file.slice(start, start + e.csize);
      if (e.method === 0) return new Blob([raw], { type: type || '' });
      if (e.method === 8 && typeof DecompressionStream !== 'undefined') {
        const out = await new Response(raw.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
        return new Blob([out], { type: type || '' });
      }
      throw new Error('compresión no soportada');
    }
    return { entries, blob };
  }

  async function restoreZip(file) {
    const zip = await readZip(file);
    const byName = new Map(zip.entries.map(e => [e.name, e]));
    const dj = byName.get('data.json');
    if (!dj) throw new Error('no es una copia de Colorín');
    const text = await (await zip.blob(dj, 'application/json')).text();
    const parsed = JSON.parse(text);
    if (!parsed || !Array.isArray(parsed.books)) throw new Error('no es una copia de Colorín');
    // 1) fotos nuevas (los datos actuales siguen intactos si algo falla aquí)
    const keep = new Set();
    for (const e of zip.entries) {
      if (e.name.indexOf('photos/') !== 0) continue;
      const fname = e.name.slice(7);
      if (!SAFE_JPG.test(fname)) continue;
      const id = fname.slice(0, -4);
      const full = await zip.blob(e, 'image/jpeg');
      const te = byName.get('thumbs/' + fname);
      const thumb = te ? await zip.blob(te, 'image/jpeg') : await thumbFrom(full);
      await putPhoto(id, full, thumb);
      keep.add(id);
    }
    // 2) los datos
    await writeData(text).done;
    // 3) borrar fotos que eran de los datos anteriores
    for (const id of await idbKeys('photos')) if (!keep.has(String(id))) await delPhoto(id);
    for (const id of await idbKeys('thumbs')) if (!keep.has(String(id))) await delPhoto(id);
    forgetUrls();
    await loadThumbs();
    return keep.size;
  }

  /* ------------------------------------------------------------ puente (igual que en Android) */
  const emit = (...args) => setTimeout(() => window.__native && window.__native(...args), 0);

  window.Android = {
    __web: true,

    loadData: () => dataCache,
    saveData: s => writeData(String(s)).ok,

    photoUrl: (id, thumb) => {
      if (thumb) return thumbs.get(id) || '';
      const u = fulls.get(id);
      if (u) return u;
      loadFull(id);
      return thumbs.get(id) || '';
    },

    /* foto ya editada en la app (recortada / enderezada): se guarda como foto nueva, con su miniatura */
    saveCanvas: (rid, canvas) => {
      (async () => {
        let small = null;
        try {
          const fullBlob = await canvasBlob(canvas, 0.9);
          small = scaledCanvas(canvas, canvas.width, canvas.height, 480);
          const thumbBlob = await canvasBlob(small, 0.82);
          const id = newId();
          await putPhoto(id, fullBlob, thumbBlob);
          thumbs.set(id, URL.createObjectURL(thumbBlob));
          fulls.set(id, URL.createObjectURL(fullBlob));
          emit('save', rid, id, null);
        } catch (e) {
          console.error('No se pudo guardar la foto editada', e);
          emit('save', rid, null, null);
        } finally {
          if (small) { small.width = 0; small.height = 0; }
        }
      })();
    },

    pickPhotos: (rid, multiple) => {
      const fixed = isLocal ? localStorage.getItem('colorin.dev.photoUrl') : null;
      if (fixed) { // pruebas: usar una imagen conocida en vez de abrir la galería
        emit('pickStart', rid, 1);
        fetch(fixed, { cache: 'no-store' }).then(r => r.blob()).then(storeImage)
          .then(id => emit('pick', rid, [id], 0)).catch(() => emit('pick', rid, [], 1));
        return;
      }
      const auto = isLocal ? parseInt(localStorage.getItem('colorin.dev.autoPhotos') || '0', 10) : 0;
      if (auto > 0) {
        const n = multiple ? auto : 1;
        emit('pickStart', rid, n);
        (async () => {
          const ids = [];
          for (let i = 0; i < n; i++) ids.push(await storeImage(await synthetic(Math.floor(Math.random() * 50))));
          emit('pick', rid, ids, 0);
        })();
        return;
      }
      const input = fileInput('image/*', multiple);
      let done = false;
      const finish = (ids, failed) => { if (done) return; done = true; input.remove(); emit('pick', rid, ids, failed); };
      input.addEventListener('cancel', () => finish([], 0));
      input.addEventListener('change', async () => {
        const files = Array.prototype.slice.call(input.files || []);
        if (!files.length) return finish([], 0);
        emit('pickStart', rid, files.length);
        const ids = [];
        let failed = 0;
        for (const f of files) {
          try { ids.push(await storeImage(f)); } catch (e) { failed++; console.error(e); }
        }
        finish(ids, failed);
      });
      input.click();
    },

    fullUrl: id => {
      if (fulls.has(id)) return Promise.resolve(fulls.get(id));
      if (!db) return Promise.resolve(thumbs.get(id) || '');
      return idbGet('photos', id).then(v => {
        if (!v) return thumbs.get(id) || '';
        const u = URL.createObjectURL(asBlob(v));
        fulls.set(id, u);
        return u;
      });
    },

    deletePhoto: id => {
      [thumbs, fulls].forEach(m => { const u = m.get(id); if (u) { URL.revokeObjectURL(u); m.delete(id); } });
      if (db) delPhoto(id).catch(() => { /* ya no estaba */ });
    },

    exportBackup: rid => {
      emit('exportStart', rid);
      (async () => {
        const files = [];
        const ids = await idbKeys('photos');
        for (const id of ids) {
          const f = await idbGet('photos', id);
          if (f) files.push([`photos/${id}.jpg`, asBlob(f)]);
          const t = await idbGet('thumbs', id);
          if (t) files.push([`thumbs/${id}.jpg`, asBlob(t)]);
        }
        // data.json al final, igual que en Android
        files.push(['data.json', new Blob([dataCache || '{"v":2,"books":[]}'], { type: 'application/json' })]);
        const zip = await makeZip(files);
        const name = `colorin-respaldo-${new Date().toISOString().slice(0, 10)}.zip`;
        pendingBackup = new File([zip], name, { type: 'application/zip' });
        emit('export', rid, true, ids.length);
      })().catch(e => { console.error(e); emit('export', rid, false, 'error'); });
    },

    shareBackup: () => {
      const f = pendingBackup;
      if (!f) return false;
      try {
        if (MOBILE && navigator.canShare && navigator.canShare({ files: [f] })) {
          navigator.share({ files: [f], title: 'Copia de Colorín' }).catch(() => { /* cerró el menú */ });
          return true;
        }
      } catch (e) { /* sin menú compartir: se descarga */ }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(f);
      a.download = f.name;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 60000);
      return true;
    },

    importBackup: rid => {
      const input = fileInput('.zip,application/zip,application/x-zip-compressed', false);
      let done = false;
      const finish = (ok, info) => { if (done) return; done = true; input.remove(); emit('import', rid, ok, info); };
      input.addEventListener('cancel', () => finish(false, 'cancel'));
      input.addEventListener('change', () => {
        const file = input.files && input.files[0];
        if (!file) return finish(false, 'cancel');
        emit('importStart', rid);
        restoreZip(file).then(n => finish(true, n)).catch(e => { console.error(e); finish(false, 'error'); });
      });
      input.click();
    },

    setBackEnabled: on => { window.__devBack = !!on; },
    setBarColors: top => {
      const m = document.querySelector('meta[name="theme-color"]');
      if (m && top) m.setAttribute('content', top);
    },
    haptic: kind => {
      if (navigator.vibrate) { try { navigator.vibrate(kind === 'tick' ? 4 : kind === 'confirm' ? 18 : 8); } catch (e) { /* nada */ } }
    },
    appVersion: () => APP_VERSION,
    isIOS: () => IOS,
    isInstalled: () => installed(),
  };

  /* ------------------------------------------------------------ arranque */
  async function init() {
    try {
      db = await openDb();
    } catch (e) {
      console.error('Sin IndexedDB: se guardará solo lo básico', e);
    }
    dataCache = await readData();
    if (db) await loadThumbs();
    if (navigator.storage && navigator.storage.persist) {
      navigator.storage.persisted().then(p => p || navigator.storage.persist()).catch(() => { /* nada */ });
    }
  }
  window.__webReady = init().catch(e => console.error(e));

  // Funciona sin internet una vez instalada (no se activa al probar en el PC, para no quedar con archivos viejos)
  if ('serviceWorker' in navigator && ((location.protocol === 'https:' && !isLocal) || /[?&]sw=1\b/.test(location.search))) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(e => console.warn('sw', e)));
  }

  // iPhone: el teclado tapa lo de abajo; se avisa al CSS cuánto ocupa para subir las hojas
  if (window.visualViewport) {
    const vv = window.visualViewport;
    const upd = () => {
      const kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      document.documentElement.style.setProperty('--kb', kb > 60 ? Math.round(kb) + 'px' : '0px');
    };
    vv.addEventListener('resize', upd);
    vv.addEventListener('scroll', upd);
  }

  // En el PC: Escape = "atrás", y utilidades para las pruebas automáticas
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && window.__onBack) window.__onBack(); });
  if (isLocal) window.__dev = { makeZip, readZip, restoreZip, lastBackup: () => pendingBackup };
})();
