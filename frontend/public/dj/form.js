/* Музична анкета замовника (/a/<код>): без акаунта й без основного сайту. Кожна дія зберігається на сервері одразу. */
(() => {
  const root = document.getElementById('form'), toastBox = document.getElementById('toast'), sample = location.search === '?sample', code = sample ? 'pryklad' : (location.pathname.match(/^\/a\/([a-z0-9]+)/i) || [])[1] || ''
  const EN = Object.fromEntries(`Яке у вас свято?=What are you celebrating?
Весілля=Wedding
День народження=Birthday
Корпоратив=Corporate party
Улюблені пісні, виходи, танці, традиції та стоп-лист=Favourite songs, entrances, dances, traditions and a do-not-play list
Короткий список: бажані пісні та стоп-лист=A short list: songs you want and a do-not-play list
Ваші імена=Your names
Кого вітаємо=Whose birthday is it
Назва компанії=Company name
Дата=Date
Місце=Venue
Улюблені пісні=Favourite songs
Бажані пісні=Songs you want
Що точно має прозвучати.=Songs that must be played.
Стоп-лист=Do not play
Пісні, виконавці та стилі, які точно не мають звучати.=Songs, artists and styles that must not be played.
Виконавці та стилі, які хочете почути=Artists and styles you would like to hear
Виходи=Entrances
Танці=Dances
Традиції=Traditions
Свої моменти=Your own moments
Позначте, де звучить пісня: на церемонії, у залі чи в обох місцях. Якщо ще не знаєте, що обрати, залиште порожнім.=Mark where the song plays: at the ceremony, in the hall or both. Not sure yet? Leave it empty.
Вихід свідків, спільний=Witnesses, all together
Якщо всі свідки виходять під одну пісню=If all witnesses come out to one song
Вихід свідків нареченого=Groom’s witnesses
Вихід свідків нареченої=Bride’s witnesses
Вихід нареченого=Groom’s entrance
Вихід нареченої=Bride’s entrance
Перший танець=First dance
Танець з татом=Dance with father
Знімання фати=Removing the veil
Сімейне вогнище=Family hearth
Танець під фатою з незаміжніми дівчатами=Veil dance with unmarried girls
Розрізання торта=Cutting the cake
Кидання букета=Bouquet toss
Кидання бутоньєрки, метелика або краватки=Boutonniere, bow tie or tie toss
На церемонії=At the ceremony
У залі=In the hall
Додати пісню=Add a song
Додати пісні=Add songs
Замінити=Replace
Цього не буде=We won’t have this
Повернути=Bring back
Примітка, наприклад: почати з 0:45=Note, for example: start at 0:45
Вставити список або плейлист=Paste a list or playlist
Додати свій момент=Add your own moment
Що ще важливо знати діджею=Anything else the DJ should know
Готово=Done
Змінити тип свята=Change the event type
Назад=Back
Назва або виконавець=Song or artist
Почніть писати, і пісні з’являться тут.=Start typing and songs will appear here.
Обрати=Choose
Додати=Add
Додано=Added
Свій момент=Your own moment
Що відбувається=What happens
Наприклад: сюрприз від друзів=For example: a surprise from friends
Список або плейлист=List or playlist
Вставте посилання на свій плейлист або список пісень, кожну з нового рядка.=Paste a link to your playlist or a list of songs, one per line.
Посилання або пісні=Link or songs
Посилання=Link
Додати в анкету=Add to the form
Плейлист має бути відкритим для всіх: діджей відкриє його за посиланням.=The playlist must be public: the DJ will open it from the link.
Скопіювати посилання=Copy the link
Повернутися до анкети=Back to the form
Збережено=Saved
Пісню збережено=Song saved
Посилання скопійовано=Link copied
Ці пісні вже є в списку=These songs are already on the list
підготує музику за вашими відповідями. Анкету можна змінювати будь-коли за цим самим посиланням.=will prepare the music from your answers. You can change them any time with this same link.
музика для вечора=music for the evening
Усе зберігається саме, а ваші зміни отримає=Everything saves by itself, and your changes go to
Дякуємо, все збережено=Thank you, everything is saved
Ваші відповіді побачить=Your answers will be seen by
Збережіть посилання: за ним анкету можна змінити до самого свята.=Keep the link: you can change them right up to the event.
Де звучить=Where it plays
Шукаємо…=Searching…
Нічого не знайшли.=Nothing found.
Пошук зараз не працює. Запишіть пісню своїми словами.=Search is not working right now. Write the song in your own words.
Записати своїми словами:=Write in your own words:
Прибрати:=Remove:
Примітка:=Note:
Від 10 до 20 найулюбленіших. Додано:=10 to 20 you love most. Added:
Завантаження…=Loading…
Не збереглося. Перевірте інтернет.=Not saved. Check your connection.
Спробувати ще раз=Try again
Своїми словами=In your own words
Перевірте дату.=Check the date.
Текст задовгий.=The text is too long.
Вставте посилання або пісні.=Paste a link or songs.
Одне з посилань не відкривається. Скопіюйте його ще раз.=One of the links does not open. Copy it again.
Список завеликий. Вставте його частинами.=The list is too long. Paste it in parts.
Знайдіть пісню ще раз і виберіть її зі списку.=Search for the song again and pick it from the list.
Забагато запитів. Спробуйте за хвилину.=Too many requests. Try again in a minute.
Ця анкета більше не працює. Напишіть своєму діджею.=This form no longer works. Please write to your DJ.
Завантажити свою пісню=Upload your own track
Підійде ваш уривок, ремікс чи нарізка: MP3, WAV або M4A, до 50 МБ.=A cut, remix or edit is fine: MP3, WAV or M4A, up to 50 MB.
Свій файл=Your file
МБ=MB
Файл видалено після свята=File removed after the event
Завантажуємо:=Uploading:
Скасувати=Cancel
У прикладі файли не завантажуються.=Files are not uploaded in this example.
У прикладі вже багато пісень. У справжній анкеті місця більше.=The example already has many songs. A real form holds more.
Це не схоже на пісню. Оберіть файл MP3, WAV або M4A.=This does not look like a track. Choose an MP3, WAV or M4A file.
Файл завеликий. Оберіть пісню до 50 МБ.=The file is too large. Choose a track under 50 MB.
Файл не завантажився. Спробуйте ще раз.=The file did not upload. Try again.
Можна завантажити до 10 своїх пісень.=You can upload up to 10 of your own tracks.
Завантаження зараз не працює. Спробуйте пізніше.=Uploads are not working right now. Try later.
Не вийшло. Спробуйте ще раз.=That did not work. Try again.`.split('\n').map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1)] }))
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';')
  const store = { get: (k) => { try { return localStorage.getItem(k) } catch { return null } }, set: (k, v) => { try { localStorage.setItem(k, v) } catch { /* сховище недоступне */ } } }
  const S = { d: null, dj: '', view: 'form', add: null, q: '', found: null, err: '', draft: '', files: false, up: null, lang: store.get('fh-lang') || (/^(uk|ru)/.test(navigator.language || 'uk') ? 'uk' : 'en') }
  const t = (s) => (S.lang === 'en' && EN[s]) || s
  const TYPES = { wedding: ['Весілля', 'Улюблені пісні, виходи, танці, традиції та стоп-лист'], birthday: ['День народження', 'Короткий список: бажані пісні та стоп-лист'], corporate: ['Корпоратив', 'Короткий список: бажані пісні та стоп-лист'] }
  const PLACES = { cer: 'На церемонії', hall: 'У залі' }
  const HINTS = { wit: 'Якщо всі свідки виходять під одну пісню' }
  const icon = (p) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${p}"/></svg>`
  const X = icon('M6 6l12 12M18 6L6 18'), BACK = icon('M15 5l-7 7 7 7')
  const listName = (k) => t(k === 'stop' ? 'Стоп-лист' : S.d.type === 'wedding' ? 'Улюблені пісні' : 'Бажані пісні')
  const momName = (id) => { const m = S.d.groups.flatMap((g) => g[1]).find((x) => x[0] === id); return m ? t(m[1]) : '' }

  /* ---- сервер: дії йдуть по черзі, щоб відповіді не перекривали одна одну ---- */
  async function call(path, body, extra) {
    try {
      const r = await fetch(`/api/dj/a/${code}${path}`, { method: body ? 'POST' : 'GET', headers: body ? { 'content-type': 'application/json' } : {}, body: body && JSON.stringify(body), ...extra })
      return { ok: r.ok, status: r.status, data: await r.json().catch(() => ({})) }
    } catch { return { ok: false, status: 0, data: { error: 'Не збереглося. Перевірте інтернет.' } } }
  }
  let chain = Promise.resolve()
  // Приклад (/a/pryklad): стан тримаємо в сторінці, а поруч показуємо, що бачить діджей.
  let state
  const mirror = (d) => { if (sample) { state = d.state; parent.postMessage({ djSheet: d.sheet }, location.origin) } }
  const send = (body) => (chain = chain.then(async () => {
    const r = await call('', sample ? { ...body, state } : body)
    if (r.ok) mirror(r.data)
    if (r.ok) { S.d = r.data.form; S.dj = r.data.dj; S.files = r.data.files }
    return r
  }))
  const reason = (r) => t(r.data.error || 'Не вийшло. Спробуйте ще раз.')
  let toastTimer
  function toast(text, retry) {
    clearTimeout(toastTimer)
    toastBox.innerHTML = text ? `<span>${esc(text)}</span>${retry ? `<button data-a="retry">${t('Спробувати ще раз')}</button>` : ''}` : ''
    if (text && !retry) toastTimer = setTimeout(() => toast(''), 2600)
  }
  /* Текстові поля: зберігаємо за паузою в наборі, не перемальовуючи сторінку під пальцями. */
  const dirty = new Map()
  let typing
  const textOp = (key) => (key.startsWith('note:') ? { op: 'note', mom: key.slice(5), note: dirty.get(key) } : { op: 'field', field: key, value: dirty.get(key) })
  async function flush() {
    clearTimeout(typing)
    let saved = false
    for (const key of [...dirty.keys()]) {
      const value = dirty.get(key), r = await send(textOp(key))
      if (r.ok) { if (dirty.get(key) === value) dirty.delete(key); saved = true }
      else if (r.status === 400) { if (dirty.get(key) === value) dirty.delete(key); toast(reason(r)); return false }
      else { toast(reason(r), true); return false }
    }
    if (saved) toast(t('Збережено'))
    return true
  }
  const val = (key) => (dirty.has(key) ? dirty.get(key) : key.startsWith('note:') ? S.d.mom[key.slice(5)]?.note : S.d[key]) || ''

  /* ---- вигляд ---- */
  const art = (x) => (x.cover ? `<img class="art" src="${esc(x.cover)}" alt="" loading="lazy">` : `<span class="art" aria-hidden="true">${x.link || x.file ? '♪' : esc((x.artist || x.title || '?')[0].toUpperCase())}</span>`)
  const mb = (n) => Math.max(0.1, n / 1048576).toFixed(1).replace('.', S.lang === 'en' ? '.' : ',')
  const song = (x) => `${art(x)}<span class="tt"><b>${esc(x.title)}</b><small>${x.link ? t('Посилання') : x.file ? `${t('Свій файл')}, ${mb(x.file.size)} ${t('МБ')}` : x.expired ? t('Файл видалено після свята') : esc(x.artist)}</small></span>`
  const back = () => `<button class="back" data-a="form">${BACK}${t('Назад')}</button>`
  const err = () => (S.err ? `<p class="err" role="alert">${esc(S.err)}</p>` : '')
  const field = (n, label, attrs = '') => `<label class="fld">${t(label)}<input data-f="${n}" value="${esc(val(n))}" ${attrs}></label>`
  const area = (n, label, rows) => `<label class="fld">${t(label)}<textarea data-f="${n}" rows="${rows}" maxlength="1500">${esc(val(n))}</textarea></label>`
  function moment([id, raw]) {
    const v = S.d.mom[id] || {}, name = esc(t(raw))
    if (v.off) return `<div class="mom off"><div class="hd"><span class="nm">${name}</span><button class="quiet" data-a="on" data-id="${id}">${t('Повернути')}</button></div></div>`
    const head = `<span class="nm">${name}${HINTS[id] ? `<small>${t(HINTS[id])}</small>` : ''}</span>`
    if (!v.song) return `<div class="mom">${head}<div class="acts"><button class="ghost" data-a="pick" data-id="${id}">${t('Додати пісню')}</button><button class="quiet" data-a="off" data-id="${id}">${t('Цього не буде')}</button></div></div>`
    const at = v.at || Object.keys(PLACES)
    const places = S.d.exits.includes(id) ? `<div class="acts" role="group" aria-label="${t('Де звучить')}">${Object.keys(PLACES).map((p) => `<button class="chip" data-a="at" data-id="${id}" data-p="${p}" aria-pressed="${at.includes(p)}">${t(PLACES[p])}</button>`).join('')}</div>` : ''
    return `<div class="mom">${head}<div class="song">${song(v.song)}<button class="x" data-a="unset" data-id="${id}" aria-label="${t('Прибрати:')} ${name}">${X}</button></div><input class="note" data-f="note:${id}" value="${esc(val('note:' + id))}" maxlength="200" aria-label="${t('Примітка:')} ${name}" placeholder="${t('Примітка, наприклад: почати з 0:45')}">${places}<div class="acts"><button class="ghost" data-a="pick" data-id="${id}">${t('Замінити')}</button></div></div>`
  }
  const list = (k, hint) => `<section class="sec"><h2>${listName(k)}</h2><p class="hint">${hint}</p>${S.d[k].map((x) => `<div class="song">${song(x)}<button class="x" data-a="del" data-k="${k}" data-id="${x.id}" aria-label="${t('Прибрати:')} ${esc(x.title)}">${X}</button></div>`).join('')}<div class="acts"><button class="ghost" data-a="add" data-k="${k}">${t('Додати пісні')}</button>${k === 'want' ? `<button class="ghost" data-a="pl">${t('Вставити список або плейлист')}</button>` : ''}</div></section>`
  const stop = () => list('stop', t('Пісні, виконавці та стилі, які точно не мають звучати.'))
  const V = {
    type: () => `<h1>${t('Яке у вас свято?')}</h1><p>${esc(S.dj)} ${t('підготує музику за вашими відповідями. Анкету можна змінювати будь-коли за цим самим посиланням.')}</p><div class="type">${Object.entries(TYPES).map(([k, [n, d]]) => `<button data-a="type" data-k="${k}"><b>${t(n)}</b>${t(d)}</button>`).join('')}</div>`,
    form: (d) => {
      const wed = d.type === 'wedding'
      return `<div><h1>${t(TYPES[d.type][0])}: ${t('музика для вечора')}</h1><p class="hint top">${t('Усе зберігається саме, а ваші зміни отримає')} ${esc(S.dj)}.</p></div>
      ${field('names', wed ? 'Ваші імена' : d.type === 'birthday' ? 'Кого вітаємо' : 'Назва компанії', 'maxlength="80"')}
      <div class="two">${field('date', 'Дата', 'type="date"')}${field('place', 'Місце', 'maxlength="120"')}</div>
      ${wed ? `${list('want', `${t('Від 10 до 20 найулюбленіших. Додано:')} ${d.want.length}`)}${area('style', 'Виконавці та стилі, які хочете почути', 3)}${stop()}` : ''}
      ${d.groups.map(([name, moms], i) => `<section class="sec"><h2>${t(name)}</h2>${i ? '' : `<p class="hint">${t('Позначте, де звучить пісня: на церемонії, у залі чи в обох місцях. Якщо ще не знаєте, що обрати, залиште порожнім.')}</p>`}${moms.map(moment).join('')}</section>`).join('')}
      ${wed ? `<button class="ghost" data-a="own">${t('Додати свій момент')}</button>` : `${list('want', t('Що точно має прозвучати.'))}${stop()}`}
      ${area('text', 'Що ще важливо знати діджею', 4)}
      <button class="main" data-a="done">${t('Готово')}</button><button class="quiet" data-a="retype">${t('Змінити тип свята')}</button>`
    },
    own: () => `${back()}<h1>${t('Свій момент')}</h1><form data-form="own"><label class="fld">${t('Що відбувається')}<input name="name" required maxlength="60" placeholder="${t('Наприклад: сюрприз від друзів')}"></label>${err()}<button class="main">${t('Додати')}</button></form>`,
    add: () => `${back()}<h1>${S.add.id ? esc(momName(S.add.id)) : listName(S.add.k)}</h1><label class="fld">${t('Назва або виконавець')}<input id="q" type="search" enterkeyhint="search" autocomplete="off" maxlength="80" value="${esc(S.q)}"></label><div id="res">${results()}</div><div id="up">${S.add.k === 'stop' || !S.files ? '' : upload()}</div>${S.add.k ? `<button class="main" data-a="form">${t('Готово')}</button>` : ''}`,
    pl: () => `${back()}<h1>${t('Список або плейлист')}</h1><p>${t('Вставте посилання на свій плейлист або список пісень, кожну з нового рядка.')}</p><form data-form="pl"><label class="fld">${t('Посилання або пісні')}<textarea name="t" rows="8" required maxlength="8000" placeholder="Океан Ельзи - Обійми&#10;ABBA - Dancing Queen">${esc(S.draft)}</textarea></label>${err()}<button class="main">${t('Додати в анкету')}</button></form><p class="hint">${t('Плейлист має бути відкритим для всіх: діджей відкриє його за посиланням.')}</p>`,
    done: () => `<h1>${t('Дякуємо, все збережено')}</h1><p>${t('Ваші відповіді побачить')} ${esc(S.dj)}. ${t('Збережіть посилання: за ним анкету можна змінити до самого свята.')}</p><p class="saved">${esc(location.host + '/a/' + code)}</p><button class="main" data-a="copy">${t('Скопіювати посилання')}</button><button class="ghost" data-a="form">${t('Повернутися до анкети')}</button>`,
  }
  function results() {
    const q = S.q.trim(), k = S.add.k
    if (q.length < 2) return `<p class="hint">${t('Почніть писати, і пісні з’являться тут.')}</p>`
    const f = S.found && S.found.q === q ? S.found : null
    const status = !f ? 'Шукаємо…' : f.off ? 'Пошук зараз не працює. Запишіть пісню своїми словами.' : f.tracks.length ? '' : 'Нічого не знайшли.'
    return (status ? `<p class="hint">${t(status)}</p>` : '') + (S.found?.tracks || []).map((x, i) => {
      const on = k && S.d[k].some((y) => !y.link && y.title === x.title && y.artist === x.artist)
      return `<button class="hit" data-a="take" data-i="${i}" ${on ? 'data-on disabled' : ''}>${song(x)}<span class="plus">${t(on ? 'Додано' : k ? 'Додати' : 'Обрати')}</span></button>`
    }).join('') + `<button class="ghost words" data-a="words">${t('Записати своїми словами:')} ${esc(q)}</button>`
  }
  const upload = () => (S.up
    ? `<div class="saved" role="status"><b>${t('Завантажуємо:')} ${esc(S.up.name)}</b><progress max="100" value="${S.up.pct}"></progress><button class="quiet" data-a="stop">${t('Скасувати')}</button></div>`
    : `<label class="ghost up">${t('Завантажити свою пісню')}<input type="file" id="file" accept="audio/*,.mp3,.wav,.m4a,.aac,.flac,.ogg,.aif,.aiff"></label><p class="hint">${t('Підійде ваш уривок, ремікс чи нарізка: MP3, WAV або M4A, до 50 МБ.')}</p>`)
  const showUpload = () => { const el = document.getElementById('up'); if (el) el.innerHTML = upload() }
  // Файл іде з телефона прямо у сховище; анкета отримує лише квиток на нього.
  async function sendFile(file) {
    const up = S.up = { name: file.name, pct: 0, xhr: new XMLHttpRequest() }, add = S.add
    showUpload()
    const over = (text) => { if (S.up !== up) return; S.up = null; showUpload(); if (text) toast(text) }
    const r = await call('/upload', { name: file.name, size: file.size })
    if (S.up !== up) return
    if (!r.ok) { over(reason(r)); return }
    const ok = await new Promise((done) => {
      const x = up.xhr
      x.open('PUT', r.data.url)
      x.upload.onprogress = (e) => { up.pct = Math.round(e.loaded / e.total * 100); const bar = document.querySelector('#up progress'); if (bar) bar.value = up.pct }
      x.onload = () => done(x.status === 200); x.onerror = x.onabort = () => done(false); x.send(file)
    })
    if (S.up !== up) return
    if (!ok) { over(t('Файл не завантажився. Спробуйте ще раз.')); return }
    const saved = await send(add.id ? { op: 'song', mom: add.id, song: { file: r.data.ticket } } : { op: 'add', list: add.k, song: { file: r.data.ticket } })
    if (S.up !== up) { if (saved.ok && S.view === 'form') keep(); return }
    S.up = null
    if (saved.ok) go('form'); else showUpload()
    toast(saved.ok ? t('Пісню збережено') : reason(saved))
  }
  const cancel = () => { const up = S.up; S.up = null; if (up) up.xhr.abort() }
  function draw() {
    // Те, що людина саме набирає, переживає перемальовування разом із курсором.
    const a = document.activeElement, key = a?.dataset?.f || (a?.id === 'q' ? '#q' : ''), sel = key && a.type !== 'date' ? [a.selectionStart, a.selectionEnd] : null
    document.documentElement.lang = S.lang
    root.innerHTML = `<button class="ghost lang" data-a="lang" lang="${S.lang === 'en' ? 'uk' : 'en'}">${S.lang === 'en' ? 'Українською' : 'In English'}</button>` + V[S.d.type || S.view !== 'form' ? S.view : 'type'](S.d)
    const el = key && (key === '#q' ? document.getElementById('q') : root.querySelector(`[data-f="${key}"]`))
    if (el) { el.focus({ preventScroll: true }); if (sel) el.setSelectionRange(...sel) }
  }
  const keep = () => { const y = scrollY; draw(); scrollTo(0, y) }
  let pos = 0, seq = 0, searchTimer
  function go(view) {
    const from = S.view
    if (from === 'form') pos = scrollY
    cancel()
    S.view = view; S.err = ''; S.q = ''; S.found = null; seq++
    draw(); scrollTo(0, view === 'form' && from !== 'done' && from !== 'type' ? pos : 0)
    root.querySelector(view === 'add' ? '#q' : view === 'own' || view === 'pl' ? 'form :is(input,textarea)' : 'none')?.focus({ preventScroll: true })
  }
  const showResults = () => { const el = document.getElementById('res'); if (el) el.innerHTML = results() }
  function search() {
    clearTimeout(searchTimer)
    const q = S.q.trim(), n = ++seq
    showResults()
    if (q.length < 2) { S.found = null; return }
    searchTimer = setTimeout(async () => {
      const r = await call(`/search?q=${encodeURIComponent(q)}`)
      if (n !== seq) return
      S.found = { q, off: !r.ok || r.data.off, tracks: r.data.tracks || [] }; showResults()
    }, 300)
  }
  let busy = false
  async function act(body, after) {
    if (busy) return
    busy = true
    const r = await send(body)
    busy = false
    if (!r.ok) { toast(reason(r)); return }
    if (after) after(r.data); else keep()
  }
  const put = (choice) => act(S.add.id ? { op: 'song', mom: S.add.id, song: choice } : { op: 'add', list: S.add.k, song: choice }, () => { if (S.add.id) { go('form'); toast(t('Пісню збережено')) } else { showResults(); toast(t('Додано')) } })
  async function copy() {
    const url = location.origin + '/a/' + code
    try { await navigator.clipboard.writeText(url); toast(t('Посилання скопійовано')) } catch { prompt(t('Скопіювати посилання'), url) }
  }
  const A = {
    stop: () => { cancel(); showUpload() },
    lang: () => { S.lang = S.lang === 'en' ? 'uk' : 'en'; store.set('fh-lang', S.lang); keep() },
    type: (d) => act({ op: 'type', type: d.k }, () => go('form')), retype: () => go('type'), form: () => go('form'),
    done: async () => { if (await flush()) go('done') }, own: () => go('own'), pl: () => go('pl'), copy, retry: () => { toast(''); flush() },
    pick: (d) => { S.add = { id: d.id }; go('add') }, add: (d) => { S.add = { k: d.k }; go('add') },
    off: (d) => act({ op: 'off', mom: d.id, off: true }), on: (d) => act({ op: 'off', mom: d.id, off: false }), unset: (d) => { dirty.delete('note:' + d.id); act({ op: 'unset', mom: d.id }) },
    at: (d) => { const now = S.d.mom[d.id].at || Object.keys(PLACES), next = now.includes(d.p) ? now.filter((p) => p !== d.p) : [...now, d.p]; if (next.length) act({ op: 'at', mom: d.id, at: next }) },
    del: (d) => act({ op: 'del', list: d.k, id: d.id }), take: (d) => put({ track: S.found.tracks[d.i].id }), words: () => put({ own: S.q.trim() }),
  }
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b) A[b.dataset.a](b.dataset) })
  document.addEventListener('input', (e) => {
    if (e.target.id === 'q') { S.q = e.target.value; search(); return }
    const key = e.target.dataset.f
    if (key) { dirty.set(key, e.target.value); clearTimeout(typing); typing = setTimeout(flush, 1500) }
  })
  document.addEventListener('change', (e) => {
    if (e.target.id === 'file' && sample) { e.target.value = ''; toast(t('У прикладі файли не завантажуються.')); return }
    if (e.target.id === 'file') { if (e.target.files[0]) sendFile(e.target.files[0]); return }
    if (e.target.dataset.f && dirty.has(e.target.dataset.f)) flush() })
  if (sample) addEventListener('message', (e) => { if (e.origin === location.origin && e.data === 'seen') send({ op: 'seen' }) })
  document.addEventListener('visibilitychange', () => { if (document.hidden && !sample) for (const key of dirty.keys()) call('', textOp(key), { keepalive: true }) })
  document.addEventListener('submit', (e) => {
    e.preventDefault()
    const f = new FormData(e.target)
    const fail = (r) => { S.err = reason(r); draw() }
    if (e.target.dataset.form === 'own') send({ op: 'own', name: f.get('name') }).then((r) => { if (!r.ok) return fail(r); S.add = { id: r.data.added }; go('add') })
    else { S.draft = f.get('t'); send({ op: 'paste', list: 'want', text: S.draft }).then((r) => { if (!r.ok) return fail(r); S.draft = ''; go('form'); toast(r.data.added ? `${t('Додано')}: ${r.data.added}` : t('Ці пісні вже є в списку')) }) }
  })
  async function start() {
    root.innerHTML = `<p class="hint" role="status">${t('Завантаження…')}</p>`
    const r = await call('')
    if (r.ok) { S.d = r.data.form; S.dj = r.data.dj; S.files = r.data.files; mirror(r.data); draw(); return }
    root.innerHTML = `<p class="err" role="alert">${esc(r.status ? reason(r) : t('Не вийшло. Спробуйте ще раз.'))}</p>${r.status === 404 ? '' : `<button class="main" id="again">${t('Спробувати ще раз')}</button>`}`
    document.getElementById('again')?.addEventListener('click', start)
  }
  start()
})()
