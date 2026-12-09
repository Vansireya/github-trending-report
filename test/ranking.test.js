const test = require('node:test');
const assert = require('node:assert/strict');

const ranking = require('../src/history/ranking');

test('calculateAppearances records each repository once per date', () => {
  const appearances = ranking.calculateAppearances([
    {
      date: '2026-10-02',
      data: [{ name: 'owner/repo' }, { name: 'owner/repo' }]
    },
    {
      date: '2026-10-03',
      data: [{ name: 'owner/repo' }, { name: 'owner/other' }]
    }
  ]);

  assert.deepEqual(appearances['owner/repo'], ['2026-10-03', '2026-10-02']);
  assert.deepEqual(appearances['owner/other'], ['2026-10-03']);
});
