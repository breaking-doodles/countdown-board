export function setupDisplay({ tick, act, keyToAction, onExit }) {
  const byId = id => document.getElementById(id);
  const stage = byId("stage");
  const hud = byId("hud");
  let lock;
  let requesting = false;
  async function acquireLock() {
    if (stage.hidden || document.hidden || requesting || !navigator.wakeLock || (lock && !lock.released)) return;
    requesting = true;
    try {
      lock = await navigator.wakeLock.request("screen");
      if (stage.hidden || document.hidden) await lock.release();
    } catch {
      // 省電模式可能拒絕防休眠。
    } finally {
      requesting = false;
    }
  }

  let idle;
  function showHud(visible) {
    clearTimeout(idle);
    if (!visible && hud.contains(document.activeElement)) stage.focus();
    hud.hidden = !visible;
    stage.classList.toggle("idle", !visible);
    if (visible) idle = setTimeout(() => showHud(false), 3000);
  }
  stage.onpointermove = stage.onpointerdown = () => showHud(true);

  function exit() {
    showHud(false);
    stage.hidden = true;
    onExit();
    byId("setup").hidden = false;
    history.replaceState(null, "", location.pathname + location.search);
    lock?.release().catch(() => {});
    lock = null;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    byId("start").focus();
  }

  async function fullscreen() {
    // 意外掉出全螢幕時仍留在觀眾畫面，不會露出設定頁。
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await stage.requestFullscreen();
    } catch {
      // 不能全螢幕時在視窗內顯示。
    }
  }

  document.onfullscreenchange = () => {
    byId("full").textContent = document.fullscreenElement ? "退出全螢幕" : "全螢幕";
  };

  hud.onclick = event => {
    const type = event.target.dataset.action;
    if (!type) return;
    act({ type });
    if (!stage.hidden && event.detail) stage.focus();
  };
  document.onkeydown = event => {
    if (stage.hidden || event.isComposing || event.altKey || event.ctrlKey || event.metaKey ||
        event.target.closest("input, textarea, select, [contenteditable]")) return;
    if (event.key === " " && event.target.closest("button")) return;
    const action = keyToAction(event.key);
    if (!action) return;
    event.preventDefault();
    if (event.repeat && ["fullscreen", "toggleHud"].includes(action.type)) return;
    act(action);
  };

  document.onvisibilitychange = () => {
    if (!document.hidden) {
      tick();
      acquireLock();
    }
  };

  let retry;
  async function checkOffline() {
    clearTimeout(retry);
    const status = byId("offline");
    if (!navigator.serviceWorker || !window.MessageChannel) {
      status.textContent = "這個瀏覽器不支援";
      return;
    }
    // 安裝失敗時 ready 不會有回應，先排好重試。
    retry = setTimeout(checkOffline, 30000);
    try {
      await navigator.serviceWorker.register("sw.js");
      const { active } = await navigator.serviceWorker.ready;
      const { port1, port2 } = new MessageChannel();
      port1.onmessage = ({ data }) => {
        port1.close();
        clearTimeout(retry);
        const ready = data?.ready === true;
        status.textContent = ready ? "可離線使用" : "準備中";
        if (!ready) retry = setTimeout(checkOffline, 15000);
      };
      active.postMessage({ type: "offline-status" }, [port2]);
    } catch {
      status.textContent = "準備中";
      clearTimeout(retry);
      retry = setTimeout(checkOffline, 15000);
    }
  }

  window.addEventListener("online", checkOffline);
  checkOffline();
  return { acquireLock, fullscreen, exit, showHud };
}
