/* 글꼴은 한글 상용 2,350자와 앱 문구만 담은 부분 글꼴(PretendardSubset). 앱 문구에 새 글자를 넣으면 다시 만들어야 한다(docs/solutions 참고).
   앱 파일을 기기에 저장해 인터넷 없이 연다.
   열 때는 저장본을 바로 보여 주고, 연결돼 있으면 뒤에서 새 버전을 받아 다음에 열 때 쓴다. */
const CACHE = "haru-v4";
const FILES = ["./", "index.html", "privacy.html", "manifest.webmanifest", "fonts/Archivo.woff2", "fonts/PretendardSubset.woff2",
  "icons/icon-192.png", "icons/icon-512.png", "icons/maskable-512.png", "icons/apple-touch-icon.png"];

self.addEventListener("install", e => {
  const files = FILES.map(url => new Request(url, { cache: "no-cache" }));
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(files)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(Promise.all(["haru-v1", "haru-v2", "haru-v3"].map(name => caches.delete(name)))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async c => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    const fresh = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; });
    if (hit) { e.waitUntil(fresh.catch(() => {})); return hit; }
    return fresh;
  }));
});
