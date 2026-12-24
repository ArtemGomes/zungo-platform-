// Заставка: фото, відео або слайд-шоу, напис і фон. Однаково малюється у пульті та на проєкторі: усі розміри в частках екрана.
//   splash = { title, text, theme, items: [item], pick: id | '', at: номер слайда, run: скільки разів запускали спочатку, pause }
//   item   = { id, kind: 'photo' | 'video', file, w, h, + розташування, loop, sound, volume }
//          | { id, kind: 'show', slides: [{ file, w, h, + розташування }], auto, every, smooth }
//   розташування: x, y — центр (0…1), rot — градуси, fit — 'contain' | 'cover' | '' (тоді розмір задає size: 1 = уміщено повністю)
window.Splash = (function () {
  const THEMES = { night: ['Ніч', '#171626', '#ffffff'], wine: ['Вино', '#4a0f24', '#ffe3d6'], pine: ['Хвоя', '#0f3a2e', '#f4efdc'], milk: ['Молоко', '#f3ece2', '#2d2230'] };
  const css = document.createElement('style');
  css.textContent = `.splash{position:absolute;inset:0;container-type:size;overflow:hidden}
  .splash .pics,.splash .words,.splash .pic1{position:absolute;inset:0;overflow:hidden}
  .splash .pic1>*{position:absolute;left:0;top:0;max-width:none;display:block}
  .splash .words{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:6cqw}
  .splash .words.dim{background:rgb(0 0 0/.42)}
  .splash b{font:800 min(13cqw,24cqh)/1 'Fira Sans Extra Condensed',sans-serif;text-wrap:balance;overflow-wrap:anywhere;max-width:100%}
  .splash b.long{font-size:min(9cqw,17cqh)}
  .splash span{font:400 min(3.6cqw,7cqh)/1.3 'Fira Sans',sans-serif;margin-top:3cqh;max-width:90cqw;overflow-wrap:anywhere}`;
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
    st.words.className = 'words' + (p && (s.title || s.text) ? ' dim' : '');
    const say = JSON.stringify([s.title, s.text]);
    if (st.say !== say) {
      st.say = say; st.words.replaceChildren();
      if (s.title) { const b = document.createElement('b'); b.textContent = s.title; b.className = s.title.length > 18 ? 'long' : ''; st.words.append(b); }
      if (s.text) { const t = document.createElement('span'); t.textContent = s.text; st.words.append(t); }
    }
    const id = p ? item.id + ':' + p.file + ':' + (item.kind === 'show' ? s.at || 0 : 0) : '';
    if (!was || was.id !== id) {
      const ms = o.thumb || !was ? 0 : item && item.kind === 'show' && was.item === item.id ? Math.round(item.smooth * 1000) : o.ms || 0;
      st.cur = show(st, p, item, id, ms, o.thumb);
    }
    layout(el); drive(st);
    return st.cur.ready;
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
    node.draggable = false; layer.append(node); layer.style.opacity = 0; st.pics.append(layer);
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
  function clear(el) { const st = states.get(el); if (!st) return; st.pics.querySelectorAll('video').forEach((v) => { v.pause(); v.removeAttribute('src'); v.load(); }); st.pics.replaceChildren(); st.cur = null; }
  const time = (el) => { const v = states.get(el)?.cur?.node; return v && v.tagName === 'VIDEO' ? v : null; };

  return { draw, clear, box, itemOf, slideOf, time, THEMES };
})();
