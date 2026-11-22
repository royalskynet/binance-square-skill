# binance-square-skill

幣安廣場經營 skill（Claude Code／任何能讀 SKILL.md 的 agent）。

抓行情與熱門話題 → 照幣安官方四步公式寫繁中短評 → 去 AI 味檢查 → 你點頭 → 發到幣安廣場。

## 做什麼

- `scripts/hot.mjs`：抓幣安現貨 24h 行情，列主流幣、漲跌榜、成交額榜。公開 API，不用 key。
- `scripts/lint.mjs`：檢查字數、版面、標籤數、因果與條件詞、結尾不問問題、繁體、AI 味句型、喊單用語。
- `scripts/publish.mjs`：過檢查、查每日上限，再呼叫幣安官方發文腳本。
- `STYLE.md`：寫稿規範。結構取自幣安 CreatorAcademy 的四步公式。
- `SKILL.md`：agent 的操作流程。

## 安裝

需要 Node 18 以上、`opencc`（macOS：`brew install opencc`）。

```bash
git clone https://github.com/royalskynet/binance-square-skill
cd binance-square-skill
git clone --depth 1 --filter=blob:none --sparse https://github.com/binance/binance-skills-hub vendor/binance-skills-hub
git -C vendor/binance-skills-hub sparse-checkout set skills/binance/square-post
mkdir -p drafts
node --test test/
```

Claude Code：把這個資料夾連結到 `~/.claude/skills/binance-square`。

API key 到幣安廣場創作者中心產生：https://www.binance.com/square/creator-center/home
存成環境變數 `BINANCE_SQUARE_OPENAPI_KEY`，或用官方的 `save-key.mjs` 存到 `~/.config/binance-square/openapi-key`。

## 每日自動發文

`scripts/auto.sh` 用 `claude -p` 寫草稿、lint（最多 3 輪）、檢查資料新鮮度後發布。`--dry` 只產草稿不發。
每天最多 1 篇（含手動發的），失敗一律不發。暫停：`touch .auto-off`。

環境變數（都選用）：`SQUARE_MODEL`（預設 sonnet）、`SQUARE_ALLOWED_TOOLS`（無頭 claude 可用工具，需要其他資料源時加）、`SQUARE_NOTIFY_CMD`（從 stdin 讀通知內容）、`SQUARE_TOPICS_CMD`（印出廣場首頁文字的指令；抓到「熱門話題」段，草稿標籤就必須照抄其中一個，沒設或抓不到就不檢查）。排程用 launchd 或 cron 每天固定時間呼叫 `scripts/auto.sh`，發文時段自己決定。

## 環境變數與依賴

### 環境變數

| 變數 | 預設 | 作用 |
|---|---|---|
| `SQUARE_WRITER_TIMEOUT` | 480 | auto.sh 給寫稿者的逾時秒數；逾時（rc 124 或 137）直接 fail 並通知 |
| `SQUARE_MIN_SIGNALS` | 2 | lint 要求正文交叉的 Antalpha 訊號類數；auto.sh 在 Antalpha 成功段數 <2 時自動設 0 |
| `AL_BIN` | `~/.claude/skills/antalpha/bin/al` | antalpha.sh 呼叫的 al 路徑（測試用替身） |
| `AL_TIMEOUT` | 20 | antalpha.sh 每次 al call 的逾時秒數 |
| `SQUARE_OC_MODELS` | flash 系在前、`opencode-go/beam-free` 墊底 | writer-opencode.sh 備援候選，逐一探針，第一個有回應的才正式跑；全部無回應 exit 3 |
| `SQUARE_OC_PROBE_TIMEOUT` | 30 | 探針逾時秒數 |
| `SQUARE_OC_MODEL` | （不設） | 舊介面，設了就只用它、不探針 |

### 依賴

- 依賴 GNU `timeout`（macOS：`brew install coreutils`）；沒有時 `auto.sh`、`antalpha.sh`、`writer-opencode.sh` 會降級成不設逾時並印警告，不會失敗。
- 目前預設寫稿模型是 `opencode-go/deepseek-v4.1-flash`（2026-11-22 實測 beam-free 與兩個免費模型不回應）。

## 選用

[Antalpha MCP](https://mcp-skills.ai.antalpha.com/mcp) 補爆倉、恐懼貪婪指數、ETF 流量和新聞頭條。不接也能跑，草稿的分析會比較薄。

## 來源

- 官方發文 skill：https://github.com/binance/binance-skills-hub/tree/main/skills/binance/square-post
- 官方四步公式整理：https://www.bnxbot.com/blog/binance-square-posting-tips-guide
- 去 AI 味句型參考：[petergyang/no-ai-slop](https://github.com/petergyang/no-ai-slop)、[lieflat-less-ai-tone](https://github.com/larashero3-dotcom/lieflat-less-ai-tone) 的結論（只取規則，未複製原文）。

## 授權

MIT
