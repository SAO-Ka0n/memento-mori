// node tests/notices.mjs [--webkit]
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, test } from "node:test";
import { chromium, webkit } from "playwright-core";

const html = await readFile(new URL("../index.html", import.meta.url));
const browser = process.argv.includes("--webkit") ? await webkit.launch() : await chromium.launch({ channel: "msedge" });
after(() => browser.close());
const day = "2026-12-13";
const file = (name, text) => ({ name, mimeType: "application/octet-stream", buffer: Buffer.from(text) });
const settings = p => p.click("#tabs [data-tab=settings]");
const warning = p => p.locator("#m-alert");
const record = p => p.evaluate(key => JSON.parse(localStorage.getItem("memento.v1")).days[key], day);

async function openApp(t, { lang = "ko", signedIn = false, width = 390, height = 844, phone = false } = {}) {
  const p = await browser.newPage({ timezoneId: "Asia/Seoul", serviceWorkers: "block", viewport: { width, height } });
  const dialogs = [], errors = [], account = { ok: false, requests: 0 };
  t.after(async () => { await p.close(); assert.deepEqual(errors, []); });
  p.setDefaultTimeout(6000);
  p.on("pageerror", e => errors.push(e.message));
  p.on("dialog", async d => {
    dialogs.push(d.type());
    if (d.type() === "confirm") await d.accept();
    else await d.dismiss();
  });
  await p.route("**/*", async r => {
    const req = r.request(), url = new URL(req.url());
    if (req.url() === "https://haru.test/") return r.fulfill({ contentType: "text/html; charset=utf-8", body: html });
    if (url.host === "haru.test" && /^\/fonts\/[\w.-]+\.woff2$/.test(url.pathname))
      return r.fulfill({ contentType: "font/woff2", body: await readFile(new URL(".." + url.pathname, import.meta.url)) });
    const headers = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "GET, POST" };
    if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers });
    if (signedIn && url.pathname === "/rest/v1/profiles") return r.fulfill({ json: [{ plan: "free" }], headers });
    if (signedIn && url.pathname === "/rest/v1/rpc/delete_account") {
      account.requests++;
      return r.fulfill({ status: account.ok ? 200 : 500, json: { message: "internal details" }, headers });
    }
    return r.abort();
  });
  await p.clock.setFixedTime(new Date(day + "T11:00:00+09:00"));
  await p.addInitScript(({ lang, day, signedIn, phone }) => {
    if (phone) window.webkit = { messageHandlers: { reminders: {
      postMessage: async () => ({ status: "failed", enabled: true }),
    } } };
    localStorage.setItem("memento.lang", lang);
    localStorage.setItem("memento.v1", JSON.stringify({ v: 1, settings: { birth: "1992-05-14" }, days: { [day]: { alive: true } } }));
    if (signedIn) localStorage.setItem("memento.auth", JSON.stringify({ uid: "local", expires_at: 2e12, access_token: "test" }));
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (window.block === key || window.block === "all") throw new DOMException("test", "QuotaExceededError");
      return set.call(this, key, value);
    };
  }, { lang, day, signedIn, phone });
  await p.goto("https://haru.test/");
  await p.evaluate(() => document.fonts.ready);
  return { p, dialogs, account };
}

for (const lang of ["ko", "en"]) {
  test(lang + " 잘못된 백업과 일기 파일은 기록을 건드리지 않고 화면에서 안내한다", async t => {
    const { p, dialogs } = await openApp(t, { lang });
    await settings(p);
    await p.click("[data-act=export-md]");
    await warning(p).waitFor();
    assert.match(await warning(p).innerText(), lang === "ko" ? /내보낼/ : /export/i);
    await p.click("#notice-action");
    await warning(p).waitFor({ state: "hidden" });
    await p.setInputFiles("#importFile", file("broken.json", 'private draft <img onerror=alert(1)>'));
    await warning(p).waitFor();
    assert.match(await warning(p).innerText(), /json/i);
    assert.doesNotMatch(await warning(p).innerText(), /private draft|onerror|SyntaxError/);
    await p.setInputFiles("#importMd", file("broken.zip", "bad archive"));
    await warning(p).filter({ hasText: /zip|일기|diary/i }).waitFor();
    await p.setInputFiles("#importMd", file("no-date.txt", "undated entry"));
    await warning(p).filter({ hasText: /날짜|date/i }).waitFor();
    assert.deepEqual(await record(p), { alive: true });
    assert.deepEqual(dialogs, []);
  });

  test(lang + " 저장에 실패해도 글과 커서가 남고 재시도하면 마지막 값이 저장된다", async t => {
    const { p, dialogs } = await openApp(t, { lang });
    await p.evaluate(() => { window.block = "all"; });
    await p.fill("#f-one", "입력 중");
    await warning(p).waitFor();
    const input = p.locator("#f-one");
    await input.press("End");
    await input.press("!");
    assert.equal(await input.inputValue(), "입력 중!");
    assert.equal(await input.evaluate(el => el === document.activeElement), true);
    assert.equal((await record(p)).one, undefined);
    assert.equal(await warning(p).getAttribute("role"), "alert");
    await settings(p);
    assert.match(await warning(p).innerText(), lang === "ko" ? /저장/ : /sav/i);
    await p.click("#notice-action");
    await p.locator("#notice-action:enabled").waitFor();
    assert.equal(await warning(p).isVisible(), true);
    await p.evaluate(() => { window.block = null; });
    await p.click("#notice-action");
    await warning(p).waitFor({ state: "hidden" });
    assert.equal((await record(p)).one, "입력 중!");
    assert.equal(await p.evaluate(d => JSON.parse(localStorage.getItem("memento.sync")).dirty["d:" + d], day), 1);
    assert.deepEqual(dialogs, []);
  });

  test(lang + " 계정 삭제 확인은 두 번 묻고 실패와 성공은 화면으로 알린다", async t => {
    const { p, dialogs, account } = await openApp(t, { lang, signedIn: true });
    await settings(p);
    await p.click("[data-act=delete-account]");
    await warning(p).waitFor();
    assert.doesNotMatch(await warning(p).innerText(), /internal details/);
    account.ok = true;
    await p.click("[data-act=delete-account]");
    await p.locator("[data-act=login-open]").waitFor();
    assert.equal(account.requests, 2);
    assert.match(await p.innerText("#m-no"), lang === "ko" ? /계정/ : /deleted/i);
    assert.deepEqual(dialogs, ["confirm", "confirm", "confirm", "confirm"]);
    assert.deepEqual(await record(p), { alive: true });
  });
}

