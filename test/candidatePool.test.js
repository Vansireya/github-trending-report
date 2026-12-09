const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { buildCandidatePool, getRecentSearchWindow } = require('../src/discovery/candidatePool');
const { fetchDiscoveryData, parseTrendingPage } = require('../src/scraper');

const fixtures = path.join(__dirname, 'fixtures');
const trendingPage = fs.readFileSync(path.join(fixtures, 'trending.html'), 'utf8');
const searchItems = JSON.parse(fs.readFileSync(path.join(fixtures, 'search-repositories.json'), 'utf8')).items;

test('buildCandidatePool merges sources without duplicating repositories', () => {
  const daily = parseTrendingPage(trendingPage);
  const pool = buildCandidatePool(daily, daily.slice(0, 1), searchItems, '2026-01-02');
  const alpha = pool.find(candidate => candidate.name === 'owner/alpha');
  const spark = pool.find(candidate => candidate.name === 'newcomer/spark');

  assert.equal(pool.length, 3);
  assert.deepEqual(alpha.sources.map(source => source.type), [
    'trending-daily',
    'trending-weekly',
    'recent-search'
  ]);
  assert.equal(alpha.signals.sourceCount, 3);
  assert.equal(spark.signals.isRecent, true);
});

test('fetchDiscoveryData selects across the combined candidate pool', async () => {
  const client = {
    fetchTrendingPage: async () => trendingPage,
    searchRecentRepositories: async () => searchItems,
    fetchRepository: async name => ({ default_branch: 'main', topics: name === 'owner/alpha' ? ['tool'] : [] }),
    fetchReadme: async () => '# Project\nUseful project.'
  };
  const result = await fetchDiscoveryData('2026-01-02', client);

  assert.deepEqual(result.selected.map(repo => repo.name), ['owner/alpha', 'owner/beta', 'newcomer/spark']);
  assert.equal(result.selected.find(repo => repo.name === 'newcomer/spark').section, 'new');
  assert.ok(result.candidates.every(candidate => candidate.scores && candidate.signals));
});

test('getRecentSearchWindow creates an inclusive UTC date range', () => {
  assert.deepEqual(getRecentSearchWindow('2026-01-14', 14), {
    startDate: '2026-01-01',
    endDate: '2026-01-14'
  });
});
