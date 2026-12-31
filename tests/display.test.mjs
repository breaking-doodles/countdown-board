// 在 Node.js 模擬瀏覽器事件，測試 display.js 的公播操作和防休眠功能。
import test from "node:test";
import assert from "node:assert/strict";
import { setupDisplay } from "../display.js";

// 每個測試都有自己的畫面和操作紀錄。結束後還原全域屬性，避免影響下一個測試。
function screen(t) {
  const actions = [];
  const stage = { focus() {}, classList: { toggle(_, value) { stage.idle = value; } } };
  const hud = { contains: () => false };
  const nodes = { stage, hud, setup: {}, start: { focus() {} }, full: {}, offline: {} };
  const document = { getElementById: id => nodes[id] };
  const navigator = {};
  for (const [key, value] of Object.entries({ document, navigator, window: { addEventListener() {} },
    history: { replaceState() {} }, location: { pathname: "/", search: "" } })) {
    const old = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => old ? Object.defineProperty(globalThis, key, old) : delete globalThis[key]);
  }
  const controls = setupDisplay({
    tick: () => actions.push("更新"), onExit: () => actions.push("退出"),
    act: action => actions.push(action.type), keyToAction: () => ({ type: "fullscreen" }),
  });
  return { ...nodes, actions, controls, document, navigator };
}

test("拒絕全螢幕仍可公播，掉出全螢幕也留在觀眾畫面", async t => {
  const { controls, document, stage, actions, offline } = screen(t);
  assert.equal(offline.textContent, "這個瀏覽器不支援");
  await controls.fullscreen();
  assert.ok(!stage.hidden);
  document.fullscreenElement = stage;
  document.exitFullscreen = async () => { document.fullscreenElement = null; };
  await controls.fullscreen();
  document.onfullscreenchange();
  assert.ok(!stage.hidden);
  document.onfullscreenchange();
  assert.ok(!stage.hidden);
  assert.deepEqual(actions, []);
  controls.exit();
  assert.ok(stage.hidden);
  assert.deepEqual(actions, ["退出"]);
});

test("觸控喚出控制列，三秒後隱藏，忽略長按、組字及修飾鍵", t => {
  const { stage, hud, actions, document } = screen(t);
  // 攔下計時器，先核對延遲時間，再直接呼叫隱藏控制列的函式。
  const timer = t.mock.method(globalThis, "setTimeout", () => 1);
  stage.onpointerdown();
  assert.equal(hud.hidden, false);
  const [hide, delay] = timer.mock.calls[0].arguments;
  assert.equal(delay, 3000);
  hide();
  assert.ok(stage.idle && hud.hidden);
  for (const flags of [{repeat:true}, {ctrlKey:true}, {isComposing:true}, {}]) {
    document.onkeydown({ key:"f", target:{ closest: () => null }, preventDefault() {}, ...flags });
  }
  hud.onclick({target:{dataset:{action:"exit"}}});
  assert.deepEqual(actions, ["fullscreen", "exit"]);
});

test("防休眠不重複申請，回分頁重新取得，離開時釋放", async t => {
  const { navigator, controls, document, actions } = screen(t);
  const locks = [];
  navigator.wakeLock = { async request(type) {
    assert.equal(type, "screen");
    const lock = { async release() { this.released = true; } };
    locks.push(lock);
    return lock;
  }};
  await Promise.all([controls.acquireLock(), controls.acquireLock()]);
  assert.equal(locks.length, 1);
  await locks[0].release();
  document.onvisibilitychange();
  // 讓切回分頁後的非同步申請先接到新鎖，再測試退出時能不能釋放。
  await Promise.resolve();
  controls.exit();
  assert.ok(locks[1].released);
  assert.deepEqual(actions, ["更新", "退出"]);
});
