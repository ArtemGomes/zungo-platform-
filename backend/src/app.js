const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const cookieParser = require("cookie-parser");
const { createAuthRouter } = require("./routes/auth");
const catalogRouter = require("./modules/catalog/catalog");

function createApp({ prisma, mailer, jwtSecret, frontendUrl, isProduction = false }) {
  const app = express();

  if (isProduction) app.set("trust proxy", 1);
  app.use(helmet());
  app.use(cors({ origin: frontendUrl, credentials: true }));
  app.use(express.json({ limit: "10kb" }));
  app.use(cookieParser());

  app.get("/api/health", (req, res) => {
    res.json({ status: "ok", platform: "ZUNGO", message: "API is running" });
  });

  app.use("/api/games", catalogRouter);
  app.use("/api/auth", createAuthRouter({ prisma, mailer, jwtSecret, isProduction }));

  app.use("/api", (req, res) => res.status(404).json({ error: "Не знайдено" }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.type === "entity.parse.failed") return res.status(400).json({ error: "Некоректний JSON" });
    console.error(err);
    res.status(500).json({ error: "Внутрішня помилка сервера" });
  });

  return app;
}

module.exports = { createApp };
