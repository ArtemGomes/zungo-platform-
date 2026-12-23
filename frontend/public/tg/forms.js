// Розділ «Анкети» пульта: що замовник обрав до свята. Ті самі дані, що й на сайті (frontend/src/DjForms.jsx, backend/src/routes/djForms.js).
// view(s, x): s = { id, form, forms }, де id порожній для списку або 'new' для нової анкети.
(function () {
  const { h, icon, key, ui: { sec, now, hint, cover } } = PULT;
  const TYPES = { wedding: 'Весілля', birthday: 'День народження', corporate: 'Корпоратив' };
  const PLACES = { cer: 'На церемонії', hall: 'У залі' };
  const plural = (n) => n + ' ' + (n % 10 === 1 && n % 100 !== 11 ? 'зміна' : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? 'зміни' : 'змін');
  const day = (date, o) => new Intl.DateTimeFormat('uk-UA', o).format(new Date(date + 'T12:00'));
  const shortDate = (date) => (date ? day(date, { day: 'numeric', month: 'long' }) : 'Дату не вказано');
  const fullDate = (date) => (date ? day(date, { day: 'numeric', month: 'long', year: 'numeric' }) + ', ' + day(date, { weekday: 'long' }) : 'Дату не вказано');
  const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const draft = { names: '', date: '' };

  /* ---- список ---- */
  const row = (f, x) => ({ id: 'f-' + f.id, data: f, build: () => {
    const b = h('button', 'room'), s = h('span'); b.type = 'button';
    s.append(h('b', '', f.names || 'Без імені'), h('small', '', [shortDate(f.date), TYPES[f.type] || 'ще не заповнено', f.place].filter(Boolean).join(', ')));
    b.append(s); if (f.changes) b.append(h('i', 'n', plural(f.changes))); b.append(icon('go')); b.onclick = () => x.open(f.id); return b;
  } });
  function list(s, x) {
    if (!s.forms) return { tabs: [{ id: 'load', name: '', blocks: [{ id: 'load', build: x.loading }] }] };
    const t = today(), next = s.forms.filter((f) => !f.date || f.date >= t), past = s.forms.filter((f) => f.date && f.date < t).reverse();
    const tabs = [{ id: 'next', name: 'Майбутні', blocks: next.length ? next.map((f) => row(f, x)) : [now('Майбутніх свят немає', 'Створіть анкету й надішліть посилання замовнику. Він сам обере пісні, а ви побачите кожну зміну.')] }];
    if (past.length) tabs.push({ id: 'past', name: 'Минулі', blocks: past.map((f) => row(f, x)) });
    return { main: { text: 'Нова анкета', go: () => x.open('new') }, tabs };
  }

  /* ---- нова анкета ---- */
  const create = (x) => ({
    main: { text: 'Створити анкету', off: !draft.names.trim(), go: () => x.create({ names: draft.names.trim(), date: draft.date }, () => { draft.names = draft.date = ''; }) },
    tabs: [{ id: 'new', name: '', blocks: [{ id: 'fields', build: () => {
      const input = (label, name, more) => { const l = h('label', 'fld', label), i = Object.assign(h('input'), more, { value: draft[name] }); i.oninput = () => { draft[name] = i.value; if (box) box.classList.toggle('empty', !i.value); x.paint(); };
        const box = i.type === 'date' && h('span', 'date' + (i.value ? '' : ' empty')); if (box) box.append(i); l.append(box || i); return l; };
      return sec('', input('Замовник', 'names', { maxLength: 80, placeholder: 'Наприклад: Ірина й Максим', autocomplete: 'off' }), input('Дата свята', 'date', { type: 'date' }));
    } }, hint('newh', 'Далі ви отримаєте посилання, яке можна одразу надіслати замовнику.')] }],
  });

  /* ---- анкета ---- */
  const spotify = (s) => 'https://open.spotify.com/search/' + encodeURIComponent((s.title + ' ' + s.artist).trim());
  function songRow(f, s, x, o) {
    const li = h('li', 'song-row'), t = h('div', 't');
    if (o.label) t.append(h('small', '', [o.label, o.place].filter(Boolean).join('. ')));
    t.append(h('b', '', s.title)); if (s.artist) t.append(h('small', '', s.artist));
    if (s.file) t.append(h('small', '', 'Файл замовника, ' + Math.max(0.1, s.file.size / 1048576).toFixed(1).replace('.', ',') + ' МБ'));
    if (s.expired) t.append(h('small', '', 'Файл видалено після свята'));
    if (o.note) t.append(h('div', '', o.note));
    if (o.fresh) t.append(h('small', 'new', o.label ? 'Змінено' : 'Нове'));
    li.append(cover(s), t);
    let b = null;
    if (s.file) b = key('Файл', '', () => x.file(f, s)); else if (s.link) b = x.link('Відкрити', s.link); else if (!s.expired && !o.stop) b = x.link('Spotify', spotify(s));
    if (b && !s.expired) { b.setAttribute('aria-label', b.textContent + ': ' + s.title); li.append(b); }
    return li;
  }
  const rows = (id, title, data, items) => ({ id, data: [title, data], build: () => { const ul = h('ul', 'rows'); ul.append(...items()); return sec(title, ul); } });
  const words = (id, title, text) => text && { id, data: text, build: () => sec(title, h('p', 'wish', text)) };
  const send = (f, x) => ({ id: 'send', data: f.code, build: () => sec('Посилання для замовника', key('Надіслати в Telegram', '', () => x.share(f)), key('Скопіювати посилання', '', () => x.copy(f))) });

  function sheet(f, x) {
    const about = [now(shortDate(f.date), [f.date && (f.date.slice(0, 4) === today().slice(0, 4) ? day(f.date, { weekday: 'long' }) : fullDate(f.date)), TYPES[f.type], f.place].filter(Boolean).join(', '))];
    if (!f.type) return { tabs: [{ id: 'empty', name: '', blocks: [...about, hint('wait', 'Замовник ще не заповнив анкету. Надішліть йому посилання.'), send(f, x)] }] };
    const fresh = (k) => f.changes.some((c) => c.k === k);
    // Ключ зміни в списку складає сервер, тому шукаємо за текстом запису.
    const freshSong = (k, s) => f.changes.some((c) => c.k.startsWith(k + ':') && c.t.includes(s.link || '«' + s.title + '»'));
    const place = (m, v) => (f.exits.includes(m) ? (v.at || ['cer', 'hall']).map((p, i) => (i ? PLACES[p].toLowerCase() : PLACES[p])).join(' і ') : '');
    const all = f.groups.flatMap(([, l]) => l), names = (l) => l.map(([, n]) => n).join('\n');
    const missing = all.filter(([m]) => !(f.mom[m] && (f.mom[m].song || f.mom[m].off))), off = all.filter(([m]) => f.mom[m] && f.mom[m].off);
    const lists = (k, title) => (f[k].length ? rows(k, title + ' (' + f[k].length + ')', [f[k], f.changes], () => f[k].map((s) => songRow(f, s, x, { fresh: freshSong(k, s), stop: k === 'stop' }))) : { id: k, build: () => sec(title, h('p', 'hint', 'Поки порожньо.')) });
    return { tabs: [
      { id: 'songs', name: 'Пісні', blocks: [
        f.changes.length > 0 && { id: 'changes', data: f.changes, build: () => { const d = h('section', 'msg'), ul = h('ul', 'changes'); f.changes.forEach((c) => ul.append(h('li', '', c.t))); d.append(h('h2', 'who', plural(f.changes.length)), ul, key('Переглянуто', 'go', () => x.seen(f))); return d; } },
        ...f.groups.map(([name, l], i) => { const have = l.filter(([m]) => f.mom[m] && f.mom[m].song); return have.length > 0 && rows('g' + i, name, [have, have.map(([m]) => f.mom[m]), f.changes], () => have.map(([m, title]) => songRow(f, f.mom[m].song, x, { label: title, place: place(m, f.mom[m]), note: f.mom[m].note, fresh: fresh('m:' + m) }))); }),
        lists('want', f.type === 'wedding' ? 'Улюблені пісні' : 'Бажані пісні'),
      ] },
      { id: 'stop', name: 'Стоп-лист', blocks: [lists('stop', 'Не ставити')] },
      { id: 'about', name: 'Про свято', blocks: [...about, words('style', 'Виконавці та стилі', f.style), words('text', 'Побажання', f.text), words('miss', 'Ще не обрано', names(missing)), words('off', 'Цього не буде', names(off)), send(f, x)] },
    ] };
  }

  PULT.forms = {
    name: 'Анкети замовників',
    title: (s) => (s.id === 'new' ? 'Нова анкета' : s.form ? s.form.names || 'Без імені' : ''),
    view: (s, x) => (s.id === 'new' ? create(x) : !s.id ? list(s, x) : s.form ? sheet(s.form, x) : { tabs: [{ id: 'load', name: '', blocks: [{ id: 'load', build: x.loading }] }] }),
  };
})();
