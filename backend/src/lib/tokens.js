const crypto = require("crypto");

// Raw token goes to the user by email; only its hash is stored in the database.
function generateToken() {
  return crypto.randomBytes(32).toString("hex");
}

function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

module.exports = { generateToken, hashToken };
