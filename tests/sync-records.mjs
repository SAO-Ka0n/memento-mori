// node tests/sync-records.mjs [--webkit]
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, test } from "node:test";
import { chromium, webkit } from "playwright-core";

const html = await readFile(new URL("../index.html", import.meta.url));
const browser = process.argv.includes("--webkit") ? await webkit.launch() : await chromium.launch({ channel: "msedge" });
after(() => browser.close());
const url = "https://haru.test/", day = "2026-12-13", key = "d:" + day;
const cursor = "2026-12-13T02:11:00.000Z";
const row = { key, data: { v: { diary: "서버에 쓴 일기" }, t: { diary: 99 } }, updated_at: cursor };
const stored = p => p.evaluate(() => ({
  record: JSON.parse(localStorage.getItem("memento.v1")),
  sync: JSON.parse(localStorage.getItem("memento.sync")),
}));

async function setup(t, { pending = false, blocked = false, pause = false } = {}) {
  const ctx = await browser.newContext({ serviceWorkers: "block", timezoneId: "Asia/Seoul", viewport: { width: 390, height: 844 } });
  ctx.setDefaultTimeout(8000);
  const errors = [], uploads = [];
  let release, signal;
  const paused = new Promise(resolve => { release = resolve; });
  const received = new Promise(resolve => { signal = resolve; });
  const server = { rows: [row], uploads, received, release, pause };
  t.after(async () => { release(); await ctx.close(); assert.deepEqual(errors, []); });
  ctx.on("weberror", err => errors.push(err.error().message));
  ctx.on("dialog", async d => { errors.push(d.type()); await d.dismiss(); });
  await ctx.clock.setFixedTime(new Date(day + "T11:00:00+09:00"));
  await ctx.addInitScript(({ pending, blocked, day, key }) => {
    if (location.origin !== "https://haru.test") return;
    if (!localStorage.getItem("memento.v1")) {
      localStorage.setItem("memento.lang", "ko");
      localStorage.setItem("memento.v1", JSON.stringify({ v: 1, settings: { birth: "1992-05-14" },
        days: { [day]: { alive: true, one: "처음 목표" } }, t: { [key]: { one: 41, alive: 1 } } }));
      localStorage.setItem("memento.sync", JSON.stringify({ cursor: "", dirty: pending ? { [key]: 1 } : {} }));
      localStorage.setItem("memento.auth", JSON.stringify({ uid: "test-user", expires_at: 2e12, access_token: "fixture" }));
    }
    const set = Storage.prototype.setItem;
    window.blocked = blocked;
    Storage.prototype.setItem = function (k, value) {
      if (window.blocked && k === "memento.v1") throw new DOMException("test", "QuotaExceededError");
      return set.call(this, k, value);
    };
  }, { pending, blocked, day, key });
  await ctx.route("**/*", async route => {
    const req = route.request(), u = new URL(req.url());
    if (req.url() === url) return route.fulfill({ contentType: "text/html; charset=utf-8", body: html });
    if (u.host === "haru.test" && /^\/fonts\/[\w.-]+\.woff2$/.test(u.pathname))
      return route.fulfill({ contentType: "font/woff2", body: await readFile(new URL(".." + u.pathname, import.meta.url)) });
    const headers = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Access-Control-Allow-Methods": "GET, POST" };
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (u.pathname === "/rest/v1/profiles") return route.fulfill({ json: [{ plan: "pro" }], headers });
    if (u.pathname === "/rest/v1/rpc/merge_entries") {
      uploads.push(...req.postDataJSON().items);
      signal();
      if (server.pause) await paused;
      return route.fulfill({ json: {}, headers });
    }
    if (u.pathname === "/rest/v1/entries") return route.fulfill({ json: server.rows, headers });
    return route.abort();
  });
  const open = async () => {
    const p = await ctx.newPage();
    await p.goto(url);
    await p.evaluate(() => document.fonts.ready);
    return p;
  };
  const p = await open();
  return { p, server, open };
}
const synced = p => p.waitForFunction(cursor => JSON.parse(localStorage.getItem("memento.sync")).cursor === cursor, cursor);
const settings = p => p.click("#tabs [data-tab=settings]");
async function uploaded(server) {
  let timer;
  try {
    await Promise.race([server.received, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error("수정한 칸을 보내지 않았습니다")), 8000);
    })]);
  } finally { clearTimeout(timer); }
}

test("원격 변경만 와도 다시 열 때까지 저장하고, 전송이 끝난 칸은 대기 목록에서 뺀다", async t => {
  const { p, server } = await setup(t, { pending: true });
  await synced(p);
  const { record, sync } = await stored(p);
  assert.equal(record.days[day].diary, row.data.v.diary);
  assert.equal(record.t[key].diary, 99);
  assert.deepEqual(sync.dirty, {});
  assert.equal(server.uploads.length, 1);
  assert.equal(server.uploads[0].v.one, "처음 목표");
  server.rows = [];
  await p.reload();
  await p.click("#tabs [data-tab=archive]");
  assert.equal(await p.inputValue("#f-diary"), row.data.v.diary);
  assert.equal(server.uploads.length, 1);
});

test("응답을 기다리는 동안 바뀐 목표는 일기와 합치고 다음 전송 대상으로 남긴다", async t => {
  const { p, server } = await setup(t, { pending: true, pause: true });
  await uploaded(server);
  await p.fill("#f-one", "새로 쓴 목표");
  await p.waitForFunction(d => JSON.parse(localStorage.getItem("memento.v1")).days[d].one === "새로 쓴 목표", day);
  server.pause = false;
  server.release();
  await synced(p);
  const { record, sync } = await stored(p);
  assert.equal(record.days[day].one, "새로 쓴 목표");
  assert.equal(record.days[day].diary, row.data.v.diary);
  assert.equal(sync.dirty[key], 1);
  await settings(p);
  await p.click("[data-act=sync-now]");
  await p.waitForFunction(k => !JSON.parse(localStorage.getItem("memento.sync")).dirty[k], key);
  assert.equal(server.uploads.at(-1).v.one, "새로 쓴 목표");
});

test("저장할 수 없는 원격 기록은 수신 완료로 처리하지 않고 다시 받는다", async t => {
  const { p } = await setup(t, { blocked: true });
  await p.locator("#m-alert").filter({ hasText: /저장/ }).waitFor();
  assert.equal((await stored(p)).sync.cursor, "");
  assert.equal((await stored(p)).record.days[day].diary, undefined);
  await p.evaluate(() => { window.blocked = false; });
  await settings(p);
  await p.click("[data-act=sync-now]");
  await synced(p);
  await p.locator("#m-alert").waitFor({ state: "hidden" });
  assert.equal((await stored(p)).record.days[day].diary, row.data.v.diary);
});

test("전송 중 로그아웃된 계정의 응답은 이 기기에 합치지 않는다", async t => {
  const { p, server } = await setup(t, { pending: true, pause: true });
  await uploaded(server);
  await p.evaluate(() => localStorage.removeItem("memento.auth"));
  const done = p.waitForResponse(res => res.url().endsWith("/rest/v1/rpc/merge_entries"));
  server.release();
  await done;
  await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal((await stored(p)).sync.cursor, "");
  assert.equal((await stored(p)).record.days[day].diary, undefined);
});
