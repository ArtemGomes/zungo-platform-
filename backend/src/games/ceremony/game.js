// «Церемонія нагородження»: це презентація на великому екрані, телефони гостей не потрібні.
// Через рушій (../engine.js) вона отримує перевірку доступу, демо на 5 хвилин, облік запусків і таймер демо.
// Самі дані церемонії клієнт бере з /api/ceremonies/:id, а кроки перемикає локально.
module.exports = {
  id: "ceremony",
  maxPlayers: 0,

  // Демо для замовника: приклад церемонії вбудований у host.html, перевіряти в базі нічого.
  prepareDemo: () => ({}),
  async prepare(m, userId, services) {
    const id = String(m.ceremony || "");
    if (!id) return { error: "Оберіть церемонію для запуску." };
    const c = await services.prisma.ceremony.findFirst({ where: { id, userId } });
    const list = c && Array.isArray(c.nominations) ? c.nominations : [];
    if (!list.length) return { error: "Церемонію не знайдено або в ній немає номінацій." };
    if (list.some((n) => n.winner == null)) return { error: "У кожній номінації має бути відмічений переможець (кубок). Відкрийте редактор і оберіть переможців." };
    return {};
  },
  createState: () => ({}),
  createPlayer: () => ({}),
  joinedInfo: () => ({}),
  onPlayerMessage() {},
  onHostMessage() {},
  tick: () => false,
  hostState: () => ({}),
  playerState: () => ({}),
};
