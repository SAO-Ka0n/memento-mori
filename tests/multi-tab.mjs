// node tests/multi-tab.mjs [--webkit]
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, test } from "node:test";
import { chromium, webkit } from "playwright-core";

const html = await readFile(new URL("../index.html", import.meta.url));
const browser = process.argv.includes("--webkit") ? await webkit.launch() : await chromium.launch({ channel: "msedge" });
after(() => browser.close());
const url = "https://haru.test/", day = "2026-12-13";
const seed = {
  v: 1, settings: { birth: "1992-05-14" }, days: { [day]: { alive: true, one: "원래 목표" } },
  weeks: { "2026-12-07": { g1: "원고", x1: true } },
};
const snapshot = p => p.evaluate(() => JSON.parse(localStorage.getItem("memento.v1")));
async function pages(t, { lang = "ko", locks = true, database = true } = {}) {
  const ctx = await browser.newContext({ timezoneId: "Asia/Seoul", serviceWorkers: "block", viewport: { width: 390, height: 844 } });
  const errors = [];
  ctx.setDefaultTimeout(6000);
  t.after(async () => { await ctx.close(); assert.deepEqual(errors, []); });
  await ctx.route("**/*", async r => {
    const u = new URL(r.request().url());
    if (u.href === url) return r.fulfill({ contentType: "text/html; charset=utf-8", body: html });
    if (u.origin + "/" === url && /^\/fonts\/[\w.-]+\.woff2$/.test(u.pathname))
      return r.fulfill({ contentType: "font/woff2", body: await readFile(new URL(".." + u.pathname, import.meta.url)) });
    return r.abort();
  });
  await ctx.clock.setFixedTime(new Date(day + "T11:00:00+09:00"));
  await ctx.addInitScript(({ seed, lang, locks, database }) => {
    if (location.origin !== "https://haru.test") return;
    if (!locks) Object.defineProperty(navigator, "locks", { value: undefined });
    if (!database) Object.defineProperty(window, "indexedDB", { value: undefined });
    if (!localStorage.getItem("memento.v1")) {
      localStorage.setItem("memento.lang", lang);
      localStorage.setItem("memento.v1", JSON.stringify(seed));
    }
  }, { seed, lang, locks, database });
  const open = async () => {
    const p = await ctx.newPage();
    p.on("pageerror", e => errors.push(e.message));
    p.on("dialog", async d => { errors.push(d.type()); await d.dismiss(); });
    await p.goto(url);
    await p.evaluate(() => document.fonts.ready);
    return p;
  };
  const a = await open(), b = await open();
  return { a, b, open };
}

const oneSaved = (p, value) => p.waitForFunction(([day, value]) =>
  JSON.parse(localStorage.getItem("memento.v1")).days[day].one === value, [day, value]);
const conflict = p => p.locator("#notice-other");
const sameField = async (a, b) => {
  await b.focus("#f-one");
  await a.fill("#f-one", "먼저 저장");
  await oneSaved(a, "먼저 저장");
  await b.fill("#f-one", "이 탭의 초안");
  await conflict(b).waitFor();
  assert.equal((await snapshot(b)).days[day].one, "먼저 저장");
  assert.equal(await b.inputValue("#f-one"), "이 탭의 초안");
};

for (const [database, locks] of [[true, true], [false, true], [false, false]]) {
  test(`두 탭의 일기와 목표가 함께 남는다 · IndexedDB ${database}, Web Locks ${locks}`, async t => {
    const { a, b } = await pages(t, { locks, database });
    await b.focus("#f-one");
    await a.click("#tabs [data-tab=archive]");
    await a.fill("#f-diary", "먼저 쓴 일기");
    await a.waitForFunction(d => JSON.parse(localStorage.getItem("memento.v1")).days[d].diary, day);
    await b.fill("#f-one", "두 번째 목표");
    await oneSaved(b, "두 번째 목표");
    await oneSaved(a, "두 번째 목표");
    const saved = (await snapshot(a)).days[day];
    assert.equal(saved.diary, "먼저 쓴 일기");
    assert.equal(saved.one, "두 번째 목표");
    assert.equal(await conflict(b).isVisible(), false);
  });
}

test("동시에 다른 칸에 입력해도 같은 날의 두 칸과 수정 시각이 모두 남는다", async t => {
  const { a, b } = await pages(t);
  assert.equal(await a.evaluate(() => !!navigator.locks), true);
  for (let i = 1; i <= 8; i++) {
    await Promise.all([a.fill("#f-one", "목표 " + i), b.fill("#f-thanks", "감사 " + i)]);
    await a.waitForFunction(([d, n]) => {
      const o = JSON.parse(localStorage.getItem("memento.v1")).days[d];
      return o.one === "목표 " + n && o.thanks === "감사 " + n;
    }, [day, i]);
  }
  const times = (await snapshot(a)).t["d:" + day];
  assert.ok(times.one && times.thanks);
});

