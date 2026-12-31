<div align="center">
  <img src="assets/logo/logo-mark.svg" width="88" alt="亂入中">
  <h1>亂入中 Breaking Doodles｜倒數看板</h1>
  <p>現場工作人員排好開幕、活動和閉館時間，讓吉祥物在<strong>大螢幕上陪觀眾倒數</strong>。</p>
  <img alt="HTML5" src="https://img.shields.io/badge/HTML5-E34F26?style=flat-square">
  <img alt="JavaScript" src="https://img.shields.io/badge/JavaScript-F7DF1E?style=flat-square">
  <img alt="可離線使用" src="https://img.shields.io/badge/可離線使用-40c2c2?style=flat-square">
  <p><strong><a href="https://breaking-doodles.github.io/countdown-board/">開啟倒數看板</a></strong>　·　<a href="#快速開始">快速開始</a>　·　<a href="docs/SPEC.md">操作規格</a></p>
</div>

<img src="docs/images/rush.png" alt="最後一分鐘：兩隻吉祥物在中間會合" />

<img src="docs/images/setup.png" alt="設定畫面：排行程和試看" />

---

## 能做什麼

| | 功能 | 用法 |
|---|---|---|
| 📅 | **排好行程** | 最多 12 筆，每筆名稱最多 12 字，日期留空就每天重複。 |
| 👀 | **試看畫面** | 選擇最後五分鐘、最後一分鐘或時間到，公播仍照實際時間走。 |
| ⏱️ | **自動換場** | 顯示剩餘時間和下一場，到點停留一分鐘再接續。 |
| 📺 | **控制公播** | 按 F 切換全螢幕、H 切換控制列、Esc 回設定（全螢幕時要按兩次）。 |
| 📡 | **離線使用** | 先連網開啟，看到「可離線使用」再斷網。 |
| 🍀 | **乖乖彩蛋** | 倒數歸零時，左下角會冒出綠色零食包，約 6 秒後縮回去。想先看，把「試看」選成「時間到」。 |
| 🟢 | **404 彩蛋** | 在 404 頁點中間的「0」，它會變成乖乖，再被兩隻吉祥物吃掉。再點一次復原 |

## 運作方式

```mermaid
flowchart LR
  A[讀取本機行程] --> B[編輯與試看]
  B --> C[開始顯示]
  C --> D{還有行程嗎}
  D -->|有| E[倒數到指定時間]
  E --> F[顯示到點訊息一分鐘]
  F --> D
  D -->|沒有| G[顯示結束訊息]
```

---

## 快速開始

現場用投影機連接的電腦開啟看板，確認電腦時間與時區。填好名稱和時間，按「新增行程」，確認縮圖後按「開始顯示」。若瀏覽器無法全螢幕，仍可在視窗內播放。移動滑鼠或輕觸畫面就能叫出控制列。

> [!IMPORTANT]
> 行程只存在這台電腦的這個瀏覽器。清除網站資料會刪除行程。公播中重新整理會從 `#show` 回到看板，按 F 可再進全螢幕。

本機開發用 Node.js 20，無須安裝套件。

```powershell
npm start    # 開啟 http://127.0.0.1:4194/countdown-board/
```

## 專案結構

```text
countdown-board/
├── index.html         # ★ 設定頁與公播範本
├── app.js             # ★ 行程編輯、試看與畫面更新
├── countdown-core.js  # ★ 日期、倒數與階段判斷
├── display.js         # 全螢幕、防休眠與控制列
├── sw.js              # 離線預存與更新
├── styles/tool.css    # ★ 看板版面與吉祥物動作
├── assets/            # 展覽圖像與分享圖
├── fonts/             # 本機字型與授權
├── tests/             # 自動測試
└── tools/             # 本機預覽與 Chrome 量測
```

## 維護

執行 `npm test` 檢查功能與檔案。Windows 可用 `node tools/measure.mjs` 在獨立的 Chrome 設定檔與隨機連接埠量測版面及離線重載。Chrome 裝在其他位置時，用環境變數 `CHROME_PATH` 指定執行檔。

新增網站資源時同步更新 `sw.js`。展覽素材來源記在 `brand-assets.json`，上線前在旁邊有 `doodle-brand` 的環境跑 `npm run brand:check`。

> [!WARNING]
> 合併到 `main` 會觸發 GitHub Pages 部署，請先在分支完成測試與審查。

## 授權

源石黑體與等距更紗黑體採 SIL Open Font License 1.1，詳見 [源石黑體授權](fonts/LICENSE-GenSeki-OFL-1.1.txt) 與 [更紗黑體授權](fonts/LICENSE-Sarasa-OFL-1.1.txt)。
