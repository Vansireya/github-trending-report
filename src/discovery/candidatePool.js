function sourceEntry(type, rank) {
  return { type, rank: Number(rank) || null };
}

function fromTrending(repo, type) {
  return {
    name: repo.name,
    url: repo.url,
    description: repo.description || 'No description',
    stars: repo.stars || '0',
    language: repo.language || 'Unknown',
    topics: [],
    createdAt: null,
    updatedAt: null,
    sources: [sourceEntry(type, repo.rank)]
  };
}

function fromSearch(repo, rank, targetDate) {
  const createdAt = repo.created_at || null;
  const ageDays = createdAt
    ? Math.max(0, Math.floor((Date.parse(`${targetDate}T23:59:59Z`) - Date.parse(createdAt)) / 86400000))
    : null;
  return {
    name: repo.full_name,
    url: repo.html_url,
    description: repo.description || 'No description',
    stars: Number(repo.stargazers_count || 0).toLocaleString('en-US'),
    language: repo.language || 'Unknown',
    topics: Array.isArray(repo.topics) ? repo.topics.slice(0, 8) : [],
    createdAt,
    updatedAt: repo.updated_at || null,
    sources: [sourceEntry('recent-search', rank)],
    signals: { ageDays, isRecent: ageDays !== null && ageDays <= 14 }
  };
}

function mergeCandidate(target, incoming) {
  const sourceTypes = new Set(target.sources.map(source => source.type));
  incoming.sources.forEach(source => {
    if (!sourceTypes.has(source.type)) target.sources.push(source);
  });
  if (/^(?:no description)?$/i.test(String(target.description || '').trim())) {
    target.description = incoming.description;
  }
  if (target.language === 'Unknown') target.language = incoming.language;
  if (target.topics.length === 0 && incoming.topics.length > 0) target.topics = incoming.topics;
  target.createdAt = target.createdAt || incoming.createdAt;
  target.updatedAt = target.updatedAt || incoming.updatedAt;
  target.signals = { ...(target.signals || {}), ...(incoming.signals || {}) };
  return target;
}

function buildCandidatePool(daily, weekly, recentSearch, targetDate) {
  const candidates = new Map();
  const add = candidate => {
    const key = candidate.name.toLowerCase();
    if (candidates.has(key)) mergeCandidate(candidates.get(key), candidate);
    else candidates.set(key, candidate);
  };

  daily.forEach(repo => add(fromTrending(repo, 'trending-daily')));
  weekly.forEach(repo => add(fromTrending(repo, 'trending-weekly')));
  recentSearch.forEach((repo, index) => add(fromSearch(repo, index + 1, targetDate)));

  return Array.from(candidates.values()).map(candidate => ({
    ...candidate,
    signals: {
      ...(candidate.signals || {}),
      sourceCount: candidate.sources.length
    }
  }));
}

function getRecentSearchWindow(targetDate, days) {
  const end = new Date(`${targetDate}T00:00:00Z`);
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - days + 1);
  return { startDate: start.toISOString().slice(0, 10), endDate: targetDate };
}

module.exports = { buildCandidatePool, fromSearch, fromTrending, getRecentSearchWindow, mergeCandidate };
