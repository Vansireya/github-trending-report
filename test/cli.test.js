const test = require('node:test');
const assert = require('node:assert/strict');

const { parseDateArgument } = require('../src/infrastructure/cli');

test('parseDateArgument accepts valid dates and rejects invalid dates', () => {
  assert.equal(parseDateArgument(['--date', '2026-12-06']), '2026-12-06');
  assert.equal(parseDateArgument([]), null);
  assert.throws(() => parseDateArgument(['--date', '2026-02-30']), /无效日期/);
  assert.throws(() => parseDateArgument(['--date']), /YYYY-MM-DD/);
});
