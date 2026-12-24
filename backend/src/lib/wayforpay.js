const crypto = require("crypto");

const INVOICE_TTL_S = 60 * 60;
const NOT_FOUND = 1127; // покупець ще не відкривав сторінку оплати або не почав платити

// Стани WayForPay, зведені до тих, які потрібні нам. Решта (InProcessing, Pending тощо) означає «чекаємо».
const STATES = { approved: "success", declined: "failure", expired: "failure", refunded: "refunded", voided: "refunded" };

// Клієнт WayForPay. Логін і секретний ключ магазину лише зі змінних середовища.
// Документація: https://wiki.wayforpay.com/uk/view/852102
function createWayForPay({
  account = process.env.WAYFORPAY_ACCOUNT, secret = process.env.WAYFORPAY_SECRET,
  payUrl = process.env.WAYFORPAY_PAY_URL || "https://secure.wayforpay.com/pay",
  apiUrl = process.env.WAYFORPAY_API_URL || "https://api.wayforpay.com/api",
  fetchImpl = fetch,
} = {}) {
  // Алгоритм (HMAC-MD5) і порядок полів задає WayForPay.
  const sign = (values) => crypto.createHmac("md5", secret).update(values.map((v) => v ?? "").join(";"), "utf8").digest("hex");
  const resultSign = (d) => sign([d.merchantAccount, d.orderReference, d.amount, d.currency, d.authCode, d.cardPan, d.transactionStatus, d.reasonCode]);

  async function request(url, options) {
    const res = await fetchImpl(url, { method: "POST", signal: AbortSignal.timeout(10000), ...options });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data) throw new Error(`WayForPay: неочікувана відповідь ${res.status}`);
    return data;
  }

  const result = (d) => ({
    orderReference: d.orderReference, state: STATES[String(d.transactionStatus || "").toLowerCase()] || "pending",
    amount: Number(d.amount), currency: d.currency, raw: d,
  });

  return {
    enabled: Boolean(account && secret),

    // Повертає адресу сторінки оплати.
    async createPage({ orderReference, amount, productName, returnUrl, serviceUrl, domain, email, now = new Date() }) {
      const orderDate = Math.floor(now.getTime() / 1000);
      const form = new URLSearchParams({
        merchantAccount: account, merchantDomainName: domain, merchantAuthType: "SimpleSignature",
        merchantTransactionType: "SALE", merchantTransactionSecureType: "AUTO",
        merchantSignature: sign([account, domain, orderReference, orderDate, amount, "UAH", productName, 1, amount]),
        orderReference, orderDate, amount, currency: "UAH", orderTimeout: INVOICE_TTL_S, orderLifetime: INVOICE_TTL_S,
        "productName[]": productName, "productCount[]": 1, "productPrice[]": amount,
        clientEmail: email, language: "UA", returnUrl, serviceUrl,
      });
      const data = await request(`${payUrl}?behavior=offline`, { body: form });
      if (!data.url) throw new Error(`WayForPay: ${data.reasonCode || ""} ${data.reason || "немає адреси оплати"}`.trim());
      return data.url;
    },

    // Стан замовлення або null, якщо WayForPay його ще не знає.
    async getStatus(orderReference) {
      const data = await request(apiUrl, {
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transactionType: "CHECK_STATUS", merchantAccount: account, orderReference, merchantSignature: sign([account, orderReference]), apiVersion: 1 }),
      });
      if (Number(data.reasonCode) === NOT_FOUND) return null;
      if (!data.transactionStatus) throw new Error(`WayForPay: ${data.reasonCode || ""} ${data.reason || "немає стану"}`.trim());
      return result(data);
    },

    // Розбирає повідомлення про оплату. null, якщо підпис не від WayForPay.
    parseNotice(data) {
      if (!account || !secret || !data || data.merchantAccount !== account || typeof data.merchantSignature !== "string") return null;
      const expected = Buffer.from(resultSign(data));
      const got = Buffer.from(data.merchantSignature);
      return expected.length === got.length && crypto.timingSafeEqual(expected, got) ? result(data) : null;
    },

    // Підтвердження, без якого WayForPay повторює повідомлення до 4 днів.
    accept(orderReference, now = new Date()) {
      const time = Math.floor(now.getTime() / 1000);
      return { orderReference, status: "accept", time, signature: sign([orderReference, "accept", time]) };
    },
  };
}

module.exports = { createWayForPay };
