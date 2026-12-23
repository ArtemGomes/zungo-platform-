// Сховище файлів Cloudflare R2 (S3-сумісне). Без ключів у змінних середовища завантаження просто вимкнене.
const crypto = require("crypto");

const enc = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
const hmac = (key, s) => crypto.createHmac("sha256", key).update(s).digest();

// Підписане посилання AWS Signature V4: діє обмежений час і лише для одного методу та одного файлу.
function presign({ method = "GET", host, path, query = {}, region = "auto", accessKeyId, secretAccessKey, expires = 900, now = new Date() }) {
  const time = now.toISOString().replace(/[-:]|\.\d{3}/g, ""), day = time.slice(0, 8), scope = `${day}/${region}/s3/aws4_request`;
  const params = { ...query, "X-Amz-Algorithm": "AWS4-HMAC-SHA256", "X-Amz-Credential": `${accessKeyId}/${scope}`, "X-Amz-Date": time, "X-Amz-Expires": String(expires), "X-Amz-SignedHeaders": "host" };
  const qs = Object.keys(params).map((k) => [enc(k), enc(params[k])]).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map((p) => p.join("=")).join("&");
  const uri = path.split("/").map(enc).join("/");
  const canonical = [method, uri, qs, `host:${host}`, "", "host", "UNSIGNED-PAYLOAD"].join("\n");
  const toSign = ["AWS4-HMAC-SHA256", time, scope, crypto.createHash("sha256").update(canonical).digest("hex")].join("\n");
  const key = ["s3", "aws4_request"].reduce((k, s) => hmac(k, s), hmac(hmac(`AWS4${secretAccessKey}`, day), region));
  return `https://${host}${uri}?${qs}&X-Amz-Signature=${hmac(key, toSign).toString("hex")}`;
}

function createStorage(env = process.env, { fetch: get = fetch } = {}) {
  const val = (k) => String(env[k] || "").trim();
  const account = val("R2_ACCOUNT_ID"), accessKeyId = val("R2_ACCESS_KEY_ID"), secretAccessKey = val("R2_SECRET_ACCESS_KEY"), bucket = val("R2_BUCKET");
  if (!/^[a-z0-9]+$/i.test(account) || !accessKeyId || !secretAccessKey || !bucket) return { enabled: false, origin: null, status: "off", check: async () => "off" };
  const host = `${account}.r2.cloudflarestorage.com`;
  const url = (method, key, query, expires) => presign({ method, host, path: `/${bucket}${key ? `/${key}` : ""}`, query, accessKeyId, secretAccessKey, expires });
  const call = (method, key, query) => get(url(method, key, query, 60), { method, signal: AbortSignal.timeout(15000) });
  const xml = (s) => s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  const self = {
    enabled: true, origin: `https://${host}`, status: "unknown",
    putUrl: (key) => url("PUT", key, {}, 3600),
    getUrl: (key, query) => url("GET", key, query, 3600),
    // Розмір файлу або null, якщо його немає.
    async size(key) {
      const r = await call("HEAD", key);
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`R2 HEAD ${r.status}`);
      return Number(r.headers.get("content-length"));
    },
    async remove(key) { const r = await call("DELETE", key); if (!r.ok && r.status !== 404) throw new Error(`R2 DELETE ${r.status}`); },
    async list(prefix) {
      const out = []; let token;
      do {
        const r = await call("GET", "", { "list-type": "2", prefix, ...(token && { "continuation-token": token }) });
        if (!r.ok) throw new Error(`R2 LIST ${r.status}`);
        const body = await r.text();
        for (const [, c] of body.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) out.push({ key: xml(/<Key>([\s\S]*?)<\/Key>/.exec(c)[1]), at: new Date(/<LastModified>(.*?)<\/LastModified>/.exec(c)[1]) });
        token = /<IsTruncated>true/.test(body) ? xml(/<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/.exec(body)?.[1] || "") : "";
      } while (token);
      return out;
    },
    // Чи підходять ключі: видно в /api/health.
    async check() {
      try { const r = await call("GET", "", { "list-type": "2", "max-keys": "1" }); self.status = r.ok ? "ok" : `error ${r.status}`; } catch { self.status = "unreachable"; }
      if (self.status !== "ok") console.error("Сховище R2:", self.status);
      return self.status;
    },
  };
  return self;
}

module.exports = { createStorage, presign };
