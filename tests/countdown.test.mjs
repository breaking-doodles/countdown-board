// 測試 countdown-core.js 的行程驗證與倒數規則。直接傳入指定時刻，不必等真實時間經過。
import test from "node:test";
import assert from "node:assert/strict";
import {
  STORAGE_KEY, parseSchedule, formatDuration, phase, upcoming, messages,
} from "../countdown-core.js";

const daily = { name: "開幕", date: "", time: "00:00", type: "open" };
const once = { name: "接力", date: "2028-02-29", time: "10:00", type: "event" };
// 測試的日期時間省略時區，跟看板一樣使用電腦的當地時間。
const at = value => +new Date(value);

test("壞資料逐筆略過，保留閏日與每天的行程，最多十二筆", () => {
  assert.equal(STORAGE_KEY, "breaking-doodles-countdown-v1");
  for (const raw of ["{", "{}", null]) assert.deepEqual(parseSchedule(raw), []);
  const bad = [{ name: " " }, { name: "字".repeat(13) }, { time: "24:00" },
    { time: "01:60" }, { date: "2027-02-29" }, { type: "other" }];
  assert.deepEqual(parseSchedule(JSON.stringify([daily, null, ...bad.map(x => ({ ...once, ...x })), once])), [daily, once]);
  assert.equal(parseSchedule(JSON.stringify(Array(14).fill(daily))).length, 12);
});

test("跨日、跨年、停留六十秒與休眠後接續下一場", () => {
  const target = at("2028-02-29T10:00");
  assert.equal(upcoming([once, daily], target - 1)[0].item, once);
  assert.equal(upcoming([daily, once], target + 59999)[0].item, once);
  assert.deepEqual(upcoming([once], target + 60000), []);
  assert.equal(upcoming([daily, once], target + 60000)[0].target, at("2028-03-01T00:00"));
  assert.deepEqual(upcoming([daily, once], at("2028-12-31T23:59")).map(e => e.target),
    [at("2029-01-01T00:00"), at("2029-01-02T00:00")]);
});

test("倒數依秒進位，超過一天才顯示天數", () => {
  for (const [ms, text] of [[-1,"00:00"], [1,"00:01"], [309000,"05:09"],
    [3909000,"1:05:09"], [86400000,"24:00:00"], [176709000,"2 天 01:05:09"]]) {
    assert.equal(formatDuration(ms), text);
  }
});

test("吉祥物階段與三種到點訊息", () => {
  assert.deepEqual([1800001,1800000,300001,300000,60001,60000,1,0,-1].map(phase),
    ["rest","walk","walk","bounce","bounce","rush","rush","now","now"]);
  assert.deepEqual([...messages.values()], ["開始了！","活動開始！","今天到這裡，謝謝你來亂入"]);
});

test("同一時刻的行程輪流顯示，下一場是更晚的時刻", async () => {
  const { pick, untilNextSecond } = await import("../countdown-core.js");
  const events = [{ target: 9, id: "a" }, { target: 9, id: "b" }, { target: 20, id: "c" }];
  assert.deepEqual(pick(events, 0).map(e => e.id), ["a", "c"]);
  assert.deepEqual(pick(events, 5000).map(e => e.id), ["b", "c"]);
  assert.deepEqual(pick([], 0), [undefined, undefined]);
  // 離整秒還有 3 毫秒，再加上 15 毫秒緩衝。
  assert.equal(untilNextSecond(1997), 18);
});
