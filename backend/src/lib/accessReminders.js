// Залишок підписки людською мовою (для пульта в Telegram) і нагадування бота про її кінець.
// Нагадуємо за 7 днів, 3 дні, 1 день і 3 години, але лише за строк, коротший за сам доступ:
// «Тиждень» починаємо з 3 днів, «День» із 3 годин. Продовжують на сайті, у розділі «Тарифи».
// Уночі за Києвом (22:00–9:00) бот мовчить: нічне нагадування йде напередодні о 21:00.
const { summarize, isAdmin } = require("./access");
const { pultUrl } = require("./telegramApp");

const HOUR = 60 * 60 * 1000, DAY = 24 * HOUR;
const MARKS = [3 * HOUR, DAY, 3 * DAY, 7 * DAY];
const ACTION = "access.reminder";
const RUN_MS = 10 * 60 * 1000;
const FIRST_MS = 2 * 60 * 1000; // під час оновлення сайту старий сервер ще живий: чекаємо, щоб не написати двічі

const plural = (n, one, few, many) => {
  const d = n % 10, h = n % 100;
  return `${n} ${d === 1 && h !== 11 ? one : d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many}`;
};
// Перевірка йде раз на 10 хвилин, тому «2 дні 23 год 55 хв» — це ще 3 дні.
function leftText(ms) {
  if (ms < HOUR) return "менше години";
  if (ms < DAY) return plural(Math.round(ms / HOUR), "година", "години", "годин");
  return plural(Math.floor(ms / DAY + 0.1), "день", "дні", "днів");
}
const kyiv = (date, opt) => new Date(date).toLocaleString("uk-UA", { timeZone: "Europe/Kyiv", ...opt });
function dateText(until, now, withTime) {
  const year = until - now > 180 * DAY ? ` ${kyiv(until, { year: "numeric" })}` : "";
  return kyiv(until, { day: "numeric", month: "long" }) + year + (withTime ? `, ${kyiv(until, { hour: "2-digit", minute: "2-digit" })}` : "");
}

// Позначки, коротші за останній куплений строк: інакше «Тиждень» нагадував би про кінець одразу після покупки.
function marksFor(subs, until) {
  const last = subs.find((s) => s.status === "ACTIVE" && s.endsAt && s.endsAt.getTime() === until.getTime());
  const length = last?.startsAt ? last.endsAt - last.startsAt : Infinity;
  return MARKS.filter((m) => m < length);
}

// Рядок для головного екрана пульта: { title, note, soon, link } (link — напис кнопки, що веде до тарифів).
function accessLine(subs, admin, now = new Date()) {
  if (admin) return { title: "Доступ без обмежень", note: "Ви адміністратор Event Space.", soon: false };
  const a = summarize(subs, now);
  const passes = a.pendingDayPasses ? `Є доступ «День»: ${a.pendingDayPasses}. 24 години підуть від першого запуску гри.` : "";
  if (a.active) {
    const left = a.until - now, soon = left <= Math.max(...marksFor(subs, a.until));
    return { title: `Підписка: ще ${leftText(left)}, до ${dateText(a.until, now, left < DAY)}`, note: passes, soon, ...(soon && { link: "Продовжити на сайті" }) };
  }
  if (passes) return { title: "Доступ «День» ще не почався", note: passes, soon: false };
  return { title: "Активної підписки немає", note: "", soon: true, link: "Переглянути тарифи" };
}

const kyivClock = (t) => kyiv(t, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).split(":").map(Number);
const isQuiet = (t) => { const [h] = kyivClock(t); return h >= 22 || h < 9; };
function dueAt(until, mark) {
  const t = until.getTime() - mark;
  if (!isQuiet(t)) return t;
  const [h, m] = kyivClock(t);
  return t - ((h >= 22 ? h - 21 : h + 3) * 60 + m) * 60 * 1000;
}

// Яке нагадування вже на часі: { until, mark } або null. Пропущені раніші не наздоганяємо.
function dueReminder(subs, now = new Date()) {
  const { active, until } = summarize(subs, now);
  if (!active) return null;
  const mark = marksFor(subs, until).find((m) => dueAt(until, m) <= now.getTime());
  return mark ? { until, mark } : null;
}

function reminderText(subs, until, now) {
  const { pendingDayPasses } = summarize(subs, now);
  return `⏳ <b>Підписка Event Space закінчується: ще ${leftText(until - now)}</b>\nДіє до ${dateText(until, now, true)} за Києвом.\n\n`
    + (pendingDayPasses ? "Далі у вас є доступ «День»: він почнеться з першого запуску гри." : "Продовжити можна на сайті: новий строк почнеться, коли закінчиться поточний.");
}

function createAccessReminders({ prisma, bot, frontendUrl, admins = [] }) {
  let running = false;

  async function remind(user, now) {
    const due = dueReminder(user.subscriptions, now);
    if (!due) return;
    const key = { until: due.until.toISOString(), mark: due.mark };
    const sent = await prisma.auditLog.findMany({ where: { userId: user.id, action: ACTION, createdAt: { gte: new Date(now.getTime() - 9 * DAY) } }, select: { metadata: true } });
    if (sent.some(({ metadata: m }) => m?.until === key.until && m.mark <= key.mark)) return;
    const pult = pultUrl(frontendUrl); // лише для https: інших адрес Telegram у кнопках не приймає
    const r = await bot.request("sendMessage", { chat_id: user.telegramChatId, text: reminderText(user.subscriptions, due.until, now), parse_mode: "HTML", ...(pult && { reply_markup: { inline_keyboard: [[{ text: "Продовжити на сайті", url: new URL("/#tariffs", pult).href }]] } }) });
    // Бота заблоковано: повторювати марно. Збій мережі: спробуємо наступного разу.
    if (!r.ok && !/^(Forbidden|Bad Request)/.test(r.description || "")) return;
    await prisma.auditLog.create({ data: { userId: user.id, action: ACTION, metadata: { ...key, ok: r.ok } } });
  }

  async function run(now = new Date()) {
    if (running || !bot.enabled || isQuiet(now)) return;
    running = true;
    try {
      const users = await prisma.user.findMany({
        where: { status: "ACTIVE", telegramChatId: { not: null }, subscriptions: { some: { status: "ACTIVE", endsAt: { gt: now, lt: new Date(now.getTime() + 8 * DAY) } } } },
        include: { subscriptions: { include: { plan: true } } },
      });
      for (const u of users) if (!isAdmin(u, admins)) await remind(u, now).catch((e) => console.error("Нагадування про підписку:", e.message));
    } catch (e) { console.error("Нагадування про підписку:", e.message); } finally { running = false; }
  }

  return { run, start() { if (!bot.enabled) return; setTimeout(run, FIRST_MS).unref(); setInterval(run, RUN_MS).unref(); } };
}

module.exports = { createAccessReminders, accessLine, dueReminder, leftText };
