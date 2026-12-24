const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { createApp } = require("../src/app");

async function getSeller(seller) {
  const app = createApp({ prisma: {}, mailer: {}, jwtSecret: "x".repeat(40), frontendUrl: "http://localhost", seller });
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, r));
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/seller`);
    return { status: res.status, body: await res.json() };
  } finally { server.close(); }
}

test("продавець для «Умов» береться з налаштувань сервера", async () => {
  const seller = { name: "ФОП Тест Тестович", taxId: "1234567890", address: "Київ" };
  assert.deepEqual(await getSeller(seller), { status: 200, body: { seller } });
});

test("без налаштувань продавець порожній, а не помилка", async () => {
  assert.deepEqual(await getSeller(undefined), { status: 200, body: { seller: { name: "", taxId: "", address: "" } } });
});
