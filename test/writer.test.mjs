import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, chmodSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const WRITER = join(REPO, 'scripts/writer-opencode.sh');

function setupFakeOpencode({ hang = [] } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'sq-writer-'));
  const binDir = join(dir, 'bin');
  const calls = join(dir, 'real.calls');
  spawnSync('mkdir', ['-p', binDir]);
  const fake = join(binDir, 'opencode');
  writeFileSync(fake, `#!/usr/bin/env bash
set -eu
model=""
args=("$@")
for ((i=0; i<\${#args[@]}; i++)); do
  if [ "\${args[$i]}" = "-m" ]; then
    model="\${args[$((i+1))]}"
  fi
done
prompt="\${args[$((\${#args[@]}-1))]}"
for h in \${FAKE_HANG:-}; do
  if [ "$model" = "$h" ]; then
    sleep 30
    exit 0
  fi
done
if [ "$prompt" = "只回覆 OK 兩個字，不要呼叫任何工具。" ]; then
  echo "OK"
  exit 0
fi
printf '%s\\n' "$model" >> "$FAKE_REAL_CALLS"
echo "DONE"
`);
  chmodSync(fake, 0o755);
  return { dir, binDir, calls, hang: hang.join(' ') };
}

function runWriter({ models, hang, env = {} }) {
  const fx = setupFakeOpencode({ hang });
  const r = spawnSync('bash', [WRITER, '-p', '寫稿'], {
    cwd: REPO,
    env: {
      ...process.env,
      PATH: `${fx.binDir}:${process.env.PATH}`,
      SQUARE_OC_MODELS: models,
      SQUARE_OC_PROBE_TIMEOUT: '1',
      FAKE_HANG: fx.hang,
      FAKE_REAL_CALLS: fx.calls,
      ...env,
    },
    encoding: 'utf8',
    timeout: 15000,
  });
  return { ...r, calls: fx.calls };
}

test('writer 第一個模型卡住時選第二個', () => {
  const models = 'opencode-go/a-flash opencode-go/b-flash';
  const r = runWriter({ models, hang: ['opencode-go/a-flash'] });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(existsSync(r.calls), 'real.calls should exist');
  assert.equal(readFileSync(r.calls, 'utf8').trim(), 'opencode-go/b-flash');
});

test('writer 全部卡住時非 0 結束', () => {
  const models = 'opencode-go/a-flash opencode-go/b-flash';
  const r = runWriter({ models, hang: ['opencode-go/a-flash', 'opencode-go/b-flash'] });
  assert.equal(r.status, 3, r.stdout + r.stderr);
  assert.ok(!existsSync(r.calls), 'real.calls should not exist');
});
