/* Сторінка гостя за QR-кодом діджея (/q/<код>): пісні, чайові, відгук, заявка. Без акаунта й без основного сайту. */
(() => {
  const root = document.getElementById('guest'), code = (location.pathname.match(/^\/q\/([a-z0-9]+)/i) || [])[1] || ''
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';')
  const store = { get: (k) => { try { return localStorage.getItem(k) } catch { return null } }, set: (k, v) => { try { localStorage.setItem(k, v) } catch { /* сховище недоступне */ } } }
  let key = store.get('fh-guest')
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(key || '')) { key = [...crypto.getRandomValues(new Uint8Array(18))].map((b) => b.toString(16).padStart(2, '0')).join(''); store.set('fh-guest', key) }
  const S = { d: null, view: 'home', q: '', found: null, pick: null, msg: '', err: '', stars: 0, name: store.get('fh-name') || '', busy: false }

  async function call(path, body) {
    try {
      const r = await fetch(`/api/dj/q/${code}${path}`, { method: body ? 'POST' : 'GET', headers: { 'x-guest-key': key, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) })
      return { ok: r.ok, status: r.status, data: await r.json().catch(() => ({})) }
    } catch { return { ok: false, status: 0, data: { error: 'Немає зв’язку. Перевірте інтернет і спробуйте ще раз.' } } }
  }
  const votes = (n) => n + ' ' + (n % 10 === 1 && n % 100 !== 11 ? 'голос' : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? 'голоси' : 'голосів')
  const art = (s) => (s.cover ? `<img class="art" src="${esc(s.cover)}" alt="" loading="lazy">` : `<span class="art" aria-hidden="true">${esc((s.artist || s.title)[0] || '').toUpperCase()}</span>`)
  const status = { new: 'У черзі', take: 'Скоро зіграє', playing: 'Грає зараз', done: 'Уже грала', no: 'Сьогодні не вийде' }
  const back = (to = 'home') => `<button class="back" data-go="${to}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>Назад</button>`
  const err = () => (S.err ? `<p class="err" role="alert">${esc(S.err)}</p>` : '')
  const send = (t) => `<button class="main" ${S.busy ? 'disabled' : ''}>${S.busy ? 'Надсилаємо…' : t}</button>`
  const nameField = () => `<label class="fld">Ваше ім’я<input name="name" required maxlength="30" autocomplete="given-name" value="${esc(S.name)}"></label>`
  const contacts = (d) => [d.telegram && ['Написати в Telegram', `https://t.me/${d.telegram}`], d.instagram && ['Instagram', `https://instagram.com/${d.instagram}`], d.phone && ['Зателефонувати', `tel:${d.phone.replace(/[^\d+]/g, '')}`]].filter(Boolean).map(([t, u]) => `<a href="${esc(u)}" ${u.startsWith('tel:') ? '' : 'target="_blank" rel="noopener"'}>${t}</a>`).join('')
  const queue = (d) => (d.songs.length ? `<ul class="rows">${d.songs.map((r) => `<li>${art(r)}<div><b>${esc(r.title)}</b><small>${esc(r.artist)}</small></div><button class="vote" data-vote="${esc(r.id)}" aria-pressed="${r.voted}" aria-label="Голос за «${esc(r.title)}», зараз ${votes(r.votes)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5l7 8h-4v6H9v-6H5z"/></svg>${r.votes}</button></li>`).join('')}</ul>` : '<p class="hint">Ще ніхто нічого не замовив. Будьте першими.</p>')
  const now = (d) => (d.playing ? `<div class="now">${art(d.playing)}<div><small>Зараз грає</small><b>${esc(d.playing.title)}</b><small>${esc(d.playing.artist)}</small></div></div>` : '')
  const mine = (d) => (d.mine.length ? `<h2>Ваші пісні</h2><ul class="rows">${d.mine.map((r) => `<li>${art(r)}<div><b>${esc(r.title)}</b><small>${status[r.status] || ''}</small></div></li>`).join('')}</ul>` : '')

  const V = {
    home: (d) => {
      const tip = d.tipUrl ? `<a href="${esc(d.tipUrl)}" target="_blank" rel="noopener">Подякувати чайовими</a>` : ''
      if (d.frozen) return `<header class="who"><h1>${esc(d.name)}</h1></header><p class="info">Ця сторінка зараз недоступна.</p>`
      const head = `<header class="who"><h1>${esc(d.name)}</h1><p>${d.eventTitle ? esc(d.eventTitle) : d.on ? 'Діджей вашого вечора' : 'Діджей на ваше свято'}</p></header>`
      if (d.on) return `${head}${now(d)}<button class="main" data-go="song">Замовити пісню</button><div class="acts">${tip}<button data-go="review">Залишити відгук</button><button data-go="lead">Запросити діджея на своє свято</button></div>${mine(d)}<h2>Що замовляють</h2>${queue(d)}`
      return `${head}<p class="info">Зараз вечір не йде, тому пісні замовити не можна.</p><button class="main" data-go="lead">Запросити діджея на своє свято</button><div class="acts"><button data-go="review">Залишити відгук</button>${tip}${contacts(d)}</div>`
    },
    song: (d) => `${back()}<h1>Яку пісню поставити?</h1>${d.left > 0 ? `<label class="fld">Назва або виконавець<input id="q" type="search" enterkeyhint="search" autocomplete="off" maxlength="80" value="${esc(S.q)}" placeholder="Наприклад, Океан Ельзи"></label><div id="res" aria-live="polite">${results(d)}</div>` : '<p class="info">Ви вже замовили 3 пісні. Нову можна буде за кілька хвилин, а поки голосуйте за інші.</p>'}`,
    send: () => `${back('song')}<div class="chosen">${art(S.pick)}<div><b>${esc(S.pick.title)}</b><small>${esc(S.pick.artist || 'Своїми словами')}</small></div></div>${S.pick.own ? '<p class="hint">Інші гості побачать цю пісню, коли діджей її прийме.</p>' : ''}<form data-form="song">${nameField()}<label class="fld">Присвята, якщо хочете<textarea name="dedication" maxlength="120" rows="3"></textarea></label><p class="hint">Присвяту можуть показати на великому екрані.</p>${err()}${send('Замовити')}</form>`,
    sent: (d) => `<div class="ok" role="status"><h1>Замовлення в черзі</h1><p>${esc(S.msg)}</p></div>${mine(d)}<button class="main" data-go="${d.left > 0 ? 'song' : 'home'}">${d.left > 0 ? 'Замовити ще одну' : 'На початок'}</button><div class="acts">${d.left > 0 ? '<button data-go="home">До списку пісень</button>' : ''}<button data-go="lead">Запросити діджея на своє свято</button></div>`,
    review: () => `${back()}<h1>Як вам вечір?</h1><div class="stars" role="group" aria-label="Оцінка">${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-star="${n}" aria-pressed="${S.stars === n}" aria-label="${n} з 5" class="${n <= S.stars ? 'on' : ''}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6l2.9 6 6.5.9-4.7 4.6 1.1 6.5L12 17.5l-5.8 3.1 1.1-6.5L2.6 9.5l6.5-.9z"/></svg></button>`).join('')}</div><form data-form="review"><label class="fld">Кілька слів, якщо хочете<textarea name="text" rows="4" maxlength="400"></textarea></label>${nameField()}${err()}${send('Надіслати відгук')}</form>`,
    lead: (d) => `${back()}<h1>Запросити діджея на своє свято</h1><p>Залиште контакт, і ${esc(d.name)} напише вам.</p><form data-form="lead">${nameField()}<label class="fld">Телефон<input name="phone" required type="tel" autocomplete="tel" maxlength="24" placeholder="+380"></label><label class="fld">Коли свято, якщо знаєте<input name="date" maxlength="40" placeholder="Наприклад, червень 2027"></label><p class="hint">Телефон побачить лише діджей.</p>${err()}${send('Надіслати')}</form>`,
    done: () => `<div class="ok" role="status"><h1>Дякуємо!</h1><p>${esc(S.msg)}</p></div><button class="main" data-go="home">На початок</button>`,
  }
  function results(d) {
    const q = S.q.trim()
    if (q.length < 2) return '<p class="hint">Почніть писати, і пісні з’являться тут.</p>'
    if (!S.found || (S.found.q !== q && !S.found.tracks.length)) return '<p class="hint">Шукаємо…</p>'
    const { tracks, off } = S.found
    const inQueue = (t) => d.songs.find((r) => r.title === t.title && r.artist === t.artist)
    const list = tracks.length ? `<ul class="rows">${tracks.map((t, i) => { const r = inQueue(t); return `<li><button class="hit" data-pick="${i}" ${t.banned ? 'disabled' : ''}>${art(t)}<span class="tt"><b>${esc(t.title)}</b><small>${t.banned ? 'Сьогодні не граємо' : esc(t.artist) + (r ? `. Уже в черзі, ${votes(r.votes)}` : '')}</small></span></button></li>` }).join('')}</ul>` : `<p class="hint">${off ? 'Пошук зараз не відповідає, але пісню можна замовити своїми словами.' : 'Такої пісні не знайшли. Спробуйте написати інакше.'}</p>`
    return list + (S.found.q === q && tracks.length < 3 ? `<button class="ghost" data-own>Замовити «${esc(q)}» своїми словами</button>` : '')
  }
  function draw(top) { root.innerHTML = V[S.view](S.d); if (top) window.scrollTo(0, 0) }
  function go(view, msg = '') { S.view = view; S.msg = msg; S.err = ''; draw(true); if (view === 'song') document.getElementById('q')?.focus() }

  let timer, seq = 0
  async function search() {
    const q = S.q.trim(), n = ++seq
    if (q.length < 2) return
    const r = await call(`/search?q=${encodeURIComponent(q)}`)
    if (n !== seq) return
    if (r.data.code === 'off') { await load(); return go('home') }
    S.found = r.ok ? { q, ...r.data } : { q, tracks: [], off: true }
    const box = document.getElementById('res'); if (box) box.innerHTML = results(S.d)
  }
  async function load() {
    const r = await call('')
    if (r.ok) { const was = S.d; S.d = r.data; document.title = r.data.name; if (was && ((r.data.frozen && S.view !== 'home') || (was.on && !r.data.on && ['song', 'send', 'sent'].includes(S.view)))) return go('home'); if (!was || S.view === 'home' || S.view === 'sent') { if (!was || JSON.stringify(was) !== JSON.stringify(r.data)) draw() } }
    else if (!S.d) root.innerHTML = `<h1>${r.status === 404 ? 'QR-код не працює' : 'Не вдалося відкрити'}</h1><p>${esc(r.data.error || 'Спробуйте ще раз за хвилину.')}</p>${r.status === 404 ? '' : '<button class="main" data-retry>Спробувати ще раз</button>'}`
  }

  root.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return
    const d = b.dataset
    if (d.go) { if (d.go === 'song' && S.view === 'sent') { S.q = ''; S.found = null } if (d.go === 'review') S.stars = 0; return go(d.go) }
    if ('retry' in d) return load()
    if (d.pick) { S.pick = { ...S.found.tracks[+d.pick] }; return go('send') }
    if ('own' in d) { S.pick = { own: true, title: S.q.trim(), artist: '' }; return go('send') }
    if (d.star) { S.stars = +d.star; root.querySelectorAll('.stars button').forEach((x, i) => { x.classList.toggle('on', i < S.stars); x.setAttribute('aria-pressed', String(i + 1 === S.stars)) }); return }
    if (d.vote) {
      const row = S.d.songs.find((r) => r.id === d.vote), on = !row.voted
      row.voted = on; row.votes += on ? 1 : -1; draw()
      const r = await call(`/songs/${d.vote}/vote`, { on }); if (r.ok) { S.d = r.data; if (S.view === 'home') draw() } else load()
    }
  })
  root.addEventListener('input', (e) => { if (e.target.id !== 'q') return; S.q = e.target.value; clearTimeout(timer); document.getElementById('res').innerHTML = results(S.d); timer = setTimeout(search, 350) })
  root.addEventListener('submit', async (e) => {
    e.preventDefault(); if (S.busy) return
    const form = e.target, kind = form.dataset.form, body = Object.fromEntries(new FormData(form)), button = form.querySelector('.main'), label = button.textContent
    S.name = body.name.trim(); store.set('fh-name', S.name)
    if (kind === 'review') { if (!S.stars) return fail(form, 'Поставте оцінку зірочками.'); body.stars = S.stars }
    if (kind === 'song') Object.assign(body, S.pick.own ? { own: S.pick.title } : { track: S.pick.id })
    S.busy = true; button.disabled = true; button.textContent = 'Надсилаємо…'
    const r = await call(kind === 'song' ? '/songs' : `/${kind}`, body)
    S.busy = false; button.disabled = false; button.textContent = label
    if (!r.ok) { if (r.data.code === 'off') { await load(); return go('home') } return fail(form, r.data.error || 'Не вдалося надіслати. Спробуйте ще раз.') }
    if (kind === 'song') { S.d = r.data; S.q = ''; S.found = null; return go('sent', r.data.joined ? 'Цю пісню вже просили, тож ми додали їй ваш голос.' : 'Діджей уже бачить вашу пісню.') }
    go('done', kind === 'lead' ? 'Діджей отримав ваш контакт і скоро напише.' : 'Діджей прочитає ваш відгук.')
  })
  function fail(form, text) { let p = form.querySelector('.err'); if (!p) { p = document.createElement('p'); p.className = 'err'; p.setAttribute('role', 'alert'); form.querySelector('.main').before(p) } p.textContent = text }

  load(); setInterval(() => { if (!document.hidden && !S.busy) load() }, 6000)
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load() })
})()
