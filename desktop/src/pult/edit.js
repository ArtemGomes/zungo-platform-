// Заставка в пульті: список фото, відео та слайд-шоу, їхні налаштування і рамка, якою картинку рухають просто на екрані.
// Змінні splashes, splash, opts, live, prev, focusOn і функції paint, ask живуть у pult.js.
window.Edit = (function () {
  const { h, key } = PULT;
  const KIND = { photo: 'Фото', video: 'Відео', show: 'Слайд-шоу' };
  let busy = '', msg = '';

  const store = (s = splash) => { if (!Object.values(splashes).includes(s)) return; const { at, run, pause, ...rest } = s; keep(SPLASHES.find((id) => splashes[id] === s), rest); };
  const save = () => { store(); paint(); };
  const item = () => Splash.itemOf(splash), spot = (s = splash) => Splash.slideOf(s);

  /* ---------- Додавання й видалення ---------- */

  // Якщо пропорції близькі до екрана, фото заповнює його повністю, інакше видно все фото.
  const placed = (f, file) => ({ ...f, blur: !/png|webp/.test(file.type), x: 0.5, y: 0.5, rot: 0, size: 1, fit: Math.abs(Math.log(f.w / f.h / (screens.size.width / screens.size.height))) < 0.3 ? 'cover' : 'contain' });
  function choose(accept, many) {
    return new Promise((ok) => { const i = h('input'); i.type = 'file'; i.accept = accept; i.multiple = many; i.onchange = () => ok([...i.files]); i.oncancel = () => ok([]); i.click(); });
  }
  const why = (e, video) => (e && e.name === 'QuotaExceededError' ? 'На диску замало місця для цього файлу.' : video ? 'Це відео не відкривається. Збережіть його у форматі MP4 (H.264) і додайте ще раз.' : e && e.message === 'heic' ? 'Це фото у форматі iPhone (HEIC) не вдалося перетворити. Збережіть його як JPG і додайте ще раз.': 'Цей файл не відкривається. Візьміть фото JPG або PNG.');
  async function take(files, video) {
    const out = [], bad = [];
    for (const [i, f] of files.entries()) {
      busy = files.length > 1 ? `Додаю ${i + 1} з ${files.length}…` : video ? 'Додаю відео. Великий файл може зайняти хвилину.' : 'Додаю фото…'; msg = ''; paintGame();
      try { out.push({ name: f.name, ...placed(await (video ? Files.video(f) : Files.photo(f)), f) }); } catch (e) { console.warn('файл не додано', f.name, e); bad.push([f.name, why(e, video)]); }
    }
    busy = ''; msg = bad.length === 1 ? (files.length > 1 ? bad[0][0] + ': ' : '') + bad[0][1] : bad.length ? 'Не відкрились: ' + bad.map((b) => b[0]).join(', ') + '.' : '';
    return out;
  }
  function put(it, s) { s.items.push(it); Object.assign(s, { pick: it.id, at: 0, pause: false }); store(s); paint(); } // поки файл додавався, могли відкрити іншу заставку
  function pick(id) { splash.pick = id; splash.at = 0; splash.pause = false; save(); }
  const PHOTO = 'image/*,.heic,.heif';
  async function add(kind) {
    if (busy) return;
    const s = splash;
    const files = await choose(kind === 'video' ? 'video/*,.mov,.m4v' : PHOTO, kind !== 'video'); if (!files.length) return;
    const got = await take(files, kind === 'video');
    const id = () => crypto.randomUUID();
    if (kind === 'show') { if (got.length) put({ id: id(), kind, name: 'Слайд-шоу', slides: got, auto: true, every: 5, smooth: 1, zoom: false }, s); else paintGame(); return; }
    for (const f of got) put({ id: id(), kind, ...f, ...(kind === 'video' && { loop: true, sound: false, volume: 1 }) }, s);
    if (!got.length) paintGame();
  }
  async function more() {
    const s = splash, it = item(), files = busy ? [] : await choose(PHOTO, true); if (!files.length) return;
    it.slides.push(...await take(files, false)); store(s); paint();
  }
  const used = (file) => Object.values(splashes).flatMap((s) => s.items).some((i) => (i.slides || [i]).some((s) => s.file === file));
  const forget = (list) => Files.remove(list.map((s) => s.file).filter((f) => !used(f))).catch(() => {});
  async function removeItem() {
    const it = item(); if (!it || !await ask(it.kind === 'show' ? 'Видалити слайд-шоу із заставки?' : `Видалити «${it.name}» із заставки?`)) return;
    splash.items = splash.items.filter((i) => i !== it); splash.pick = ''; splash.at = 0; save(); forget(it.slides || [it]);
  }
  function removeSlide() { const it = item(), [gone] = it.slides.splice(splash.at, 1); splash.at = Math.max(0, Math.min(splash.at, it.slides.length - 1)); save(); forget([gone]); }
  function moveSlide(d) { const s = item().slides, a = splash.at, b = a + d; if (b < 0 || b >= s.length) return; [s[a], s[b]] = [s[b], s[a]]; splash.at = b; save(); }

  // Нова сцена ведучого: те саме, що заставка, зі своїми фото, відео, написом і відліком.
  function addScene() {
    const id = 'splash' + Date.now(), names = SPLASHES.map((x) => splashes[x].name); let n = 1; while (names.includes('Сцена ' + n)) n++;
    splashes[id] = loadSplash(id, 'Сцена ' + n); SPLASHES.push(id); keep('scenes', { ids: SPLASHES }); store(splashes[id]);
    select(id); $('scenes').lastElementChild.scrollIntoView({ block: 'nearest' }); $('edit').parentElement.scrollTop = 0; $('sName').select();
  }
  async function removeScene() {
    const s = splash, id = SPLASHES.find((x) => splashes[x] === s);
    if (id === 'splash' || !await ask(`Видалити сцену «${s.name}» разом із її фото й відео?`) || live === id || !splashes[id]) return;
    SPLASHES.splice(SPLASHES.indexOf(id), 1); delete splashes[id]; keep('scenes', { ids: SPLASHES }); localStorage.removeItem('es_pult_' + id);
    if (splash === s) splash = splashes.splash; if (prev === id) prev = live === 'splash' ? 'evening-quiz' : 'splash';
    paint(); forget(s.items.flatMap((i) => i.slides || [i]));
  }

  /* ---------- Показ ---------- */

  // Поки ведучий поправляє слайд, автоматичне слайд-шоу стоїть.
  function hold() { const it = item(); if (it && it.kind === 'show' && it.auto) splash.pause = true; }
  function step(d, s = splash) { const it = Splash.itemOf(s), n = it && it.kind === 'show' ? it.slides.length : 0; if (n < 2) return; s.at = (s.at + d + n) % n; paint(); }
  const pause = (s = splash) => { s.pause = !s.pause; paint(); };
  const again = () => { splash.run = (splash.run || 0) + 1; splash.pause = false; paint(); };
  // Клавіші та клікер, коли заставка на екрані.
  function press(s, k) {
    const it = Splash.itemOf(s); if (!it) return;
    if (it.kind === 'show') step(/^(ArrowLeft|PageUp)$/.test(k) ? -1 : 1, s); else if (it.kind === 'video' && k === ' ') pause(s);
  }
  // Автоматичне слайд-шоу. Час рахує пульт, вікно на проєкторі лише показує потрібний слайд.
  const timers = {};
  function clockwork() {
    for (const id of SPLASHES) {
      const s = splashes[id], it = Splash.itemOf(s), t = timers[id] || (timers[id] = { was: '' });
      const on = it && it.kind === 'show' && it.auto && it.slides.length > 1 && !s.pause && (live === id || prev === id);
      const sig = on ? JSON.stringify([it.id, s.at, it.every, it.smooth, live === id]) : ''; if (sig === t.was) continue;
      t.was = sig; clearTimeout(t.timer); if (on) t.timer = setTimeout(() => step(1, s), Math.max(it.every, it.smooth) * 1000);
    }
  }
  // Щойно виводимо гостям: слайд-шоу з початку, відлік пішов. Якщо відлік уже йде, він не скидається.
  function fresh(s) {
    const it = Splash.itemOf(s); s.pause = false; if (it && it.kind === 'show' && it.auto) s.at = 0;
    if (s.clock.on && s.clock.end <= Date.now()) { startClock(s); store(s); }
  }
  const startClock = (s) => { s.clock.end = Date.now() + s.clock.min * 60000; };

  /* ---------- Налаштування ---------- */

  const chip = (text, on, go) => { const b = h('button', 'k', text); b.type = 'button'; if (on !== null) b.setAttribute('aria-pressed', on); b.onclick = go; return b; };
  const row = (...kids) => { const d = h('div', 'chips'); d.append(...kids.filter(Boolean)); return d; };
  const sec = (title, ...kids) => { const d = h('section', 'sec'); d.append(h('h2', '', title), ...kids.filter(Boolean)); return d; };
  const num = (v) => String(Math.round(v * 10) / 10).replace('.', ',');
  const thumb = (file) => { const i = h('img'); i.alt = ''; Files.url(file, true).then((u) => { i.src = u; }, () => {}); return i; };
  // Повзунок. Значення ставить sync(), щоб під час руху він не перемальовувався.
  function slider(name, label, min, max, unit, read, set, stepBy = 1) {
    const l = h('label', 'rng'), i = h('input'), o = h('output'); i.type = 'range'; i.min = min; i.max = max; i.step = stepBy; i.setAttribute('aria-label', label);
    l.dataset.r = name; l.sync = () => { const v = read(); if (v === undefined) return; i.value = v; o.textContent = num(v) + unit; };
    i.oninput = () => { set(Number(i.value)); l.sync(); paintSoon(); }; i.onchange = () => { store(); i.blur(); };
    l.append(h('span', '', label), i, o); l.sync(); return l;
  }
  const sync = () => document.querySelectorAll('.rng').forEach((l) => l.sync());

  const turn = (d) => { hold(); const p = spot(); p.rot = ((Math.round(p.rot) + d) % 360 + 360) % 360; save(); };
  const sizeNow = () => { const p = spot(); return p && Splash.box(p, screens.size.width, screens.size.height).size; };
  const setSize = (v) => { hold(); const p = spot(); p.fit = ''; p.size = Math.max(0.05, Math.min(8, v)); };
  function place(it) {
    const p = spot(); if (!p) return null;
    return { id: 'place' + it.id + p.file, data: [p.fit, p.blur, it.zoom], build: () => sec('Розташування',
      row(chip('Вліво 90°', null, () => turn(-90)), chip('Вправо 90°', null, () => turn(90)), chip('На 180°', null, () => turn(180))),
      slider('rot', 'Поворот', 0, 360, '°', () => spot()?.rot, (v) => { hold(); spot().rot = v % 360; }),
      slider('size', 'Розмір', 10, 400, '%', () => spot() && sizeNow() * 100, (v) => setSize(v / 100)),
      row(chip('Показати все', p.fit === 'contain', () => { Object.assign(spot(), { fit: 'contain', x: 0.5, y: 0.5 }); save(); }), chip('На весь екран', p.fit === 'cover', () => { Object.assign(spot(), { fit: 'cover', x: 0.5, y: 0.5 }); save(); }), chip('По центру', null, () => { Object.assign(spot(), { x: 0.5, y: 0.5 }); save(); })),
      row(chip('Розмиті краї', Boolean(p.blur), () => { const on = !p.blur; (it.slides || [it]).forEach((s) => { s.blur = on; }); save(); }), chip('Повільне наближення', Boolean(it.zoom), () => { it.zoom = !it.zoom; save(); })),
      h('p', 'hint', 'Картинку можна тягнути мишкою просто на екрані вгорі, а розмір міняти коліщатком.')) };
  }
  function strip(it) {
    return { id: 'slides' + it.id, data: [it.slides.map((s) => s.file), splash.at, busy], build: () => {
      const g = h('div', 'lib small');
      it.slides.forEach((s, i) => { const b = h('button'); b.type = 'button'; b.setAttribute('aria-pressed', i === splash.at); b.setAttribute('aria-label', 'Слайд ' + (i + 1)); b.append(thumb(s.file), h('kbd', '', i + 1)); b.onclick = () => { splash.at = i; hold(); paint(); }; g.append(b); });
      return sec('Слайди', g, row(chip('Додати фото', null, more), it.slides.length > 1 && chip('Раніше', null, () => moveSlide(-1)), it.slides.length > 1 && chip('Пізніше', null, () => moveSlide(1)), it.slides.length > 0 && chip('Прибрати слайд', null, removeSlide)));
    } };
  }
  function pace(it) {
    return { id: 'pace' + it.id, data: it.auto, build: () => sec('Перемикання слайдів',
      row(chip('Автоматично', it.auto, () => { it.auto = true; splash.pause = false; save(); }), chip('Вручну', !it.auto, () => { it.auto = false; save(); })),
      it.auto && slider('every', 'Кожне фото', 1, 60, ' с', () => item()?.every, (v) => { it.every = v; }),
      slider('smooth', 'Плавність', 0, 5, ' с', () => item()?.smooth, (v) => { it.smooth = v; }, 0.1),
      !it.auto && h('p', 'hint', 'Коли заставка на екрані, слайди гортають пробіл, стрілки та клікер.')) };
  }
  function film(it) {
    return { id: 'film' + it.id, data: [it.loop, it.sound], build: () => sec('Відео',
      row(chip('По колу', it.loop, () => { it.loop = !it.loop; save(); }), chip('Звук', it.sound, () => { it.sound = !it.sound; save(); })),
      it.sound && slider('volume', 'Гучність', 0, 100, '%', () => { const i = item(); return i && i.volume !== undefined ? i.volume * 100 : undefined; }, (v) => { it.volume = v / 100; })) };
  }
  function library() {
    return { id: 'lib', data: [splash.items.map((i) => [i.id, i.name, (i.slides || [i]).map((s) => s.file)[0], i.slides && i.slides.length]), splash.pick, busy, msg], build: () => {
      const g = h('div', 'lib'), card = (id, name, pic) => { const b = h('button'); b.type = 'button'; b.title = name; b.setAttribute('aria-pressed', splash.pick === id); b.append(pic, h('span', '', name)); b.onclick = () => pick(id); g.append(b); return b; };
      if (splash.items.length) card('', 'Лише напис', h('i', '', 'Аа'));
      for (const i of splash.items) { const s = (i.slides || [i])[0]; card(i.id, i.kind === 'show' ? `Слайд-шоу, ${i.slides.length}` : i.name, s ? thumb(s.file) : h('i')).append(h('kbd', '', KIND[i.kind])); }
      const add1 = (text, kind) => { const b = chip(text, null, () => add(kind)); b.disabled = Boolean(busy); return b; };
      const adds = h('div', 'adds'); adds.append(add1('Додати фото', 'photo'), add1('Додати відео', 'video'), add1('Додати слайд-шоу', 'show'));
      return sec('Що показувати', adds, (busy || msg) && h('p', msg && !busy ? 'hint warn' : 'hint', busy || msg), splash.items.length ? g : h('p', 'hint', 'Тут будуть ваші фото, відео та слайд-шоу. Вони лишаються на цьому комп’ютері. Напис, фон і відлік змінюються праворуч.'));
    } };
  }

  /* ---------- Напис, фон і відлік: права колонка ---------- */

  const live_ = () => splashes[live] === splash;
  function typed(label, id, read, set, max, holder) {
    const l = h('label', 'fld', label), i = h('input'); i.id = id; i.maxLength = max; i.placeholder = holder || ''; i.value = read();
    i.oninput = () => { set(i.value.trim()); save(); }; i.onkeydown = (e) => { if (e.key === 'Enter' || e.key === 'Escape') i.blur(); }; l.append(i); return l;
  }
  function paintWords() {
    const s = splash, w = s.words, c = s.clock, id = SPLASHES.find((x) => splashes[x] === s);
    $('wHead').textContent = 'Налаштування сцени';
    patch($('edit'), [
      { id: 'name', build: () => typed('Назва сцени', 'sName', () => s.name, (v) => { s.name = v || 'Сцена'; }, 20) },
      { id: 'text', build: () => { const d = h('div', 'fields'); d.append(typed('Напис', 'sTitle', () => s.title, (v) => { s.title = v; }, 60, 'Оля й Тарас'), typed('Підпис', 'sText', () => s.text, (v) => { s.text = v; }, 90, '24 грудня')); return d; } },
      { id: 'look', data: [w.show, w.pos, w.color, s.theme], build: () => {
        const g = h('div', 'pos'); g.setAttribute('role', 'radiogroup'); g.setAttribute('aria-label', 'Місце напису');
        ['Вгорі ліворуч', 'Вгорі', 'Вгорі праворуч', 'Ліворуч', 'По центру', 'Праворуч', 'Внизу ліворуч', 'Внизу', 'Внизу праворуч'].forEach((name, i) => { const b = h('button'); b.type = 'button'; b.title = name; b.setAttribute('aria-label', name); b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', w.pos === i); b.onclick = () => { w.pos = i; save(); }; g.append(b); });
        const e = h('input'); e.type = 'color'; e.value = w.color || (spot() ? '#ffffff' : Splash.THEMES[s.theme][2]); e.setAttribute('aria-label', 'Колір напису'); e.oninput = () => { w.color = e.value; paintSoon(); }; e.onchange = () => { e.blur(); save(); };
        const clr = h('div', 'clr'); clr.append(e, chip('Звичайний колір', !w.color, () => { w.color = ''; save(); }));
        return sec('Вигляд напису', row(chip('Показувати напис', w.show, () => { w.show = !w.show; save(); })), g, slider('tsize', 'Розмір', 30, 200, '%', () => splash.words.size * 100, (v) => { w.size = v / 100; }), clr);
      } },
      { id: 'theme', data: s.theme, build: () => {
        const g = h('div', 'sw4'); g.setAttribute('role', 'radiogroup'); g.setAttribute('aria-label', 'Фон');
        for (const [t, [name, bg, ink]] of Object.entries(Splash.THEMES)) { const b = h('button', '', name); b.type = 'button'; b.style.background = bg; b.style.color = ink; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', s.theme === t); b.onclick = () => { s.theme = t; save(); }; g.append(b); }
        return sec('Фон', g);
      } },
      { id: 'clock', data: [c.on, c.min, live_(), c.end > Date.now()], build: () => {
        const on = chip('Зворотний відлік', c.on, () => { c.on = !c.on; c.end = 0; if (c.on && live_()) startClock(s); save(); }); if (!c.on) return sec('До початку', row(on));
        const l = h('label', 'fld', 'Хвилин'), i = h('input'); i.type = 'number'; i.min = 1; i.max = 180; i.value = c.min; i.id = 'cMin';
        i.onchange = () => { const v = Math.round(Number(i.value)); if (v >= 1 && v <= 180) { c.min = v; c.end = 0; if (live_()) startClock(s); save(); } else i.value = c.min; }; i.onkeydown = (e) => { if (e.key === 'Enter') i.blur(); }; l.append(i);
        const more = (m) => { c.end = Math.max(Date.now() + 1000, c.end + m * 60000); save(); }, going = live_() && c.end > Date.now();
        return sec('До початку', row(on), l, typed('Текст над часом', 'cLabel', () => c.label, (v) => { c.label = v; }, 40), typed('Коли час вийде', 'cDone', () => c.done, (v) => { c.done = v; }, 40),
          live_() ? row(going && chip('−1 хв', null, () => more(-1)), going && chip('+1 хв', null, () => more(1)), chip('Спочатку', null, () => { startClock(s); save(); })) : h('p', 'hint', 'Відлік піде, коли виведете заставку гостям.'));
      } },
      id !== 'splash' && { id: 'drop', data: live === id, build: () => { const b = chip('Видалити сцену', null, removeScene); b.disabled = live === id; if (b.disabled) b.title = 'Спершу виведіть гостям іншу сцену'; return row(b); } },
    ], id + ':');
    if (!document.activeElement?.closest?.('.rng')) sync();
  }

  function paintDock(id) {
    $('note').textContent = ''; patch($('ptabs'), []);
    patch($('pmain'), [{ id: 'splashdock', build: () => { const d = h('div', 'two'); d.append(h('div'), h('div')); return d; } }]);
    const [left, right] = $('pmain').querySelector('.two').children, it = item(), isLive = live === id, many = it && it.kind === 'show' && it.slides.length > 1;
    patch(left, [library()]);
    patch(right, it ? [it.kind === 'show' && strip(it), it.kind === 'show' && pace(it), it.kind === 'video' && film(it), place(it)] : []);
    if (!document.activeElement?.closest?.('.rng')) sync();
    patch($('pfoot'), it ? [{ id: 'splashfoot', data: [it.id, it.kind, many, it.auto, splash.pause, isLive], build: () => {
      const d = h('div'), go = (text, fn, hint) => { const b = key(text, 'main', () => fn()); if (hint) b.append(h('kbd', '', 'Пробіл')); d.append(b); };
      if (many) { go('Наступний слайд', () => step(1), isLive); d.append(key('Попередній', '', () => step(-1))); if (it.auto) d.append(key(splash.pause ? 'Далі автоматично' : 'Зупинити', '', () => pause())); }
      if (it.kind === 'video') { go(splash.pause ? 'Грати' : 'Пауза', pause, isLive); d.append(key('Спочатку', '', again)); }
      d.append(key('Видалити', '', removeItem)); return d;
    } }] : []);
  }

  /* ---------- Рамка на екрані ---------- */

  let soon = 0;
  const paintSoon = () => { if (!soon) soon = requestAnimationFrame(() => { soon = 0; paint(); }); };
  const near = (v, to, by) => (Math.abs(v - to) < by ? to : v);
  // s — заставка цього віконця. Хто потягнув картинку, той і відкрив її налаштування.
  function frame(slot, s) {
    let f = slot.querySelector('.frame');
    if (!f) {
      f = h('div', 'frame'); for (const c of ['nw', 'ne', 'sw', 'se', 'turn']) f.append(h('i', c)); slot.append(f);
      let drag = null;
      slot.addEventListener('pointerdown', (e) => {
        if (f.hidden || e.button) return;
        splash = f.of; focusOn = slot === $('lSlot') ? 'live' : 'prev'; const p = spot(); if (!p) return;
        hold();
        const r = slot.getBoundingClientRect(), cx = r.left + p.x * r.width, cy = r.top + p.y * r.height, t = e.target.closest('.frame i');
        drag = { how: t ? (t.className === 'turn' ? 'turn' : 'size') : 'move', r, cx, cy, sx: e.clientX, sy: e.clientY, x: p.x, y: p.y, rot: p.rot, size: Splash.box(p, r.width, r.height).size, far: Math.hypot(e.clientX - cx, e.clientY - cy) || 1, a: Math.atan2(e.clientY - cy, e.clientX - cx) };
        slot.setPointerCapture(e.pointerId); slot.classList.add('dragging'); e.preventDefault();
      });
      slot.addEventListener('pointermove', (e) => {
        const p = spot(); if (!drag || !p) return;
        if (drag.how === 'move') { p.x = near(drag.x + (e.clientX - drag.sx) / drag.r.width, 0.5, 0.012); p.y = near(drag.y + (e.clientY - drag.sy) / drag.r.height, 0.5, 0.012); p.x = Math.max(-0.5, Math.min(1.5, p.x)); p.y = Math.max(-0.5, Math.min(1.5, p.y)); }
        else if (drag.how === 'size') setSize(drag.size * Math.hypot(e.clientX - drag.cx, e.clientY - drag.cy) / drag.far);
        else { const a = (drag.rot + (Math.atan2(e.clientY - drag.cy, e.clientX - drag.cx) - drag.a) * 180 / Math.PI + 720) % 360; p.rot = Math.round(near(a, Math.round(a / 90) * 90, 3)) % 360; }
        paintSoon();
      });
      const end = () => { if (drag) { drag = null; slot.classList.remove('dragging'); store(); } };
      slot.addEventListener('pointerup', end); slot.addEventListener('pointercancel', end);
      let quiet; slot.addEventListener('wheel', (e) => { if (f.hidden || !spot(f.of)) return; e.preventDefault(); splash = f.of; focusOn = slot === $('lSlot') ? 'live' : 'prev'; setSize(Splash.box(spot(), slot.clientWidth, slot.clientHeight).size * Math.exp(-e.deltaY / 500)); paintSoon(); clearTimeout(quiet); quiet = setTimeout(store, 400); }, { passive: false });
    }
    f.of = s; const p = s && spot(s); f.hidden = !p; slot.classList.toggle('editable', Boolean(p)); if (!p) return;
    const b = Splash.box(p, slot.clientWidth, slot.clientHeight);
    Object.assign(f.style, { width: b.w + 'px', height: b.h + 'px', transform: `translate(${b.x - b.w / 2}px,${b.y - b.h / 2}px) rotate(${b.rot}deg)` });
  }

  // Заставка у віконцях «Готую» та «На екрані».
  function paintSlots() {
    for (const [el, slot, id, isLive] of [[$('pSplash'), $('pSlot'), prev, false], [$('lSplash'), $('lSlot'), live, true]]) {
      const s = splashes[id], shown = s && Boolean(Splash.hasWords(s) || spot(s)); el.hidden = !shown;
      if (el.dataset.of !== id) { Splash.clear(el); el.dataset.of = id; } // інша заставка: без зайвої плавності, її дає знімок
      if (shown) Splash.draw(el, s, { ms: opts.ms, play: true, loud: isLive && !mute && !screens.on }); else Splash.clear(el);
      frame(slot, shown ? s : null);
    }
    clockwork();
  }

  // Фото, яке поставили в попередній версії, лежало просто в налаштуваннях.
  async function migrate() {
    const s = splashes.splash, old = s.photo; delete s.photo; if (!old) return;
    try { const f = new File([await (await fetch(old)).blob()], 'photo.jpg', { type: 'image/jpeg' }); put({ id: crypto.randomUUID(), kind: 'photo', name: 'Фото', ...placed(await Files.photo(f), f) }, s); } catch { store(s); }
  }
  return { addScene, paintDock, paintWords, paintSlots, press, fresh, save, migrate };
})();
