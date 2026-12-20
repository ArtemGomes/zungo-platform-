require("dotenv").config();

const { createApp } = require("./app");
const { createMailer } = require("./lib/mailer");
const prisma = require("./config/prisma");

const isProduction = process.env.NODE_ENV === "production";
const frontendUrl = process.env.FRONTEND_URL || "http://localhost:5173";
const jwtSecret = process.env.JWT_SECRET;

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set (see backend/.env.example)");
if (!jwtSecret || jwtSecret.length < 32) throw new Error("JWT_SECRET must be set and at least 32 characters long");

const mailer = createMailer({
  apiKey: process.env.RESEND_API_KEY,
  from: process.env.MAIL_FROM || "ZUNGO <onboarding@resend.dev>",
  frontendUrl,
});

const app = createApp({ prisma, mailer, jwtSecret, frontendUrl, isProduction });

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`ZUNGO API running on http://localhost:${PORT}`);
});
