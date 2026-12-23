const jwt = require("jsonwebtoken");
const { createLogins } = require("../lib/logins");

const COOKIE_NAME = "funhost_token";

function createRequireAuth({ prisma, jwtSecret, logins = createLogins({ prisma }) }) {
  return async function requireAuth(req, res, next) {
    const token = req.cookies?.[COOKIE_NAME];
    if (!token) return res.status(401).json({ error: "Потрібен вхід" });
    try {
      const payload = jwt.verify(token, jwtSecret);
      const user = await prisma.user.findUnique({ where: { id: payload.sub } });
      if (!user || user.status === "SUSPENDED") return res.status(401).json({ error: "Потрібен вхід" });
      if (!(await logins.isActive(token))) return res.status(401).json({ error: "На цьому пристрої вийшли з акаунта. Увійдіть ще раз." });
      req.user = user;
      logins.touch({ token, userId: user.id, issuedAt: payload.iat, userAgent: req.headers["user-agent"] }); // не чекаємо: запит не має гальмувати
      next();
    } catch {
      res.status(401).json({ error: "Потрібен вхід" });
    }
  };
}

module.exports = { createRequireAuth, COOKIE_NAME };
