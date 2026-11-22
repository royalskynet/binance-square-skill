import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, cpSync, writeFileSync, readFileSync, existsSync, chmodSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');

const GOOD = `$BTC 一天跌 4.9%，被清掉的多單有 3.56 億美元。

24 小時爆倉 3.97 億美元，九成是多單，金額是近 30 天中位數的快 5 倍。恐懼貪婪指數掉到 13，BTC ETF 昨天又流出 1.85 億美元。

這三個放在一起，代表槓桿多單在被清，現貨買盤沒有進來接。爆倉清完之前，反彈很容易再被砸回去。

所以我現在不抄底。如果爆倉量降回平常水準、BTC 站回 68,000，我才會試小倉位。跌破 63,000 就繼續等。

$BNB 跌 7.4%，比大餅深。平台幣在大盤出事的時候通常跌更多，先不碰。

等站回再進的，和已經在分批撿的，這兩邊的成本差了快兩個點。

#比特币走低 #BTC`;

const taipei = (offsetS = 0) =>
  new Date(Date.now() + offsetS * 1000).toLocaleString('sv', { timeZone: 'Asia/Taipei' });

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'sq-auto-'));
  cpSync(join(REPO, 'scripts'), join(dir, 'scripts'), { recursive: true });
  cpSync(join(REPO, 'prompts'), join(dir, 'prompts'), { recursive: true });
  mkdirSync(join(dir, 'drafts'));
  const stubClaude = join(dir, 'stub-claude.sh');
  writeFileSync(stubClaude, `#!/bin/bash
f="$(printf '%s' "$2" | grep -o 'drafts/[0-9-]*\\.md' | head -n 1)"
case "$STUB_MODE" in
  good) printf -- '---\\nstatus: draft\\nsource_at: %s\\n---\\n%s\\n' "$STUB_SRC" "$STUB_BODY" > "$f" ;;
  junk) printf -- '---\\nstatus: draft\\nsource_at: %s\\n---\\n太短\\n' "$STUB_SRC" > "$f" ;;
  nodata) echo NO_DATA ;;
esac
`);
  const stubPublish = join(dir, 'stub-publish.sh');
  writeFileSync(stubPublish, `#!/bin/bash
echo "$1" >> "${dir}/publish.calls"
sed -i '' 's/^status:.*/status: posted\\nposted_at: ${taipei()}\\nlink: https:\\/\\/example.test\\/p1/' "$1"
`);
  const stubNotify = join(dir, 'stub-notify.sh');
  writeFileSync(stubNotify, `#!/bin/bash\ncat >> "${dir}/notify.log"\n`);
  for (const f of [stubClaude, stubPublish, stubNotify]) chmodSync(f, 0o755);
  return { dir, stubClaude, stubPublish, stubNotify };
}

function run(ctx, { mode, src = taipei(-60).replaceAll('-', '/'), args = [], topics = '', body = GOOD, env = {} }) {
  return spawnSync('bash', [join(ctx.dir, 'scripts/auto.sh'), ...args], {
    env: {
      ...process.env,
      SQUARE_CLAUDE_CMD: ctx.stubClaude,
      SQUARE_PUBLISH_CMD: ctx.stubPublish,
      SQUARE_NOTIFY_CMD: `bash ${ctx.stubNotify}`,
      AL_BIN: '/bin/false', // 預設 Antalpha 掛掉，測試不打網路
      STUB_MODE: mode,
      STUB_SRC: src,
      STUB_BODY: body,
      ...env,
      ...(topics ? { SQUARE_TOPICS_CMD: `echo '登入 熱門話題 ${topics} 12 次瀏覽 查看更多 推薦關注'` } : {}),
    },
    encoding: 'utf8',
  });
}

const published = (ctx) => existsSync(join(ctx.dir, 'publish.calls'));
const notified = (ctx) => (existsSync(join(ctx.dir, 'notify.log')) ? readFileSync(join(ctx.dir, 'notify.log'), 'utf8') : '');

test('source_at 夾 U+2009 細空白也能解析並發布', () => {
  const ctx = setup();
  const r = run(ctx, { mode: 'good', src: taipei(-60).replaceAll('-', '/').replace(' ', '\u2009') });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(published(ctx));
});

test('SQUARE_ANGLE 會附進寫稿提示詞，沒設就不附', () => {
  const ctx = setup();
  const seen = join(ctx.dir, 'prompt.seen');
  writeFileSync(ctx.stubClaude, `#!/bin/bash\nprintf '%s' "$2" > "${seen}"\necho NO_DATA\n`);
  run(ctx, { mode: 'good', env: { SQUARE_ANGLE: '昨晚急殺急拉' } });
  assert.match(readFileSync(seen, 'utf8'), /今日指定角度】昨晚急殺急拉/);
  const ctx2 = setup();
  const seen2 = join(ctx2.dir, 'prompt.seen');
  writeFileSync(ctx2.stubClaude, `#!/bin/bash\nprintf '%s' "$2" > "${seen2}"\necho NO_DATA\n`);
  run(ctx2, { mode: 'good' });
  assert.doesNotMatch(readFileSync(seen2, 'utf8'), /今日指定角度/);
});

