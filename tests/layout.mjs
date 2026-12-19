// 화면 크기 점검: 기기 23가지 크기 × 한국어·영어 × 모든 화면(빈 기록·긴 기록)에서
// 본문이 넘치거나(세로) 화면 밖으로 삐져나오는지(가로) 잰다. 실패가 0이어야 한다.
// 실행: 저장소에서 `python -m http.server 8777` 을 띄운 뒤
//       npm i --no-save playwright-core && node tests/layout.mjs
// Edge(msedge)로 띄운다. 다른 브라우저면 아래 launch 옵션을 바꾼다.
import { chromium } from "playwright-core";
const URL = process.argv[2] || "http://localhost:8777/index.html";
const SIZES = {
  "fold-cover 280x653": [280, 653], "se1 320x568": [320, 568], "android-s 360x640": [360, 640], "galaxy 360x780": [360, 780],
  "se 375x667": [375, 667], "iphone 390x844": [390, 844], "pixel 412x915": [412, 915], "promax 430x932": [430, 932],
  "palma 412x824": [412, 824], "boox-go7 632x840": [632, 840], "boox-10 702x936": [702, 936], "boox-air 930x1240": [930, 1240],
  "ipad 768x1024": [768, 1024], "tab 800x1280": [800, 1280], "ipad-air 820x1180": [820, 1180], "ipad-pro 1024x1366": [1024, 1366],
  "fold-open 673x841": [673, 841], "phone-land 844x390": [844, 390], "phone-land 915x412": [915, 412], "ipad-land 1024x768": [1024, 768],
  "boox-land 840x632": [840, 632], "desktop 1280x720": [1280, 720], "desktop 1920x1080": [1920, 1080],
};
const today = new Date(Date.now() - 4 * 3600e3), ymd = d => d.toLocaleDateString("sv");
const K = ymd(today);
function dense() {
  const days = {};
  for (let i = 0; i < 60; i++) { const d = new Date(today.getTime() - i * 864e5); days[ymd(d)] = { alive: true, oneDone: i % 3 === 0, title: "제목이 꽤 길게 들어간 어느 날의 일기 제목입니다 정말 길게", one: "원고 한 꼭지 끝내기 그리고 메일 답장까지 모두 끝내기", thanks: "아침 햇빛이 창으로 들어와서 고양이가 기지개를 켠 것", relive: "아이와 걸어서 집에 온 길에 본 노을", ask: "답", askQ: "질문", tags: "가족 여행 회사 운동 독서", diary: "길게 쓴 일기 ".repeat(60), mood: "🙂", weather: "☀️" }; }
  days[ymd(new Date(today.getFullYear() - 1, today.getMonth(), today.getDate()))] = { title: "작년 오늘 아주 긴 제목", diary: "x" };
  delete days[K].alive;
  const long = "아주아주 길게 쓴 목표 문장이 두 줄을 넘어갈 때 어떻게 되는지 보는 시험용 문장";
  const wk = new Date(today); wk.setDate(wk.getDate() - (wk.getDay() + 6) % 7);
  return { v: 1, settings: { birth: "1992-05-14", mesoMode: "age", macroUnit: 3, antiVision: long, vision: long }, days,
    months: { [K.slice(0, 7)]: { project: long, g2: long, g3: long, x1: true } }, years: { [K.slice(0, 4)]: { g1: long, g2: long, g3: long } },
    weeks: { [ymd(wk)]: { g1: long, g2: long, g3: long, x2: true } }, t: {} };
}
const STATES = { dense: dense(), empty: { v: 1, settings: { birth: "", mesoMode: "age", macroUnit: 0, antiVision: "", vision: "" }, days: {}, months: {}, years: {}, weeks: {}, t: {} } };
const b = await chromium.launch({ channel: "msedge" });
const fails = [];
for (const [name, [w, h]] of Object.entries(SIZES)) for (const lang of ["ko", "en"]) for (const st of ["dense", "empty"]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, serviceWorkers: "block" });
  await ctx.addInitScript(([l, s]) => { localStorage.setItem("memento.lang", l); localStorage.setItem("memento.v1", JSON.stringify(s)); }, [lang, STATES[st]]);
  const p = await ctx.newPage(); p.on("pageerror", e => fails.push(`${name} ${lang} ${st} ERROR ${e.message}`));
  await p.goto(URL); await p.evaluate(() => document.fonts.ready);
  const check = async label => {
    await p.waitForTimeout(80);
    const r = await p.evaluate(() => {
      const m = document.querySelector("main");
      const v = m.scrollHeight - m.clientHeight + document.scrollingElement.scrollHeight - innerHeight;
      const x = [...document.querySelectorAll("#app *")].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.right > innerWidth + .5; }).map(e => e.id || e.className || e.tagName).slice(0, 2);
      if (m.querySelector(".set") && (m.scrollLeft || m.scrollWidth > m.clientWidth + 1)) x.push("settings");
      return { v, x, fit: document.getElementById("view").style.getPropertyValue("--fit") };
    });
    if (r.fit) console.log(`fit ${r.fit} ${name} ${lang} ${label}`);
    if (r.v > 0 || r.x.length) fails.push(`${name} ${lang} ${st} ${label}: v=${r.v} x=${r.x.join(",")}`);
  };
  const go = async sel => { const e = await p.$(sel); if (e) { await e.click(); return true; } return false; };
  if (st === "empty") { await check("no-birth"); await go('#tabs button[data-tab="settings"]'); await check("settings-empty"); await ctx.close(); continue; }
  await check("gate");
  await p.evaluate(K => { setField(`d:${K}`, "alive", true); render(); }, K);
  await check("morning");
  if (await go('button[data-rite="night"]')) await check("night");
  await go('#tabs button[data-tab="goals"]'); await check("goals");
  await go('#tabs button[data-tab="life"]'); await check("life");
  await go('#tabs button[data-tab="archive"]'); await check("write");
  for (const a of ["cal", "list", "find"]) { await go(`button[data-arch="${a}"]`); await check(a); }
  await p.fill("#f-q", "일기"); await check("find-results"); await p.fill("#f-q", "");
  await go('button[data-arch="cal"]');
  if (await go(`.days button[data-day="${ymd(new Date(today.getTime() - 864e5))}"]`)) { await check("day"); if (await go(".g-for[data-write]")) await check("write-overlay"); }
  await go('#tabs button[data-tab="life"]'); await go('button[data-act="poster"]'); await p.waitForTimeout(100);
  const po = await p.evaluate(() => { const e = document.getElementById("poster"); return { v: e.scrollHeight - e.clientHeight, x: [...e.querySelectorAll("*")].some(c => c.getBoundingClientRect().right > innerWidth + .5) }; });
  if (po.v > 0 || po.x) fails.push(`${name} ${lang} poster: v=${po.v} x=${po.x}`);
  await p.click("#poster");
  await go('#tabs button[data-tab="settings"]'); await check("settings");
  if (await go('button[data-act="login-open"]')) await check("settings-login");
  await ctx.close();
}
await b.close();
console.log(fails.length ? fails.join("\n") : "all clear");
console.log("fails:", fails.length);
process.exitCode = fails.length ? 1 : 0;
