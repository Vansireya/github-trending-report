/**
 * 数据处理模块
 * 负责所有数据处理逻辑：读取历史 JSON、计算排行榜、提取中文摘要等
 */

const fs = require('fs');
const path = require('path');
const config = require('./config');
const ranking = require('./history/ranking');
const navigation = require('./history/navigation');
const historyReader = require('./history/historyReader');
const fileStore = require('./infrastructure/fileStore');
const { validateRankingData } = require('./validation/reportData');

// 项目摘要缓存（用于存储 Markdown 中的中文描述）
let projectSummariesCache = {};

// 翻译缓存
let translationCache = {};
const TRANSLATION_CACHE_FILE = 'translation_cache.json';

/**
 * 加载项目摘要
 * 从 Markdown 内容中提取项目的中文描述（一句话概括）
 * @param {string} markdownContent - Markdown 文件内容
 * @returns {Object} 项目名称到中文描述的映射对象
 */
function loadProjectSummaries(markdownContent) {
  projectSummariesCache = {};
  appendProjectSummaries(markdownContent);
  return projectSummariesCache;
}

function appendProjectSummaries(markdownContent) {
  // 同时兼容段落格式和旧版无序列表格式
  const projectRegex = /^###\s+([^\n]+)\r?\n([\s\S]*?)(?=^###\s+|(?![\s\S]))/gm;
  let match;

  while ((match = projectRegex.exec(markdownContent)) !== null) {
    const name = match[1].trim();
    const summaryMatch = match[2].match(/^(?:[-*]\s+)?\*\*一句话概括\*\*[：:]\s*(.+)$/m);
    if (!summaryMatch) {
      continue;
    }
    const summary = summaryMatch[1].trim();

    // 存储完整项目名（包含 owner）
    projectSummariesCache[name.toLowerCase()] = summary;

    // 同时存储简略项目名（仅仓库名部分）
    const nameParts = name.split('/');
    if (nameParts.length > 1) {
      projectSummariesCache[nameParts[nameParts.length - 1].toLowerCase()] = summary;
    }
  }

}

function loadHistoricalProjectSummaries() {
  const reportsDir = config.directories.reports;
  projectSummariesCache = {};
  if (!fs.existsSync(reportsDir)) return projectSummariesCache;

  const files = fs.readdirSync(reportsDir)
    .filter(file => file.startsWith(config.filePatterns.markdownPrefix) && file.endsWith('.md'))
    .sort();
  for (const file of files) {
    appendProjectSummaries(fs.readFileSync(path.join(reportsDir, file), 'utf8'));
  }
  return projectSummariesCache;
}

/**
 * 获取项目的中文摘要
 * 优先从缓存中查找，其次返回原始描述
 * @param {string} projectName - 项目名称
 * @param {string} originalDesc - 原始英文描述
 * @returns {string} 中文摘要或原始描述
 */
function getChineseSummary(projectName, originalDesc) {
  // 优先查找完整项目名
  const nameKey = projectName.toLowerCase();
  if (projectSummariesCache[nameKey]) {
    return projectSummariesCache[nameKey];
  }

  // 其次查找简略项目名
  const nameParts = projectName.split('/');
  if (nameParts.length > 1) {
    const shortName = nameParts[nameParts.length - 1].toLowerCase();
    if (projectSummariesCache[shortName]) {
      return projectSummariesCache[shortName];
    }
  }

  // 如果都找不到，使用简单的翻译回退机制
  if (originalDesc) {
    const translated = simpleTranslate(originalDesc);
    if (translated !== originalDesc) {
      return translated;
    }
  }

  // 如果都找不到，返回原始描述或默认文本
  return originalDesc || '暂无描述';
}

/**
 * 简单的英文到中文翻译回退
 * 当没有匹配到 Markdown 中的中文摘要时使用
 * @param {string} text - 英文文本
 * @returns {string} 翻译后的中文文本（如果识别到关键词）
 */