test('正常路徑：lint 過、資料新鮮 → 發布並通知連結', () => {
  const ctx = setup();
  const r = run(ctx, { mode: 'good' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(published(ctx));
  assert.match(notified(ctx), /已發布 https:\/\/example\.test\/p1/);
});

test('--dry 不發布', () => {
  const ctx = setup();
  const r = run(ctx, { mode: 'good', args: ['--dry'] });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(!published(ctx));
});

test('lint 三輪都沒過 → 不發、通知失敗', () => {
  const ctx = setup();
  const r = run(ctx, { mode: 'junk' });
  assert.notEqual(r.status, 0);
  assert.ok(!published(ctx));
  assert.match(notified(ctx), /未發布/);
});

test('資料過期 → 不發', () => {
  const ctx = setup();
  const r = run(ctx, { mode: 'good', src: taipei(-7200).replaceAll('-', '/') });
  assert.notEqual(r.status, 0);
  assert.ok(!published(ctx));
  assert.match(notified(ctx), /過期/);
});

test('NO_DATA → 不發、通知失敗', () => {
  const ctx = setup();
  const r = run(ctx, { mode: 'nodata' });
  assert.notEqual(r.status, 0);
  assert.ok(!published(ctx));
  assert.match(notified(ctx), /NO_DATA/);
});

test('今天已發過 → 略過，不呼叫 claude 也不發', () => {
  const ctx = setup();
  writeFileSync(join(ctx.dir, 'drafts/x.md'), `---\nstatus: posted\nposted_at: ${taipei()}\n---\n舊文\n`);
  const r = run(ctx, { mode: 'good' });
  assert.equal(r.status, 0);
  assert.ok(!published(ctx));
  assert.equal(notified(ctx), '');
});

test('過去多篇已發草稿與多行 lint 錯誤都能帶進提示詞', () => {
  const ctx = setup();
  for (const n of ['a', 'b']) {
    writeFileSync(join(ctx.dir, `drafts/${n}.md`), `---\nstatus: posted\nposted_at: 2020-01-0${n === 'a' ? 1 : 2} 10:00:00\n---\n${n} 開頭句\n\n內文\n`);
  }
  const r = run(ctx, { mode: 'junk' });
  assert.ok(!r.stderr.includes('awk'), r.stderr);
  assert.ok(!published(ctx));
});

const TOPIC = '加密市场大幅回调，多名巨鲸遭遇清算';

test('抓到熱門話題但標籤沒照抄 → 不發', () => {
  const ctx = setup();
  const r = run(ctx, { mode: 'good', topics: TOPIC });
  assert.notEqual(r.status, 0);
  assert.ok(!published(ctx));
  assert.match(notified(ctx), /未發布/);
});

test('標籤照抄熱門話題原文 → 發布', () => {
  const ctx = setup();
  const body = GOOD.replace('#比特币走低', `#${TOPIC}`);
  const r = run(ctx, { mode: 'good', topics: TOPIC, body });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(published(ctx));
});

test('.auto-off 存在 → 略過', () => {
  const ctx = setup();
  writeFileSync(join(ctx.dir, '.auto-off'), '');
  const r = run(ctx, { mode: 'good' });
  assert.equal(r.status, 0);
  assert.ok(!published(ctx));
});

const ONE_SIGNAL = GOOD.replace('恐懼貪婪指數掉到 13，BTC ETF 昨天又流出 1.85 億美元。', '').replace('這三個放在一起，', '')
  .replace('$BNB 跌 7.4%，', '$BNB 跌 7.4%，平台幣在大盤轉弱時通常跌得比主流幣多，')
  .replace('先不碰。', '先不碰。\n\n成交量縮回平常水準之前，山寨幣的反彈多半撐不住，這種時候手上現金多一點比較自在。');

test('Antalpha 掛掉：放寬交叉訊號檢查，只有一類訊號的草稿照樣能發', () => {
  const ctx = setup();
  const r = run(ctx, { mode: 'good', body: ONE_SIGNAL });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(published(ctx));
  assert.match(readFileSync(join(ctx.dir, 'logs/auto.log'), 'utf8'), /Antalpha 成功段數 0\/5/);
});

test('Antalpha 正常：只有一類訊號的草稿被擋，不發', () => {
  const ctx = setup();
  const fakeAl = join(ctx.dir, 'fake-al.sh');
  writeFileSync(fakeAl, '#!/bin/bash\necho "資料 $2"\n');
  chmodSync(fakeAl, 0o755);
  const r = run(ctx, { mode: 'good', body: ONE_SIGNAL, env: { AL_BIN: fakeAl } });
  assert.notEqual(r.status, 0);
  assert.ok(!published(ctx));
  assert.match(notified(ctx), /Antalpha 訊號/);
});

test('寫稿者卡住：逾時就 fail 並通知，不重試三輪', () => {
  const ctx = setup();
  writeFileSync(ctx.stubClaude, '#!/bin/bash\nsleep 5\n');
  const t0 = Date.now();
  const r = run(ctx, { mode: 'good', env: { SQUARE_WRITER_TIMEOUT: '1' } });
  assert.notEqual(r.status, 0);
  assert.ok(Date.now() - t0 < 4500, '應在約 1 秒逾時就結束');
  assert.match(notified(ctx), /逾時/);
  assert.ok(!published(ctx));
});

test('寫稿者忽略 TERM 仍判逾時', () => {
  const ctx = setup();
  writeFileSync(ctx.stubClaude, '#!/bin/bash\ntrap "" TERM\nsleep 30\n');
  chmodSync(ctx.stubClaude, 0o755);
  const t0 = Date.now();
  const r = run(ctx, { mode: 'good', env: { SQUARE_WRITER_TIMEOUT: '1' } });
  const elapsed = Date.now() - t0;
  assert.notEqual(r.status, 0);
  assert.match(notified(ctx), /逾時/);
  assert.ok(!published(ctx));
  assert.ok(elapsed < 15000, `總耗時應 < 15 秒，實際 ${elapsed}ms`);
});
