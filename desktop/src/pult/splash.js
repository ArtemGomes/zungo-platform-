// Заставка: фото, відео або слайд-шоу, напис і фон. Однаково малюється у пульті та на проєкторі: усі розміри в частках екрана.
//   splash = { name, title, text, theme, items: [item], pick: id | '', at: номер слайда, run: скільки разів запускали спочатку, pause,
//              words: { show, pos: 0…8 (місце, як на телефонних кнопках), size, color }, clock: { on, min, label, done, end: коли вийде час } }
//   item   = { id, kind: 'photo' | 'video', file, w, h, + розташування, loop, sound, volume }
//          | { id, kind: 'show', slides: [{ file, w, h, + розташування }], auto, every, smooth }
//   blur — розмите фото по краях, zoom — повільне наближення (спільне для всього слайд-шоу)
//   розташування: x, y — центр (0…1), rot — градуси, fit — 'contain' | 'cover' | '' (тоді розмір задає size: 1 = уміщено повністю)
window.Splash = (function () {
  const THEMES = { night: ['Ніч', '#171626', '#ffffff'], wine: ['Вино', '#4a0f24', '#ffe3d6'], pine: ['Хвоя', '#0f3a2e', '#f4efdc'], milk: ['Молоко', '#f3ece2', '#2d2230'] };
  const css = document.createElement('style');
  css.textContent = `.splash{position:absolute;inset:0;container-type:size;overflow:hidden}
  .splash .pics,.splash .words,.splash .pic1,.splash .zoom{position:absolute;inset:0;overflow:hidden}
  .splash .zoom>*{position:absolute;left:0;top:0;max-width:none;display:block}
  .splash .back{position:absolute;inset:-6cqw;width:calc(100% + 12cqw);height:calc(100% + 12cqw);object-fit:cover;filter:blur(2.5cqw) brightness(.6)}
  .splash .words{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:5cqw;--k:1}
  .splash .words.dim{background:rgb(0 0 0/.42)}.splash .words.dim.up{background:linear-gradient(rgb(0 0 0/.62),transparent 65%)}.splash .words.dim.down{background:linear-gradient(transparent 35%,rgb(0 0 0/.62))}
  .splash .words.up{justify-content:flex-start}.splash .words.down{justify-content:flex-end}.splash .words.left{align-items:flex-start;text-align:left}.splash .words.right{align-items:flex-end;text-align:right}
  .splash .clock{display:block;font:800 calc(min(13cqw,24cqh)*var(--k))/1.05 'Fira Sans Extra Condensed',sans-serif;font-variant-numeric:tabular-nums;margin-top:0}
  .splash b{font:800 calc(min(13cqw,24cqh)*var(--k))/1 'Fira Sans Extra Condensed',sans-serif;text-wrap:balance;overflow-wrap:anywhere;max-width:100%}
  .splash b.long{font-size:calc(min(9cqw,17cqh)*var(--k))}
  .splash span{font:400 calc(min(3.6cqw,7cqh)*var(--k))/1.3 'Fira Sans',sans-serif;margin-top:2.5cqh;max-width:90cqw;overflow-wrap:anywhere}`;
  document.head.append(css);

  const itemOf = (s) => (s.items || []).find((i) => i.id === s.pick) || null;
  const slideOf = (s) => { const i = itemOf(s); return !i ? null : i.kind === 'show' ? i.slides[(s.at || 0) % i.slides.length] || null : i; };

  // Прямокутник картинки на екрані W×H: розміри до повороту й центр.
  function box(p, W, H) {
    const a = (p.rot || 0) * Math.PI / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
    const contain = Math.min(W / (p.w * c + p.h * s), H / (p.w * s + p.h * c)), cover = Math.max((W * c + H * s) / p.w, (W * s + H * c) / p.h);
    const k = p.fit === 'cover' ? cover : p.fit === 'contain' ? contain : Math.min(W / p.w, H / p.h) * p.size;
    return { w: p.w * k, h: p.h * k, x: p.x * W, y: p.y * H, rot: p.rot || 0, size: k / Math.min(W / p.w, H / p.h) };
  }

  // Скільки лишилось до початку. Поки заставку не вивели, показуємо повний час.
  function clockText(c) {
    const left = c.end ? Math.max(0, Math.ceil((c.end - Date.now()) / 1000)) : c.min * 60;
    return left ? Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0') : '';
  }
  const hasWords = (s) => Boolean((s.words.show && (s.title || s.text)) || s.clock.on);

  const states = new WeakMap();
  function setup(el) {
    const st = { pics: document.createElement('div'), words: document.createElement('div'), cur: null, s: null, o: {} };
    st.pics.className = 'pics'; el.classList.add('splash'); el.replaceChildren(st.pics, st.words);
    new ResizeObserver(() => layout(el)).observe(el);
    states.set(el, st); return st;
  }
  function layout(el) {
    const st = states.get(el), p = st && st.s && slideOf(st.s), node = st && st.cur && st.cur.node, W = el.clientWidth, H = el.clientHeight;
    if (!p || !node || !W || st.cur.file !== p.file) return;
    st.cur.zoom.style.transformOrigin = p.x * 100 + '% ' + p.y * 100 + '%'; st.cur.back.style.display = p.blur ? '' : 'none';
    const b = box(p, W, H);
    Object.assign(node.style, { width: b.w + 'px', height: b.h + 'px', transform: `translate(${b.x - b.w / 2}px,${b.y - b.h / 2}px) rotate(${b.rot}deg)` });
  }

  // o: ms — плавність заміни; play — відео грає; loud — звук чути саме тут; thumb — маленька нерухома картинка.
  function draw(el, s, o = {}) {
    const st = states.get(el) || setup(el), item = itemOf(s), p = slideOf(s), was = st.cur;
    const [, bg, ink] = THEMES[s.theme] || THEMES.night;
    st.s = s; st.o = o; st.bg = bg;
    for (const n of [el, ...st.pics.children]) { n.style.transition = `background-color ${o.ms || 0}ms`; n.style.backgroundColor = bg; }
    el.style.color = p ? '#fff' : ink;
    const pos = s.words.pos, row = Math.floor(pos / 3), col = pos % 3;
    st.words.className = 'words' + (p && hasWords(s) ? ' dim' : '') + ['', ' up', ' down'][row === 0 ? 1 : row === 2 ? 2 : 0] + (col === 0 ? ' left' : col === 2 ? ' right' : '');
    st.words.style.setProperty('--k', s.words.size); st.words.style.color = s.words.color || '';
    const left = s.clock.on ? clockText(s.clock) : null, ended = left === '';
    const say = JSON.stringify([s.words.show, s.title, s.text, s.clock.on, s.clock.label, s.clock.done, ended]);
    if (st.say !== say) {
      st.say = say; st.words.replaceChildren();
      if (s.title && s.words.show) { const b = document.createElement('b'); b.textContent = s.title; b.className = s.title.length > 18 ? 'long' : ''; st.words.append(b); }
      if (s.clock.on) {
        const l = document.createElement('span'), t = document.createElement('strong'); t.className = 'clock';
        if (!ended && s.clock.label) { l.textContent = s.clock.label; st.words.append(l); }
        t.textContent = ended ? s.clock.done : left; if (t.textContent) st.words.append(t);
      }
      if (s.text && s.words.show) { const t = document.createElement('span'); t.textContent = s.text; st.words.append(t); }
    } else if (left) st.words.querySelector('.clock').textContent = left;
    clearTimeout(st.tick); if (left && s.clock.end && !o.thumb) st.tick = setTimeout(() => draw(el, st.s, st.o), 1000 - ((Date.now() - s.clock.end) % 1000 + 1000) % 1000 + 15);
    const id = p ? item.id + ':' + p.file + ':' + (item.kind === 'show' ? s.at || 0 : 0) : '';
    if (!was || was.id !== id) {
      const ms = o.thumb || !was ? 0 : item && item.kind === 'show' && was.item === item.id ? Math.round(item.smooth * 1000) : o.ms || 0;
      st.cur = show(st, p, item, id, ms, o.thumb);
    }
    layout(el); drive(st); glide(st, item);
    return st.cur.ready;
  }

  // Повільне наближення. В автоматичному слайд-шоу триває стільки, скільки видно слайд, інакше ходить туди й назад.
  function glide(st, item) {
    const c = st.cur, auto = item && item.kind === 'show' && item.auto && item.slides.length > 1, sig = item && item.zoom && c.zoom && !st.o.thumb ? (auto ? item.every + item.smooth : 'довго') : '';
    if (c.glide === sig) return; c.glide = sig;
    if (c.move) c.move.cancel(); c.move = null;
    if (sig) c.move = c.zoom.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.12)' }], auto ? { duration: sig * 1000, fill: 'forwards' } : { duration: 25000, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' });
  }

  function show(st, p, item, id, ms, thumb) {
    const cur = { id, item: item && item.id, file: p && p.file, node: null, run: 0, ready: Promise.resolve() }, layer = document.createElement('div'), older = [...st.pics.children];
    const drop = () => older.forEach((n) => { const v = n.querySelector('video'); if (v) { v.pause(); v.removeAttribute('src'); v.load(); } n.remove(); });
    layer.className = 'pic1'; layer.style.backgroundColor = st.bg; // тло закриває попередню картинку там, де нова вужча
    if (!p) { // лишився тільки фон: картинка плавно зникає
      if (!older.length || !ms) drop(); else older.forEach((n, i) => { const a = n.animate([{ opacity: getComputedStyle(n).opacity }, { opacity: 0 }], { duration: ms, fill: 'forwards' }); if (!i) a.onfinish = drop; });
      return cur;
    }
    const video = item.kind === 'video' && !thumb, node = cur.node = document.createElement(video ? 'video' : 'img');
    if (video) { node.muted = true; node.playsInline = true; node.preload = 'auto'; } else node.alt = '';
    const zoom = cur.zoom = document.createElement('div'), back = cur.back = document.createElement('img'); zoom.className = 'zoom'; back.className = 'back'; back.alt = '';
    Files.url(p.file, true).then((u) => { back.src = u; }, () => {});
    node.draggable = false; zoom.append(node); layer.append(back, zoom); layer.style.opacity = 0; st.pics.append(layer);
    cur.ready = (async () => {
      try {
        const src = await Files.url(p.file, thumb);
        if (video) await new Promise((ok) => { node.onloadeddata = node.onerror = ok; node.src = src; }); else { node.src = src; await node.decode(); }
      } catch { layer.remove(); cur.node = null; }
      if (st.cur !== cur) { layer.remove(); return; }
      drive(st); layer.style.opacity = 1;
      if (ms) layer.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms }).onfinish = drop; else drop();
    })();
    return cur;
  }

  // Відео: грати чи стояти, звідки, чи йти по колу, чи чути його тут.
  function drive(st) {
    const v = st.cur && st.cur.node, item = st.s && itemOf(st.s);
    if (!v || v.tagName !== 'VIDEO' || !item || item.id !== st.cur.item || !v.src) return;
    v.loop = item.loop; v.volume = item.volume; v.muted = !(st.o.loud && item.sound);
    const run = (st.s.run || 0) + ':' + Boolean(st.o.play);
    if (st.cur.run !== run) { const again = st.cur.run && st.o.play; st.cur.run = run; if (again) v.currentTime = 0; }
    if (st.o.play && !st.s.pause) { if (v.paused && (!v.ended || v.loop)) v.play().catch(() => {}); } else if (!v.paused) v.pause();
  }
  function clear(el) { const st = states.get(el); if (!st) return; clearTimeout(st.tick); st.pics.querySelectorAll('video').forEach((v) => { v.pause(); v.removeAttribute('src'); v.load(); }); st.pics.replaceChildren(); st.cur = null; }

  return { draw, clear, box, itemOf, slideOf, hasWords, clockText, THEMES };
})();