function simpleTranslate(text) {
  if (!text) return text;

  // 常见技术关键词翻译映射
  const keywordMap = {
    // AI/机器学习
    'ai': '人工智能',
    'artificial intelligence': '人工智能',
    'machine learning': '机器学习',
    'deep learning': '深度学习',
    'neural': '神经网络',
    'llm': '大语言模型',
    'language model': '语言模型',
    'gpt': 'GPT',
    'chatbot': '聊天机器人',

    // 开发工具
    'framework': '框架',
    'library': '库',
    'tool': '工具',
    'developer': '开发者',
    'development': '开发',
    'cli': '命令行工具',
    'sdk': '开发工具包',
    'api': '接口',

    // Web相关
    'web': 'Web',
    'frontend': '前端',
    'backend': '后端',
    'fullstack': '全栈',
    'react': 'React',
    'vue': 'Vue',
    'angular': 'Angular',
    'node': 'Node.js',
    'javascript': 'JavaScript',
    'typescript': 'TypeScript',

    // 数据相关
    'database': '数据库',
    'data': '数据',
    'cache': '缓存',
    'server': '服务器',
    'cloud': '云',
    'docker': 'Docker',
    'kubernetes': 'Kubernetes',

    // 开源相关
    'open source': '开源',
    'opensource': '开源',
    'github': 'GitHub',
    'repository': '仓库',

    // 功能描述
    'build': '构建',
    'create': '创建',
    'manage': '管理',
    'deploy': '部署',
    'test': '测试',
    'monitor': '监控',
    'optimize': '优化',
    'automate': '自动化',
    'generate': '生成',
    'parse': '解析',
    'convert': '转换',

    // 常用形容词
    'fast': '快速',
    'simple': '简单',
    'easy': '易于',
    'powerful': '强大',
    'modern': '现代',
    'lightweight': '轻量级',
    'high-performance': '高性能',
    'real-time': '实时',
    'distributed': '分布式',

    // 应用领域
    'crypto': '加密货币',
    'blockchain': '区块链',
    'video': '视频',
    'audio': '音频',
    'image': '图像',
    'game': '游戏',
    'mobile': '移动',
    'desktop': '桌面',

    // 常用动词短语
    'self-hosted': '自托管',
    'open-source': '开源',
    'cross-platform': '跨平台',
    'real-time': '实时',
    'file': '文件',
    'system': '系统',
    'plugin': '插件',
    'extension': '扩展'
  };

  let result = text;

  // 如果文本很短，直接尝试匹配关键词
  if (text.length < 100) {
    const lowerText = text.toLowerCase();

    // 尝试从关键词映射中找到匹配
    for (const [eng, chi] of Object.entries(keywordMap)) {
      if (lowerText.includes(eng)) {
        // 简单替换，但保持原有大小写格式的某些特征
        result = result.replace(new RegExp(eng, 'gi'), chi);
      }
    }
  }

  // 如果没有发生任何变化，返回原文
  if (result === text && text.length > 20) {
    // 对于较长的描述，添加一个提示前缀
    return `📝 ${text}`;
  }

  return result;
}

/**
 * 生成排行榜数据并保存到文件
 * 同时生成近7天、近30天、近90天的排行榜
 * @returns {Object} 排行榜数据对象
 */
