// Нові замовлення пісень у Telegram: одне повідомлення про всі, не частіше ніж раз на 5 хвилин,
// і лише коли пульт у телефоні закритий. Живе в пам'яті: після перезапуску сама черга не губиться.
const { pultUrl } = require("./telegramApp");

const EVERY_MS = 5 * 60 * 1000;
const FIRST_MS = 10 * 1000; // перші пісні збираємо разом
const WATCH_MS = 15 * 1000; // пульт опитує чергу раз на 3 секунди; довша тиша означає, що його закрито
const MAX_LINES = 8;
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));

function message(songs) {
  const more = songs.length - MAX_LINES;
  return [`<b>Нові пісні: ${songs.length}</b>`, ...songs.slice(0, MAX_LINES).map((s) => `• ${esc([s.title, s.artist].filter(Boolean).join(", "))} (${esc(s.by)})`), ...(more > 0 ? [`…і ще ${more}`] : [])].join("\n");
}

function createSongNews({ prisma, bot, frontendUrl, everyMs = EVERY_MS, firstMs = FIRST_MS, watchMs = WATCH_MS }) {
  const pages = new Map(); // pageId -> { ids, timer, sentAt, seenAt }
  const of = (id) => { if (!pages.has(id)) pages.set(id, { ids: new Set(), timer: null, sentAt: 0, seenAt: 0 }); return pages.get(id); };

  async function fire(pageId) {
    const p = of(pageId), ids = [...p.ids];
    p.timer = null; p.ids.clear();
    if (Date.now() - p.seenAt < watchMs) return; // діджей щойно бачив ці пісні в пульті
    try {
      const page = await prisma.djPage.findUnique({ where: { id: pageId }, include: { user: { select: { telegramChatId: true, status: true } } } });
      const chat = page?.user?.status === "ACTIVE" && page.user.telegramChatId;
      const songs = chat ? await prisma.songRequest.findMany({ where: { pageId, status: "new", id: { in: ids } }, orderBy: { createdAt: "asc" } }) : [];
      if (!songs.length) return;
      p.sentAt = Date.now();
      const url = pultUrl(frontendUrl, null, "?go=songs");
      await bot.sendMessage(chat, message(songs), { disable_web_page_preview: true, ...(url && { reply_markup: { inline_keyboard: [[{ text: "Відкрити чергу", web_app: { url } }]] } }) });
    } catch (e) { console.error("Сповіщення про пісні:", e.message); }
  }

  return {
    add(pageId, songId) {
      if (!bot?.enabled) return;
      const p = of(pageId); p.ids.add(songId);
      if (!p.timer) { p.timer = setTimeout(fire, Math.max(firstMs, p.sentAt + everyMs - Date.now()), pageId); p.timer.unref(); }
    },
    watching(pageId) { of(pageId).seenAt = Date.now(); },
  };
}

module.exports = { createSongNews, message };
