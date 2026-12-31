// 供 app.js 驗證行程、挑選場次和計算倒數。時間點和時間差都用毫秒表示。
export const STORAGE_KEY = "breaking-doodles-countdown-v1";
export const LIMIT = 12;
export const messages = new Map([
  ["open", "開始了！"], ["event", "活動開始！"], ["close", "今天到這裡，謝謝你來亂入"],
]);

export function valid(item) {
  if (!item || typeof item.name !== "string" || !item.name.trim() ||
      [...item.name].length > 12 || !messages.has(item.type) ||
      typeof item.time !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(item.time)) return false;
  if (item.date === "") return true;
  if (typeof item.date !== "string" || !/^(?!0000)\d{4}-\d\d-\d\d$/.test(item.date)) return false;
  // 瀏覽器可能把不存在的日期順延到下個月，轉回字串比對才能抓到這種輸入。
  const date = new Date(item.date);
  return Number.isFinite(+date) && date.toISOString().startsWith(item.date);
}

// 讀取本機儲存的文字。整份無法解析就回傳空清單，個別行程有錯則只跳過那筆。
export function parseSchedule(raw) {
  try {
    const items = JSON.parse(raw);
    return Array.isArray(items) ? items.filter(valid).slice(0, LIMIT) : [];
  } catch {
    return [];
  }
}

const pad = n => String(n).padStart(2, "0");

// 剩餘秒數無條件進位，避免提早顯示零秒。剛好一天仍顯示 24 小時。
export function formatDuration(ms) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  const tail = pad(Math.floor(seconds / 60) % 60) + ":" + pad(seconds % 60);
  const hours = Math.floor(seconds / 3600);
  if (ms > 86400000) return Math.floor(hours / 24) + " 天 " + pad(hours % 24) + ":" + tail;
  return hours ? hours + ":" + tail : tail;
}

// 回傳 styles/tool.css 使用的階段名稱，分界是半小時、五分鐘、一分鐘和到點。
export function phase(ms) {
  if (ms <= 0) return "now";
  if (ms <= 60000) return "rush";
  if (ms <= 300000) return "bounce";
  return ms <= 1800000 ? "walk" : "rest";
}

// 回傳當地時間對應的時間戳記。指定日期的行程即使過期也保留原時刻。
export function occurrence(item, now) {
  if (item.date) return +new Date(item.date + "T" + item.time);
  const target = new Date(now);
  const [hour, minute] = item.time.split(":").map(Number);
  target.setHours(hour, minute, 0, 0);
  // 保留時間到的整分鐘，跨日用當地日曆計算。
  if (+target <= now - 60000) target.setDate(target.getDate() + 1);
  return +target;
}

/** 同一時刻有多個行程時每 5 秒輪流顯示，下一場只取更晚的時刻。 */
export function pick(events, now) {
  const group = events.filter(e => e.target === events[0].target);
  const current = group[Math.floor(now / 5000) % group.length];
  return [current, events.find(e => e.target > current?.target)];
}

/** 距離下一個整秒的毫秒數，加一點緩衝避免提早觸發。 */
export const untilNextSecond = now => 1015 - now % 1000;

// 排出還在停留或尚未開始的場次，供 pick 挑選。每天的行程多排一天，下一場才看得到隔天同一筆。
export function upcoming(items, now) {
  const events = [];
  for (const item of items) {
    const target = occurrence(item, now);
    if (target <= now - 60000) continue;
    events.push({ item, target });
    if (!item.date) {
      const next = new Date(target);
      events.push({ item, target: next.setDate(next.getDate() + 1) });
    }
  }
  return events.sort((a, b) => a.target - b.target);
}
