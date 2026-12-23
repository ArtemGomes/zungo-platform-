// Розділ «Пісні» пульта: черга замовлень діджея, вечір, відгуки. Дані й дії ті самі, що на сайті (backend/src/routes/dj.js).
// view(s, start, x): s — стан черги, start — що потрібно для початку вечора; x.api — дія на сервері, x.flash — коротка підказка вгорі.
(function () {
  const { h, icon, key, ui: { sec, now, hint, pick, danger } } = PULT;
  const votes = (n) => n + ' ' + (n % 10 === 1 && n % 100 !== 11 ? 'голос' : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? 'голоси' : 'голосів');
  const post = (body) => ({ method: 'POST', body: body || {} });
  const setStatus = (x, s, status) => x.api('/songs/' + s.id, post({ status }), (st) => { st.songs = st.songs.filter((o) => o.id !== s.id || status === 'take').map((o) => (o.id === s.id ? Object.assign({}, o, { status }) : o)); });
  const show = async (x, s) => { if (await x.api('/songs/' + s.id + '/show', post())) x.flash('Присвята зараз на великому екрані.'); };
  let event = '';

  const cover = PULT.ui.cover = (s) => {
    const none = () => { const d = h('span', 'art'); d.append(icon('note')); return d; };
    if (!s.cover) return none();
    const i = h('img', 'art'); i.alt = ''; i.loading = 'lazy'; i.src = s.cover; i.onerror = () => i.replaceWith(none()); return i;
  };
  const keys = (...list) => { const r = h('div', 'keys'); r.append(...list.filter(Boolean)); return r; };

  const song = (s, x) => ({ id: 's-' + s.id, data: s, build: () => {
    const d = h('article', 'msg song'), top = h('div', 'who'), t = h('div', 't');
    t.append(h('h2', '', s.title), h('p', '', s.artist || (s.status === 'new' ? 'Вписано своїми словами. Гості побачать після «Беру»' : 'Вписано своїми словами')), h('p', '', s.by + ', ' + votes(s.votes) + (s.status === 'take' ? ', взято' : '')));
    top.append(cover(s), t); d.append(top);
    if (s.dedication) d.append(h('p', 'txt', '«' + s.dedication + '»'));
    d.append(keys(s.status === 'new' && key('Беру', '', () => setStatus(x, s, 'take')), key('Зараз грає', 'go', () => setStatus(x, s, 'done')), key('Ні', 'short', () => setStatus(x, s, 'no'))));
    if (s.dedication) d.append(key('Присвята на екран', '', () => show(x, s)));
    return d;
  } });

  const playing = (p, x) => ({ id: 'playing', data: p, build: () => {
    const d = h('section', 'now'); d.append(h('p', '', 'Зараз грає'), h('p', 'big', p.title), h('p', '', [p.artist, p.by].filter(Boolean).join(', ')));
    d.append(keys(p.dedication && key('Присвята на екран', '', () => show(x, p)), key('Прибрати з екрана', '', () => x.api('/playing', { method: 'DELETE' }, (st) => { st.playing = null; }))));
    return d;
  } });

  const closed = (list, x) => ({ id: 'closed', data: list, build: () => {
    const ul = h('ul', 'rows');
    list.forEach((s) => { const li = h('li'), t = h('span', 't', s.title); t.append(h('small', '', [s.artist, s.status === 'done' ? 'зіграно' : 'відхилено'].filter(Boolean).join(', '))); const b = key('Повернути', '', () => setStatus(x, s, 'take')); b.setAttribute('aria-label', 'Повернути в чергу «' + s.title + '»'); li.append(t, b); ul.append(li); });
    return sec('Прибрані з черги', ul);
  } });

  const review = (f) => ({ id: 'f-' + f.id, data: f, build: () => {
    const d = h('article', 'msg'); d.append(h('h2', 'who', f.kind === 'lead' ? 'Заявка: ' + f.name : f.stars + ' з 5, ' + f.name));
    if (f.kind === 'lead') { const a = h('a', 'key', f.phone); a.href = 'tel:' + f.phone.replace(/[^\d+]/g, ''); if (f.date) d.append(h('p', '', 'Коли: ' + f.date)); d.append(a); } else if (f.text) d.append(h('p', 'txt', f.text));
    d.append(h('p', 'hint', new Date(f.createdAt).toLocaleString('uk-UA', { dateStyle: 'long', timeStyle: 'short' }))); return d;
  } });

  PULT.songs = { name: 'Замовлення пісень', view(s, start, x) {
    const reviews = { id: 'feedback', name: 'Відгуки', n: s.feedback.length, blocks: s.feedback.length ? s.feedback.map(review) : [hint('nofb', 'Тут з’являться відгуки гостей і заявки на нові свята.')] };
    if (!s.on) return {
      main: { text: 'Почати вечір', off: !start, go: async () => {
        const go = () => x.api('/evening', post({ on: true, timingId: event || undefined }));
        if (start.startsDay) x.ask('Зараз почнуться 24 години вашого доступу «День». Почати вечір?', go); else go();
      } },
      tabs: [{ id: 'start', name: 'Вечір', blocks: [
        now('Почніть вечір', 'Після цього гості зможуть замовляти пісні за вашим QR-кодом. Сам QR-код на сайті, у розділі «Для діджея».'),
        start && start.events.length > 0 && pick('event', 'Яке свято', [['', 'Без прив’язки до свята'], ...start.events.map((t) => [t.id, t.title || 'Свято без назви'])], event, (v) => { event = v; x.paint(); }),
      ] }, reviews],
    };
    return { tabs: [
      { id: 'queue', name: 'Черга', n: s.songs.length, blocks: [s.playing && playing(s.playing, x), ...(s.songs.length ? s.songs.map((o) => song(o, x)) : [now('Черга порожня', 'Щойно гість замовить пісню, вона з’явиться тут.')])] },
      { id: 'evening', name: 'Вечір', blocks: [
        now('Вечір іде', s.eventTitle || 'Гості можуть замовляти пісні.'), s.closed.length > 0 && closed(s.closed, x),
        danger('end', 'Завершити вечір', x, 'Завершити вечір? Черга пісень очиститься, відгуки й заявки залишаться.', () => { event = ''; x.api('/evening', post({ on: false })); }),
      ] }, reviews] };
  } };
})();
