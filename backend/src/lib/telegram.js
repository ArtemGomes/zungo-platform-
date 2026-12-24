// Тонка обгортка над Telegram Bot API (https://core.telegram.org/bots/api).
// Нічого не падає назовні: мережева помилка чи помилка Telegram просто логуються
// (сповіщення в Telegram — зручність, а не критична частина гри).
const { renameBrand } = require("./channelSeed");

const API = "https://api.telegram.org";

function createBot({ token, api = API }) {
  if (!token) {
    // Немає токена (локально чи поки не налаштовано) — бот просто мовчить.
    const noop = async () => null;
    return { enabled: false, request: async () => ({ ok: false, description: "бота не налаштовано" }), call: noop, sendMessage: noop, editMessageText: noop, answerCallbackQuery: noop, sendPhoto: noop, setWebhook: noop };
  }

  // Повна відповідь Telegram, разом із текстом помилки. photo — байти JPEG: тоді запит іде як multipart.
  async function request(method, payload, photo) {
    try {
      let init = { headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) };
      if (photo) {
        const form = new FormData();
        for (const [k, v] of Object.entries(payload)) form.append(k, typeof v === "object" ? JSON.stringify(v) : String(v));
        form.append("photo", new Blob([photo], { type: "image/jpeg" }), "photo.jpg");
        init = { body: form };
      }
      const res = await fetch(`${api}/bot${token}/${method}`, { method: "POST", signal: AbortSignal.timeout(30000), ...init });
      const data = await res.json().catch(() => null);
      if (data && data.ok) return { ok: true, result: data.result };
      return { ok: false, description: (data && data.description) || `HTTP ${res.status}`, retryAfter: data?.parameters?.retry_after };
    } catch (e) { return { ok: false, description: e.name === "TimeoutError" ? "немає відповіді" : e.message }; }
  }

  async function call(method, payload) {
    const r = await request(method, payload);
    if (!r.ok) { console.error("telegram:" + method, r.description); return null; }
    return r.result;
  }

  return {
    enabled: true,
    request,
    call,
    sendMessage: (chatId, text, extra) => call("sendMessage", { chat_id: chatId, text, parse_mode: "HTML", ...extra }),
    editMessageText: (chatId, messageId, text, extra) => call("editMessageText", { chat_id: chatId, message_id: messageId, text, parse_mode: "HTML", ...extra }),
    answerCallbackQuery: (id, extra) => call("answerCallbackQuery", { callback_query_id: id, ...extra }),
    sendPhoto: (chatId, photoUrl, extra) => call("sendPhoto", { chat_id: chatId, photo: photoUrl, ...extra }),
    setWebhook: (url, secretToken) => call("setWebhook", { url, secret_token: secretToken, allowed_updates: ["message", "callback_query", "my_chat_member"] }),
  };
}

// Ім'я та описи бота в Telegram: міняємо лише стару назву платформи, решту тексту лишаємо.
// Без старої назви нічого не надсилаємо, бо Telegram суворо обмежує частоту таких змін.
async function renameBot(bot) {
  for (const [what, key, max] of [["Name", "name", 64], ["Description", "description", 512], ["ShortDescription", "short_description", 120]]) {
    const old = (await bot.call(`getMy${what}`, {}))?.[key] || "", text = renameBrand(old).slice(0, max);
    if (text !== old) await bot.call(`setMy${what}`, { [key]: text });
  }
}

module.exports = { createBot, renameBot };
