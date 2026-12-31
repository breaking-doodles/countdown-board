// 讀取 index.html、樣式和部署清單，檢查本站檔案與分享資訊。比對原始文字時也會讀到註解。
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";

const url = (name) => new URL(`../${name}`, import.meta.url);
const read = (name) => readFileSync(url(name), "utf8");
const html = read("index.html");

test("頁面引用的檔案都存在，沒有外部資源", () => {
  for (const [, ref] of html.matchAll(/\b(?:href|src)="([^"#][^"]*)"/g)) {
    // 回入口網站的連結指向另一個站，不在看板的檔案清單裡。
    if (ref === "/doodle-portal/") continue;
    assert.doesNotMatch(ref, /^(?:https?:)?\/\//);
    assert.ok(existsSync(url(ref)), ref);
  }
  for (const [, ref] of read("styles/fonts.css").matchAll(/url\(([^)]+)\)/g)) {
    assert.ok(existsSync(url("styles/" + ref.replace(/['"]/g, ""))), ref);
  }
});

test("程式不連到外部網站", () => {
  for (const name of readdirSync(url(".")).filter((f) => f.endsWith(".js"))) {
    assert.doesNotMatch(read(name), /fetch\(\s*["'`]https?:|import\(?\s*["']https?:|sendBeacon|XMLHttpRequest|WebSocket/, name);
  }
});

test("分享標籤和 1200 × 630 預覽圖都在", () => {
  assert.ok(html.includes('property="og:image" content="https://breaking-doodles.github.io/countdown-board/assets/share.png"'));
  assert.ok(html.includes('property="og:title" content="亂入中倒數看板"'));
  const png = readFileSync(url("assets/share.png"));
  assert.equal(png.toString("ascii", 1, 4), "PNG");
  // PNG 檔頭從位移 16 和 20 開始各用 4 個位元組記錄寬、高，高位元組在前。
  assert.equal(png.readUInt32BE(16), 1200);
  assert.equal(png.readUInt32BE(20), 630);
});

test("首頁、入口網站與部署清單使用獨立站路徑", () => {
  assert.ok(read("404.html").includes('href="/doodle-portal/"'));
  assert.match(html, /href="\/doodle-portal\/"/);
  assert.ok(html.includes('property="og:url" content="https://breaking-doodles.github.io/countdown-board/"'));
  const files = read(".github/workflows/pages.yml").match(/cp -r (.+) _site\//)[1].split(" ");
  for (const path of files) assert.ok(existsSync(url(path)), path);
  for (const path of ["index.html","app.js","countdown-core.js","display.js","sw.js","styles","assets","fonts"]) {
    assert.ok(files.includes(path), path);
  }
});

// 共用樣式每天自動同步並上線，新版多用一張圖而這裡沒有時，要在部署前擋下來。
test("樣式引用的圖片和字體都存在", () => {
  for (const css of ["styles/kit.css", "styles/tool.css"]) {
    const base = new URL(`../${css}`, import.meta.url);
    for (const [, ref] of readFileSync(base, "utf8").matchAll(/url\(["']?([^"')]+)["']?\)/g)) {
      if (ref.startsWith("data:") || ref.startsWith("%23")) continue; // 寫在樣式裡的圖
      assert.ok(existsSync(new URL(ref, base)), `${css}：${ref}`);
    }
  }
});

test("倒數範本與離線預存清單都包含零食包圖檔", () => {
  const art = html.match(/<template id="art">[\s\S]*?<\/template>/)?.[0] ?? "";
  assert.match(art, /<img[^>]*class="snack"[^>]*src="assets\/mascots\/snack-bag\.svg"[^>]*alt=""[^>]*>/);
  assert.ok(read("sw.js").includes('"assets/mascots/snack-bag.svg"'));
});
