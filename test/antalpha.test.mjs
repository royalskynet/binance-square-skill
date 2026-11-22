import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');

test('Antalpha 卡住時限時結束', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sq-antalpha-'));
  const stubAl = join(dir, 'stub-al.sh');
  writeFileSync(stubAl, '#!/bin/bash\nsleep 30\n');
  chmodSync(stubAl, 0o755);

  const t0 = Date.now();
  const r = spawnSync('bash', [join(REPO, 'scripts/antalpha.sh')], {
    env: { ...process.env, AL_BIN: stubAl, AL_TIMEOUT: '1' },
    encoding: 'utf8',
  });
  const elapsed = Date.now() - t0;

  assert.ok(elapsed < 20000, `應在 20 秒內結束，實際 ${elapsed}ms`);
  assert.match(`${r.stdout}\n${r.stderr}`, /antalpha_ok: 0/);
});
