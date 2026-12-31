// Windows 現場量測，Chrome 和預覽站都只用本次建立的程序。
// 搭配 preview.mjs 開啟 index.html，檢查看板在不同尺寸下的排版和離線重載。
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { resolve } from "node:path";
import assert from "node:assert/strict";

const profile = await mkdtemp(resolve(".measure-"));
const server = spawn(process.execPath, ["tools/preview.mjs"], { env: { ...process.env, PORT: "0" } });
const chrome = spawn(process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe",
  ["--headless=new", "--disable-background-networking", "--no-first-run", "--remote-debugging-pipe",
    "--user-data-dir=" + profile, "about:blank"],
  { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"], windowsHide: true });
let id = 0, buffer = "", sessionId;
const pending = new Map();
chrome.stdio[4].setEncoding("utf8").on("data", chunk => {
  // Chrome 用空字元分隔訊息。一次讀取可能只收到半段，最後一段留到下次再拼。
  const lines = (buffer + chunk).split("\0");
  buffer = lines.pop();
  for (const line of lines) {
    const message = JSON.parse(line);
    pending.get(message.id)?.(message);
    pending.delete(message.id);
  }
});
// 透過管線送出 Chrome 偵錯指令，依編號把回覆交給對應的請求。
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    pending.set(++id, msg => msg.error ? reject(Error(msg.error.message)) : resolve(msg.result));
    chrome.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
  });
}
// 在分頁內執行傳入的程式，等結果完成後把值帶回 Node.js。
async function run(expression) {
  const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || expression);
  return result.result.value;
}
// 等到 display.js 確認可離線使用，才開始量測或檢查重載結果。
async function loaded() {
  for (let i = 0; i < 100; i++) {
    if (await run('document.querySelector("#offline")?.textContent === "可離線使用"')) return;
    await new Promise(resolve => setTimeout(resolve, 80));
  }
  throw Error("離線準備未完成");
}
const timeout = setTimeout(() => { chrome.kill(); server.kill(); process.exitCode = 1; }, 40000);
try {
  const [line] = await once(server.stdout, "data");
  const url = line.toString().trim();
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  ({ sessionId } = await send("Target.attachToTarget", { targetId, flatten: true }));
  await send("Page.navigate", { url });
  await loaded();
  assert.equal(await run(`
    document.querySelector("#name").value = "亂入中現場塗鴉接力大挑戰";
    clock.value = "12:00";
    editor.requestSubmit();
    list.children.length`), 1);
  for (const [width,height] of [[360,800],[1024,768],[1440,900],[1920,1080],[3840,2160],[1080,1920]]) {
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    assert.ok(await run("document.documentElement.scrollWidth <= innerWidth"), "設定頁 " + width);
    await run('location.hash = "show"; new Promise(r => window.addEventListener("hashchange", () => r(true), {once:true}))');
    // 字型載入後文字寬度可能改變，等字型就緒再量。
    await run("document.fonts.ready.then(() => true)");
    // 逐一套用不同長度的倒數文字。用上一項的下緣檢查下一項有沒有重疊。
    const issues = await run(`(() => {
      const board = document.querySelector("#display .board");
      const errors = [];
      if (stage.hidden || document.documentElement.scrollHeight > innerHeight ||
          document.documentElement.scrollWidth > innerWidth) errors.push("公播尺寸");
      for (const [state, text] of [["days","2912345 天 23:59:59"],["rest","24:00:00"],["rush","01:00"],["now",""]]) {
        board.className = "board " + state;
        board.querySelector("[role=timer]").textContent = text;
        if (!text) board.querySelector("strong").textContent = "今天到這裡，謝謝你來亂入";
        let bottom = 0;
        for (const el of board.querySelectorAll(".signature,strong,[role=timer],.target,.next")) {
          if (!el.offsetHeight) continue;
          const rect = el.getBoundingClientRect();
          if (el.scrollWidth > el.clientWidth || rect.top < bottom || rect.bottom > innerHeight)
            errors.push([state,el.className,el.textContent,rect.top,bottom]);
          bottom = rect.bottom;
        }
      }
      return errors;
    })()`);
    console.log(width, height, issues);
    assert.deepEqual(issues, []);
    await run('document.body.dispatchEvent(new KeyboardEvent("keydown", {key:"Escape", bubbles:true}))');
  }
  // 模擬斷線後加上查詢參數重開首頁，確認 sw.js 能找到快取，行程也還在。
  await send("Network.enable");
  await send("Network.emulateNetworkConditions", { offline:true, latency:0, downloadThroughput:0, uploadThroughput:0 });
  await send("Page.navigate", { url: url + "?offline" });
  await loaded();
  assert.equal(await run("list.children.length"), 1);
  console.log("離線重載與行程保存正常");
} finally {
  clearTimeout(timeout);
  server.kill();
  if (chrome.exitCode === null) {
    const closed = once(chrome, "exit");
    send("Browser.close").catch(() => chrome.kill());
    const stop = setTimeout(() => chrome.kill(), 3000);
    await closed;
    clearTimeout(stop);
  }
  await rm(profile, { recursive:true, force:true, maxRetries:5 });
}
