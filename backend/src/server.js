require("dotenv").config();

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const cookieParser = require("cookie-parser");
const catalogRouter = require("./modules/catalog/catalog");

const app = express();

app.use(helmet());

app.use(cors({
  origin: process.env.FRONTEND_URL || "http://localhost:5173",
  credentials: true
}));

app.use(express.json());
app.use(cookieParser());
app.use("/api/games", catalogRouter);

app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    platform: "ZUNGO",
    message: "API is running"
  });
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`ZUNGO API running on http://localhost:${PORT}`);
});