test("동기화 목록만 저장하지 못하면 기록 자체는 저장하고 목록만 재시도한다", async t => {
  const { p, dialogs } = await openApp(t);
  await p.evaluate(() => { window.block = "memento.sync"; });
  await p.fill("#f-one", "한 줄");
  await warning(p).waitFor();
  assert.match(await warning(p).innerText(), /동기화/);
  assert.equal((await record(p)).one, "한 줄");
  await p.evaluate(() => { window.block = null; });
  await p.click("#notice-action");
  await warning(p).waitFor({ state: "hidden" });
  assert.equal(await p.evaluate(d => JSON.parse(localStorage.getItem("memento.sync")).dirty["d:" + d], day), 1);
  assert.deepEqual(dialogs, []);
});

test("백업을 읽어도 저장에 실패한 상태에서는 성공으로 표시하지 않는다", async t => {
  const { p, dialogs } = await openApp(t);
  await settings(p);
  await p.evaluate(() => { window.block = "memento.v1"; });
  await p.setInputFiles("#importFile", file("backup.json", JSON.stringify({ settings: {}, days: { [day]: { diary: "새 일기" } } })));
  await warning(p).waitFor();
  assert.match(await warning(p).innerText(), /저장/);
  assert.doesNotMatch(await p.textContent("#m-no"), /불러왔/);
  assert.equal((await record(p)).diary, undefined);
  await p.evaluate(() => { window.block = null; });
  await p.click("#notice-action");
  await warning(p).waitFor({ state: "hidden" });
  assert.equal((await record(p)).diary, "새 일기");
  assert.deepEqual(dialogs, ["confirm"]);
});

for (const lang of ["ko", "en"]) for (const [width, height] of [[390, 844], [632, 840]]) {
  test(`${lang} ${width}×${height} 알림·로그인 양식과 긴 경고가 한 화면에 보인다`, async t => {
    const { p } = await openApp(t, { width, height, lang, phone: true });
    await settings(p);
    await p.click("[data-act=login-open]");
    await p.fill("#f-email", "example@haru.test");
    await p.fill("#f-pass", "sample-only");
    await p.setInputFiles("#importMd", file(day + ".txt", "가".repeat(5001)));
    await warning(p).filter({ hasText: /5,000/ }).waitFor();
    assert.equal(await p.inputValue("#f-pass"), "sample-only");
    assert.ok(await p.locator("#phone-reminders").isVisible());
    const sizes = await p.evaluate(() => {
      const find = s => document.querySelector(s);
      const rect = s => find(s).getBoundingClientRect();
      const header = find("header.top"), view = find("#view");
      return {
        views: [view.scrollHeight - view.clientHeight, view.scrollWidth - view.clientWidth],
        header: header.scrollWidth - header.clientWidth,
        overlap: rect("#m-alert").right - rect("#notice-action").left,
        lastRow: rect(".set-foot").bottom - rect("#tabs").top,
        target: rect("#notice-action").height,
      };
    });
    assert.ok(sizes.views.every(d => d <= 1) && sizes.header <= 1 && sizes.overlap <= 0 &&
      sizes.lastRow <= 1 && sizes.target >= 44, JSON.stringify(sizes));
    await p.click("#notice-action");
    assert.equal(await p.inputValue("#f-email"), "example@haru.test");
  });
}
