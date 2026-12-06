const test = require('node:test');
const assert = require('node:assert/strict');

const { extractReadmeExcerpt, selectDailyRepositories } = require('../src/scraper');

test('extractReadmeExcerpt removes README decoration and keeps useful prose', () => {
  const excerpt = extractReadmeExcerpt(`# Project Name

![badge](https://example.com/badge.svg)

A useful tool for coding agents.

[Read the guide](https://example.com/guide)

\`\`\`sh
npm install
\`\`\`
`);

  assert.match(excerpt, /A useful tool for coding agents/);
  assert.match(excerpt, /Read the guide/);
  assert.doesNotMatch(excerpt, /badge\.svg|npm install|```/);
});

test('selectDailyRepositories favors fresh projects and limits repeated entries', () => {
  const candidates = Array.from({ length: 14 }, (_, index) => ({
    rank: index + 1,
    name: `owner/repo-${index + 1}`,
    description: index < 6 ? 'AI agent developer tool' : 'A useful open source project'
  }));
  const appearances = new Map([
    ['owner/repo-1', { count: 3, recent: true }],
    ['owner/repo-2', { count: 2, recent: true }],
    ['owner/repo-3', { count: 1, recent: false }]
  ]);

  const selected = selectDailyRepositories(candidates, appearances);

  assert.equal(selected.length, 9);
  assert.ok(selected.filter(repo => appearances.has(repo.name)).length <= 2);
  assert.deepEqual(selected.map(repo => repo.rank), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.ok(selected.every(repo => Number.isInteger(repo.originalRank)));
});
