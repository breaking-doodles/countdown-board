// 替 index.html 和公播資源提供離線快取，並回覆 display.js 的離線狀態查詢。
const CACHE_PREFIX = "countdown-board-";
const CACHE_NAME = `${CACHE_PREFIX}v3`;
const NETWORK_TIMEOUT_MS = 3000;

// 目錄首頁和檔名是兩個快取項目，兩種開啟方式都要預存。
const PRECACHE_URLS = [
  "./",
  "index.html",
  "app.js",
  "display.js",
  "countdown-core.js",
  "styles/tokens.css",
  "styles/fonts.css",
  "styles/kit.css",
  "styles/tool.css",
  "assets/logo/favicon.svg",
  "assets/logo/lockup-en-arrows.svg",
  "assets/logo/logo-mark.svg",
  "assets/logo/wordmark-zh.svg",
  "assets/mascots/bezier-sticker.svg",
  "assets/mascots/clipdrop-sticker.svg",
  "assets/mascots/snack-bag.svg",
  "assets/shapes/halftone.svg",
  "assets/shapes/marker-pin.svg",
  "fonts/genseki-tw-400-cjk.woff2",
  "fonts/genseki-tw-400-latin.woff2",
  "fonts/genseki-tw-700-cjk.woff2",
  "fonts/genseki-tw-700-latin.woff2",
  "fonts/sarasa-mono-tc-bold.woff2",
];

// 狀態碼 206 只包含部分內容，不能拿來取代完整檔案。
function isCacheable(response) {
  return Boolean(
    response &&
      response.ok &&
      response.status !== 206 &&
      (response.type === "basic" || response.type === "default"),
  );
}

function resolveScopeUrl(path) {
  return new URL(path, self.registration.scope).href;
}

/** 預存單一檔案；跳過瀏覽器 HTTP 快取，失敗就拋錯讓安裝或檢查失敗。 */
async function cacheAsset(cache, path) {
  const url = resolveScopeUrl(path);
  const response = await fetch(url, { cache: "reload" });
  if (!isCacheable(response)) {
    throw new Error(`無法預存 ${path}（HTTP ${response.status}）`);
  }
  await cache.put(url, response);
}

// 只有開啟頁面時會去掉查詢參數，讓不同參數共用同一份離線頁面。
function cacheKeyFor(request) {
  if (request.mode === "navigate") {
    const url = new URL(request.url);
    url.search = "";
    url.hash = "";
    return url.href;
  }
  return request;
}

async function matchCache(request) {
  const cache = await caches.open(CACHE_NAME);
  const exact = await cache.match(request);
  if (exact) return exact;
  if (request.mode === "navigate") {
    return cache.match(request, { ignoreSearch: true });
  }
  return undefined;
}

/** 字型先用快取，罕用字分檔首次用到時才寫入快取。 */
async function cacheFirstFont(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) return cached;

  const response = await fetch(request);
  if (isCacheable(response)) {
    // 空間不足存不下時，仍要把字型交給頁面。
    await cache.put(request, response.clone()).catch(() => {});
  }
  return response;
}

/** 一般同源 GET 先抓網路；3 秒沒回或失敗就改用快取，晚回仍會更新快取。 */
async function networkFirst(request, event) {
  const networkPromise = fetch(request).then(async (response) => {
    if (isCacheable(response)) {
      const cache = await caches.open(CACHE_NAME);
      await cache.put(cacheKeyFor(request), response.clone()).catch(() => {});
    }
    return response;
  });

  // 網路回應晚於 3 秒時，靠 waitUntil 讓更新快取的工作完成。
  event.waitUntil(networkPromise.catch(() => {}));

  let timerId;
  const timeoutPromise = new Promise((resolve) => {
    timerId = setTimeout(() => resolve("timeout"), NETWORK_TIMEOUT_MS);
  });

  try {
    const race = await Promise.race([
      networkPromise.then(
        (response) => ({ ok: true, response }),
        (error) => ({ ok: false, error }),
      ),
      timeoutPromise,
    ]);
    clearTimeout(timerId);

    // 逾時只代表先查快取。找不到時繼續等原本的請求，避免重抓。
    if (race === "timeout") {
      const cached = await matchCache(request);
      return cached || networkPromise;
    }

    // 收到錯誤頁也算請求完成，還要檢查回應才能決定是否優先用快取。
    if (race.ok) {
      if (isCacheable(race.response)) return race.response;
      const cached = await matchCache(request);
      return cached || race.response;
    }

    const cached = await matchCache(request);
    if (cached) return cached;
    throw race.error;
  } finally {
    clearTimeout(timerId);
  }
}

/** 逐一確認預存清單都在快取裡；缺的先試著補抓再回答。 */
async function ensureOfflineReady() {
  try {
    const cache = await caches.open(CACHE_NAME);
    const missing = [];
    for (const path of PRECACHE_URLS) {
      if (!(await cache.match(resolveScopeUrl(path)))) {
        missing.push(path);
      }
    }
    if (missing.length > 0) {
      await Promise.all(missing.map((path) => cacheAsset(cache, path)));
    }
    for (const path of PRECACHE_URLS) {
      if (!(await cache.match(resolveScopeUrl(path)))) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await Promise.all(PRECACHE_URLS.map((path) => cacheAsset(cache, path)));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // 同一來源的其他網站也可能有快取，只清掉看板自己的舊版本。
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (!url.href.startsWith(self.registration.scope)) return;

  const isFont = request.destination === "font" || url.pathname.endsWith(".woff2");
  event.respondWith(isFont ? cacheFirstFont(request) : networkFirst(request, event));
});

self.addEventListener("message", (event) => {
  if (event.data?.type !== "offline-status") return;
  const replyPort = (event.ports && event.ports[0]) || event.source;
  if (!replyPort) return;

  event.waitUntil(
    ensureOfflineReady().then(
      (ready) => replyPort.postMessage({ ready }),
      () => replyPort.postMessage({ ready: false }),
    ),
  );
});
