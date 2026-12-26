// Адмінка → «Телеграм-канали»: пости й закріплена навігація одного з каналів (для кожного каналу свій екземпляр).
const express = require("express");
const { createRequireAuth } = require("../middleware/requireAuth");
const { isAdmin } = require("../lib/access");
const { ChannelError, postSchema, navSchema } = require("../lib/channel");

function createChannelRouter({ prisma, jwtSecret, admins, channel }) {
  const router = express.Router();
  // Спершу перевіряємо адміністратора, і лише потім читаємо велике тіло запиту з фото.
  router.use(createRequireAuth({ prisma, jwtSecret }), (req, res, next) => {
    if (!isAdmin(req.user, admins)) return res.status(403).json({ error: "Недостатньо прав" });
    next();
  }, express.json({ limit: "4mb" }));

  const parse = (schema, body) => {
    const r = schema.safeParse(body);
    if (!r.success) throw new ChannelError(r.error.issues[0]?.message || "Перевірте поля");
    return r.data;
  };
  // Кожна дія повертає свіжий стан: сторінка не вгадує, що змінилося.
  const reply = async (res, extra) => res.set("Cache-Control", "no-store").json({ ...(await channel.snapshot()), ...extra });

  router.get("/", (req, res) => reply(res));
  router.post("/connect", async (req, res) => { await channel.connect(req.body?.ref); await reply(res); });
  router.post("/invite", async (req, res) => { await channel.createInvite(); await reply(res); });
  router.put("/nav", async (req, res) => { await channel.saveNav(parse(navSchema, req.body)); await reply(res); });
  router.post("/nav/publish", async (req, res) => reply(res, await channel.publishNav()));
  router.post("/posts", async (req, res) => { const savedId = await channel.savePost(null, parse(postSchema, req.body)); await reply(res, { savedId }); });
  router.put("/posts/:id", async (req, res) => { const savedId = await channel.savePost(req.params.id, parse(postSchema, req.body)); await reply(res, { savedId }); });
  router.post("/posts/:id/publish", async (req, res) => reply(res, await channel.publishPost(req.params.id, { bulk: req.body?.bulk === true })));
  router.delete("/posts/:id", async (req, res) => reply(res, await channel.deletePost(req.params.id)));
  router.get("/posts/:id/photo", async (req, res) => {
    const photo = await channel.getPhoto(req.params.id);
    if (!photo) return res.status(404).end();
    res.set({ "Content-Type": "image/jpeg", "Cache-Control": "private, no-cache", "X-Content-Type-Options": "nosniff" }).send(Buffer.from(photo));
  });

  // eslint-disable-next-line no-unused-vars
  router.use((err, req, res, next) => {
    if (err instanceof ChannelError) return res.status(err.status).json({ error: err.message });
    if (err.type === "entity.too.large") return res.status(413).json({ error: "Фото завелике" });
    next(err);
  });
  return router;
}

module.exports = { createChannelRouter };