test("같은 칸은 결정 전까지 저장본과 초안을 보존하고 새로고침 후에도 선택할 수 있다", async t => {
  const { a, b } = await pages(t);
  await sameField(a, b);
  await b.reload();
  await conflict(b).waitFor();
  assert.equal(await b.inputValue("#f-one"), "이 탭의 초안");
  await b.click("#notice-action");
  await oneSaved(b, "이 탭의 초안");
  await conflict(b).waitFor({ state: "hidden" });
  assert.ok((await snapshot(b)).t["d:" + day].one > Date.parse("2026-12-13T11:00:00+09:00"));
});

test("다른 탭을 선택해도 충돌하지 않은 내 입력은 남는다", async t => {
  const { a, b } = await pages(t, { lang: "en" });
  await sameField(a, b);
  await b.fill("#f-thanks", "두 번째 칸");
  await b.click("#notice-other");
  await conflict(b).waitFor({ state: "hidden" });
  assert.equal((await snapshot(b)).days[day].thanks, "두 번째 칸");
  assert.equal(await b.inputValue("#f-one"), "먼저 저장");
  assert.equal((await snapshot(b)).days[day].one, "먼저 저장");
});

test("선택하는 동안 상대가 다시 수정하면 새 저장본을 덮기 전에 다시 알린다", async t => {
  const { a, b } = await pages(t);
  await sameField(a, b);
  await a.fill("#f-one", "다시 수정");
  await oneSaved(a, "다시 수정");
  await b.click("#notice-action");
  await b.locator("#m-alert").filter({ hasText: /다시|또/ }).waitFor();
  assert.equal((await snapshot(b)).days[day].one, "다시 수정");
  await b.click("#notice-other");
  await conflict(b).waitFor({ state: "hidden" });
  assert.equal(await b.inputValue("#f-one"), "다시 수정");
});

test("삭제와 수정이 충돌하면 남긴 주간 목표의 완료 표시도 함께 지킨다", async t => {
  const { a, b } = await pages(t);
  for (const p of [a, b]) await p.click("#tabs [data-tab=goals]");
  const slot = 'input[data-goal="w:2026-12-07"][data-slot="1"]';
  await b.focus(slot);
  await a.fill(slot, "수정한 원고");
  await a.waitForFunction(() => JSON.parse(localStorage.getItem("memento.v1")).weeks["2026-12-07"].g1 === "수정한 원고");
  await b.fill(slot, "");
  await conflict(b).waitFor();
  await b.click("#notice-other");
  await conflict(b).waitFor({ state: "hidden" });
  assert.deepEqual((await snapshot(b)).weeks["2026-12-07"], { g1: "수정한 원고", x1: true });
});

test("두 탭에서 같은 칸을 동시에 써도 한 쪽이 확인받기 전에는 저장본을 덮지 않는다", async t => {
  const { a, b } = await pages(t);
  await Promise.all([a.focus("#f-one"), b.focus("#f-one")]);
  await Promise.all([a.fill("#f-one", "A의 초안"), b.fill("#f-one", "B의 초안")]);
  const chosen = await Promise.any([a, b].map(async p => {
    await conflict(p).waitFor();
    return p;
  }));
  const first = chosen === b ? a : b;
  const kept = first === a ? "A의 초안" : "B의 초안";
  const draft = chosen === a ? "A의 초안" : "B의 초안";
  assert.equal((await snapshot(first)).days[day].one, kept);
  assert.equal(await chosen.inputValue("#f-one"), draft);
  await chosen.click("#notice-action");
  await oneSaved(first, draft);
  assert.equal(await conflict(first).isVisible(), false);
});

test("옆 칸 저장 뒤에도 이 탭 화면에 남은 오래된 칸을 고치면 확인한다", async t => {
  const { a, b } = await pages(t);
  await b.focus("#f-thanks");
  await a.fill("#f-one", "바뀐 값");
  await oneSaved(a, "바뀐 값");
  await b.fill("#f-thanks", "산책");
  await b.waitForFunction(d => JSON.parse(localStorage.getItem("memento.v1")).days[d].thanks === "산책", day);
  assert.equal(await b.inputValue("#f-one"), "원래 목표");
  await b.fill("#f-one", "뒤늦은 메모");
  await conflict(b).waitFor();
  await b.click("#notice-other");
  await conflict(b).waitFor({ state: "hidden" });
  const saved = (await snapshot(b)).days[day];
  assert.deepEqual([saved.one, saved.thanks], ["바뀐 값", "산책"]);
});

