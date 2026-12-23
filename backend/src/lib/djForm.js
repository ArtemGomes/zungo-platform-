// Музична анкета замовника: діджей надсилає посилання, замовник заповнює й змінює її до самого свята.
const crypto = require("crypto");
const { z } = require("zod");
const { line } = require("./dj");
const { trackKey } = require("./music");
const { pultUrl } = require("./telegramApp");

const QUIET_MS = 10 * 60 * 1000; // зміни йдуть у Telegram одним повідомленням, коли замовник закінчив
const MAX = { forms: 500, want: 150, stop: 150, own: 20, changes: 150 };
const TYPES = { wedding: "Весілля", birthday: "День народження", corporate: "Корпоратив" };
const PLACES = { cer: "На церемонії", hall: "У залі" };
const WEDDING = [
  ["Виходи", [["wit", "Вихід свідків, спільний"], ["witg", "Вихід свідків нареченого"], ["witb", "Вихід свідків нареченої"], ["groom", "Вихід нареченого"], ["bride", "Вихід нареченої"]]],
  ["Танці", [["first", "Перший танець"], ["dad", "Танець з татом"]]],
  ["Традиції", [["veil", "Знімання фати"], ["fire", "Сімейне вогнище"], ["girls", "Танець під фатою з незаміжніми дівчатами"], ["cake", "Розрізання торта"], ["bouquet", "Кидання букета"], ["tie", "Кидання бутоньєрки, метелика або краватки"]]],
];
const EXITS = WEDDING[0][1].map(([id]) => id);
const LISTS = { want: "Бажані пісні", stop: "Стоп-лист" };
const listName = (f, k) => (k === "want" && f.type === "wedding" ? "Улюблені пісні" : LISTS[k]);

const id = (n) => Array.from(crypto.randomBytes(n), (b) => "abcdefghijkmnpqrstuvwxyz23456789"[b % 32]).join("");
const newCode = () => id(16);
const emptyData = () => ({ place: "", style: "", text: "", want: [], stop: [], mom: {}, own: [] });

const date = z.string().refine((v) => { const d = new Date(`${v}T00:00:00Z`); return v === "" || (/^20\d\d-\d\d-\d\d$/.test(v) && !Number.isNaN(+d) && d.toISOString().startsWith(v)); }, "Перевірте дату");
const names = line(80);
const text = (max) => z.string().transform((s) => s.replace(/\r/g, "").trim()).pipe(z.string().max(max));
const FIELDS = { names, date, place: line(120), style: text(1500), text: text(1500) };
const mom = z.string().max(24);
const pick = z.object({ track: z.string().max(40).optional(), own: line(120).optional(), file: z.string().max(1500).optional() });
const list = z.enum(["want", "stop"]);
const opSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("type"), type: z.enum(Object.keys(TYPES)) }),
  z.object({ op: z.literal("field"), field: z.enum(Object.keys(FIELDS)), value: z.string().max(4000) }),
  z.object({ op: z.literal("song"), mom, song: pick }),
  z.object({ op: z.literal("unset"), mom }),
  z.object({ op: z.literal("off"), mom, off: z.boolean() }),
  z.object({ op: z.literal("note"), mom, note: line(200) }),
  z.object({ op: z.literal("at"), mom, at: z.array(z.enum(Object.keys(PLACES))).min(1).max(2) }),
  z.object({ op: z.literal("own"), name: line(60).refine((v) => v.length > 0, "Напишіть, що відбувається") }),
  z.object({ op: z.literal("add"), list, song: pick }),
  z.object({ op: z.literal("del"), list, id: z.string().max(24) }),
  z.object({ op: z.literal("paste"), list, text: z.string().max(12000, "Список завеликий. Вставте його частинами.") }),
]);
const createSchema = z.object({ names: names.refine((v) => v.length > 0, "Вкажіть замовника"), date });

const groups = (f) => (f.type !== "wedding" ? [] : [...WEDDING, ...(f.data.own.length ? [["Свої моменти", f.data.own.map((o) => [o.id, o.name])]] : [])]);
const momName = (f, m) => groups(f).flatMap(([, l]) => l).find(([x]) => x === m)?.[1];
const atOf = (v) => v.at || Object.keys(PLACES);
const atText = (m, v) => (EXITS.includes(m) ? atOf(v).map((p, i) => (i ? PLACES[p].toLowerCase() : PLACES[p])).join(" і ") : "");
const songText = (s) => (s.file ? `свій файл «${s.title}»` : s.link ? `${s.title} ${s.link}` : `«${s.title}»${s.artist ? `, ${s.artist}` : ""}`);
const keyOf = (s) => s.link || (s.file && s.file.key) || trackKey(s);
const same = (a, b) => keyOf(a) === keyOf(b);
const fail = (error, code) => { throw Object.assign(new Error(error), { user: true, code }); };

