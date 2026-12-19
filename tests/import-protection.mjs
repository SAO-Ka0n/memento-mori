// node tests/import-protection.mjs [--webkit]
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, test } from "node:test";
import { chromium, webkit } from "playwright-core";

const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
const browser = process.argv.includes("--webkit") ? await webkit.launch() : await chromium.launch({ channel: "msedge" });
after(() => browser.close());
const origin = "https://haru.test/";
const initial = {
  v: 1, settings: { birth: "1992-05-14" },
  days: { "2026-12-13": { diary: "기존 기록" } },
  weeks: { "2026-12-07": { g1: "기존 주", g2: "동일", g3: "체크만" } },
  months: { "2026-12": { project: "기존 월" } },
  years: { "2026": { g1: "기존 연" } },
};
const saved = p => p.evaluate(() => JSON.parse(localStorage.getItem("memento.v1")));

async function openApp(t, lang) {
  const p = await browser.newPage({ timezoneId: "Asia/Seoul", serviceWorkers: "block" });
  const errors = [];
  p.on("pageerror", e => errors.push(e.message));
  t.after(async () => { await p.close(); assert.deepEqual(errors, []); });
  await p.route("**/*", async r => {
    const url = new URL(r.request().url());
    if (url.href === origin) return r.fulfill({ contentType: "text/html; charset=utf-8", body: html });
    if (url.origin + "/" === origin && /^\/fonts\/[\w.-]+\.woff2$/.test(url.pathname))
      return r.fulfill({ contentType: "font/woff2", body: await readFile(new URL(".." + url.pathname, import.meta.url)) });
    return r.abort();
  });
  await p.clock.setFixedTime(new Date("2026-12-13T11:00:00+09:00"));
  await p.addInitScript(({ initial, lang }) => {
    localStorage.setItem("memento.lang", lang);
    localStorage.setItem("memento.v1", JSON.stringify(initial));
  }, { initial, lang });
  await p.goto(origin);
  await p.click('#tabs [data-tab="settings"]');
  return p;
}

const file = (name, mimeType, text) => ({ name, mimeType, buffer: Buffer.from(text) });
const json = obj => file("entries.json", "application/json", JSON.stringify(obj));
const formats = {
  txt: (day, text, i) => file(`${day}-${i}.txt`, "text/plain", text),
  md: (day, text, i) => file(`entry-${i}.md`, "text/markdown", `---\ndate: ${day}\n---\n${text}`),
  Apple: (day, text, i) => file(`entry-${i}.html`, "text/html", `<div class="pageHeader">${day}</div><p class="p2">${text}</p>`),
};
function files(format, rows) {
  if (format === "Day One") return json({ entries: rows.map(([day, text]) => ({ creationDate: day + "T09:00:00Z", timeZone: "Asia/Seoul", text })) });
  if (format === "backup") return json({ v: 1, settings: {}, days: Object.fromEntries(rows.map(([day, diary]) => [day, { diary }])) });
  return rows.map(([day, text], i) => formats[format](day, text, i));
}

async function confirmImport(p, selector, payload, accept) {
  const dialog = p.waitForEvent("dialog", { timeout: 4000 }).then(async d => {
    const message = d.message();
    if (accept) await d.accept(); else await d.dismiss();
    assert.equal(d.type(), "confirm");
    return message;
  });
  const [message] = await Promise.all([dialog, p.setInputFiles(selector, payload)]);
  return message;
}

const day = "2026-12-11", other = "2026-12-12";
const first = "가".repeat(3000), second = "나".repeat(3000);
for (const [i, format] of [...Object.keys(formats), "Day One", "backup"].entries()) {
  const selector = format === "backup" ? "#importFile" : "#importMd";
  for (const combined of format === "backup" ? [false] : [false, true]) {
    const lang = (i + Number(combined)) % 2 ? "en" : "ko";
    test(`${format} ${lang} ${combined ? "같은 날 3000+3000" : "5001자"}이면 전체 가져오기를 중단한다`, async t => {
      const p = await openApp(t, lang);
      const rows = [[other, "먼저 읽은 정상 기록"], ...combined ? [[day, first], [day, second]] : [[day, "글".repeat(5001)]]];
      const dialogs = [];
      p.on("dialog", async d => { dialogs.push(d.message()); await d.dismiss(); });
      await p.setInputFiles(selector, files(format, rows));
      const alert = p.locator("#m-alert");
      await alert.waitFor({ timeout: 4000 });
      const message = await alert.innerText();
      assert.match(message, /5,?000/);
      assert.match(message, lang === "ko" ? /원본/ : /original|source/i);
      assert.deepEqual(dialogs, []);
      assert.deepEqual(await saved(p), initial);
    });
  }
  test(`${format} 5000자와 다른 날짜의 기록을 그대로 저장한다`, async t => {
    const p = await openApp(t, i % 2 ? "ko" : "en");
    const exact = "글".repeat(5000);
    await confirmImport(p, selector, files(format, [[day, exact], [other, second]]), true);
    await p.waitForFunction(day => JSON.parse(localStorage.getItem("memento.v1")).days[day], day, { timeout: 4000 });
    assert.deepEqual((await saved(p)).days, { ...initial.days, [day]: { diary: exact }, [other]: { diary: second } });
  });
}

for (const lang of ["ko", "en"]) test(`${lang} 달라지는 목표만 세고 취소와 승인 결과를 구분한다`, async t => {
  const p = await openApp(t, lang);
  const goals = {
    weeks: { "2026-12-07": { g1: "새 주", g2: "동일", g3: "체크만", x3: true } },
    months: { "2026-12": { project: "새 월" } },
    years: { "2026": { g1: "새 연" } },
  };
  const payload = json({ v: 1, settings: {}, days: {}, ...goals });
  const pattern = lang === "ko" ? /목표\s*3개/ : /\b3 goals\b/i;
  assert.match(await confirmImport(p, "#importFile", payload, false), pattern);
  assert.deepEqual(await saved(p), initial);
  assert.match(await confirmImport(p, "#importFile", payload, true), pattern);
  await p.waitForFunction(source => new RegExp(source, "i").test(document.querySelector("#m-no").innerText), pattern.source, { timeout: 4000 });
  assert.doesNotMatch(await p.innerText("#m-no"), /0일|\b0 days?\b/i);
  const result = await saved(p);
  assert.deepEqual(result.days, initial.days);
  for (const key of Object.keys(goals)) assert.deepEqual(result[key], goals[key]);
});
