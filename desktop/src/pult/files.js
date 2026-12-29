// Фото й відео заставки. Лежать на цьому комп'ютері у сховищі браузера (IndexedDB): ними користуються і пульт,
// і вікно на проєкторі, інтернет для них не потрібен. Запис: { id, blob, thumb }.
window.Files = (function () {
  const MAX = 3840; // більші фото зменшуємо: на проєкторі різниці не видно, а малюються вони довше
  const done = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  let base;
  const db = () => base || (base = new Promise((ok, no) => {
    const r = indexedDB.open('es_pult', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files', { keyPath: 'id' });
    r.onsuccess = () => ok(r.result); r.onerror = () => { base = null; no(r.error); };
  }));
  const get = async (id) => done((await db()).transaction('files').objectStore('files').get(id));
  const write = async (run) => { const t = (await db()).transaction('files', 'readwrite'); run(t.objectStore('files')); return new Promise((ok, no) => { t.oncomplete = ok; t.onabort = t.onerror = () => no(t.error); }); };

  const urls = new Map(); // «файл + вид» → адреса, яку можна поставити в <img> чи <video>
  function url(id, thumb) {
    const k = (thumb ? 't:' : 'f:') + id;
    if (!urls.has(k)) urls.set(k, get(id).then((f) => { if (!f) throw new Error('файлу немає'); return URL.createObjectURL(thumb ? f.thumb : f.blob); }).catch((e) => { urls.delete(k); throw e; }));
    return urls.get(k);
  }
  async function remove(ids) {
    for (const id of ids) for (const k of ['t:' + id, 'f:' + id]) { const u = urls.get(k); urls.delete(k); if (u) u.then(URL.revokeObjectURL, () => {}); }
    await write((s) => ids.forEach((id) => s.delete(id)));
  }

  const toBlob = (c, type, q) => new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('не вдалося зберегти'))), type, q));
  function draw(src, w, h, max) {
    const k = Math.min(1, max / Math.max(w, h)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height); return c;
  }
  const save = async (blob, small) => { const id = crypto.randomUUID(), thumb = await toBlob(small, 'image/webp', 0.8); await write((s) => s.put({ id, blob, thumb })); return id; };

  async function photo(file) {
    let src = file;
    if (/\.hei[cf]$/i.test(file.name)) { const jpg = await app.heic(file); if (!jpg) throw new Error('heic'); src = new Blob([jpg], { type: 'image/jpeg' }); }
    const b = await createImageBitmap(src, { imageOrientation: 'from-image' }), { width: w, height: h } = b;
    // PNG та WebP можуть бути прозорими, тому лишаються собою.
    const blob = Math.max(w, h) <= MAX && /^image\/(jpeg|png|webp|gif)$/.test(src.type) ? src : await toBlob(draw(b, w, h, MAX), src.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.92);
    const id = await save(blob, draw(b, w, h, 360)); b.close();
    return { file: id, w, h };
  }

  async function video(file) {
    const blob = new Blob([file], { type: 'video/mp4' === file.type || /\.(mov|m4v|mp4)$/i.test(file.name) ? 'video/mp4' : file.type });
    const v = document.createElement('video'), src = URL.createObjectURL(blob); v.muted = true; v.preload = 'auto';
    const event = (name) => new Promise((ok, no) => { const t = setTimeout(() => no(new Error('відео не відповідає')), 15000); v.addEventListener(name, () => { clearTimeout(t); ok(); }, { once: true }); v.addEventListener('error', () => { clearTimeout(t); no(v.error); }, { once: true }); });
    try {
      const first = event('loadeddata'); v.src = src; await first;
      if (!v.videoWidth) throw new Error('немає картинки');
      const seek = event('seeked'); v.currentTime = Math.min(1, (Number.isFinite(v.duration) ? v.duration : 2) / 2); await seek;
      return { file: await save(blob, draw(v, v.videoWidth, v.videoHeight, 360)), w: v.videoWidth, h: v.videoHeight };
    } finally { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(src); }
  }
  return { url, photo, video, remove };
})();