const SITES = { "spotify.com": "Spotify", "deezer.com": "Deezer", "youtube.com": "YouTube", "youtu.be": "YouTube", "apple.com": "Apple Music", "soundcloud.com": "SoundCloud" };
function parseList(raw) {
  return raw.split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean).map((l) => {
    if (/^https?:/i.test(l)) {
      let u; try { u = new URL(l); } catch { /* нижче */ }
      if (!u || u.protocol !== "https:" || u.username || l.length > 500) fail("Одне з посилань не відкривається. Скопіюйте його ще раз.");
      const host = u.hostname.replace(/^www\./, ""), site = Object.keys(SITES).find((h) => host === h || host.endsWith(`.${h}`));
      return { title: `Плейлист ${site ? SITES[site] : host}`.slice(0, 120), artist: "", link: u.href };
    }
    const p = l.replace(/^\d{1,3}[.)]\s+/, "").split(/\s+[-–—]\s+/);
    return p.length > 1 ? { artist: p[0].slice(0, 120), title: p.slice(1).join(" - ").slice(0, 120) } : { artist: "", title: p[0].slice(0, 120) };
  });
}

// Застосовує одну дію замовника до копії анкети й записує, що саме змінилося. Повертає нові поля запису.
function apply(form, op, { music, file, now = Date.now() }) {
  const f = structuredClone({ type: form.type, names: form.names, date: form.date, data: form.data, changes: form.changes }), d = f.data, v = form.version + 1;
  // Повторна правка того самого місця замінює попередній запис: діджею важливий підсумок. Скасоване до надсилання зникає.
  const log = (k, t, undo) => {
    const old = f.changes.find((c) => c.k === k);
    f.changes = f.changes.filter((c) => c !== old);
    if (!(undo && old && old.add && !old.sent)) f.changes.push({ k, t: t.slice(0, 500), v, ...(undo === false && { add: true }) });
    f.changes = f.changes.slice(-MAX.changes);
  };
  const song = (s) => {
    if (file) return { id: id(8), ...file };
    const t = s.track ? music.get(s.track) : s.own ? { title: s.own, artist: "" } : null;
    if (!t) fail("Знайдіть пісню ще раз і виберіть її зі списку.", "search");
    return { id: id(8), title: t.title, artist: t.artist, ...(t.cover && { cover: t.cover }) };
  };
  const at = (m) => { const name = momName(f, m); if (!name) fail("Цього моменту вже немає в анкеті. Оновіть сторінку."); return [name, d.mom[m] || {}]; };
  const add = (k, items) => {
    const fresh = items.filter((x, i) => ![...d[k], ...items.slice(0, i)].some((y) => same(x, y)));
    if (d[k].length + fresh.length > MAX[k]) fail(`У списку може бути до ${MAX[k]} пісень.`, "full");
    for (const x of fresh) { d[k].push({ id: id(8), ...x }); log(`${k}:${keyOf(x)}`, `${listName(f, k)}: додано ${songText(x)}`, false); }
    return fresh.length;
  };
  let added;
  if (op.op === "type") { if (f.type !== op.type) { f.type = op.type; log("type", `Свято: ${TYPES[op.type]}`); } }
  else if (op.op === "field") {
    const r = FIELDS[op.field].safeParse(op.value);
    if (!r.success) fail(op.field === "date" ? "Перевірте дату." : "Текст задовгий.");
    const at0 = op.field === "names" || op.field === "date" ? f : d;
    if (at0[op.field] !== r.data) {
      at0[op.field] = r.data;
      const label = { names: "Замовник", date: "Дата", place: "Місце", style: "Виконавці та стилі", text: "Побажання" }[op.field];
      log(`f:${op.field}`, `${label}: ${(op.field === "date" ? dateText(r.data) : r.data) || "прибрано"}`);
    }
  } else if (op.op === "own") {
    if (f.type !== "wedding") fail("Спершу оберіть весілля.");
    if (d.own.length >= MAX.own) fail(`Можна додати до ${MAX.own} своїх моментів.`);
    const o = { id: `o${id(8)}`, name: op.name }; d.own.push(o); added = o.id; log(`m:${o.id}`, `Новий момент: ${o.name}`, false);
  } else if (op.op === "add") added = add(op.list, [song(op.song)]);
  else if (op.op === "paste") { const items = parseList(op.text); if (!items.length) fail("Вставте посилання або пісні."); added = add(op.list, items); }
  else if (op.op === "del") {
    const x = d[op.list].find((s) => s.id === op.id);
    if (x) { d[op.list] = d[op.list].filter((s) => s !== x); log(`${op.list}:${keyOf(x)}`, `${listName(f, op.list)}: прибрано ${songText(x)}`, true); }
  } else {
    const [name, cur] = at(op.mom), say = (t) => log(`m:${op.mom}`, `${name}: ${t}`);
    const about = (x) => [songText(x.song), atText(op.mom, x), x.note].filter(Boolean).join(". ");
    if (op.op === "off" && op.off && d.own.some((o) => o.id === op.mom)) { d.own = d.own.filter((o) => o.id !== op.mom); delete d.mom[op.mom]; log(`m:${op.mom}`, `${name}: прибрано`, true); }
    else if (op.op === "off") { if (Boolean(cur.off) !== op.off) { d.mom[op.mom] = op.off ? { off: true } : {}; say(op.off ? "не буде" : "буде, пісню ще не обрано"); } }
    else if (op.op === "song") { delete cur.off; d.mom[op.mom] = { ...cur, song: song(op.song) }; say(about(d.mom[op.mom])); }
    else if (op.op === "unset") { if (cur.song) { delete d.mom[op.mom]; say("пісню прибрано"); } }
    else if (cur.song) {
      if (op.op === "note" && (cur.note || "") !== op.note) { cur.note = op.note; say(about(cur)); }
      if (op.op === "at" && EXITS.includes(op.mom)) { cur.at = Object.keys(PLACES).filter((p) => op.at.includes(p)); say(about(cur)); }
    }
  }
  const touched = JSON.stringify([f.type, f.names, f.date, f.data]) !== JSON.stringify([form.type, form.names, form.date, form.data]);
  const notifyAt = !touched ? form.notifyAt : f.changes.some((c) => !c.sent) ? new Date(now + QUIET_MS) : null;
  return { touched, added, data: { ...f, version: v, notifyAt } };
}

