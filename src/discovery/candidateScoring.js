function parseStars(value) {
  return parseInt(String(value || '0').replace(/,/g, ''), 10) || 0;
}

function sourceRank(candidate, type) {
  const source = candidate.sources.find(item => item.type === type);
  return source && source.rank ? source.rank : null;
}

function candidateFamily(candidate) {
  const text = `${candidate.name} ${candidate.description} ${(candidate.topics || []).join(' ')}`.toLowerCase();
  if (/agent|llm|model|inference|generative|\bai\b/.test(text)) return 'ai';
  if (/security|secret|auth|vulnerability|privacy/.test(text)) return 'security';
  if (/learn|course|book|tutorial|awesome/.test(text)) return 'learning';
  if (/database|server|cloud|infra|kubernetes|container/.test(text)) return 'infrastructure';
  if (/ui|frontend|react|vue|svelte|css|visualization/.test(text)) return 'frontend';
  return 'other';
}

function buildHistoryIndex(historyPools) {
  const history = new Map();
  historyPools.forEach(entry => {
    (entry.data || []).forEach(candidate => {
      const key = String(candidate.name || '').toLowerCase();
      if (!key) return;
      const record = history.get(key) || { appearances: 0, latestStars: 0, latestDate: '' };
      record.appearances += 1;
      if (entry.date > record.latestDate) {
        record.latestDate = entry.date;
        record.latestStars = parseStars(candidate.stars);
      }
      history.set(key, record);
    });
  });
  return history;
}

function qualityScore(candidate) {
  let score = 0;
  if (!/^(?:no description)?$/i.test(String(candidate.description || '').trim())) score += 8;
  if (candidate.language && candidate.language !== 'Unknown') score += 4;
  score += Math.min(6, (candidate.topics || []).length * 2);
  if (candidate.updatedAt) score += 3;
  return score;
}

function hasEditorialSource(candidate) {
  const description = String(candidate.description || '').trim();
  return Boolean(
    (description && !/^(?:no description|暂无描述)$/i.test(description)) ||
    (candidate.topics || []).length > 0
  );
}

function creativeSignals(candidate) {
  const text = `${candidate.name} ${candidate.description} ${(candidate.topics || []).join(' ')}`.toLowerCase();
  const rules = [
    ['local-first', /local-first|offline-first/],
    ['可视化', /visuali[sz]ation|visual tool|canvas/],
    ['创作工具', /creative|art|music|drawing|animation/],
    ['实验性想法', /experimental|prototype|playful|toy project/],
    ['轻量工具', /\bcli\b|browser extension|desktop app|single-purpose/],
    ['隐私与本地运行', /privacy|offline|self-hosted|local only/]
  ];
  return rules.filter(([, pattern]) => pattern.test(text)).map(([label]) => label);
}

function scoreCandidate(candidate, historyIndex) {
  const history = historyIndex.get(candidate.name.toLowerCase()) || { appearances: 0, latestStars: 0 };
  const stars = parseStars(candidate.stars);
  const growth = Math.max(0, stars - history.latestStars);
  const growthRate = history.latestStars > 0 ? growth / history.latestStars : 0;
  const dailyRank = sourceRank(candidate, 'trending-daily');
  const weeklyRank = sourceRank(candidate, 'trending-weekly');
  const recentSearch = sourceRank(candidate, 'recent-search');
  const ageDays = candidate.signals && candidate.signals.ageDays;
  const firstSeen = history.appearances === 0;
  const quality = qualityScore(candidate);
  const creative = creativeSignals(candidate);

  const hotScore =
    (dailyRank ? Math.max(8, 42 - dailyRank) : 0) +
    (weeklyRank ? Math.max(5, 26 - weeklyRank) : 0) +
    Math.min(16, Math.log10(stars + 1) * 4) +
    candidate.sources.length * 3 -
    history.appearances * 7;
  const newScore =
    (Number.isInteger(ageDays) ? Math.max(0, 36 - ageDays * 1.5) : 0) +
    (firstSeen ? 18 : 0) +
    (recentSearch ? 10 : 0) +
    Math.min(25, growthRate * 30) +
    quality -
    history.appearances * 5;
  const discoveryScore =
    creative.length * 9 +
    (firstSeen ? 18 : 0) +
    (recentSearch ? 12 : 0) +
    (stars > 0 && stars <= 500 ? 10 : 0) +
    (candidate.sources.length === 1 ? 5 : 0) +
    quality -
    history.appearances * 6;

  return {
    ...candidate,
    family: candidateFamily(candidate),
    scores: {
      hot: Math.round(hotScore),
      new: Math.round(newScore),
      discovery: Math.round(discoveryScore)
    },
    signals: {
      ...(candidate.signals || {}),
      firstSeen,
      previousAppearances: history.appearances,
      starGrowth: growth,
      starGrowthRate: Number(growthRate.toFixed(3)),
      qualityScore: quality,
      creative
    }
  };
}

