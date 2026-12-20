const express = require("express");
const { listCatalogGames } = require("./repository");

const router = express.Router();

router.get("/", async (req, res) => {
  try {
    res.json(await listCatalogGames());
  } catch {
    res.status(503).json({ message: "Каталог тимчасово недоступний" });
  }
});

module.exports = router;