const MONTHS = ["січня", "лютого", "березня", "квітня", "травня", "червня", "липня", "серпня", "вересня", "жовтня", "листопада", "грудня"];
const DAYS = ["неділя", "понеділок", "вівторок", "середа", "четвер", "п’ятниця", "субота"];
function dateText(v) { if (!v) return ""; const d = new Date(`${v}T00:00:00Z`); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${DAYS[d.getUTCDay()]}`; }

const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
const cut = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const plural = (n) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? "зміна" : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? "зміни" : "змін"}`;
function message(form, changes) {
  const shown = changes.slice(0, 20), more = changes.length - shown.length;
  return [`<b>${plural(changes.length)} в анкеті</b>`, dateText(form.date) || "Дату не вказано", esc([TYPES[form.type], form.names].filter(Boolean).join(", ")), "", ...shown.map((c) => `• ${esc(cut(c.t, 140))}`), ...(more ? [`…і ще ${more}`] : [])].join("\n");
}

// Один таймер на найближче повідомлення: базу не опитуємо, а після перезапуску час береться з неї ж.
function createNotifier({ prisma, bot, frontendUrl }) {
  let timer = null, due = Infinity;
  function arm(at) {
    const t = new Date(at).getTime();
    if (t >= due) return;
    clearTimeout(timer); due = t;
    timer = setTimeout(sweep, Math.max(1000, t - Date.now())); timer.unref();
  }
  async function sweep(now = Date.now()) {
    clearTimeout(timer); due = Infinity;
    try {
      const rows = await prisma.djForm.findMany({ where: { notifyAt: { lt: new Date(now + 1000) } }, take: 50, include: { page: { include: { user: { select: { telegramChatId: true, status: true } } } } } });
      for (const f of rows) {
        const fresh = f.changes.filter((c) => !c.sent);
        // Версія не дасть двом копіям сервера надіслати те саме двічі.
        const mine = await prisma.djForm.updateMany({ where: { id: f.id, version: f.version, notifyAt: f.notifyAt }, data: { changes: f.changes.map((c) => ({ ...c, sent: true })), notifyAt: null, version: f.version + 1 } });
        const chat = f.page.user?.status === "ACTIVE" && f.page.user.telegramChatId;
        const app = pultUrl(frontendUrl, null, `?go=form&id=${f.id}`);
        if (mine.count && fresh.length && chat) await bot.sendMessage(chat, message(f, fresh), { disable_web_page_preview: true, reply_markup: { inline_keyboard: [[{ text: "Відкрити анкету", ...(app ? { web_app: { url: app } } : { url: `${frontendUrl}/#dj?form=${f.id}` }) }]] } });
      }
      const next = await prisma.djForm.findFirst({ where: { notifyAt: { not: null } }, orderBy: { notifyAt: "asc" } });
      if (next) arm(next.notifyAt);
    } catch (e) { console.error("Сповіщення про анкети:", e.message); arm(Date.now() + 5 * 60 * 1000); }
  }
  return { arm, sweep };
}

module.exports = { QUIET_MS, MAX, TYPES, PLACES, EXITS, newCode, emptyData, opSchema, createSchema, groups, momName, atText, apply, message, dateText, parseList, createNotifier };
