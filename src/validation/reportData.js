function validateTrendingRepositories(repositories) {
  if (!Array.isArray(repositories) || repositories.length === 0) {
    throw new Error('Trending 数据必须是非空数组');
  }
  const names = new Set();
  repositories.forEach((repo, index) => {
    if (!repo || typeof repo.name !== 'string' || !repo.name.includes('/')) {
      throw new Error(`Trending 第 ${index + 1} 项缺少有效仓库名`);
    }
    if (!/^https:\/\/github\.com\//.test(String(repo.url || ''))) {
      throw new Error(`Trending 项目链接无效: ${repo.name}`);
    }
    const key = repo.name.toLowerCase();
    if (names.has(key)) throw new Error(`Trending 项目重复: ${repo.name}`);
    names.add(key);
  });
  return repositories;
}

function validateDailyReport(report) {
  if (!report || typeof report !== 'object' || !Array.isArray(report.projects)) {
    throw new Error('日报数据结构无效');
  }
  if (!report.title || !report.opening || report.projects.length === 0) {
    throw new Error('日报缺少标题、导语或项目');
  }
  return report;
}

function validateCandidatePool(candidates) {
  if (!Array.isArray(candidates) || candidates.length === 0) throw new Error('候选池必须是非空数组');
  candidates.forEach((candidate, index) => {
    if (!candidate || !candidate.name || !/^https:\/\/github\.com\//.test(String(candidate.url || ''))) {
      throw new Error(`候选池第 ${index + 1} 项无效`);
    }
    if (!Array.isArray(candidate.sources) || candidate.sources.length === 0) {
      throw new Error(`候选项目缺少来源: ${candidate.name}`);
    }
  });
  return candidates;
}

function validateDiscoverySelection(repositories) {
  validateTrendingRepositories(repositories);
  repositories.forEach(repo => {
    if (!['hot', 'new', 'discovery'].includes(repo.section)) {
      throw new Error(`精选项目缺少有效栏目: ${repo.name}`);
    }
    if (!Array.isArray(repo.selectionReasons) || repo.selectionReasons.length === 0) {
      throw new Error(`精选项目缺少选择理由: ${repo.name}`);
    }
  });
  return repositories;
}

function validateRankingData(data) {
  if (!data || !['week', 'month', 'quarter', 'discoveries'].every(key => Array.isArray(data[key]))) {
    throw new Error('排行榜数据结构无效');
  }
  if (!data.appearances || typeof data.appearances !== 'object') {
    throw new Error('排行榜缺少项目出现记录');
  }
  return data;
}

module.exports = { validateCandidatePool, validateDailyReport, validateDiscoverySelection, validateRankingData, validateTrendingRepositories };
