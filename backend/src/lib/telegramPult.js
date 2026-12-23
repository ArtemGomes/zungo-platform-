// Пульт модератора в Telegram: альтернатива QR-пульту для двох ігор, де гості
// надсилають щось на перевірку (фото чи текст) — «Ялинка гостей» і «Стіна вітань».
// Жодних нових вебсокетів: усі дії йдуть через engine.js modState/modAction,
// авторизовані тим самим акаунтом, що запустив кімнату (hostUserId).
const esc = (s) => String(s || "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
const { GAME_NAMES } = require("./gameNames");
const { pultUrl } = require("./telegramApp");
const LETTER = { "greetings-wall": "g", "photo-tree": "t" };
const GAME_OF = { g: "greetings-wall", t: "photo-tree" };
const WATCH_MS = 1500;

function adapters(frontendUrl) {
  const base = String(frontendUrl || "").replace(/\/$/, "");
  return {
    g: {
      name: "Стіна вітань",
      icon: "💬",
      itemCaption: (it) => (it.name ? `<b>${esc(it.name)}</b>: ` : "") + esc(it.text || "") || "(без тексту)",
      itemPhoto: (it, room) => (it.photo ? `${base}/api/wall-photo/${room}/${it.photo}` : null),
      controlText: (s) => `💬 <b>Стіна вітань</b>\nНа модерації: ${s.pending.length}\nУ черзі: ${s.queued.length}\nНа екрані: ${s.shown.length}`,
      controlButtons: () => [],
    },
    t: {
      name: "Ялинка гостей",
      icon: "🎄",
      itemCaption: (it) => `👤 ${esc(it.name)}`,
      itemPhoto: (it, room) => `${base}/api/tree-photo/${room}/${it.photo}`,
      controlText: (s) => `🎄 <b>Ялинка гостей</b>\nНа ялинці: ${s.orns} з ${s.settings.maxOrn}\nНа модерації: ${s.pending.length}\nГостей: ${s.guests}`,
      controlButtons: (room, s) => {
        const t = s.settings.theme;
        const mark = (k, label) => ({ text: (t === k ? "• " : "") + label, callback_data: `T:t:${room}:${k}` });
        const buttons = [[{ text: "✅ Схвалити всі", callback_data: `A:t:${room}` }]];
        if (s.pending.length) buttons[0] = [{ text: `✅ Схвалити всі (${s.pending.length})`, callback_data: `A:t:${room}` }];
        buttons.push([mark("room", "🛋 Вітальня"), mark("forest", "❄ Зима"), mark("hall", "✨ Зала")]);
        return buttons;
      },
    },
  };
}

function createPultManager({ bot, gameHub, frontendUrl, findUserIdByChat }) {
  const A = adapters(frontendUrl);
  // room -> { gameId, letter, userId, chatId, controlChatId, controlMsgId, seen: Set<itemId> }
  const watching = new Map();

  // Усі активні кімнати цього акаунта (в обох іграх із пультом) — для рядка перемикання внизу панелі.
  function allRoomsFor(userId) {
    const out = [];
    for (const letter of Object.values(LETTER)) {
      const handle = gameHub.get(GAME_OF[letter]);
      if (!handle || !handle.findAllByHost) continue;
      for (const room of handle.findAllByHost(userId)) out.push({ letter, room });
    }
    return out;
  }

  async function notifyRoomCreated(gameId, room, userId, chatId) {
    const letter = LETTER[gameId];
    const url = pultUrl(frontendUrl, room);
    if (!bot.enabled || !chatId || !(letter || url)) return;
    // Повний пульт є для всіх ігор; для двох ігор із перевіркою лишається й простий пульт прямо в чаті.
    const rows = [];
    if (url) rows.push([{ text: "🎛 Відкрити пульт", web_app: { url } }]);
    if (letter) rows.push([{ text: url ? "Перевіряти в чаті" : "📋 Відкрити пульт", callback_data: `o:${letter}:${room}` }]);
    await bot.sendMessage(chatId, `🎮 Запущено «${esc(GAME_NAMES[gameId])}», код <b>${room}</b>.`, { reply_markup: { inline_keyboard: rows } });
  }

  // Ведучий закрив сторінку гри й не повернувся — закриваємо пульт у Telegram і повідомляємо.
  async function notifyRoomFinished(gameId, room, userId, chatId) {
    const letter = LETTER[gameId];
    const w = watching.get(room);
    if (w) {
      watching.delete(room);
      if (w.controlMsgId) await bot.editMessageText(w.chatId, w.controlMsgId, "Кімнату закрито.", { reply_markup: { inline_keyboard: [] } }).catch(() => {});
    }
    if (!bot.enabled || !chatId) return;
    await bot.sendMessage(chatId, `🏁 Гру «${esc(GAME_NAMES[gameId])}» (код ${room}) завершено.`);
  }

  async function sendItem(letter, room, chatId, it) {
    const a = A[letter];
    const buttons = [[{ text: "✅", callback_data: `a:${letter}:${room}:${it.id}` }, { text: "❌", callback_data: `r:${letter}:${room}:${it.id}` }]];
    const photo = a.itemPhoto(it, room);
    if (photo) await bot.sendPhoto(chatId, photo, { caption: a.itemCaption(it), parse_mode: "HTML", reply_markup: { inline_keyboard: buttons } });
    else await bot.sendMessage(chatId, a.itemCaption(it), { reply_markup: { inline_keyboard: buttons } });
  }

  async function pushControl(w, s) {
    const a = A[w.letter];
    const text = a.controlText(s);
    const keyboard = a.controlButtons(w.room, s);
    // Якщо в акаунта зараз активно кілька кімнат (навіть різних ігор) — рядок перемикання внизу.
    const others = allRoomsFor(w.userId).filter((x) => x.room !== w.room);
    if (others.length) {
      keyboard.push(others.map((x) => ({ text: `${A[x.letter].icon} ${x.room}`, callback_data: `o:${x.letter}:${x.room}` })));
    }
    const reply_markup = { inline_keyboard: keyboard };
    if (w.controlMsgId) {
      await bot.editMessageText(w.chatId, w.controlMsgId, text, { reply_markup });
    } else {
      const msg = await bot.sendMessage(w.chatId, text, { reply_markup });
      if (msg) w.controlMsgId = msg.message_id;
    }
  }

  async function openPult(letter, room, userId, chatId) {
    const gameId = GAME_OF[letter];
    const handle = gameHub.get(gameId);
    const s = handle && handle.modState(room, userId);
    if (!s) return bot.sendMessage(chatId, "Цю кімнату вже закрито.");
    let w = watching.get(room);
    if (!w) { w = { gameId, letter, room, userId, chatId, controlMsgId: null, seen: new Set() }; watching.set(room, w); }
    await pushControl(w, s);
    for (const it of s.pending) { w.seen.add(it.id); await sendItem(letter, room, chatId, it); }
  }

  async function tickOne(room, w) {
    const handle = gameHub.get(w.gameId);
    const s = handle && handle.modState(room, w.userId);
    if (!s) {
      watching.delete(room);
      if (w.controlMsgId) await bot.editMessageText(w.chatId, w.controlMsgId, "Кімнату закрито.", { reply_markup: { inline_keyboard: [] } });
      return;
    }
    const fresh = s.pending.filter((it) => !w.seen.has(it.id));
    for (const it of fresh) { w.seen.add(it.id); await sendItem(w.letter, room, w.chatId, it); }
    if (fresh.length || true) await pushControl(w, s); // лічильники могли змінитись і без нових фото (approve/reject із сайту чи QR-пульта)
  }

  const timer = setInterval(() => {
    if (!bot.enabled) return;
    for (const [room, w] of watching) tickOne(room, w).catch(() => {});
  }, WATCH_MS);
  if (timer.unref) timer.unref();

  async function handleCallback(q) {
    const data = String(q.data || "");
    const parts = data.split(":");
    const [kind, letter, room, rest] = parts;
    const gameId = GAME_OF[letter];
    const chatId = q.message && q.message.chat && q.message.chat.id;
    if (!gameId || !chatId) return bot.answerCallbackQuery(q.id);
    const userId = await findUserIdByChat(chatId);
    if (!userId) return bot.answerCallbackQuery(q.id, { text: "Цей Telegram не привʼязано до акаунту Event Space.", show_alert: true });
    const handle = gameHub.get(gameId);

    if (kind === "o") { await openPult(letter, room, userId, chatId); return bot.answerCallbackQuery(q.id); }

    if (kind === "a" || kind === "r") {
      const ok = handle && handle.modAction(room, userId, { t: kind === "a" ? "approve" : "reject", id: rest });
      if (!ok) return bot.answerCallbackQuery(q.id, { text: "Кімнату вже закрито.", show_alert: true });
      const mark = kind === "a" ? "\n\n✅ Схвалено" : "\n\n❌ Відхилено";
      if (q.message.photo) {
        await bot.call("editMessageCaption", { chat_id: chatId, message_id: q.message.message_id, caption: (q.message.caption || "") + mark, reply_markup: { inline_keyboard: [] } });
      } else {
        await bot.editMessageText(chatId, q.message.message_id, (q.message.text || "") + mark, { reply_markup: { inline_keyboard: [] } });
      }
      const w = watching.get(room); if (w) { const s = handle.modState(room, userId); if (s) await pushControl(w, s); }
      return bot.answerCallbackQuery(q.id);
    }

    if (kind === "A") {
      const ok = handle && handle.modAction(room, userId, { t: "approveall" });
      await bot.answerCallbackQuery(q.id, ok ? { text: "Схвалено всі" } : { text: "Кімнату вже закрито.", show_alert: true });
      const w = watching.get(room); if (w && ok) { const s = handle.modState(room, userId); if (s) await pushControl(w, s); }
      return;
    }

    if (kind === "T") {
      const ok = handle && handle.modAction(room, userId, { t: "theme", theme: rest });
      await bot.answerCallbackQuery(q.id);
      const w = watching.get(room); if (w && ok) { const s = handle.modState(room, userId); if (s) await pushControl(w, s); }
      return;
    }

    return bot.answerCallbackQuery(q.id);
  }

  return { notifyRoomCreated, notifyRoomFinished, handleCallback, close: () => clearInterval(timer) };
}

module.exports = { createPultManager };
