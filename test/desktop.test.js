const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { renderPage } = require('../src/rendering/pageRenderer');

test('desktop reports use small previews and keep ranking off the critical path', () => {
  for (const isIndex of [true, false]) {
    const html = renderPage('', '2026-12-09', { isIndex, generateRanking: false });
    assert.doesNotMatch(html, /<script src="[^"]*ranking_data/);
    const previews = [...html.matchAll(/<img src="([^"]+\.webp)"/g)];
    assert.equal(previews.length, 3);
    for (const [, src] of previews) {
      const file = path.resolve(__dirname, '..', isIndex ? '.' : 'reports', src);
      assert.ok(fs.statSync(file).size < 50000);
    }
    assert.match(html, /id="readingPages"/);
    assert.match(html, /id="libraryPages"/);
  }
});
