// node tests/sync-notice.mjs [--webkit]  (playwright-core + Edge 또는 WebKit)
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, test } from "node:test";
import { chromium, webkit } from "playwright-core";

const html = await readFile(new URL("../index.html", import.meta.url));
const browser = process.argv.includes("--webkit") ? await webkit.launch() : await chromium.launch({ channel: "msedge" });
after(() => browser.close());

for (const lang of ["ko", "en"]) {
  const paid = lang === "ko" ? /유료/ : /\bpaid\b/i;
  const local = lang === "ko" ? /무료/ : /\bfree\b/i;
  const confirm = lang === "ko" ? /이메일.*인증.*로그인/ : /verify your email.*log in/i;
  const row = ".kv:has([data-act^=login])";
  async function settings(t) {
    const p = await browser.newPage({ serviceWorkers: "block", viewport: { width: 390, height: 844 } });
    t.after(() => p.close());
    const calls = [];
    await p.route("**/*", async r => {
      const req = r.request(), path = new URL(req.url()).pathname;
      if (req.isNavigationRequest()) return r.fulfill({ contentType: "text/html; charset=utf-8", body: html });
      if (path.startsWith("/fonts/")) return r.fulfill({ body: await readFile(new URL(".." + path, import.meta.url)), contentType: "font/woff2" });
      if (path === "/auth/v1/signup" && req.method() === "POST") {
        calls.push(path);
        return r.fulfill({ json: { id: "test-user" }, headers: { "Access-Control-Allow-Origin": "*" } });
      }
      return r.abort();
    });
    await p.addInitScript(l => localStorage.setItem("memento.lang", l), lang);
    await p.goto("https://haru.test/");
    await p.evaluate(() => document.fonts.ready);
    await p.click('#tabs [data-tab="settings"]');
    return { p, calls };
  }

  test(lang + " · 가입 전과 입력 오류 뒤에 유료 동기화 조건을 알린다", async t => {
    const { p, calls } = await settings(t);
    const text = () => p.locator(row).innerText();
    assert.match(await text(), paid);
    assert.match(await text(), local);
    await p.click('[data-act="login-open"]');
    assert.match(await text(), paid);
    assert.ok(await p.locator("main").evaluate(m => m.scrollLeft === 0 && m.scrollWidth <= m.clientWidth + 1), "설정 왼쪽 글자가 잘립니다");
    await p.click('[data-act="signup"]');
    assert.match(await text(), paid);
    assert.ok(await p.locator(".login small").innerText());
    assert.deepEqual(calls, []);
  });

  test(lang + " · 가입 응답에 세션이 없으면 이메일 인증 방법을 알린다", async t => {
    const { p, calls } = await settings(t);
    await p.click('[data-act="login-open"]');
    await p.fill("#f-email", "example@example.invalid");
    await p.fill("#f-pass", "test-only");
    await p.click('[data-act="signup"]');
    const message = p.locator(".login small");
    await message.filter({ hasText: /./ }).waitFor({ timeout: 5000 });
    assert.deepEqual(calls, ["/auth/v1/signup"]);
    assert.match(await message.innerText(), confirm);
    assert.doesNotMatch(await message.innerText(), /Supabase|Confirm email/i);
    assert.match(await p.locator(row).innerText(), paid);
    assert.equal(await p.evaluate(() => document.querySelector("main").scrollHeight - document.querySelector("main").clientHeight), 0);
  });
}
