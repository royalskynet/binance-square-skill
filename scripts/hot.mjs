#!/usr/bin/env node
// 抓幣安現貨 24h 行情，挑出當天異動幣，輸出 JSON 給寫稿用。公開 API，不需要 key。
// 用法：node scripts/hot.mjs [--top 5]

import { fetchInflow } from './inflow.mjs';

const API ='https://api.binance.com/api/v3/ticker/24hr';
const MIN_QUOTE_VOL = 20_000_000; // 成交額低於 2000 萬 USDT 的幣不列，避免冷門幣亂跳
const STABLES = new Set(['USDC', 'FDUSD', 'TUSD', 'USDP', 'DAI', 'EUR', 'USD1', 'XUSD', 'BFUSD', 'RLUSD', 'U', 'USDE', 'PYUSD']);

const i = process.argv.indexOf('--top');
const topN = i > 0 ? Number(process.argv[i + 1]) || 5 : 5;

const res = await fetch(API);
if (!res.ok) {
  console.error(`行情 API 失敗：HTTP ${res.status}`);
  process.exit(1);
}
const raw = await res.json();
const rows = raw
  .filter((r) => r.symbol.endsWith('USDT'))
  .map((r) => ({
    coin: r.symbol.slice(0, -4),
    price: Number(r.lastPrice),
    changePct: Number(r.priceChangePercent),
    quoteVolM: Math.round(Number(r.quoteVolume) / 1e6),
  }))
  .filter((r) => !STABLES.has(r.coin) && r.quoteVolM * 1e6 >= MIN_QUOTE_VOL);

const pick = (coin) => rows.find((r) => r.coin === coin) ?? null;
const byChange = [...rows].sort((a, b) => b.changePct - a.changePct);

// 聰明錢流入（選用）：只含幣安現貨有的幣、淨流入 ≥10 萬美元且 ≥3 個地址；多數日子是空的，失敗也不影響行情輸出
const inflow = await fetchInflow(raw);

console.log(JSON.stringify({
  // 'sv' 格式固定為 ASCII（zh-TW 在部分 ICU 會夾 U+2009 細空白，讓 auto.sh 的 date -j 解析失敗）
  at: new Date().toLocaleString('sv', { timeZone: 'Asia/Taipei' }).replaceAll('-', '/'),
  majors: { BTC: pick('BTC'), ETH: pick('ETH'), BNB: pick('BNB') },
  gainers: byChange.slice(0, topN),
  losers: byChange.slice(-topN).reverse(),
  volume: [...rows].sort((a, b) => b.quoteVolM - a.quoteVolM).slice(0, topN),
  smartMoneyInflow: { ...inflow, candidates: inflow.candidates.slice(0, topN) },
}, null, 2));
