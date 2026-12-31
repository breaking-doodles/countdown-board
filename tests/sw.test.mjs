// 把 sw.js 放進獨立環境執行，用記憶體模擬快取，測試安裝、離線讀取和背景更新。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import vm from "node:vm";

const scope = "https://example.test/countdown-board/";
const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");

function worker() {
  const handlers = {}, files = new Map(), deleted = [];
  const key = request => request.url ?? request;
  const cache = {
    put: (request, response) => Promise.resolve(files.set(key(request), response)),
    match: (request, options) => files.get(options?.ignoreSearch ? key(request).split("?")[0] : key(request)),
  };
  const context = {
    URL, clearTimeout, setTimeout: fn => { context.timeout = fn; },
    // 預存時直接檢查本機檔案，用網址當作回應內容，不會真的連網。
    fetch: async url => {
      assert.ok(statSync(new URL("../" + url.slice(scope.length), import.meta.url)).isFile() || url === scope);
      return new Response(url);
    },
    self: {
      registration: { scope }, location: new URL(scope),
      addEventListener: (type, fn) => { handlers[type] = fn; },
      clients: { claim() {} }, skipWaiting() {},
    },
    caches: {
      open: async name => {
        assert.match(name, /^countdown-board-/);
        context.name = name;
        return cache;
      },
      keys: () => ["countdown-board-old", context.name, "neighbor-v1"],
      delete: name => deleted.push(name),
    },
  };
  vm.runInNewContext(read("sw.js"), context);
  // response 是頁面收到的回應。等到 done 完成，才代表背景工作也做完了。
  function fire(type, props = {}) {
    const pending = [];
    let response;
    handlers[type]({ ...props, waitUntil: p => pending.push(p), respondWith: p => { response = p; } });
    return { response, done: Promise.all(pending) };
  }
  const get = (path, props) => fire("fetch", { request: { method: "GET", url: scope + path, ...props } });
  async function status() {
    let ready;
    await fire("message", { data: { type: "offline-status" }, ports: [{ postMessage: data => { ready = data.ready; } }] }).done;
    return ready;
  }
  return { context, files, deleted, fire, get, status };
}

test("安裝包含全部公播資源，啟用只刪自己的舊版", async () => {
  const w = worker();
  await w.fire("install").done;
  const assets = JSON.parse(read("brand-assets.json")).map(x => x.local).filter(x => x.startsWith("assets/"));
  for (const path of ["", "index.html", "app.js", "display.js", "countdown-core.js",
    "styles/fonts.css", "styles/tool.css", "styles/tokens.css", "styles/kit.css", ...assets]) {
    assert.ok(w.files.has(scope + path), path);
  }
  assert.equal([...w.files.keys()].filter(x => x.endsWith(".woff2")).length, 5);
  await w.fire("activate").done;
  assert.deepEqual(w.deleted, ["countdown-board-old"]);
  for (const props of [{method:"POST"}, {url:"https://example.test/other/"}, {url:"https://other.test/countdown-board/"}]) {
    assert.equal(w.get("", props).response, undefined);
  }
});

test("漏檔補齊才回報可離線，斷線時帶參數也能重開", async () => {
  const w = worker();
  await w.fire("install").done;
  w.files.delete(scope + "app.js");
  const fetch = w.context.fetch;
  w.context.fetch = async () => { throw Error("離線"); };
  assert.equal(await w.status(), false);
  assert.equal(await w.get("?a", {mode:"navigate"}).response, w.files.get(scope));
  assert.ok(await w.get("fonts/sarasa-mono-tc-bold.woff2").response);
  w.context.fetch = fetch;
  assert.equal(await w.status(), true);
  assert.ok(w.files.has(scope + "app.js"));
});

test("網路逾時先回快取，晚到的版本仍會更新，錯誤頁不覆蓋", async () => {
  const w = worker();
  await w.fire("install").done;
  // 先讓請求停在等待中，手動觸發逾時後再送回新版，重現網路慢的情況。
  let finish;
  w.context.fetch = () => new Promise(resolve => { finish = resolve; });
  const request = w.get("app.js");
  w.context.timeout();
  assert.equal(await request.response, w.files.get(scope + "app.js"));
  finish(new Response("新版"));
  await request.done;
  w.context.fetch = async () => new Response("", {status: 503});
  assert.equal(await (await w.get("app.js").response).text(), "新版");
});