function generateRankingData() {
  // 加载翻译缓存
  loadTranslationCache();
  loadHistoricalProjectSummaries();

  // 读取各时间范围的历史数据
  const weekData = historyReader.readHistoryData(config.ranking.week);
  const monthData = historyReader.readHistoryData(config.ranking.month);
  const quarterData = historyReader.readHistoryData(config.ranking.quarter);

  // 计算各时间范围的排行榜
  const weekRanking = ranking.calculateRanking(weekData);
  const monthRanking = ranking.calculateRanking(monthData);
  const quarterRanking = ranking.calculateRanking(quarterData);
  const discoveries = ranking.calculateDiscoveries(weekData).map(item => enrichRankingItem(item));
  const appearances = ranking.calculateAppearances(quarterData);

  // 为排行榜添加中文描述和详细信息（用于悬浮窗）
  const weekRankingWithCN = weekRanking.map(item => enrichRankingItem(item));
  const monthRankingWithCN = monthRanking.map(item => enrichRankingItem(item));
  const quarterRankingWithCN = quarterRanking.map(item => enrichRankingItem(item));

  // 保存翻译缓存
  saveTranslationCache();

  // 组装排行榜数据
  const rankingData = validateRankingData({
    week: weekRankingWithCN,
    month: monthRankingWithCN,
    quarter: quarterRankingWithCN,
    discoveries,
    appearances
  });

  // 写入文件
  const rankingFilePath = path.join(
    config.directories.data,
    config.filePatterns.rankingDataFile
  );

  try {
    fileStore.writeTextAtomic(rankingFilePath, 'var rankingData = ' + JSON.stringify(rankingData) + ';');
    console.log('排行榜数据已生成:', rankingFilePath);
  } catch (error) {
    console.error('写入排行榜数据文件失败:', error.message);
  }

  return rankingData;
}

/**
 * 丰富排行榜项目信息
 * 添加中文描述、详细信息等
 * @param {Object} item - 原始项目数据
 * @returns {Object} 丰富后的项目数据
 */
function enrichRankingItem(item) {
  // 获取中文摘要（简短版本，用于列表显示）
  const summary = getChineseSummary(item.name, item.description);
  const shortDesc = /[\u3400-\u9fff]/.test(summary) ? summary : buildChineseFallback(item);

  // 获取详细描述（用于悬浮窗）
  const detailedDesc = getDetailedDescription(item);

  return {
    ...item,
    chineseDesc: shortDesc,      // 简短描述，用于列表
    detailedDesc: detailedDesc   // 详细描述，用于悬浮窗
  };
}

function buildChineseFallback(item) {
  const description = String(item.description || '').toLowerCase();
  const rules = [
    [/skill|practice|engineer/, '面向开发者的工程技能与实践资源合集。'],
    [/artist|designer|filmmaker|art|creative/, '面向艺术家、设计师和影视创作者的创作工具。'],
    [/security|audit|safe/, '用于检查项目安全性与风险的开源工具。'],
    [/agent|\bai\b|llm|model/, '围绕人工智能与智能体工作流构建的开源项目。'],
    [/database|postgres|sql/, '用于数据库开发与数据管理的开源工具。'],
    [/design|\bui\b|frontend/, '用于界面设计与前端开发的开源工具。'],
    [/image|video|audio|voice/, '用于多媒体内容处理与创作的开源工具。'],
    [/robot|hardware/, '面向机器人或硬件开发的开源项目。'],
    [/code|developer|\bide\b/, '用于改善软件开发流程与效率的开源工具。']
  ];
  const match = rules.find(([pattern]) => pattern.test(description));
  return match ? match[1] : '一个近期持续受到关注的开源项目。';
}

/**
 * 获取项目的详细描述（用于悬浮窗）
 * @param {Object} item - 项目数据
 * @returns {string} 详细描述
 */
function getDetailedDescription(item) {
  // 如果有中文摘要，返回中文摘要
  const cnSummary = getChineseSummary(item.name, item.description);
  if (cnSummary && cnSummary !== item.description && cnSummary !== '暂无描述') {
    return cnSummary;
  }

  // 否则尝试 AI 翻译
  if (item.description) {
    const translated = translateWithCache(item.name, item.description);
    if (translated) {
      return translated;
    }
  }

  // 最后返回原始描述
  return item.description || '暂无描述';
}

/**
 * 加载翻译缓存
 */
