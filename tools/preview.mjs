/** 本機預覽：npm start，然後開 http://127.0.0.1:4194/countdown-board/ 。只開給這台電腦。 */
// measure.mjs 將連接埠設為零，讓系統分配可用的埠，再從標準輸出讀取預覽網址。
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
// 沿用正式網站的子目錄，讓相對路徑和 sw.js 的作用範圍跟上線時一致。
const base = "/countdown-board/";
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2" };

const server = createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, "http://local").pathname);
    if (!path.startsWith(base)) throw new Error("not found");
    const file = resolve(root, path.slice(base.length) || "index.html");
    // 解析完整路徑後再檢查目錄邊界。加上分隔符號，避免誤收名稱開頭相同的相鄰目錄。
    if (!file.startsWith(root + sep)) throw new Error("not found");
    const body = await readFile(file);
    res.writeHead(200, { "Content-Type": types[extname(file)] ?? "application/octet-stream", "Cache-Control": "no-store" }).end(body);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("找不到檔案");
  }
}).listen(Number(process.env.PORT ?? 4194), "127.0.0.1", () => console.log("http://127.0.0.1:" + server.address().port + base));
