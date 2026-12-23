const test = require("node:test");
const assert = require("node:assert/strict");
const { summarize } = require("../src/lib/access");
const { createAccessReminders, accessLine, dueReminder, leftText } = require("../src/lib/accessReminders");

const HOUR = 3600 * 1000, DAY = 24 * HOUR;
const at = (s) => new Date(s);
const sub = (startsAt, endsAt, interval = "MONTH") => ({ status: "ACTIVE", startsAt: at(startsAt), endsAt: at(endsAt), plan: { interval } });
const pass = { status: "PENDING", startsAt: null, endsAt: null, plan: { interval: "DAY" } };
// Кінець о 14:00 за Києвом (взимку UTC+2).
const month = sub("2026-12-04T12:00:00Z", "2027-01-04T12:00:00Z");

test("залишок: відмінки, дні й години", () => {
  assert.deepEqual([12.3 * DAY, 21 * DAY, 3 * DAY - 600e3, DAY, 23 * HOUR, 3 * HOUR - 600e3, HOUR, 5e4].map(leftText), ["12 днів", "21 день", "3 дні", "1 день", "23 години", "3 години", "1 година", "менше години"]);
});

test("рядок у пульті: підписка, останній день, продовження, «День», адміністратор, без доступу", () => {
  const now = at("2026-12-23T06:00:00Z");
  assert.deepEqual(accessLine([month], false, now), { title: "Підписка: ще 12 днів, до 4 січня", note: "", soon: false });
  const last = accessLine([month], false, at("2027-01-04T07:00:00Z"));
  assert.equal(last.title, "Підписка: ще 5 годин, до 4 січня, 14:00"); assert.equal(last.soon, true); assert.equal(last.link, "Продовжити на сайті");
  const year = sub("2027-01-04T12:00:00Z", "2028-01-04T12:00:00Z", "YEAR");
  assert.equal(summarize([month, year], now).until, year.endsAt);
  assert.match(accessLine([month, year], false, now).title, /до 4 січня 2028/);
  assert.equal(summarize([month, { ...year, status: "CANCELED" }], now).until, month.endsAt);
  assert.equal(accessLine([pass], false, now).title, "Доступ «День» ще не почався");
  assert.equal(accessLine([], true, now).title, "Доступ без обмежень");
  assert.equal(accessLine([], false, now).title, "Активної підписки немає");
  assert.equal(accessLine([month], false, now).link, undefined);
});

test("коли нагадувати: 7 днів, 3 дні, 1 день, 3 години; вночі переносимо на вечір", () => {
  const mark = (subs, t) => dueReminder(subs, at(t))?.mark ?? null;
  assert.equal(mark([month], "2026-12-28T11:59:00Z"), null);
  assert.equal(mark([month], "2026-12-28T12:00:00Z"), 7 * DAY);
  assert.equal(mark([month], "2027-01-01T12:00:00Z"), 3 * DAY);
  assert.equal(mark([month], "2027-01-03T12:00:00Z"), DAY);
  assert.equal(mark([month], "2027-01-04T09:00:00Z"), 3 * HOUR);
  assert.equal(mark([month], "2027-01-04T12:00:00Z"), null, "уже закінчилась");
  // Кінець о 10:00: три години до цього — 7:00, тож нагадуємо напередодні о 21:00.
  const morning = sub("2026-12-04T08:00:00Z", "2027-01-04T08:00:00Z");
  assert.equal(mark([morning], "2027-01-03T18:59:00Z"), DAY);
  assert.equal(mark([morning], "2027-01-03T19:00:00Z"), 3 * HOUR);
  const day = sub("2027-01-03T12:00:00Z", "2027-01-04T12:00:00Z", "DAY");
  assert.equal(mark([day], "2027-01-03T13:00:00Z"), null, "«День»: лише за 3 години");
  assert.equal(mark([day], "2027-01-04T09:00:00Z"), 3 * HOUR);
  const week = sub("2026-12-28T12:00:00Z", "2027-01-04T12:00:00Z", "WEEK");
  assert.equal(mark([week], "2026-12-28T12:10:00Z"), null, "«Тиждень»: не нагадуємо одразу після покупки");
  assert.equal(accessLine([week], false, at("2026-12-29T12:00:00Z")).soon, false);
  assert.equal(accessLine([week], false, at("2027-01-02T12:00:00Z")).soon, true);
  assert.equal(mark([week], "2027-01-01T12:00:00Z"), 3 * DAY);
});

test("бот пише один раз на кожну позначку, мовчить уночі, після продовження й адміністратору", async () => {
  const audit = [], sent = [];
  let reply = { ok: true };
  const users = [
    { id: "u1", email: "a@x.com", telegramChatId: "1", subscriptions: [month] },
    { id: "boss", email: "b@x.com", emailVerifiedAt: new Date(), telegramChatId: "2", subscriptions: [month] },
  ];
  const prisma = {
    user: { findMany: async () => users },
    auditLog: { findMany: async ({ where }) => audit.filter((a) => a.userId === where.userId && a.action === where.action), create: async ({ data }) => audit.push(data) },
  };
  const bot = { enabled: true, request: async (method, p) => { sent.push(p); return reply; } };
  const r = createAccessReminders({ prisma, bot, frontendUrl: "https://funhost.app", admins: ["b@x.com"] });

  await r.run(at("2026-12-28T12:05:00Z")); await r.run(at("2026-12-28T12:15:00Z"));
  assert.equal(sent.length, 1); assert.equal(sent[0].chat_id, "1");
  assert.match(sent[0].text, /ще 7 днів/); assert.match(sent[0].text, /до 4 січня, 14:00/);
  assert.deepEqual(sent[0].reply_markup.inline_keyboard, [[{ text: "Продовжити на сайті", url: "https://funhost.app/#tariffs" }]]);

  reply = { ok: false, description: "немає відповіді" };
  await r.run(at("2027-01-01T12:05:00Z")); assert.equal(sent.length, 2);
  reply = { ok: false, description: "Forbidden: bot was blocked by the user" };
  await r.run(at("2027-01-01T12:15:00Z")); await r.run(at("2027-01-01T12:25:00Z"));
  assert.equal(sent.length, 3, "після збою мережі повторюємо, після блокування ні");

  reply = { ok: true };
  await r.run(at("2027-01-03T21:00:00Z")); assert.equal(sent.length, 3, "о 23:00 мовчимо");
  users[0].subscriptions = [month, sub("2027-01-04T12:00:00Z", "2027-02-04T12:00:00Z")];
  await r.run(at("2027-01-04T09:05:00Z")); assert.equal(sent.length, 3, "продовжено");
});