test("서로 다른 날짜 단위의 전송 대기 표시도 함께 남는다", async t => {
  const { a, b } = await pages(t);
  await b.click("#tabs [data-tab=goals]");
  const slot = 'input[data-goal="w:2026-12-07"][data-slot="1"]';
  await Promise.all([a.focus("#f-one"), b.focus(slot)]);
  await Promise.all([a.fill("#f-one", "오늘 목표"), b.fill(slot, "주간 목표")]);
  for (const p of [a, b]) {
    await p.waitForFunction(d => {
      const v = JSON.parse(localStorage.getItem("memento.v1"));
      return v.days[d].one === "오늘 목표" && v.weeks["2026-12-07"].g1 === "주간 목표";
    }, day);
    assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.getItem("memento.sync")).dirty),
      { ["d:" + day]: 1, "w:2026-12-07": 1 });
  }
});

test("저장 차례를 기다리다가 바로 창을 닫아도 남은 입력을 한 번만 복구한다", async t => {
  const { a, b, open } = await pages(t);
  await a.evaluate(() => new Promise((resolve, reject) => {
    const req = indexedDB.open("memento.v1.writer");
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const tx = req.result.transaction("meta", "readwrite");
      tx.oncomplete = () => req.result.close();
      const hold = () => {
        const read = tx.objectStore("meta").get("rev");
        read.onsuccess = () => {
          resolve();
          if (!window.releaseWrite) hold();
        };
      };
      hold();
    };
  }));
  try {
    await b.fill("#f-one", "쓰다 닫은 메모");
    assert.equal((await snapshot(b)).days[day].one, "원래 목표");
    await b.close();
    const c = await open();
    assert.equal(await c.inputValue("#f-one"), "쓰다 닫은 메모");
    await c.fill("#f-one", "복구 도중 더 쓴 글");
    await c.close();
    const d = await open();
    assert.equal(await d.inputValue("#f-one"), "복구 도중 더 쓴 글");
    await a.evaluate(() => { window.releaseWrite = true; });
    await oneSaved(d, "복구 도중 더 쓴 글");
    await d.waitForFunction(() => !Object.keys(localStorage).some(k => k.startsWith("memento.v1.writing.")));
    const committed = await snapshot(d);
    await d.reload();
    assert.deepEqual(await snapshot(d), committed);
    assert.equal(await conflict(d).isVisible(), false);
  } finally {
    await a.evaluate(() => { window.releaseWrite = true; });
  }
});

test("예전 앱이 저장 번호를 지워도 확인을 거쳐 그 기록 위에서 계속 쓸 수 있다", async t => {
  const { a, b } = await pages(t);
  await b.close();
  await a.fill("#f-one", "기준 기록");
  await oneSaved(a, "기준 기록");
  const previous = await snapshot(a);
  await a.evaluate(day => {
    const data = JSON.parse(localStorage.getItem("memento.v1"));
    delete data.rev;
    data.days[day].diary = "이전 버전에서 쓴 일기";
    localStorage.setItem("memento.v1", JSON.stringify(data));
  }, day);
  await a.reload();
  await a.fill("#f-one", "이어 쓴 목표");
  await a.locator("#m-alert").filter({ hasText: "예전 저장본" }).waitFor();
  assert.equal((await snapshot(a)).days[day].one, "기준 기록");
  await a.click("#notice-action");
  await oneSaved(a, "이어 쓴 목표");
  const result = await snapshot(a);
  assert.equal(result.days[day].diary, "이전 버전에서 쓴 일기");
  assert.ok(result.rev > previous.rev);
  await a.reload();
  assert.equal(await a.inputValue("#f-one"), "이어 쓴 목표");
});

test("임시 기록 때문에 본문 공간이 부족하면 초안을 옮겨 한 번 더 저장한다", async t => {
  const { a, b } = await pages(t);
  await b.close();
  await a.evaluate(() => {
    const set = Storage.prototype.setItem;
    window.attempts = 0;
    Storage.prototype.setItem = function (key, value) {
      if (key === "memento.v1") {
        window.attempts++;
        if (Object.keys(localStorage).some(k => k.startsWith("memento.v1.writing.")))
          throw new DOMException("test", "QuotaExceededError");
      }
      return set.call(this, key, value);
    };
  });
  await a.fill("#f-one", "적은 공간에도 보존");
  await oneSaved(a, "적은 공간에도 보존");
  assert.equal(await a.evaluate(() => window.attempts), 2);
  assert.equal(await a.locator("#m-alert").isVisible(), false);
  assert.equal(await a.evaluate(() => sessionStorage.getItem("memento.v1.draft")), null);
});
