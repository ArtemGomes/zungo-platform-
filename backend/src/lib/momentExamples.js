// Фото-приклади для «Лови мить», режим «Повтори фото»: зберігаються в акаунті ведучого.
const MAX_EXAMPLES = 40;
const MAX_BYTES = 400 * 1024;

async function listExamples(prisma, userId) {
  const rows = await prisma.momentExample.findMany({ where: { userId }, select: { id: true }, orderBy: [{ pos: "asc" }, { createdAt: "asc" }], take: MAX_EXAMPLES });
  return rows.map((x) => x.id);
}

// Приклад раунду одночасно відкривають усі гості, тож тримаємо останні в пам'яті, а не читаємо базу для кожного телефона.
const CACHE_MAX = 30;
const cache = new Map(); // id -> Promise<Buffer | null>
function getExample(prisma, id) {
  let hit = cache.get(id);
  if (!hit) {
    hit = prisma.momentExample.findUnique({ where: { id }, select: { data: true } }).then((x) => (x ? Buffer.from(x.data) : null));
    hit.then((x) => { if (!x) cache.delete(id); }, () => cache.delete(id));
  }
  cache.delete(id); cache.set(id, hit);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  return hit;
}
const forget = (id) => cache.delete(id);

module.exports = { MAX_EXAMPLES, MAX_BYTES, listExamples, getExample, forget };
