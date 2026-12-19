// node tests/reminders.mjs [--webkit]
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, test } from "node:test";
import { chromium, webkit } from "playwright-core";

const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
const browser = process.argv.includes("--webkit") ? await webkit.launch() : await chromium.launch({ channel: "msedge" });
after(() => browser.close());
const origin = "https://haru.test/";
const action = name => `[data-act="reminder-${name}"]`;
const settings = p => p.click('#tabs [data-tab="settings"]');
const fields = p => Promise.all(["#f-ram", "#f-rpm", "#f-rn"].map(id => p.inputValue(id)));

async function openApp(t, { lang = "ko", native = true, hash = "", hour = "11" } = {}) {
  const p = await browser.newPage({ timezoneId: "Asia/Seoul", serviceWorkers: "block", viewport: { width: 390, height: 844 } });
  const errors = [], calls = [];
  p.on("pageerror", e => errors.push(e.message));
  t.after(async () => { await p.close(); assert.deepEqual(errors, []); });
  await p.route("**/*", async r => {
    const url = new URL(r.request().url());
    if (url.origin + url.pathname === origin) return r.fulfill({ contentType: "text/html; charset=utf-8", body: html });
    if (url.origin + "/" === origin && /^\/fonts\/[\w.-]+\.woff2$/.test(url.pathname))
      return r.fulfill({ contentType: "font/woff2", body: await readFile(new URL(".." + url.pathname, import.meta.url)) });
    return r.abort();
  });
  await p.clock.setFixedTime(new Date(`2026-12-13T${hour}:00:00+09:00`));
  const device = { status: "off", enabled: false };
  if (native) await p.exposeFunction("sendReminder", text => {
    const { action, plan } = JSON.parse(text);
    calls.push({ action, plan });
    if (action === "apply" && !["denied", "failed"].includes(device.status)) {
      const { am, pm, n, lang } = plan;
      Object.assign(device, { status: "on", enabled: true, plan: { am, pm, n, lang } });
    }
    if (action === "disable") Object.assign(device, { status: "off", enabled: false });
    return { ...device };
  });
  await p.addInitScript(({ lang, native }) => {
    if (!localStorage.getItem("memento.v1")) {
      localStorage.setItem("memento.lang", lang);
      localStorage.setItem("memento.v1", JSON.stringify({
        v: 1, settings: { birth: "1992-05-14" }, weeks: {},
        days: { "2026-12-13": { alive: true, one: "비공개 목표", diary: "비공개 일기" } },
      }));
    }
    if (native) window.webkit = { messageHandlers: { reminders: { postMessage: text => window.sendReminder(text) } } };
  }, { lang, native });
  await p.goto(origin + hash);
  return { p, device, calls };
}

async function status(p, pattern) {
  await p.waitForFunction(source => new RegExp(source, "i").test(document.querySelector("#reminder-status")?.innerText || ""), pattern.source);
  await p.locator("#reminder-status").waitFor();
}

test("켜기 전에는 상태만 조회하고 변경한 시간과 질문 0회를 꺼도 보존한다", async t => {
  const { p, calls } = await openApp(t);
  await settings(p);
  await status(p, /캘린더/);
  assert.ok(calls.length && calls.every(c => c.action === "status"));
  assert.deepEqual(await fields(p), ["08:00", "22:00", "4"]);
  await p.click(action("apply"));
  await p.locator(action("disable")).waitFor();
  const plan = calls.find(c => c.action === "apply").plan;
  assert.deepEqual([plan.am, plan.pm, plan.n, plan.lang], ["08:00", "22:00", 4, "ko"]);
  assert.equal(plan.questions.length, 6);
  assert.equal(plan.questions[2], "지금 '이대로 가면' 쪽인가, '바라는 삶' 쪽인가?");
  for (const text of [plan.morning, plan.night, ...plan.questions]) assert.match(text, /[가-힣]/);
  assert.doesNotMatch(JSON.stringify(calls), /비공개/);
  await p.fill("#f-ram", "09:15");
  await p.fill("#f-rpm", "23:45");
  await p.selectOption("#f-rn", "0");
  await p.click(action("apply"));
  await status(p, /예약됨/);
  const applied = calls.filter(c => c.action === "apply").map(c => c.plan);
  assert.deepEqual(applied.map(({ am, pm, n }) => [am, pm, n]), [["08:00", "22:00", 4], ["09:15", "23:45", 0]]);
  await p.reload();
  await settings(p);
  await p.locator(action("disable")).waitFor();
  assert.deepEqual(await fields(p), ["09:15", "23:45", "0"]);
  await p.click(action("disable"));
  await status(p, /캘린더/);
  assert.ok(calls.some(c => c.action === "disable"));
  await p.reload();
  await settings(p);
  await status(p, /캘린더/);
  assert.deepEqual(await fields(p), ["09:15", "23:45", "0"]);
});

