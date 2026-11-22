// 聰明錢 24h 淨流入榜（幣安 Web3 公開 API，同官方 crypto-market-rank 的 smart-money-inflow），
// 只留「幣安現貨有上架」的代幣。由 hot.mjs 呼叫，不單獨執行，不需要 key。
// 比對用合約地址（鏈 + 地址），不用代號：鏈上同代號的仿幣很多，代號比對會把仿幣誤認成現貨幣。
// inflow 單位是 USD、traders 是聰明錢地址數（官方 references/cli.md）。
// 門檻：淨流入 ≥ 10 萬美元且 ≥ 3 個地址才算候選，低於門檻不能當「聰明錢流入」的論點。

const INFLOW = 'https://web3.binance.com/bapi/defi/v1/public/wallet-direct/tracker/wallet/token/inflow/rank/query/ai';
const COINS = 'https://www.binance.com/bapi/capital/v1/public/capital/getNetworkCoinAll';
// 官方 chainId → 幣安提幣網路代號
export const CHAINS = { 56: 'BSC', CT_501: 'SOL', 8453: 'BASE' };
export const MIN_INFLOW_USD = 100_000;
export const MIN_TRADERS = 3;
const MIN_QUOTE_VOL = 20_000_000; // 同 hot.mjs
const STABLES = new Set(['USDC', 'FDUSD', 'TUSD', 'USDP', 'DAI', 'EUR', 'USD1', 'XUSD', 'BFUSD', 'RLUSD', 'U', 'USDE', 'PYUSD', 'USDT']);

const addrKey = (network, ca) => `${network}:${network === 'SOL' ? ca : String(ca).toLowerCase()}`;

// inflowByChain: { chainId: [{ca, inflow, traders, priceChangeRate}] }
// coins: getNetworkCoinAll 的 data；tickers: ticker/24hr 的陣列
export function match(inflowByChain, coins, tickers) {
  const spotByAddr = new Map();
  const perNet = {};
  for (const c of coins) {
    for (const n of c.networkList ?? []) {
      if (!n.contractAddress) continue;
      spotByAddr.set(addrKey(n.network, n.contractAddress), c.coin);
      perNet[n.network] = (perNet[n.network] ?? 0) + 1;
    }
  }
  // 空結果防呆：任一鏈的地址索引是 0，代表欄位或網路代號變了，不能當成「今天沒有」
  for (const net of Object.values(CHAINS)) {
    if (!perNet[net]) throw new Error(`幣種表沒有 ${net} 的合約地址，網路代號或欄位可能變了`);
  }
  const spot = new Map(tickers.filter((t) => t.symbol.endsWith('USDT')).map((t) => [t.symbol.slice(0, -4), t]));
  const all = [];
  for (const [chainId, rows] of Object.entries(inflowByChain)) {
    const network = CHAINS[chainId];
    for (const r of rows) {
      const coin = spotByAddr.get(addrKey(network, r.ca));
      const t = coin && spot.get(coin);
      if (!t || STABLES.has(coin) || Number(t.quoteVolume) < MIN_QUOTE_VOL) continue;
      all.push({
        coin,
        chain: network,
        smartMoneyInflowUsd: Math.round(Number(r.inflow)),
        smartMoneyTraders: Number(r.traders),
        onchainChangePct: Number(r.priceChangeRate),
        spotChangePct: Number(t.priceChangePercent),
      });
    }
  }
  all.sort((a, b) => b.smartMoneyInflowUsd - a.smartMoneyInflowUsd);
  return {
    candidates: all.filter((c) => c.smartMoneyInflowUsd >= MIN_INFLOW_USD && c.smartMoneyTraders >= MIN_TRADERS),
    spotMatched: all.length,
    scanned: Object.values(inflowByChain).reduce((s, r) => s + r.length, 0),
  };
}

async function getJson(url, init) {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
  return res.json();
}

// 失敗不丟錯：回 { candidates: [], error }，讓 hot.mjs 照常輸出行情
export async function fetchInflow(tickers) {
  try {
    const inflowByChain = {};
    await Promise.all(Object.keys(CHAINS).map(async (chainId) => {
      const j = await getJson(INFLOW, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'Accept-Encoding': 'identity', 'User-Agent': 'binance-web3/3.0 (Skill)' },
        body: JSON.stringify({ chainId, period: '24h', tagType: 2 }),
      });
      if (j.code !== '000000' || !Array.isArray(j.data)) throw new Error(`inflow ${chainId}: code ${j.code}`);
      inflowByChain[chainId] = j.data;
    }));
    const coins = await getJson(COINS);
    if (coins.code !== '000000' || !Array.isArray(coins.data)) throw new Error('幣種表格式異常');
    return match(inflowByChain, coins.data, tickers);
  } catch (e) {
    return { candidates: [], error: e.message };
  }
}
