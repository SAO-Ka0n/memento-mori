// node tests/widget-bridge.mjs [--webkit]  (playwright-core + Edge 또는 WebKit)
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, test } from "node:test";
import { chromium, webkit } from "playwright-core";

const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
const browser = process.argv.includes("--webkit") ? await webkit.launch() : await chromium.launch({ channel: "msedge" });
after(() => browser.close());

const sunday = {
  date: "2026-12-13", week: "2026-12-07", one: "초안", oneDone: false,
  goals: [{ text: "이번 주", done: true }], lang: "ko",
};

async function openApp(t, bridge = true) {
  const p = await browser.newPage({ timezoneId: "Asia/Seoul", serviceWorkers: "block", viewport: { width: 390, height: 844 } });
  t.after(() => p.close());
  const errors = [];
  p.on("pageerror", e => errors.push(e.message));
  t.after(() => assert.deepEqual(errors, []));
  await p.route("**/*", r => r.request().isNavigationRequest()
    ? r.fulfill({ contentType: "text/html; charset=utf-8", body: html }) : r.abort());
  await p.clock.setFixedTime(new Date("2026-12-13T11:00:00+09:00"));
  await p.addInitScript(enabled => {
    localStorage.setItem("memento.lang", "ko");
    localStorage.setItem("memento.v1", JSON.stringify({
      v: 1, settings: { birth: "1992-05-14" },
      days: {
        "2026-12-13": { alive: true, one: "초안", diary: "비공개" },
        "2026-12-14": { alive: true, one: "새 원고", oneDone: true },
      },
      weeks: { "2026-12-07": { g2: "이번 주", x2: true }, "2026-12-14": { g1: "다음 주" } },
    }));
    window.messages = [];
    if (enabled) window.webkit = { messageHandlers: { widget: {
      postMessage(text) { window.messages.push(JSON.parse(text)); },
    } } };
  }, bridge);
  await p.goto("https://haru.test/");
  return p;
}

test("첫 실행과 이번 주 목표 편집·삭제에는 목표와 완료 상태만 보낸다", async t => {
  const p = await openApp(t);
  assert.deepEqual(await p.evaluate(() => window.messages), [sunday]);
  await p.click('#tabs [data-tab="goals"]');
  const field = p.locator('input[data-goal="w:2026-12-07"][data-slot="2"]');
  await field.fill(" 고친 목표 ");
  await p.waitForFunction(() => window.messages.length === 2);
  assert.deepEqual(await p.evaluate(() => window.messages.at(-1)), { ...sunday, goals: [{ text: "고친 목표", done: true }] });
  await field.fill("");
  await p.waitForFunction(() => window.messages.length === 3);
  assert.deepEqual(await p.evaluate(() => window.messages.at(-1)), { ...sunday, goals: [] });
});

test("입력 직후 타이머가 멈춰도 마지막 글자까지 전달된다", async t => {
  const p = await openApp(t);
  const last = await p.locator("#f-one").evaluate(input => {
    input.value = "마지막 글자";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    return window.messages.at(-1);
  });
  assert.deepEqual(last, { ...sunday, one: "마지막 글자" });
});

test("월요일 새벽 앱 복귀 때 4시를 기준으로 하루와 주를 다시 계산한다", async t => {
  const p = await openApp(t);
  const visibility = hidden => p.evaluate(value => {
    Object.defineProperty(document, "hidden", { configurable: true, value });
    document.dispatchEvent(new Event("visibilitychange"));
    return window.messages;
  }, hidden);
  assert.deepEqual(await visibility(true), [sunday]);
  await p.clock.setFixedTime(new Date("2026-12-14T03:59:59+09:00"));
  assert.deepEqual(await visibility(false), [sunday, sunday]);
  await visibility(true);
  await p.clock.setFixedTime(new Date("2026-12-14T04:00:00+09:00"));
  assert.deepEqual(await visibility(false), [sunday, sunday, {
    date: "2026-12-14", week: "2026-12-14", one: "새 원고", oneDone: true,
    goals: [{ text: "다음 주", done: false }], lang: "ko",
  }]);
});

test("일반 브라우저에서는 위젯 없이 기존 방식으로 저장한다", async t => {
  const p = await openApp(t, false);
  await p.fill("#f-one", "웹에서 입력");
  await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  assert.deepEqual(await p.evaluate(() => window.messages), []);
  await p.waitForFunction(() => JSON.parse(localStorage.getItem("memento.v1")).days["2026-12-13"].one === "웹에서 입력");
  assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem("memento.v1")).days["2026-12-13"].one), "웹에서 입력");
});

test("브리지 오류가 나도 로컬 저장과 동기화 대기 기록을 보존하고 복귀 때 다시 보낸다", async t => {
  const p = await openApp(t);
  const errors = [];
  p.on("console", m => { if (m.text().startsWith("Widget postMessage failed")) errors.push(m.text()); });
  await p.evaluate(() => {
    window.webkit.messageHandlers.widget.postMessage = () => { throw new Error("unavailable"); };
  });
  await p.fill("#f-one", "전송 재개");
  await p.waitForFunction(() => JSON.parse(localStorage.getItem("memento.sync"))?.dirty["d:2026-12-13"] === 1);
  assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem("memento.v1")).days["2026-12-13"].one), "전송 재개");
  assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem("memento.sync")).dirty["d:2026-12-13"]), 1);
  assert.equal(errors.length, 1);
  const sent = await p.evaluate(() => {
    window.webkit.messageHandlers.widget = { postMessage(text) { window.messages.push(JSON.parse(text)); } };
    document.dispatchEvent(new Event("visibilitychange"));
    return window.messages;
  });
  assert.deepEqual(sent, [sunday, { ...sunday, one: "전송 재개" }]);
});
