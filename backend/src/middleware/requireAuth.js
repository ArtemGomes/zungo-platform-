const jwt = require("jsonwebtoken");

const COOKIE_NAME = "funhost_token";

function createRequireAuth({ prisma, jwtSecret }) {
  return async function requireAuth(req, res, next) {
    const token = req.cookies?.[COOKIE_NAME];
    if (!token) return res.status(401).json({ error: "Потрібен вхід" });
    try {
      const payload = jwt.verify(token, jwtSecret);
      const user = await prisma.user.findUnique({ where: { id: payload.sub } });
      if (!user || user.status === "SUSPENDED") return res.status(401).json({ error: "Потрібен вхід" });
      req.user = user;
      next();
    } catch {
      res.status(401).json({ error: "Потрібен вхід" });
    }
  };
}

module.exports = { createRequireAuth, COOKIE_NAME };
