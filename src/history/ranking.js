const config = require('../config');

function calculateRanking(historyData) {
  const repoMap = new Map();

  for (const { date, data } of historyData) {
    if (!Array.isArray(data)) continue;

    for (const repo of data) {
      if (!repo || !repo.name) continue;

      if (!repoMap.has(repo.name)) {
        repoMap.set(repo.name, {
          name: repo.name,
          url: repo.url || '',
          description: repo.description || '',
          stars: repo.stars || '0',
          count: 0,
          dates: [],
          latestDate: date
        });
      }

      const repoInfo = repoMap.get(repo.name);
      if (!repoInfo.dates.includes(date)) {
        repoInfo.count++;
        repoInfo.dates.push(date);
      }

      if (date > repoInfo.latestDate) {
        repoInfo.latestDate = date;
        repoInfo.url = repo.url || repoInfo.url;
        repoInfo.description = repo.description || repoInfo.description;
        repoInfo.stars = repo.stars || repoInfo.stars;
      }
    }
  }

  return Array.from(repoMap.values())
    .sort((a, b) => {
      if (a.count !== b.count) return b.count - a.count;
      const aStars = parseInt(String(a.stars).replace(/,/g, '')) || 0;
      const bStars = parseInt(String(b.stars).replace(/,/g, '')) || 0;
      return bStars - aStars;
    })
    .slice(0, config.ranking.maxItems)
    .map(item => {
      const { latestDate, ...rankingItem } = item;
      return rankingItem;
    });
}

function calculateDiscoveries(historyData) {
  const latestDate = historyData.reduce(function(result, item) {
    return item.date > result ? item.date : result;
  }, '');
  const latestEntry = historyData.find(function(item) { return item.date === latestDate; });
  const mainFeedNames = new Set(
    Array.isArray(latestEntry && latestEntry.data)
      ? latestEntry.data.filter(function(repo) { return Number(repo.rank) <= 8; }).map(function(repo) { return repo.name; })
      : []
  );
  const candidates = new Map();

  for (const { date, data } of historyData) {
    if (!Array.isArray(data)) continue;
    for (const repo of data) {
      if (!repo || !repo.name || mainFeedNames.has(repo.name)) continue;
      if (/^(?:no description|暂无描述)?$/i.test(String(repo.description || '').trim())) continue;

      if (!candidates.has(repo.name)) {
        candidates.set(repo.name, {
          ...repo,
          count: 0,
          dates: [],
          latestDate: date,
          latestRank: Number(repo.rank) || 99
        });
      }

      const candidate = candidates.get(repo.name);
      if (!candidate.dates.includes(date)) {
        candidate.count += 1;
        candidate.dates.push(date);
      }
      if (date > candidate.latestDate) {
        Object.assign(candidate, repo, {
          latestDate: date,
          latestRank: Number(repo.rank) || 99
        });
      }
    }
  }

  return Array.from(candidates.values())
    .sort(function(a, b) {
      if (a.latestDate !== b.latestDate) return b.latestDate.localeCompare(a.latestDate);
      if (a.count !== b.count) return a.count - b.count;
      return a.latestRank - b.latestRank;
    })
    .slice(0, 12)
    .map(function(item) {
      const badge = item.latestDate === latestDate
        ? '今日候选'
        : item.count === 1 ? '刚刚出现' : '近几天冒头';
      const { latestDate: itemDate, latestRank, ...discovery } = item;
      return { ...discovery, badge };
    });
}

function calculateAppearances(historyData) {
  const appearances = {};
  for (const { date, data } of historyData) {
    if (!Array.isArray(data)) continue;
    for (const repo of data) {
      if (!repo || !repo.name) continue;
      if (!appearances[repo.name]) appearances[repo.name] = [];
      if (!appearances[repo.name].includes(date)) appearances[repo.name].push(date);
    }
  }
  Object.values(appearances).forEach(function(dates) { dates.sort().reverse(); });
  return appearances;
}

module.exports = { calculateRanking, calculateDiscoveries, calculateAppearances };
