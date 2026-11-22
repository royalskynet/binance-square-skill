---
name: binance-square
description: 經營幣安廣場：抓行情、爆倉、恐懼指數與熱門話題，照官方四步公式寫繁中老玩家短評，過去 AI 味檢查，lint 過就直接發，每日自動發由 scripts/auto.sh 負責。說「幣安廣場」「發廣場」「廣場草稿」「寫盤面短評」時用。
---

# 幣安廣場

工作目錄是這個 skill 的資料夾。寫之前讀一次 `STYLE.md`。

## 流程

1. 抓資料。草稿裡的數字只能從這些輸出拿。
   - `node scripts/hot.mjs`：幣安現貨價格、漲跌、成交額。輸出的 `smartMoneyInflow.candidates` 是鏈上聰明錢 24h 淨流入、且幣安現貨有上架的幣（淨流入 ≥10 萬美元且 ≥3 個地址）。多數日子是空陣列，空的就不要提聰明錢；有 `error` 欄位代表來源失敗，一樣不提。引用時要寫明是哪條鏈，金額與地址數照抄；`coin` 是幣安用合約對到的現貨幣，BSC 上的包裝幣（如 BTCB）會顯示成 `BTC`，不能寫成「聰明錢在買 $BTC」。
   - 幣安廣場首頁 `https://www.binance.com/zh-TC/square`：用網頁讀取工具抓「熱門話題」和「最高搜尋量」。話題標題就是 `#話題` 的原文。
   - `bash scripts/antalpha.sh`：一次抓下列 Antalpha 資料（免認證）；Coco 自動流程必跑，正文的「為什麼」要用它交叉兩種以上訊號。單項要自己查才用 [Antalpha MCP](https://mcp-skills.ai.antalpha.com/mcp)：
     - `data-derivatives`（`asset=btc`，`metrics=["funding_rate","liquidations"]`）：爆倉金額、多空比。
     - `data-sentiment`（`days=7`）：恐懼貪婪指數。
     - `crypto-news-headlines`（`hours=6`）：近幾小時頭條，找「為什麼」。
     - `data-flows`（`metrics=["etf_flow"]`）：BTC ETF 淨流量。
     - `crypto-social`（`view=trending`）：社群熱度。`view=surge` 雜訊大，不用。
     - Antalpha 當天抓不到（`antalpha_ok` <2）就只用 `hot.mjs` 和新聞，不編 Antalpha 數字；auto.sh 這時會放寬 lint 的交叉訊號檢查（`SQUARE_MIN_SIGNALS=0`）。
2. 挑角度。優先順序：熱門話題能對上行情 → 主流幣大動作 → 成交額夠大的異動幣。一篇只講一件事。
3. 照 `STYLE.md` 的四步公式寫草稿，存到 `drafts/<YYYY-MM-DD-HHMM>.md`，開頭放：

   ```
   ---
   status: draft
   source_at: <hot.mjs 的 at 欄位>
   ---
   ```

4. 檢查：`node scripts/lint.mjs drafts/<檔名>`。有 ✗ 就改，重跑到通過。同一份改 3 次還不過，把錯誤貼給使用者。
5. 自己再對一次：每個「為什麼」對得上第 1 步的哪份資料。對不上就刪。
6. 通過的草稿直接發：`node scripts/publish.mjs drafts/<檔名>`，回報 Link 和全文。使用者 2026-11-15 已拿掉人工確認。

## 規則

- 發文是對外公開，收不回來，所以閘門靠機械檢查：lint 全過、數字只來自抓到的資料、`publish.mjs` 的每日上限。使用者 2026-11-15 拿掉人工確認，不用逐篇點頭。每天固定自動發由 `scripts/auto.sh` 負責（每天 1 篇，含手動發的）；暫停自動發：`touch .auto-off`。
- 每天最多 3 篇（`SQUARE_DAILY_CAP` 可調）。官方建議每天 1–3 篇、固定時間發。
- API key 用環境變數 `BINANCE_SQUARE_OPENAPI_KEY`，或存到官方位置 `~/.config/binance-square/openapi-key`。不印 key、不放進指令參數。
- 錯誤碼對照看 `vendor/binance-skills-hub/skills/binance/square-post/SKILL.md` 的 Common Errors。`20002`／`20022` 是敏感詞，改字重發。
