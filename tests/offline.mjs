// node tests/offline.mjs [--webkit]  (playwright-core + Edge 또는 WebKit)
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { test } from "node:test";
import { chromium, webkit } from "playwright-core";

test("홈 화면에 처음 저장한 뒤 서버가 꺼져 있어도 다시 열린다", async t => {
  const types = { html: "text/html; charset=utf-8", js: "text/javascript", webmanifest: "application/manifest+json", woff2: "font/woff2", png: "image/png" };
  let previousVersion = true;
  const server = createServer(async (req, res) => {
    const path = new URL(req.url, "http://localhost").pathname;
    if (path === "/seed") return res.writeHead(200, { "Content-Type": "text/html" }).end("<title>Setup</title>");
    const file = path.slice("/memento-mori/".length) || "index.html";
    if (!path.startsWith("/memento-mori/") || !/^(?:(?:icons|fonts)\/)?[\w-]+\.[a-z0-9]+$/i.test(file)) return res.writeHead(404).end();
    if (file === "index.html" && previousVersion) {
      return res.writeHead(200, { "Content-Type": types.html, "Cache-Control": "max-age=600" }).end("<title>Old version</title>");
    }
    try {
      const body = await readFile(new URL("../" + file, import.meta.url));
      res.writeHead(200, { "Content-Type": types[file.split(".").pop()], "Cache-Control": "no-store" }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const stop = () => { server.close(); server.closeAllConnections(); };
  t.after(() => { if (server.listening) stop(); });
  const host = "http://127.0.0.1:" + server.address().port, app = host + "/memento-mori/";
  const browser = process.argv.includes("--webkit") ? await webkit.launch() : await chromium.launch({ channel: "msedge" });
  t.after(() => browser.close());
  const ctx = await browser.newContext({ timezoneId: "Asia/Seoul", viewport: { width: 390, height: 844 } });
  await ctx.clock.setFixedTime(new Date("2026-12-13T11:00:00+09:00"));
  await ctx.addInitScript(() => {
    window.webkit = { messageHandlers: { widget: { postMessage(text) { window.snapshot = JSON.parse(text); } } } };
  });
  ctx.setDefaultTimeout(10000);
  const p = await ctx.newPage();
  await p.goto(host + "/seed");
  await p.evaluate(async () => {
    localStorage.setItem("memento.lang", "ko");
    localStorage.setItem("memento.v1", JSON.stringify({ v: 1, settings: { birth: "1992-05-14" }, days: { "2026-12-13": { alive: true } } }));
    await caches.open("haru-v1");
    await caches.open("haru-v2");
    await caches.open("haru-v3");
    await caches.open("another-app");
    await (await fetch("/memento-mori/index.html")).text();
  });
  previousVersion = false;
  await p.goto(app);
  await p.waitForFunction(() => !!navigator.serviceWorker?.controller);
  await p.fill("#f-one", "첫 원고");
  await t.test("업데이트 때 같은 호스트의 다른 앱 저장본은 남긴다", async () => {
    const names = await p.evaluate(() => caches.keys());
    assert.ok(!names.includes("haru-v1"), names.join(", "));
    assert.ok(!names.includes("haru-v2"), names.join(", "));
    assert.ok(!names.includes("haru-v3"), names.join(", "));
    assert.ok(names.includes("another-app"), names.join(", "));
  });
  await t.test("이전 HTML의 브라우저 캐시가 유효해도 새 앱 파일을 저장한다", async () => {
    const body = await p.evaluate(async () => (await caches.match("index.html")).text());
    assert.ok(body === await readFile(new URL("../index.html", import.meta.url), "utf8"), "오래된 index.html이 저장됐습니다");
  });
  stop();
  await p.close();

  await t.test("홈 화면과 index.html에서 오프라인으로 고친 하루·주간 목표를 다시 읽어 전달한다", async () => {
    const page = await ctx.newPage();
    await page.goto(app);
    assert.equal(await page.evaluate(async () => {
      const faces = await document.fonts.load('500 16px "Pretendard Variable"', "기록");
      return faces.length === 1 && faces[0].status === "loaded";
    }), true, "오프라인에서 한글 글꼴을 열지 못했습니다");
    assert.equal(await page.inputValue("#f-one"), "첫 원고");
    await page.fill("#f-one", "마지막 원고");
    await page.click('#tabs [data-tab="goals"]');
    await page.fill('input[data-goal="w:2026-12-07"][data-slot="1"]', "목차 정리");
    await page.close();
    const next = await ctx.newPage();
    await next.goto(app + "index.html");
    assert.equal(await next.inputValue("#f-one"), "마지막 원고");
    await next.waitForFunction(() => window.snapshot?.goals[0]?.text === "목차 정리");
    await next.waitForFunction(() => !Object.keys(localStorage).some(k => k.startsWith("memento.v1.writing.")));
    assert.equal(await next.evaluate(() => JSON.parse(localStorage.getItem("memento.v1")).weeks["2026-12-07"].g1), "목차 정리");
    assert.deepEqual(await next.evaluate(() => window.snapshot), {
      date: "2026-12-13", week: "2026-12-07", one: "마지막 원고", oneDone: false,
      goals: [{ text: "목차 정리", done: false }], lang: "ko",
    });
    await next.close();
  });

  await t.test("알림 링크로 지금 기록을 연다", async () => {
    const page = await ctx.newPage();
    await page.goto(app + "#now=1");
    assert.ok(await page.locator("#f-now").isVisible());
    await page.close();
  });

  await t.test("처음 여는 개인정보 처리방침과 앱으로 돌아가기", async () => {
    const page = await ctx.newPage();
    await page.goto(app);
    await page.click('#tabs [data-tab="settings"]');
    await page.click('[data-lang="en"]');
    await page.click('a[href="privacy.html#en"]');
    assert.equal(await page.title(), "개인정보 처리방침 · Privacy Policy");
    assert.equal(await page.locator("#en h1").textContent(), "Privacy Policy");
    await page.click('a[href="./"]');
    assert.ok(await page.locator("#f-one").isVisible());
    await page.close();
  });
});
