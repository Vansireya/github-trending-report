/**
 * GitHub Trending 爬虫脚本
 * 功能：抓取 GitHub Trending 候选项目并精选每日 9 个
 */
const cheerio = require('cheerio');
const fs = require('fs');
const path = require('path');
const config = require('./config');
const githubClient = require('./github/githubClient');
const { buildCandidatePool, getRecentSearchWindow } = require('./discovery/candidatePool');
const { scoreCandidates, selectDiscoveryRepositories } = require('./discovery/candidateScoring');
const { readCandidateHistory } = require('./history/historyReader');
const fileStore = require('./infrastructure/fileStore');
const { mapWithConcurrency } = require('./infrastructure/retry');
const { validateCandidatePool, validateDiscoverySelection, validateTrendingRepositories } = require('./validation/reportData');
const { getTargetDate } = require('./infrastructure/cli');

const CANDIDATE_LIMIT = 25;
const DAILY_LIMIT = 8;

function extractReadmeExcerpt(content) {
  return String(content || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^\s*#+\s*/gm, '')
    .replace(/^\s*[-|: ]{3,}\s*$/gm, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1200);
}

async function enrichRepository(repo, client = githubClient) {
  try {
    const metadata = await client.fetchRepository(repo.name);
    const defaultBranch = metadata.default_branch || 'main';
    let readmeExcerpt = '';

    try {
      readmeExcerpt = extractReadmeExcerpt(await client.fetchReadme(repo.name, defaultBranch));
    } catch (error) {
      console.warn(`未能读取 ${repo.name} 的 README:`, error.message);
    }

    return {
      ...repo,
      description: /^(?:no description)?$/i.test(String(repo.description || '').trim())
        ? metadata.description || repo.description
        : repo.description,
      language: /^(?:unknown)?$/i.test(String(repo.language || '').trim())
        ? metadata.language || repo.language
        : repo.language,
      topics: Array.isArray(metadata.topics) ? metadata.topics.slice(0, 8) : [],
      readmeExcerpt
    };
  } catch (error) {
    console.warn(`未能补全 ${repo.name} 的仓库资料:`, error.message);
    return repo;
  }
}

async function enrichRepositories(repositories, client = githubClient) {
  return mapWithConcurrency(repositories, 4, repo => enrichRepository(repo, client));
}

function projectFamily(repo) {
  const text = `${repo.name || ''} ${repo.description || ''} ${(repo.topics || []).join(' ')}`.toLowerCase();
  if (/agent|llm|model|inference|generative|ai\b/.test(text)) return 'ai';
  if (/security|secret|auth|vulnerability|crypto/.test(text)) return 'security';
  if (/learn|course|book|tutorial|awesome/.test(text)) return 'learning';
  if (/database|server|cloud|infra|kubernetes|container/.test(text)) return 'infrastructure';
  if (/ui|frontend|react|vue|svelte|css/.test(text)) return 'frontend';
  return 'other';
}

function loadRecentAppearances(days = 7) {
  const dataDir = path.join(__dirname, '../data');
  if (!fs.existsSync(dataDir)) return new Map();
  const files = fs.readdirSync(dataDir).filter(file => /^trending_\d{4}-\d{2}-\d{2}\.json$/.test(file)).sort().reverse().slice(0, days);
  const appearances = new Map();
  files.forEach(function(file, dayIndex) {
    try {
      const data = JSON.parse(fs.readFileSync(path.join(dataDir, file), 'utf8'));
      data.forEach(repo => {
        const key = String(repo.name || '').toLowerCase();
        const record = appearances.get(key) || { count: 0, recent: false };
        record.count += 1;
        if (dayIndex < 3) record.recent = true;
        appearances.set(key, record);
      });
    } catch (error) {
      console.warn(`跳过无法读取的历史数据 ${file}:`, error.message);
    }
  });
  return appearances;
}

function selectDailyRepositories(candidates, appearances = loadRecentAppearances()) {
  const scored = candidates.map(function(repo, index) {
    const history = appearances.get(String(repo.name || '').toLowerCase()) || { count: 0, recent: false };
    return { ...repo, originalRank: repo.rank || index + 1, family: projectFamily(repo), repeatCount: history.count, selectionScore: 100 - index * 3 - history.count * 12 - (history.recent ? 22 : 0) };
  }).sort((a, b) => b.selectionScore - a.selectionScore);

  const selected = [];
  const familyCounts = new Map();
  const take = function(repo) {
    selected.push(repo);
    familyCounts.set(repo.family, (familyCounts.get(repo.family) || 0) + 1);
  };
  scored.filter(repo => repo.repeatCount === 0).forEach(function(repo) {
    if (selected.length >= DAILY_LIMIT) return;
    if ((familyCounts.get(repo.family) || 0) >= 2 && repo.family !== 'other') return;
    take(repo);
  });
  scored.filter(repo => repo.repeatCount > 0).forEach(function(repo) {
    if (selected.length >= DAILY_LIMIT) return;
    if (selected.filter(item => item.repeatCount > 0).length >= 2) return;
    if ((familyCounts.get(repo.family) || 0) >= 2 && repo.family !== 'other') return;
    take(repo);
  });
  scored.forEach(function(repo) {
    if (selected.length >= DAILY_LIMIT || selected.some(item => item.name === repo.name)) return;
    take(repo);
  });
  return selected.map(function(repo, index) {
    const { family, repeatCount, selectionScore, ...result } = repo;
    return { ...result, rank: index + 1 };
  });
}

/**
 * 获取 GitHub Trending 项目数据
 * @returns {Promise<Array>} 包含前 10 个 Trending 项目信息的数组
 */
async function fetchTrending() {
  const result = await fetchDiscoveryData(getTargetDate());
  return result.selected;
}

async function optionalSource(name, operation) {
  try {
    return await operation();
  } catch (error) {
    console.warn(`${name} 候选来源不可用:`, error.message);
    return [];
  }
}

async function fetchDiscoveryData(targetDate, client = githubClient) {
  console.log('正在收集多来源候选项目...');
  const window = getRecentSearchWindow(targetDate, config.discovery.recentDays);
  const [dailyPage, weekly, recentSearch] = await Promise.all([
    client.fetchTrendingPage('daily'),
    optionalSource('Weekly Trending', async () => parseTrendingPage(await client.fetchTrendingPage('weekly'))),
    optionalSource('近期项目搜索', () => client.searchRecentRepositories(
      window.startDate,
      window.endDate,
      config.discovery.recentLimit
    ))
  ]);

  const daily = parseTrendingPage(dailyPage);
  const candidates = validateCandidatePool(buildCandidatePool(daily, weekly, recentSearch, targetDate));
  const history = readCandidateHistory(targetDate, config.discovery.historyDays);
  const scoredCandidates = scoreCandidates(candidates, history);
  const selected = selectDiscoveryRepositories(scoredCandidates, history, config.discovery.quotas);
  const counts = selected.reduce((result, candidate) => {
    result[candidate.section] = (result[candidate.section] || 0) + 1;
    return result;
  }, {});
  console.log(`候选池共 ${candidates.length} 个项目，选出热门 ${counts.hot || 0}、新项目 ${counts.new || 0}、意外发现 ${counts.discovery || 0}`);
  return {
    candidates: scoredCandidates,
    selected: validateDiscoverySelection(await enrichRepositories(selected, client))
  };
}

function parseTrendingPage(page) {
    const $ = cheerio.load(page);
    const repositories = [];
    
    // 选择 GitHub 上的仓库列表项
    $('.Box article.Box-row').each((index, element) => {
      if (index >= CANDIDATE_LIMIT) return false;
      
      // 提取项目名称
      const nameElement = $(element).find('h2.h3 a');
      let name = nameElement.text().replace(/\s+/g, '').trim();
      
      // 提取URL
      let url = nameElement.attr('href');
      if (url && !url.startsWith('http')) {
        url = 'https://github.com' + url;
      }
      
      // 提取描述
      const descriptionElement = $(element).find('p.col-9');
      let description = 'No description';
      if (descriptionElement.length > 0) {
        description = descriptionElement.text().trim();
      }
      
      // 提取编程语言
      let language = 'Unknown';
      const languageElement = $(element).find('[itemprop="programmingLanguage"]');
      if (languageElement.length > 0) {
        language = languageElement.text().trim();
      }
      
      // 提取 Star 数量
      let stars = '0';
      const starLink = $(element).find('a[href*="/stargazers"]');
      if (starLink.length > 0) {
        stars = starLink.text().trim().replace(/\s+/g, '');
      }

      // 构建项目对象
      const repo = {
        rank: index + 1,
        name: name,
        url: url,
        description: description,
        stars: stars,
        language: language
      };
      
      repositories.push(repo);
    });

    if (repositories.length === 0) {
      throw new Error('未从 GitHub Trending 页面解析到任何项目，页面结构可能已变化');
    }
    
    return repositories;
}

/**
 * 保存数据到文件
 * @param {Array} data - 要保存的数据
 * @param {string} filename - 文件名
 */
function saveDataToFile(data, filename) {
  const filePath = path.join(__dirname, '../data', filename);
  
  validateTrendingRepositories(data);
  fileStore.writeJSONAtomic(filePath, data);
  console.log(`数据已保存到 ${filePath}`);
}

function saveCandidatePool(candidates, filename) {
  const filePath = path.join(__dirname, '../data', filename);
  validateCandidatePool(candidates);
  fileStore.writeJSONAtomic(filePath, candidates);
  console.log(`候选池已保存到 ${filePath}`);
}

/**
 * 主函数
 */
async function main() {
  try {
    console.log(`开始抓取 GitHub Trending 前 ${CANDIDATE_LIMIT} 名候选项目...`);
    
    const today = getTargetDate();
    const discovery = await fetchDiscoveryData(today);
    const trendingRepos = discovery.selected;
    
    // 打印到控制台
    console.log('\n=== GitHub Trending Top 10 ===');
    console.log(JSON.stringify(trendingRepos, null, 2));
    
    const filename = `trending_${today}.json`;
    saveDataToFile(trendingRepos, filename);
    saveCandidatePool(discovery.candidates, `candidates_${today}.json`);
    
    console.log('\n任务完成！');
  } catch (error) {
    console.error('程序执行出错:', error.message);
    process.exitCode = 1;
  }
}

// 如果直接运行此文件，则执行主函数
if (require.main === module) {
  main();
}

module.exports = {
  fetchTrending,
  fetchDiscoveryData,
  saveDataToFile,
  extractReadmeExcerpt,
  enrichRepository,
  enrichRepositories,
  selectDailyRepositories,
  projectFamily,
  parseTrendingPage,
  saveCandidatePool
};
