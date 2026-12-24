// «Лови мить», режим «Повтори фото»: екран ведучого. Підключається до основного скрипта host.html,
// тож бере звідти $, el, host, settings, push, toast, paintQr і звуки гри; усе звертання до них — у момент виклику.
window.Repeat = (function () {
  const exUrl = (id) => '/api/moment-examples/' + id;                     // ведучий бачить свої приклади й без кімнати
  const shotUrl = (s) => '/api/moment-photo/' + S.room + '/' + s.id;
  const name = () => S.settings.title || 'Повтори фото';
  const img = (src, alt) => { const i = new Image(); i.alt = alt || ''; i.decoding = 'async'; i.src = src; return i; };
  const btn = (text, cls, go) => { const b = el('button', cls || '', text); b.type = 'button'; b.onclick = go; return b; };

  /* ---- приклади ведучого ---- */
  let examples = null, max = 40, loadErr = '', busy = '', dragging = -1;
  async function api(method, path, body, type) {
    const r = await fetch('/api/moment-examples' + path, { method, body, headers: type ? { 'Content-Type': type } : {} });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(r.status === 401 ? 'Увійдіть у свій акаунт на сайті, щоб додати фото.' : d.error || 'Не вдалося. Спробуйте ще раз.');
    examples = d.examples; max = d.max; host.send({ t: 'examples' });
  }
  const repaint = () => { if ($('drawer').classList.contains('open')) renderDrawer(); };
  async function load() { try { loadErr = ''; await api('GET', ''); } catch (e) { loadErr = e.message; examples = examples || []; } repaint(); }

  // Фото з телефона важить кілька мегабайтів: зменшуємо до розміру великого екрана.
  async function shrink(file) {
    const src = await createImageBitmap(file), k = Math.min(1, 1500 / Math.max(src.width, src.height));
    const c = document.createElement('canvas'); c.width = Math.round(src.width * k); c.height = Math.round(src.height * k);
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height);
    for (let q = 0.88; ; q -= 0.1) { const b = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', q)); if (b.size < 380 * 1024 || q < 0.3) return b; }
  }
  async function add(files) {
    const list = [...files].filter((f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|heic)$/i.test(f.name)); if (!list.length || busy) return;
    const bad = []; loadErr = '';
    for (let i = 0; i < list.length; i++) {
      busy = 'Додаю фото ' + (i + 1) + ' з ' + list.length + '…'; repaint();
      let b = null; try { b = await shrink(list[i]); } catch (e) { bad.push(list[i].name); continue; }
      try { await api('POST', '', b, 'image/jpeg'); } catch (e) { loadErr = e.message; break; }
    }
    busy = ''; if (bad.length) loadErr = 'Не вдалося відкрити: ' + bad.join(', ') + '. Збережіть ці фото як JPG і додайте ще раз.';
    repaint();
  }
  const run = (fn) => fn.catch((e) => { loadErr = e.message; }).then(repaint);
  function move(from, to) {
    if (to < 0 || to >= examples.length || from === to || from < 0) return;
    examples.splice(to, 0, examples.splice(from, 1)[0]); repaint();
    run(api('PUT', '/order', JSON.stringify({ ids: examples }), 'application/json'));
  }

  function drawer(box) {
    const live = S && S.mode === 'photo' ? S : null, keep = box.contains(document.activeElement) && document.activeElement.id === 'rTitle';
    if (examples === null) { examples = []; busy = 'Завантажую ваші фото…'; load().then(() => { busy = ''; repaint(); }); }
    if (!keep) {
      box.textContent = '';
      const tl = el('label', '', 'Назва на екрані'); tl.htmlFor = 'rTitle';
      const t = el('input'); t.id = 'rTitle'; t.maxLength = 40; t.placeholder = 'Повтори фото'; t.value = settings.title || ''; t.oninput = () => { settings.title = t.value; push(); };
      const sl = el('label', '', 'Час на одне фото'); sl.htmlFor = 'rSecs';
      const s = el('select'); s.id = 'rSecs'; [[0, 'Без таймера, закінчую сам'], [30, '30 секунд'], [60, '1 хвилина'], [90, 'Півтори хвилини'], [120, '2 хвилини'], [180, '3 хвилини']].forEach(([v, x]) => { const o = el('option', '', x); o.value = v; o.selected = v === (settings.photoSecs || 0); s.append(o); });
      s.onchange = () => { settings.photoSecs = Number(s.value); push(); };
      const cl = el('label', 'rcheck'), c = el('input'); c.type = 'checkbox'; c.id = 'rCheck'; c.checked = Boolean(settings.check); c.onchange = () => { settings.check = c.checked; push(); };
      cl.append(c, document.createTextNode('Спершу перевіряти фото гостей'));
      box.append(tl, t, sl, s, cl, el('p', '', 'Перевіряти зручніше з телефона, у пульті в Telegram: тоді зал не бачить фото раніше за вас.'), el('div'));
      box.lastChild.id = 'rLists';
    }
    lists($('rLists'), live);
  }
  function lists(box, live) {
    box.textContent = '';
    if (live && live.pending.length) {
      box.append(el('h3', '', 'Чекають на перевірку: ' + live.pending.length));
      const g = el('div', 'rgrid');
      live.pending.forEach((s) => { const d = el('div', 'rtile'); d.append(img(shotUrl(s), s.name), el('span', 'rname', s.name)); const k = el('div', 'rkeys'); k.append(btn('Показати', 'go', () => host.send({ t: 'approve', id: s.id })), btn('Ні', '', () => host.send({ t: 'remove', id: s.id }))); d.append(k); g.append(d); });
      box.append(g);
    }
    box.append(el('h3', '', examples.length ? 'Ваші фото-приклади: ' + examples.length : 'Ваші фото-приклади'));
    box.append(el('p', '', 'Гості побачать їх у такому порядку. Перетягніть фото, щоб переставити. Набір зберігається у вашому акаунті.'));
    const zone = el('div', 'rzone');
    if (examples.length) {
      const g = el('div', 'rgrid');
      examples.forEach((id, i) => {
        const was = live && live.opened.includes(id), d = el('div', 'rtile' + (live && live.cur === id ? ' cur' : '')); d.draggable = true;
        d.ondragstart = (e) => { dragging = i; e.dataTransfer.effectAllowed = 'move'; }; d.ondragend = () => { dragging = -1; };
        d.ondragover = (e) => { if (dragging >= 0) { e.preventDefault(); d.classList.add('over'); } }; d.ondragleave = () => d.classList.remove('over');
        d.ondrop = (e) => { if (dragging >= 0) { e.preventDefault(); e.stopPropagation(); const from = dragging; dragging = -1; move(from, i); } };
        d.append(img(exUrl(id), 'Приклад ' + (i + 1)), el('span', 'rnum', String(i + 1)));
        const k = el('div', 'rkeys'), arrow = (t, label, to) => { const b = btn(t, '', () => move(i, to)); b.setAttribute('aria-label', label); b.title = label; b.disabled = to < 0 || to >= examples.length; return b; };
        k.append(arrow('←', 'Показати раніше', i - 1), arrow('→', 'Показати пізніше', i + 1));
        const del = btn('✕', '', () => { if (confirm('Прибрати це фото з набору?')) run(api('DELETE', '/' + id)); }); del.setAttribute('aria-label', 'Прибрати фото'); del.title = was ? 'Це фото вже було в грі, його можна прибрати після неї' : 'Прибрати фото'; del.disabled = Boolean(was); k.append(del);
        if (live && live.phase !== 'final') { const go = btn(live.cur === id && live.phase === 'round' ? 'На екрані' : was ? 'Ще раз' : 'На екран', 'rshow', () => { host.send({ t: 'show', ex: id }); $('drawer').classList.remove('open'); }); go.disabled = live.cur === id && live.phase === 'round'; k.append(go); }
        d.append(k); g.append(d);
      });
      zone.append(g);
    }
    const f = el('input'); f.type = 'file'; f.accept = 'image/*'; f.multiple = true; f.hidden = true; f.onchange = () => add(f.files);
    const b = btn(busy || (examples.length ? 'Додати ще фото' : 'Додати фото'), examples.length ? '' : 'go', () => f.click()); b.disabled = Boolean(busy) || examples.length >= max;
    zone.append(f, b, el('p', '', examples.length >= max ? 'Це найбільше: ' + max + ' фото. Приберіть непотрібні, щоб додати нові.' : 'Можна вибрати кілька одразу або перетягнути сюди. Найкраще видно вертикальні.'));
    zone.ondragover = (e) => { if (dragging < 0) { e.preventDefault(); zone.classList.add('over'); } }; zone.ondragleave = () => zone.classList.remove('over');
    zone.ondrop = (e) => { if (dragging < 0) { e.preventDefault(); zone.classList.remove('over'); add(e.dataTransfer.files); } };
    box.append(zone); if (loadErr) { const p = el('p', 'rerr', loadErr); p.setAttribute('role', 'alert'); box.append(p); }
  }

  /* ---- великий екран ---- */
  let key = '', drawerKey = '', on = false, seen = null, seenEx = null, queue = [], pair = null, timer = 0, bestWas = '{}', lastPhase = '', setText = null;
  const nodes = new Map();      // картки фото живуть між перемальовуваннями, щоб зображення не блимали
  function card(s, best) {
    let n = nodes.get(s.id);
    if (!n) { n = btn('', 'rcard', () => openPair(n.shot, true)); const im = img(shotUrl(s), s.name); im.onerror = () => n.classList.add('gone'); n.append(im, el('span', 'rname')); nodes.set(s.id, n); }
    n.shot = s; n.lastChild.textContent = s.name; n.classList.toggle('best', Boolean(best)); n.setAttribute('aria-label', 'Відкрити фото: ' + s.name + (best ? ', найкраще' : '')); return n;
  }
  // Найбільший розмір картки, з яким усі фото вміщаються без прокрутки.
  function fit(box, n) {
    const w = box.clientWidth, h = box.clientHeight, gap = innerWidth * .008; let best = 0, cols = 1;
    for (let c = 1; c <= n; c++) { const rows = Math.ceil(n / c), cw = Math.min((w - gap * (c - 1)) / c, ((h - gap * (rows - 1)) / rows) * .75); if (cw > best) { best = cw; cols = c; } }
    box.style.setProperty('--c', cols); box.style.setProperty('--cw', Math.floor(Math.min(best, w * .34)) + 'px');
  }

  function state(m) {
    on = true; document.body.classList.add('rmode'); if (setText === null) { setText = $('bSet').textContent; $('bSet').textContent = '⚙ Налаштування'; }
    if (seen === null) { seen = new Set(m.shots.map((s) => s.id)); bestWas = JSON.stringify(m.best); lastPhase = m.phase; }
    if (m.phase !== lastPhase || seenEx !== m.cur) {
      closePair(); queue = [];
      if (m.phase === 'round' && seenEx !== null) { tone(660, .15, 'triangle', .2); tone(990, .25, 'triangle', .2, .15); }
      if (m.phase === 'final' && lastPhase !== 'final') { fanfare(); confetti(); }
      lastPhase = m.phase; seenEx = m.cur || '';
    }
    for (const s of m.shots) if (!seen.has(s.id)) { seen.add(s.id); queue.push(s); }
    queue = queue.filter((s) => m.shots.some((x) => x.id === s.id));
    if (pair && !(m.gallery ? m.gallery.flatMap((g) => g.shots) : m.shots).some((s) => s.id === pair.id)) closePair();
    const b = JSON.stringify(m.best);
    if (b !== bestWas) { const old = JSON.parse(bestWas), ex = Object.keys(m.best).find((x) => m.best[x] !== old[x]); bestWas = b; if (ex && ex === m.cur) { const s = m.shots.find((x) => x.id === m.best[ex]); if (s) { queue = []; openPair(s, true); fanfare(); confetti(); } } else if (pair) openPair(pair.shot, pair.manual); }
    const k = JSON.stringify([m.phase, m.cur, m.title, m.shots, m.best, m.list.length, m.gallery, m.phase === 'lobby' && m.guests.map((g) => [g.name, g.on]), m.phase !== 'lobby' && m.count]);
    if (k !== key) { key = k; draw(m); }
    for (const t of document.querySelectorAll('.rtime')) { t.textContent = m.left == null ? '' : Math.floor(m.left / 60) + ':' + String(m.left % 60).padStart(2, '0'); t.classList.toggle('low', m.left != null && m.left <= 10); }
    const dk = JSON.stringify([m.phase, m.cur, m.opened, m.pending]); if (dk !== drawerKey) { drawerKey = dk; repaint(); }
    if (FunHost.show) follow(want);
    if (!pair && queue.length) openPair(queue.shift(), false);
    bar(m);
  }
  function draw(m) {
    const v = $('view'); v.textContent = '';
    if (m.phase === 'lobby') {
      const box = el('div'); box.id = 'lobby';
      const l = el('div', 'l'), q = el('div', 'qrbox'); q.innerHTML = '<div id="qr"></div>'; l.append(q, el('div', 'code', m.room), el('div', 'hint')); l.lastChild.id = 'link';
      const r = el('div', 'r'), ul = el('ul', 'steps'); r.append(el('h1', '', name()));
      ['Наведи камеру на QR-код і підпишися: ім’я, стіл або будь-що', 'Подивися на фото-приклад', 'Збери компанію, зніми таке саме й надішли на екран'].forEach((t, i) => { const li = el('li'); li.append(el('b', '', String(i + 1)), el('span', '', t)); ul.append(li); });
      r.append(ul); if (!m.list.length) r.append(el('div', 'target hostonly', 'Додайте хоча б одне фото-приклад у налаштуваннях'));
      const live = m.guests.filter((g) => g.on); r.append(el('div', 'sub', live.length ? 'Уже з нами: ' + live.length : 'Чекаємо перших гостей')); r.append(chips(m.guests.slice(0, 40)));
      box.append(l, r); v.append(box); paintQr(); return;
    }
    if (m.phase === 'final') {
      const f = el('div'); f.id = 'final'; f.classList.add('rfinal'); shareScroll(f); f.append(el('h1', '', name()));
      if (!m.gallery.length) f.append(el('div', 'sub', 'Цього разу фото немає'));
      m.gallery.forEach((g) => { const row = el('div', 'rrow'), e = el('div', 'rex'); e.append(img(exUrl(g.ex), 'Приклад')); const list = el('div', 'rlist'); g.shots.slice().sort((a, b) => (m.best[g.ex] === b.id) - (m.best[g.ex] === a.id)).forEach((s) => list.append(card(s, m.best[g.ex] === s.id))); row.append(e, list); f.append(row); });
      v.append(f); return;
    }
    const wrap = el('div', 'rround'), left = el('div', 'rleft'), right = el('div', 'rright');
    if (m.cur) { const e = el('div', 'rex'); e.append(img(exUrl(m.cur), 'Фото-приклад')); left.append(e); }
    const join = el('div', 'rjoin'), q = el('div', 'qrbox'); q.innerHTML = '<div id="qr"></div>'; const jt = el('div'); jt.append(el('b', '', 'Скануй і повторюй'), el('span', '', 'Код ' + m.room)); join.append(q, jt); left.append(join);
    const head = el('div', 'rhead'), h = el('h1', '', m.phase === 'pick' ? 'Чиє фото найкраще?' : 'Повторіть це фото!'), t = el('div', 'rtime'); head.append(h, t); right.append(head);
    const wall = el('div', 'rwall');
    if (m.shots.length) m.shots.forEach((s) => wall.append(card(s, m.best[m.cur] === s.id)));
    else { wall.classList.add('none'); wall.append(el('p', '', m.phase === 'pick' ? 'Фото ще немає. Можна зняти ще або перейти далі.' : 'Тут з’являться ваші фото')); }
    right.append(wall); wrap.append(left, right); v.append(wrap); paintQr(); if (m.shots.length) fit(wall, m.shots.length);
  }

  /* ---- пара «приклад і фото гостя» ---- */
  function openPair(s, manual) {
    drop();
    const best = S.best[s.ex] === s.id, o = el('div', 'rpair' + (best ? ' best' : '')), two = el('div', 'rtwo');
    const side = (src, text, cls) => { const f = el('figure', cls); f.append(img(src, text), el('figcaption', '', text)); return f; };
    two.append(side(exUrl(s.ex), 'Приклад', 'a'), side(shotUrl(s), s.name, 'b')); o.append(two);
    if (best) o.prepend(el('h1', '', 'Найкраще фото!'));
    if (manual) {
      const k = el('div', 'rpkeys');
      k.append(btn(best ? 'Скасувати вибір' : 'Найкраще фото', best ? '' : 'gold', () => { host.send({ t: 'best', id: s.id }); }), btn('Прибрати', '', () => { if (confirm('Прибрати це фото з гри?')) host.send({ t: 'remove', id: s.id }); }), btn('Закрити', '', closePair)); o.append(k);
      o.onclick = (e) => { if (e.target === o) closePair(); };
    } else { o.append(el('div', 'rtime')); shutter(); timer = setTimeout(closePair, queue.length > 2 ? 2200 : 4500); o.onclick = closePair; }
    pair = { id: s.id, shot: s, manual, node: o }; document.body.append(o); tell();
  }
  function drop() { clearTimeout(timer); if (!pair) return false; const n = pair.node; pair = null; n.remove(); return true; }
  function closePair() { const was = drop(); if (was) tell(); return was; }
  // Фото, яке відкрив ведучий, бачать і гості, і пульт. Те, що саме злітає на екран, кожне вікно показує й ховає без підказки.
  let told = null;
  function tell() { const id = pair && pair.manual ? pair.id : null; if (FunHost.show || id === told) return; told = id; FunHost.share({ pair: id }); host.ui({ pair: id }); }
  const find = (id) => (S && S.mode === 'photo' ? (S.gallery ? S.gallery.flatMap((g) => g.shots) : S.shots).find((s) => s.id === id) : null);
  function show(id) { const s = find(id); if (s) openPair(s, true); else closePair(); }
  let want = null, followed = null;
  function follow(id) {
    want = id || null; const s = find(want); if (want === followed || (want && !s)) return; // стан гри ще не прийшов: спробуємо, коли прийде
    followed = want; const open = pair && pair.manual;
    if (!want) { if (open) drop(); } else if (!open || pair.id !== want) openPair(s, true);
  }

  function bar(m) {
    const acts = $('acts'), n = m.pending.length, k = 'r' + JSON.stringify([m.phase, m.next, m.list.length, n, m.cur, saving]);
    $('info').textContent = m.phase === 'lobby' ? 'Фото-прикладів: ' + m.list.length : m.phase === 'final' ? '' : 'Фото ' + m.opened.length + ' з ' + m.list.length + ' · гостей: ' + m.count;
    if (acts.dataset.k === k) return; acts.dataset.k = k; acts.textContent = '';
    const put = (text, cls, go, off) => { const b = btn(text, cls, go); b.disabled = Boolean(off); acts.append(b, document.createTextNode(' ')); }, send = (t) => () => host.send({ t });
    if (m.phase === 'lobby') { if (m.list.length) put('▶ Показати перше фото', 'go', send('show')); else put('Додати фото', 'go', () => $('bSet').click()); }
    if (m.phase === 'round') put('Закінчити зйомку', 'go', send('stop'));
    if (m.phase === 'pick') { if (m.next) put('Наступне фото →', 'go', send('show')); else put('Показати галерею', 'go', send('finish')); if (m.cur) put('Зняти ще', '', send('more')); }
    if (n && m.phase !== 'final') put('Перевірити: ' + n, '', () => { if (!$('drawer').classList.contains('open')) $('bSet').click(); });
    if (m.phase === 'pick' && m.next) put('До галереї', '', () => { if (confirm('Завершити гру й показати галерею?')) host.send({ t: 'finish' }); });
    if (m.phase === 'final') { put(saving || 'Завантажити фото', 'go', save, saving || !m.gallery.length); put('↻ Грати ще раз', '', () => { if (confirm('Почати спочатку? Фото гостей буде видалено, ваші приклади лишаться.')) host.send({ t: 'restart' }); }); }
  }

  /* ---- завантаження пар одним архівом ---- */
  let saving = '';
  const loaded = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
  async function pairJpeg(ex, s) {
    const [a, b] = await Promise.all([loaded(exUrl(ex)), loaded(shotUrl(s))]), H = 1100, P = 40, wa = Math.round(a.naturalWidth * H / a.naturalHeight), wb = Math.round(b.naturalWidth * H / b.naturalHeight);
    const c = document.createElement('canvas'); c.width = wa + wb + P * 3; c.height = H + P * 2 + 90; const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(a, P, P, wa, H); x.drawImage(b, wa + P * 2, P, wb, H);
    x.fillStyle = '#1a1a24'; x.font = '800 48px Onest, sans-serif'; x.textAlign = 'center'; x.fillText(s.name, wa + P * 2 + wb / 2, H + P + 76, wb);
    return new Uint8Array(await (await new Promise((ok) => c.toBlob(ok, 'image/jpeg', .9))).arrayBuffer());
  }
  const crcT = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  // ZIP без стискання: JPEG уже стиснуті, тож бібліотека не потрібна.
  function zip(files) {
    const out = [], dir = []; let at = 0, dirLen = 0;
    for (const f of files) {
      const nm = new TextEncoder().encode(f.name); let c = 0xffffffff; for (const b of f.data) c = crcT[(c ^ b) & 255] ^ (c >>> 8); c = (c ^ 0xffffffff) >>> 0;
      const common = (v, o) => { v.setUint16(o, 20, true); v.setUint16(o + 2, 0x800, true); v.setUint16(o + 8, 0x21, true); v.setUint32(o + 10, c, true); v.setUint32(o + 14, f.data.length, true); v.setUint32(o + 18, f.data.length, true); v.setUint16(o + 22, nm.length, true); };
      const h = new DataView(new ArrayBuffer(30)); h.setUint32(0, 0x04034b50, true); common(h, 4);
      const d = new DataView(new ArrayBuffer(46)); d.setUint32(0, 0x02014b50, true); d.setUint16(4, 20, true); common(d, 6); d.setUint32(42, at, true);
      out.push(h.buffer, nm, f.data); dir.push(d.buffer, nm); at += 30 + nm.length + f.data.length; dirLen += 46 + nm.length;
    }
    const e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, dirLen, true); e.setUint32(16, at, true);
    return new Blob([...out, ...dir, e.buffer], { type: 'application/zip' });
  }
  async function save() {
    if (saving || !S || S.mode !== 'photo' || !S.gallery) return;
    const all = S.gallery.flatMap((g, i) => g.shots.map((s) => ({ ex: g.ex, s, i, best: S.best[g.ex] === s.id }))), files = [], title = name();
    let lost = 0;
    for (let i = 0; i < all.length; i++) {
      saving = 'Готую фото ' + (i + 1) + ' з ' + all.length; bar(S);
      const { ex, s, i: r, best } = all[i];
      try { files.push({ name: String(r + 1).padStart(2, '0') + '-' + String(i + 1).padStart(3, '0') + (best ? '-найкраще-' : '-') + s.name.replace(/[\\/:*?"<>|.]+/g, ' ').trim() + '.jpg', data: await pairJpeg(ex, s) }); } catch (e) { lost++; }
    }
    saving = ''; bar(S);
    if (!files.length) return toast('Не вдалося зібрати фото. Спробуйте ще раз');
    const a = el('a'); a.href = URL.createObjectURL(zip(files)); a.download = title.replace(/[\\/:*?"<>|]+/g, ' ') + '.zip'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    toast(lost ? 'Збережено ' + files.length + ', не вдалося: ' + lost : 'Фото збережено на комп’ютер');
  }

  function off() { if (!on) return; on = false; document.body.classList.remove('rmode'); $('bSet').textContent = setText; setText = null; closePair(); key = ''; seen = null; seenEx = null; queue = []; nodes.clear(); }
  addEventListener('resize', () => { key = ''; });
  return { state, off, drawer, closePair, save, show, follow };
})();
