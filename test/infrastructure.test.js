const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const fileStore = require('../src/infrastructure/fileStore');
const { mapWithConcurrency, withRetry } = require('../src/infrastructure/retry');
const { validateRankingData, validateTrendingRepositories } = require('../src/validation/reportData');

test('fileStore atomically writes text and JSON without leaving temporary files', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'github-report-'));
  const textPath = path.join(directory, 'report.md');
  const jsonPath = path.join(directory, 'report.json');

  fileStore.writeTextAtomic(textPath, 'report');
  fileStore.writeJSONAtomic(jsonPath, { ok: true });

  assert.equal(fs.readFileSync(textPath, 'utf8'), 'report');
  assert.deepEqual(fileStore.readJSON(jsonPath), { ok: true });
  assert.deepEqual(fs.readdirSync(directory).sort(), ['report.json', 'report.md']);
});

test('withRetry retries transient failures and preserves result order with concurrency', async () => {
  let attempts = 0;
  const result = await withRetry(async () => {
    attempts++;
    if (attempts < 2) throw new Error('temporary');
    return 'ok';
  }, { attempts: 2, baseDelay: 1 });

  assert.equal(result, 'ok');
  assert.equal(attempts, 2);
  assert.deepEqual(await mapWithConcurrency([3, 1, 2], 2, async value => value * 2), [6, 2, 4]);
});

test('data validators reject incomplete generated data', () => {
  assert.throws(() => validateTrendingRepositories([{ name: 'invalid' }]), /有效仓库名/);
  assert.throws(() => validateRankingData({ week: [] }), /排行榜数据结构无效/);
});
