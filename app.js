// 串起 index.html 的行程表和看板。倒數交給 countdown-core.js，公播操作交給 display.js。
import { setupDisplay } from "./display.js";
import {
  STORAGE_KEY, LIMIT, parseSchedule, valid, occurrence, upcoming, pick, untilNextSecond, phase, formatDuration, messages,
} from "./countdown-core.js";

const $ = id => document.getElementById(id);
const stage = $("stage");
const form = $("editor");
let items = [];
// 記住正在修改的行程物件，清單重新排序後仍能找到同一筆。
let editing = null;
let unsaved = false;
let sortedMinute;
try {
  items = parseSchedule(localStorage.getItem(STORAGE_KEY));
} catch {
  unsaved = true;
}

function draft() {
  return {
    name: $("name").value.trim(), date: $("date").value,
    time: $("clock").value, type: $("type").value,
  };
}

// 依當地時間重排行程、重建清單，再更新縮圖或公播畫面。
function refresh() {
  const now = Date.now();
  sortedMinute = Math.floor(now / 60000);
  items.sort((a, b) => occurrence(a, now) - occurrence(b, now));
  $("count").textContent = items.length + " / " + LIMIT;
  $("start").disabled = !items.length;
  $("save").disabled = !editing && items.length >= LIMIT;
  $("save").textContent = editing ? "儲存修改" : "新增行程";
  $("cancel").hidden = !editing;
  $("notice").textContent = [
    !items.length ? "請先新增一筆行程，才能開始顯示。" : "",
    $("save").disabled ? "已排滿 12 筆，刪除後才能新增。" : "",
    unsaved ? "無法儲存，關閉分頁後設定會消失。" : "",
  ].join(" ").trim();
  $("list").replaceChildren();
  for (const item of items) {
    const row = document.createElement("li");
    const label = document.createElement("span");
    const type = Array.from($("type").options).find(o => o.value === item.type).text;
    label.textContent = (item.date || "每天") + " " + item.time + "　" + type + "・" + item.name;
    row.append(label);
    function button(text, action) {
      const button = document.createElement("button");
      button.className = "kit-button";
      button.textContent = text;
      button.onclick = action;
      row.append(button);
    }
    button("修改", () => {
      editing = item;
      for (const key of ["name", "date", "type"]) $(key).value = item[key];
      $("clock").value = item.time;
      $("name").setCustomValidity("");
      refresh();
      $("name").focus();
    });
    button("刪除", () => {
      items.splice(items.indexOf(item), 1);
      if (editing === item) resetForm();
      save();
    });
    $("list").append(row);
  }
  tick();
}

function resetForm() {
  editing = null;
  form.reset();
  $("name").setCustomValidity("");
}

// 寫入失敗時保留分頁裡的行程，讓現場人員仍能公播。
function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    unsaved = false;
  } catch {
    unsaved = true;
  }
  refresh();
}

$("cancel").onclick = () => {
  resetForm();
  refresh();
};
form.oninput = event => {
  // 等輸入法組字完成再限制字數，避免截斷還在選的字。
  if (event.isComposing) return;
  const field = $("name");
  field.setCustomValidity("");
  if ([...field.value].length > 12) field.value = [...field.value].slice(0, 12).join("");
  tick();
};
$("name").oncompositionend = form.oninput;
form.onsubmit = event => {
  event.preventDefault();
  const item = draft();
  if (!valid(item)) {
    $("name").setCustomValidity("請填寫行程名稱，最多 12 字。");
    form.reportValidity();
    return;
  }
  if (editing) Object.assign(editing, item);
  else if (items.length < LIMIT) items.push(item);
  resetForm();
  save();
};
$("demo").onchange = tick;

for (const id of ["preview", "display"]) $(id).append($("art").content.cloneNode(true));

function stamp(event) {
  const date = new Date(event.target);
  return (date.getMonth() + 1) + "/" + date.getDate() + " " + event.item.time;
}

// 只更新目前看得到的看板。每次都用電腦時間重算，休眠後也能接上進度。
function tick() {
  const preview = stage.hidden;
  const board = $(preview ? "preview" : "display").firstElementChild;
  const now = Date.now();
  // 每天重複的行程過了停留時間會排到隔天。跨分鐘時才檢查順序，避免每秒重建清單。
  if (preview && Math.floor(now / 60000) !== sortedMinute) {
    if (items.some((item, i) => i && occurrence(item, now) < occurrence(items[i - 1], now))) {
      return refresh();
    }
    sortedMinute = Math.floor(now / 60000);
  }
  const demo = preview && $("demo").value !== "";
  const input = preview && draft();
  // 試看時用草稿暫代原本那筆，送出表單前不改動行程表。
  const schedule = valid(input) && (editing || items.length < LIMIT) ? [...items.filter(it => it !== editing), input] : items;
  const events = upcoming(schedule, now);
  let [current, next] = pick(events, now);
  // 試看只指定剩餘秒數。沒有草稿或行程可用時，就用範例填滿縮圖。
  if (demo) {
    const item = valid(input) ? input : current?.item ?? items[0] ??
      { name: "塗鴉接力", time: "15:00", type: "event", date: "" };
    current = { item, target: occurrence(item, now) };
    next = events.find(e => e.target > current.target);
  }
  const remaining = demo ? Number($("demo").value) * 1000 : current?.target - now;
  const state = current ? phase(remaining) : "end";
  const item = current?.item;
  const counting = remaining > 0;
  const heading = !item ? (schedule.length ? "今天的行程都結束了" : "等你排好行程")
    : counting ? "離" + item.name + "還有" : messages.get(item.type);
  const timer = counting ? formatDuration(remaining) : "";
  const classes = ["board", state, item?.type, timer.includes("天") ? "days" : ""].join(" ");
  if (board.className !== classes) board.className = classes;
  function put(selector, value) {
    const node = board.querySelector(selector);
    if (node.textContent !== value) node.textContent = value;
  }
  put("strong", heading);
  put("[role=timer]", timer);
  put(".target", item ? stamp(current) : "");
  put(".next", next ? "下一場　" + stamp(next) + "　" + next.item.name : "");
}

function act({ type }) {
  if (type === "exit") controls.exit();
  if (type === "fullscreen") controls.fullscreen();
  if (type === "toggleHud") controls.showHud($("hud").hidden);
}

const controls = setupDisplay({
  tick, act, onExit: refresh,
  keyToAction(key) {
    const type = { escape: "exit", f: "fullscreen", h: "toggleHud" }[key.toLowerCase()];
    return type && { type };
  },
});

// 重新整理後也能從 #show 恢復公播。只有按下開始按鈕才會一併要求全螢幕。
function show() {
  if (!items.length) {
    history.replaceState(null, "", location.pathname + location.search);
    return;
  }
  $("setup").hidden = true;
  stage.hidden = false;
  history.replaceState(null, "", "#show");
  stage.focus();
  controls.showHud(false);
  controls.acquireLock();
  tick();
}

$("start").onclick = () => {
  show();
  controls.fullscreen();
};
function followHash() {
  if (location.hash === "#show") show();
  else if (!stage.hidden) controls.exit();
}
window.onhashchange = followHash;
refresh();
followHash();
// 每次對齊整秒，長時間播放才不會跳秒。
(function loop() {
  tick();
  setTimeout(loop, untilNextSecond(Date.now()));
})();
