import { test } from 'node:test';
import assert from 'node:assert/strict';
import { match } from '../scripts/inflow.mjs';

const SOLCA = 'So11AbCdEfGhIjKlMnOpQrStUvWxYz1234567890abc';
const coins = [
  { coin: 'ARB', networkList: [{ network: 'BSC', contractAddress: '0xAAAA' }, { network: 'SOL', contractAddress: SOLCA }, { network: 'BASE', contractAddress: '0xBBBB' }] },
  { coin: 'USDC', networkList: [{ network: 'BSC', contractAddress: '0xUSDC' }] },
  { coin: 'LOW', networkList: [{ network: 'BSC', contractAddress: '0xLOW' }] },
];
const tk = (s, vol) => ({ symbol: s, lastPrice: '1', priceChangePercent: '5', quoteVolume: String(vol) });
const tickers = [tk('ARBUSDT', 5e7), tk('USDCUSDT', 9e9), tk('LOWUSDT', 1e6)];
const row = (ca, inflow, traders) => ({ ca, inflow, traders, priceChangeRate: '9' });

test('地址命中且過門檻才進候選', () => {
  const r = match({ 56: [row('0xaaaa', 150000, 3)], CT_501: [], 8453: [] }, coins, tickers);
  assert.deepEqual(r.candidates.map((c) => c.coin), ['ARB']);
});

test('同代號不同地址的仿幣要拒絕', () => {
  const r = match({ 56: [row('0xFAKE', 9e6, 20)], CT_501: [], 8453: [] }, coins, tickers);
  assert.equal(r.spotMatched, 0);
});

test('門檻：金額不足或地址數不足都不算', () => {
  assert.equal(match({ 56: [row('0xAAAA', 99999, 9)], CT_501: [], 8453: [] }, coins, tickers).candidates.length, 0);
  assert.equal(match({ 56: [row('0xAAAA', 9e6, 2)], CT_501: [], 8453: [] }, coins, tickers).candidates.length, 0);
});

test('Solana 地址分大小寫，EVM 不分', () => {
  assert.equal(match({ 56: [], CT_501: [row(SOLCA, 2e5, 5)], 8453: [] }, coins, tickers).candidates.length, 1);
  assert.equal(match({ 56: [], CT_501: [row(SOLCA.toLowerCase(), 2e5, 5)], 8453: [] }, coins, tickers).spotMatched, 0);
});

test('穩定幣與低成交量現貨幣排除', () => {
  const r = match({ 56: [row('0xUSDC', 9e6, 9), row('0xLOW', 9e6, 9)], CT_501: [], 8453: [] }, coins, tickers);
  assert.equal(r.spotMatched, 0);
});

test('某條鏈地址索引為 0 要丟錯，不能當成今天沒有', () => {
  const noSol = coins.map((c) => ({ ...c, networkList: c.networkList.filter((n) => n.network !== 'SOL') }));
  assert.throws(() => match({ 56: [], CT_501: [], 8453: [] }, noSol, tickers), /SOL/);
});
