const test = require('node:test');
const assert = require('node:assert/strict');

const { scoreCandidate, selectDiscoveryRepositories } = require('../src/discovery/candidateScoring');

function candidate(name, source, options = {}) {
  return {
    name,
    url: `https://github.com/${name}`,
    description: options.description || 'A useful developer project',
    stars: options.stars || '100',
    language: options.language || 'JavaScript',
    topics: options.topics || [],
    createdAt: options.createdAt || null,
    updatedAt: '2026-01-14T00:00:00Z',
    sources: [{ type: source, rank: options.rank || 1 }],
    signals: {
      sourceCount: 1,
      ageDays: options.ageDays === undefined ? null : options.ageDays,
      isRecent: options.ageDays !== undefined && options.ageDays <= 14
    }
  };
}

test('scoreCandidate records novelty, growth, quality and creative signals', () => {
  const history = new Map([['owner/tool', { appearances: 1, latestStars: 50 }]]);
  const scored = scoreCandidate(candidate('owner/tool', 'recent-search', {
    stars: '100',
    ageDays: 5,
    description: 'A playful local-first visualization tool',
    topics: ['local-first', 'visualization']
  }), history);

  assert.equal(scored.signals.firstSeen, false);
  assert.equal(scored.signals.starGrowth, 50);
  assert.ok(scored.signals.creative.includes('local-first'));
  assert.ok(scored.scores.discovery > 0);
});

test('selectDiscoveryRepositories applies the 3/3/2 editorial quotas', () => {
  const candidates = [
    candidate('hot/one', 'trending-daily', { rank: 1, stars: '10,000' }),
    candidate('hot/two', 'trending-daily', { rank: 2, stars: '8,000' }),
    candidate('hot/three', 'trending-weekly', { rank: 1, stars: '7,000' }),
    candidate('new/one', 'recent-search', { ageDays: 1 }),
    candidate('new/two', 'recent-search', { ageDays: 2 }),
    candidate('new/three', 'recent-search', { ageDays: 3 }),
    candidate('odd/one', 'recent-search', { ageDays: 8, description: 'A playful local-first canvas' }),
    candidate('odd/two', 'recent-search', { ageDays: 9, description: 'An experimental offline creative tool' })
  ];
  const selected = selectDiscoveryRepositories(candidates, [], { hot: 3, new: 3, discovery: 2 });

  assert.equal(selected.length, 8);
  assert.deepEqual(selected.reduce((counts, item) => {
    counts[item.section] = (counts[item.section] || 0) + 1;
    return counts;
  }, {}), { hot: 3, new: 3, discovery: 2 });
  assert.ok(selected.every(item => item.selectionReasons.length > 0));
  assert.deepEqual(selected.map(item => item.rank), [1, 2, 3, 4, 5, 6, 7, 8]);
});

test('selectDiscoveryRepositories replaces candidates without editorial source material', () => {
  const candidates = [
    candidate('hot/empty', 'trending-daily', { rank: 1, description: 'No description', language: 'Unknown' }),
    candidate('hot/one', 'trending-daily', { rank: 2 }),
    candidate('hot/two', 'trending-daily', { rank: 3 }),
    candidate('hot/three', 'trending-weekly', { rank: 1 }),
    candidate('new/one', 'recent-search', { ageDays: 1 }),
    candidate('new/two', 'recent-search', { ageDays: 2 }),
    candidate('new/three', 'recent-search', { ageDays: 3 }),
    candidate('odd/one', 'recent-search', { ageDays: 8, description: 'A playful local-first canvas' }),
    candidate('odd/two', 'recent-search', { ageDays: 9, description: 'An experimental offline creative tool' })
  ];
  const selected = selectDiscoveryRepositories(candidates, [], { hot: 3, new: 3, discovery: 2 });

  assert.equal(selected.length, 8);
  assert.ok(selected.every(item => item.name !== 'hot/empty'));
});

test('selectDiscoveryRepositories fails instead of publishing an incomplete grid', () => {
  const candidates = Array.from({ length: 8 }, (_, index) =>
    candidate(`empty/${index}`, 'trending-daily', { description: 'No description' })
  );

  assert.throws(
    () => selectDiscoveryRepositories(candidates, [], { hot: 3, new: 3, discovery: 2 }),
    /具备可展示资料/
  );
});