function loadTranslationCache() {
  const cachePath = path.join(config.directories.data, TRANSLATION_CACHE_FILE);
  try {
    if (fs.existsSync(cachePath)) {
      const content = fs.readFileSync(cachePath, 'utf8');
      translationCache = JSON.parse(content);
      console.log('已加载翻译缓存:', Object.keys(translationCache).length, '条');
    }
  } catch (error) {
    console.warn('加载翻译缓存失败:', error.message);
    translationCache = {};
  }
}

/**
 * 保存翻译缓存
 */
function saveTranslationCache() {
  const cachePath = path.join(config.directories.data, TRANSLATION_CACHE_FILE);
  try {
    fileStore.writeJSONAtomic(cachePath, translationCache);
    console.log('翻译缓存已保存');
  } catch (error) {
    console.warn('保存翻译缓存失败:', error.message);
  }
}

/**
 * 使用缓存进行翻译
 * @param {string} projectName - 项目名称
 * @param {string} text - 待翻译文本
 * @returns {string|null} 翻译后的文本
 */
const https = require('https');

function translateWithCache(projectName, text) {
  if (!text) return null;

  const cacheKey = projectName.toLowerCase();

  if (translationCache[cacheKey]) {
    return translationCache[cacheKey];
  }

  const simpleTranslated = simpleTranslate(text);
  if (simpleTranslated !== text) {
    translationCache[cacheKey] = simpleTranslated;
    return simpleTranslated;
  }

  if (text.length > 20) {
    const fallbackText = `📝 ${text}`;
    translationCache[cacheKey] = fallbackText;
  }

  if (config.openai.enabled && config.openai.apiKey) {
    translateWithOpenAI(text).then(translated => {
      if (translated) {
        translationCache[cacheKey] = translated;
        console.log(`[AI翻译] ${projectName}: ${translated}`);
      }
    }).catch(err => {});
  }

  return null;
}

async function translateWithOpenAI(text) {
  const maxRetries = 2;
  const timeout = 10000;

  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      const result = await Promise.race([
        callOpenAI(text),
        new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout')), timeout))
      ]);
      return result;
    } catch (error) {
      console.warn(`翻译重试 ${attempt + 1}/${maxRetries}:`, error.message);
      if (attempt === maxRetries - 1) {
        console.error('OpenAI 翻译最终失败:', error.message);
      }
    }
  }
  return null;
}

function callOpenAI(text) {
  return new Promise((resolve, reject) => {
    const apiKey = config.openai.apiKey;
    const model = config.openai.model || 'gpt-3.5-turbo';

    const postData = JSON.stringify({
      model: model,
      messages: [
        {
          role: 'system',
          content: '你是一个技术翻译助手。请将以下英文技术项目描述翻译成简洁的中文（50字以内），只保留核心信息，去除冗余词汇。直接返回翻译结果，不要添加任何解释或额外内容。'
        },
        {
          role: 'user',
          content: text
        }
      ],
      max_tokens: 200,
      temperature: 0.3
    });

    const options = {
      hostname: 'api.openai.com',
      path: '/v1/chat/completions',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      }
    };

    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          if (parsed.choices && parsed.choices[0] && parsed.choices[0].message) {
            resolve(parsed.choices[0].message.content.trim());
          } else if (parsed.error) {
            reject(new Error(parsed.error.message));
          } else {
            reject(new Error('Unknown API response'));
          }
        } catch (e) {
          reject(e);
        }
      });
    });

    req.on('error', reject);
    req.write(postData);
    req.end();
  });
}

module.exports = {
  readHistoryData: historyReader.readHistoryData,
  calculateRanking: ranking.calculateRanking,
  calculateDiscoveries: ranking.calculateDiscoveries,
  loadProjectSummaries,
  getChineseSummary,
  generateRankingData,
  getAllAvailableDates: navigation.getAllAvailableDates,
  getRecentDates: navigation.getRecentDates,
  getYearOptions: navigation.getYearOptions,
  generateHistoryDatesHTML: navigation.generateHistoryDatesHTML,
  generateDateSelectorHTML: navigation.generateDateSelectorHTML,
  safeReadJSON: fileStore.readJSON
};
