import { setupDisplay } from "./display.js";
import {
  STORAGE_KEY, LIMIT, parseSchedule, valid, occurrence, upcoming, pick, untilNextSecond, phase, formatDuration, messages,
} from "./countdown-core.js";

const $ = id => document.getElementById(id);
const stage = $("stage");
const form = $("editor");
let items = [];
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

function tick() {
  const preview = stage.hidden;
  const board = $(preview ? "preview" : "display").firstElementChild;
  const now = Date.now();
  if (preview && Math.floor(now / 60000) !== sortedMinute) {
    if (items.some((item, i) => i && occurrence(item, now) < occurrence(items[i - 1], now))) {
      return refresh();
    }
    sortedMinute = Math.floor(now / 60000);
  }
  const demo = preview && $("demo").value !== "";
  const input = preview && draft();
  const schedule = valid(input) && (editing || items.length < LIMIT) ? [...items.filter(it => it !== editing), input] : items;
  const events = upcoming(schedule, now);
  let [current, next] = pick(events, now);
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
