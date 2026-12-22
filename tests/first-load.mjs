// node tests/first-load.mjs [--webkit]
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { gzipSync } from "node:zlib";
import { readFile } from "node:fs/promises";
import { test, after } from "node:test";
import { chromium, webkit } from "playwright-core";

const browser = process.argv.includes("--webkit") ? await webkit.launch() : await chromium.launch({ channel: "msedge" });
const assets = new Map();
for (const [name, type] of [
  ["index.html", "text/html; charset=utf-8"],
  ["manifest.webmanifest", "application/manifest+json"],
  ["fonts/Archivo.woff2", "font/woff2"],
  ["fonts/PretendardSubset.woff2", "font/woff2"],
]) {
  let body = await readFile(new URL("../" + name, import.meta.url));
  const headers = { "Content-Type": type };
  if (type !== "font/woff2") {
    body = gzipSync(body);
    headers["Content-Encoding"] = "gzip";
  }
  assets.set("/" + name, { body, headers });
}
const requests = [];
const server = createServer((req, res) => {
  const path = req.url === "/" ? "/index.html" : req.url;
  const item = assets.get(path);
  if (!item) { res.writeHead(404); res.end(); return; }
  requests.push({ path, bytes: item.body.length });
  res.writeHead(200, { ...item.headers, "Content-Length": item.body.length });
  res.end(item.body);
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const base = "http://127.0.0.1:" + server.address().port + "/";
after(async () => { await browser.close(); server.close(); });

for (const lang of ["ko", "en"]) test(lang + " 첫 화면의 gzip 본문과 요청한 글꼴의 합은 500KB 이하", async t => {
  const p = await browser.newPage({ serviceWorkers: "block", locale: lang, viewport: { width: 390, height: 844 } });
  t.after(() => p.close());
  const errors = [], blocked = [];
  p.on("pageerror", e => errors.push(e.message));
  await p.route("**/*", r => {
    if (r.request().url().startsWith(base)) return r.continue();
    blocked.push(r.request().url());
    return r.abort();
  });
  requests.length = 0;
  await p.goto(base, { waitUntil: "networkidle" });
  await p.evaluate(() => document.fonts.ready);
  assert.equal(await p.getAttribute("html", "lang"), lang);
  const first = requests.filter(r => r.path.endsWith(".woff2") || r.path === "/index.html");
  assert.equal(first.filter(r => r.path === "/index.html").length, 1);
  assert.ok(first.some(r => r.path.endsWith("Archivo.woff2")));
  if (lang === "ko") assert.ok(first.some(r => r.path.endsWith("PretendardSubset.woff2")));
  const bytes = first.reduce((n, item) => n + item.bytes, 0);
  t.diagnostic(bytes + " bytes " + first.map(r => r.path + "=" + r.bytes).join(" "));
  assert.ok(bytes <= 500000);
  assert.equal(await p.evaluate(async () => {
    const faces = await document.fonts.load('500 16px "Pretendard Variable"', "기록");
    return faces.length === 1 && faces[0].status === "loaded";
  }), true);
  assert.deepEqual(errors, []);
  assert.deepEqual(blocked, []);
});