for (const lang of ["ko", "en"]) test(`${lang} 권한 거절 후 설정에서 복귀하고 실패 뒤 다시 켠다`, async t => {
  const { p, calls, device } = await openApp(t, { lang });
  await settings(p);
  const off = lang === "ko" ? /캘린더/ : /calendar/;
  await status(p, off);
  device.status = "denied";
  await p.click(action("apply"));
  await status(p, lang === "ko" ? /권한|허용|설정/ : /allow|permission|settings/);
  await p.click(action("settings"));
  await p.locator(action("settings")).waitFor();
  assert.ok(calls.some(c => c.action === "settings"));
  device.status = "off";
  await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await status(p, off);
  device.status = "failed";
  await p.click(action("apply"));
  await status(p, lang === "ko" ? /실패|못|오류|다시/ : /fail|could not|couldn|unable|try again/);
  device.status = "off";
  await p.click(action("status"));
  await status(p, off);
  await p.click(action("apply"));
  await status(p, lang === "ko" ? /켜|켬|예약/ : /\bon\b|scheduled/);
  assert.equal(device.plan.lang, lang);
});

test("영어 설정에서 알림 오류와 가입 양식을 함께 보여도 화면이 잘리지 않는다", async t => {
  const { p, device } = await openApp(t, { lang: "en" });
  await p.setViewportSize({ width: 632, height: 840 });
  await p.evaluate(() => document.fonts.ready);
  await settings(p);
  await p.click(action("apply"));
  await p.locator(action("disable")).waitFor();
  await p.selectOption("#f-rn", "2");
  device.status = "failed";
  await p.click(action("apply"));
  await status(p, /could not/);
  await p.click('[data-act="login-open"]');
  await p.locator("#f-email").waitFor();
  const overflow = await p.locator("main").evaluate(el => [
    el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight, el.scrollLeft,
  ]);
  assert.deepEqual(overflow, [0, 0, 0]);
});

test("일반 웹은 캘린더 파일을 내려받는다", async t => {
  const { p } = await openApp(t, { native: false });
  await settings(p);
  assert.equal(await p.locator(action("apply")).isVisible(), false);
  const [download] = await Promise.all([p.waitForEvent("download"), p.click('[data-act="remind-ics"]')]);
  assert.equal(download.suggestedFilename(), "haru-reminders.ics");
  assert.match(await readFile(await download.path(), "utf8"), /BEGIN:VALARM/);
});

for (const [hash, field, hour] of [["#morning", "#f-one", "22"], ["#night", "#f-diary", "09"], ["#now=2", "#f-now", "14"]]) {
  test(`${hash} 첫 실행과 열린 앱에서 해당 기록으로 이동한다`, async t => {
    const { p } = await openApp(t, { hash, hour });
    for (const warm of [false, true]) {
      if (warm) {
        const other = field === "#f-now" ? "#night" : "#now=2";
        await p.evaluate(value => { location.hash = value; }, other);
        await p.locator(other === "#night" ? "#f-diary" : "#f-now").waitFor();
        await p.evaluate(value => { location.hash = value; }, hash);
      }
      await p.locator(field).waitFor();
      if (field === "#f-now") assert.equal(await p.innerText(".now-q"), "지금 '이대로 가면' 쪽인가, '바라는 삶' 쪽인가?");
      if (field === "#f-diary") assert.equal(await p.inputValue(field), "비공개 일기");
    }
  });
}