function scoreCandidates(candidates, historyPools) {
  const historyIndex = buildHistoryIndex(historyPools);
  return candidates.map(candidate => scoreCandidate(candidate, historyIndex));
}

function reasonsFor(candidate, section) {
  const reasons = [];
  const dailyRank = sourceRank(candidate, 'trending-daily');
  const weeklyRank = sourceRank(candidate, 'trending-weekly');
  if (section === 'hot' && dailyRank) reasons.push(`Daily Trending 第 ${dailyRank} 名`);
  if (section === 'hot' && weeklyRank) reasons.push(`Weekly Trending 第 ${weeklyRank} 名`);
  if (section === 'new' && candidate.signals.ageDays !== null) reasons.push(`创建约 ${candidate.signals.ageDays} 天`);
  if (candidate.signals.firstSeen) reasons.push('近 30 天首次发现');
  if (candidate.signals.starGrowth > 0) reasons.push(`较上次记录增长 ${candidate.signals.starGrowth} Star`);
  if (section === 'discovery') reasons.push(...candidate.signals.creative);
  if (reasons.length === 0) reasons.push('来源与资料完整度综合得分较高');
  return reasons.slice(0, 3);
}

function selectDiscoveryRepositories(candidates, historyPools, quotas = { hot: 3, new: 3, discovery: 2 }) {
  const scoredCandidates = candidates.every(candidate => candidate.scores && candidate.signals)
    ? candidates
    : scoreCandidates(candidates, historyPools);
  const scored = scoredCandidates.filter(hasEditorialSource);
  const selected = [];
  const selectedNames = new Set();
  const familyCounts = new Map();

  function take(section, filter, limit) {
    scored.filter(filter).sort((a, b) => b.scores[section] - a.scores[section]).forEach(candidate => {
      if (selected.filter(item => item.section === section).length >= limit) return;
      if (selectedNames.has(candidate.name.toLowerCase())) return;
      if (candidate.family !== 'other' && (familyCounts.get(candidate.family) || 0) >= 2) return;
      selectedNames.add(candidate.name.toLowerCase());
      familyCounts.set(candidate.family, (familyCounts.get(candidate.family) || 0) + 1);
      selected.push({
        ...candidate,
        section,
        sectionLabel: section === 'hot' ? '今天值得看' : section === 'new' ? '新来的' : '私心推荐',
        selectionScore: candidate.scores[section],
        selectionReasons: reasonsFor(candidate, section)
      });
    });
  }

  take('hot', candidate => sourceRank(candidate, 'trending-daily') || sourceRank(candidate, 'trending-weekly'), quotas.hot);
  take('new', candidate => candidate.signals.isRecent || sourceRank(candidate, 'recent-search'), quotas.new);
  take('discovery', candidate => candidate.signals.creative.length > 0 || sourceRank(candidate, 'recent-search'), quotas.discovery);

  const targetTotal = quotas.hot + quotas.new + quotas.discovery;
  scored.sort((a, b) => Math.max(...Object.values(b.scores)) - Math.max(...Object.values(a.scores))).forEach(candidate => {
    if (selected.length >= targetTotal || selectedNames.has(candidate.name.toLowerCase())) return;
    selectedNames.add(candidate.name.toLowerCase());
    const section = candidate.signals.isRecent ? 'new' : 'discovery';
    selected.push({
      ...candidate,
      section,
      sectionLabel: section === 'new' ? '新来的' : '私心推荐',
      selectionScore: candidate.scores[section],
      selectionReasons: reasonsFor(candidate, section)
    });
  });

  if (scoredCandidates.length >= targetTotal && selected.length < targetTotal) {
    throw new Error(`只有 ${selected.length} 个候选项目具备可展示资料，需要 ${targetTotal} 个`);
  }

  return selected.slice(0, targetTotal).map((candidate, index) => ({ ...candidate, rank: index + 1 }));
}

module.exports = {
  buildHistoryIndex,
  creativeSignals,
  hasEditorialSource,
  parseStars,
  scoreCandidate,
  scoreCandidates,
  selectDiscoveryRepositories
};
