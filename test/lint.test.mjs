import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lint } from '../scripts/lint.mjs';

const GOOD = `$BTC 一天跌 4.9%，被清掉的多單有 3.56 億美元。

24 小時爆倉 3.97 億美元，九成是多單，金額是近 30 天中位數的快 5 倍。恐懼貪婪指數掉到 13，BTC ETF 昨天又流出 1.85 億美元。

這三個放在一起，代表槓桿多單在被清，現貨買盤沒有進來接。爆倉清完之前，反彈很容易再被砸回去。

所以我現在不抄底。如果爆倉量降回平常水準、BTC 站回 68,000，我才會試小倉位。跌破 63,000 就繼續等。

$BNB 跌 7.4%，比大餅深。平台幣在大盤出事的時候通常跌更多，先不碰。

等站回再進的，和已經在分批撿的，這兩邊的成本差了快兩個點。

#比特币走低 #BTC`;

test('乾淨草稿通過', () => {
  assert.deepEqual(lint(GOOD), []);
});

test('沒有代幣標籤要擋', () => {
  assert.ok(lint(GOOD.replaceAll('$', '')).some((e) => e.includes('代幣')));
});

test('AI 味句型要擋', () => {
  const bad = GOOD.replace('所以我現在不抄底。', '這不是恐慌而是洗盤。值得注意的是我不抄底。');
  const errs = lint(bad);
  assert.ok(errs.some((e) => e.includes('二元對比')));
  assert.ok(errs.some((e) => e.includes('填充詞')));
});

test('AI 套話與免責官腔要擋', () => {
  for (const w of ['未來可期', '建議關注', '眾所周知', '蓄勢待發', '表現穩健', '潛力巨大', '價值重估', '生態賦能']) {
    assert.ok(lint(GOOD.replace('先不碰', `先不碰，${w}`)).some((e) => e.includes('AI 套話')), w);
  }
  for (const w of ['不構成投資建議', '僅供參考', '投資有風險', '風險自負', 'DYOR']) {
    assert.ok(lint(GOOD.replace('先不碰', `先不碰，${w}`)).some((e) => e.includes('免責官腔')), w);
  }
});

test('序號與冒號揭示要擋', () => {
  const bad = GOOD.replace('所以我現在', '1. 所以我現在').replace('等站回再進的', '重點：等站回再進的');
  const errs = lint(bad);
  assert.ok(errs.some((e) => e.includes('序號')));
  assert.ok(errs.some((e) => e.includes('冒號')));
});

test('簡體字要擋', () => {
  assert.ok(lint(GOOD.replace('不抄底', '不抄底这')).some((e) => e.includes('簡體')));
});

test('喊單用語要擋', () => {
  assert.ok(lint(GOOD.replace('先不碰', '這波穩賺')).some((e) => e.includes('喊單')));
});

test('字數過長與段落太長要擋', () => {
  const long = GOOD.replace('先不碰。', '先不碰。'.repeat(80));
  const errs = lint(long);
  assert.ok(errs.some((e) => e.startsWith('字數')));
  assert.ok(errs.some((e) => e.includes('每段')));
});

test('只列數字沒觀點要擋', () => {
  const flat = GOOD.replace('代表', '有').replace('所以', '').replace('如果', '').replaceAll('站回', '回到').replace('跌破', '低於');
  const errs = lint(flat);
  assert.ok(errs.some((e) => e.includes('因果')));
  assert.ok(errs.some((e) => e.includes('條件')));
});

test('結尾有問句要擋，開頭問句不擋', () => {
  assert.ok(lint(GOOD.replace('成本差了快兩個點。', '成本差了快兩個點？')).some((e) => e.includes('問句')));
  assert.ok(!lint(GOOD.replace('一天跌 4.9%，', '一天跌 4.9%？')).some((e) => e.includes('問句')));
});

test('標籤數量要擋', () => {
  assert.ok(lint(GOOD.replace(' #BTC', '')).some((e) => e.includes('#話題')));
  assert.ok(lint(GOOD.replace('#比特币走低 #BTC', '')).some((e) => e.includes('#話題')));
  assert.ok(lint(GOOD.replace('#BTC', '#BTC #美联储 #爆仓 #降息')).some((e) => e.includes('#話題')));
  assert.ok(lint(GOOD.replace('$BNB', '$BNB $ETH $SOL')).some((e) => e.includes('上限')));
});

test('泛標籤最多一個', () => {
  assert.ok(lint(GOOD.replace('#BTC', '#山寨币')).length === 0);
  assert.ok(lint(GOOD.replace('#BTC', '#山寨币 #加密市场')).some((e) => e.includes('泛標籤')));
});

test('#話題 裡的簡體不算錯', () => {
  assert.ok(!lint(GOOD).some((e) => e.includes('簡體')));
});

test('「我」太多要擋', () => {
  assert.ok(!lint(GOOD).some((e) => e.includes('「我」')));
  assert.ok(lint(GOOD.replace('先不碰', '我先不碰')).some((e) => e.includes('「我」')));
});

test('只用一類訊號要擋', () => {
  const one = GOOD.replace('恐懼貪婪指數掉到 13，BTC ETF 昨天又流出 1.85 億美元。', '').replace('這三個放在一起，', '');
  assert.ok(lint(one).some((e) => e.includes('Antalpha 訊號')));
});

test('兩類訊號（爆倉＋資金費率）通過該項', () => {
  const two = GOOD.replace('恐懼貪婪指數掉到 13，BTC ETF 昨天又流出 1.85 億美元。', '資金費率轉正。');
  assert.ok(!lint(two).some((e) => e.includes('Antalpha 訊號')));
});

test('恐慌指數加爆倉不被交叉訊號規則擋', () => {
  const text = `$BTC 跌得很快，市場情緒一下變差。

恐慌指數掉到很低，代表大家都在怕。24 小時爆倉金額也衝高，槓桿多單被洗掉很多，所以短線反彈會比較弱。

因為槓桿還沒清乾淨，現貨又沒明顯接手，這種盤容易再往下磨。

如果爆倉量降下來、價格站回前高，我才會考慮分批進場。守不住支撐就繼續等。

#比特币走低 #BTC`;
  const errs = lint(text);
  assert.ok(!errs.some((e) => e.includes('Antalpha 訊號')), errs.join('\n'));
});
