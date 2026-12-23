// Власні пісні замовника в анкеті діджея: файл іде з браузера прямо в R2, сюди потрапляє лише його опис.
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const { z } = require("zod");
const { line, kyivDay } = require("./dj");

const DAY = 24 * 60 * 60 * 1000;
const MAX_BYTES = 50 * 1024 * 1024, MAX_FILES = 10, KEEP_DAYS = 30;
const TYPES = { mp3: "audio/mpeg", wav: "audio/wav", m4a: "audio/mp4", aac: "audio/aac", flac: "audio/flac", ogg: "audio/ogg", aif: "audio/aiff", aiff: "audio/aiff" };
const fail = (error, code) => { throw Object.assign(new Error(error), { user: true, code }); };

const uploadSchema = z.object({ name: line(200), size: z.number().int().positive() }).transform((v, ctx) => {
  const m = /^(.*)\.([a-z0-9]{2,4})$/i.exec(v.name), ext = m && m[2].toLowerCase();
  if (!m || !TYPES[ext]) { ctx.addIssue({ code: "custom", message: "Це не схоже на пісню. Оберіть файл MP3, WAV або M4A." }); return z.NEVER; }
  if (v.size > MAX_BYTES) { ctx.addIssue({ code: "custom", message: "Файл завеликий. Оберіть пісню до 50 МБ." }); return z.NEVER; }
  return { title: m[1].trim().slice(0, 120) || "Пісня", ext };
});

const songs = (data) => [...data.want, ...data.stop, ...Object.values(data.mom).map((m) => m.song).filter(Boolean)];
const keys = (data) => songs(data).filter((s) => s.file).map((s) => s.file.key);

function createDjFiles({ prisma, storage, jwtSecret }) {
  const drop = (list) => Promise.all(list.map((k) => storage.remove(k).catch((e) => console.error("Файл анкети не видалено:", e.message)))); // решту підбере прибирання
  return {
    enabled: storage.enabled,
    ticket(form, { title, ext }) {
      if (keys(form.data).length >= MAX_FILES) fail(`Можна завантажити до ${MAX_FILES} своїх пісень.`, "full");
      const key = `forms/${form.id}/${crypto.randomBytes(12).toString("hex")}.${ext}`;
      return { url: storage.putUrl(key), ticket: jwt.sign({ typ: "dj-file", form: form.id, key, title, ext }, jwtSecret, { expiresIn: "2h" }) };
    },
    // Файл справді завантажено й він не більший, ніж обіцяли.
    async accept(form, ticket) {
      let t; try { t = jwt.verify(ticket, jwtSecret); } catch { /* нижче */ }
      if (!t || t.typ !== "dj-file" || t.form !== form.id) fail("Завантажте файл ще раз.");
      if (keys(form.data).includes(t.key)) fail("Цей файл уже додано.");
      const size = await storage.size(t.key);
      if (!size) fail("Файл не завантажився. Спробуйте ще раз.");
      if (size > MAX_BYTES) { await drop([t.key]); fail("Файл завеликий. Оберіть пісню до 50 МБ."); }
      return { title: t.title, artist: "", file: { key: t.key, ext: t.ext, size } };
    },
    cleanup(before, after) { if (!storage.enabled) return; const left = after ? keys(after) : []; const gone = keys(before).filter((k) => !left.includes(k)); if (gone.length) drop(gone); },
    link(song, download) {
      const name = `${song.title}.${song.file.ext}`;
      return storage.getUrl(song.file.key, { "response-content-type": TYPES[song.file.ext], "response-content-disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}` });
    },
    // Через 30 днів після свята файли видаляються, назви пісень лишаються. Далі — усе, на що не посилається жодна анкета.
    async purge(now = Date.now()) {
      if (!storage.enabled) return;
      const old = await prisma.djForm.findMany({ where: { hasFiles: true, date: { not: "", lt: kyivDay(now - KEEP_DAYS * DAY) } } });
      for (const f of old) {
        const data = structuredClone(f.data);
        for (const s of songs(data)) if (s.file) { delete s.file; s.expired = true; }
        const { count } = await prisma.djForm.updateMany({ where: { id: f.id, version: f.version }, data: { data, hasFiles: false, version: f.version + 1 } });
        if (count) await drop(keys(f.data));
      }
      const byForm = new Map();
      for (const o of await storage.list("forms/")) if (now - o.at > DAY) { const id = o.key.split("/")[1]; byForm.set(id, [...(byForm.get(id) || []), o.key]); }
      for (const [id, list] of byForm) {
        const f = await prisma.djForm.findFirst({ where: { id } }), used = f ? keys(f.data) : [];
        await drop(list.filter((k) => !used.includes(k)));
      }
    },
    start() {
      const run = () => this.purge().catch((e) => console.error("Прибирання файлів анкет:", e.message));
      storage.check().then((s) => { if (s === "ok") run(); });
      setInterval(run, DAY).unref();
    },
  };
}

module.exports = { createDjFiles, uploadSchema, keys, MAX_FILES, MAX_BYTES };
