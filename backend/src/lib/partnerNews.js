// Повідомлення партнеру в Telegram: за його посиланням купили доступ або покупку повернули.
// Даних покупця тут немає. Збій Telegram ніколи не має зачепити саму оплату.
const { HOLD_MS } = require("./referrals");
const { pultUrl } = require("./telegramApp");

const PLAN_NAMES = { DAY: "День", WEEK: "Тиждень", MONTH: "Місяць" };
const money = (kop) => `${(kop / 100).toFixed(kop % 100 ? 2 : 0).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, " ")} ₴`;
const day = (date) => date.toLocaleDateString("uk-UA", { day: "numeric", month: "long", timeZone: "Europe/Kyiv" });

function createPartnerNews({ prisma, bot, frontendUrl }) {
  async function send(payment, text) {
    if (!bot.enabled) return;
    try {
      const buyer = await prisma.user.findUnique({ where: { id: payment.userId }, select: { referralLinkId: true } });
      const link = buyer?.referralLinkId && (await prisma.referralLink.findUnique({ where: { id: buyer.referralLinkId } }));
      const partner = link?.userId && (await prisma.user.findUnique({ where: { id: link.userId }, select: { telegramChatId: true } }));
      if (!partner?.telegramChatId) return;
      const site = pultUrl(frontendUrl); // лише для https: інших адрес Telegram у кнопках не приймає
      await bot.sendMessage(partner.telegramChatId, text, site ? { reply_markup: { inline_keyboard: [[{ text: "Відкрити кабінет", url: new URL("/#cabinet?tab=partner", site).href }]] } } : undefined);
    } catch (e) { console.error("Повідомлення партнеру:", e.message); }
  }

  return {
    purchased: (payment, kop, now = new Date()) => send(payment,
      `💜 <b>За вашим посиланням купили «${PLAN_NAMES[payment.planKind]}», вам нараховано ${money(kop)}</b>\nДо виплати сума стане доступною ${day(new Date(now.getTime() + HOLD_MS))}.`),
    refunded: (payment, kop) => send(payment,
      `Покупку «${PLAN_NAMES[payment.planKind]}» за вашим посиланням повернули, тому нараховані ${money(kop)} скасовано.`),
  };
}

module.exports = { createPartnerNews };
