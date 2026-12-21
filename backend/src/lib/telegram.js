// Тонка обгортка над Telegram Bot API (https://core.telegram.org/bots/api).
// Нічого не падає назовні: мережева помилка чи помилка Telegram просто логуються
// (сповіщення в Telegram — зручність, а не критична частина гри).
const API = "https://api.telegram.org";

function createBot({ token }) {
  if (!token) {
    // Немає токена (локально чи поки не налаштовано) — бот просто мовчить.
    const noop = async () => null;
    return { enabled: false, call: noop, sendMessage: noop, editMessageText: noop, answerCallbackQuery: noop, sendPhoto: noop, setWebhook: noop };
  }

  async function call(method, payload) {
    try {
      const res = await fetch(`${API}/bot${token}/${method}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (!data || !data.ok) { console.error("telegram:" + method, data && data.description); return null; }
      return data.result;
    } catch (e) { console.error("telegram:" + method, e.message); return null; }
  }

  return {
    enabled: true,
    call,
    sendMessage: (chatId, text, extra) => call("sendMessage", { chat_id: chatId, text, parse_mode: "HTML", ...extra }),
    editMessageText: (chatId, messageId, text, extra) => call("editMessageText", { chat_id: chatId, message_id: messageId, text, parse_mode: "HTML", ...extra }),
    answerCallbackQuery: (id, extra) => call("answerCallbackQuery", { callback_query_id: id, ...extra }),
    sendPhoto: (chatId, photoUrl, extra) => call("sendPhoto", { chat_id: chatId, photo: photoUrl, ...extra }),
    setWebhook: (url, secretToken) => call("setWebhook", { url, secret_token: secretToken, allowed_updates: ["message", "callback_query"] }),
  };
}

module.exports = { createBot };
