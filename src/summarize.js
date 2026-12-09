/**
 * AI 总结脚本
 * 功能：读取 GitHub Trending 数据并生成 AI 日报
 */
const { OpenAI } = require('openai');
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const fileStore = require('./infrastructure/fileStore');
const { withRetry } = require('./infrastructure/retry');
const { validateDailyReport, validateTrendingRepositories } = require('./validation/reportData');
const { getTargetDate, parseDateArgument } = require('./infrastructure/cli');

/**
 * 读取数据文件
 * @param {string} filePath - 数据文件路径
 * @returns {Promise<Object>} 解析后的 JSON 数据
 */
async function readDataFile(filePath) {
  return new Promise((resolve, reject) => {
    fs.readFile(filePath, 'utf8', (err, data) => {
      if (err) {
        reject(err);
        return;
      }
      try {
        const jsonData = JSON.parse(data);
        resolve(jsonData);
      } catch (parseErr) {
        reject(parseErr);
      }
    });
  });
}

/**
 * 初始化 OpenAI 客户端
 * @returns {OpenAI} OpenAI 客户端实例
 */
function initializeOpenAIClient() {
  const apiKey = process.env.OPENAI_API_KEY;
  const baseURL = process.env.OPENAI_BASE_URL;

  if (!apiKey) {
    throw new Error('请在 .env 文件中设置 OPENAI_API_KEY');
  }

  const config = {
    apiKey: apiKey,
  };

  if (baseURL) {
    config.baseURL = baseURL;
  }

  return new OpenAI(config);
}

/**
 * 调用 AI 生成日报
 * @param {Object} openai - OpenAI 客户端实例
 * @param {Array} trendingData - Trending 数据
 * @returns {Promise<string>} AI 生成的日报内容
 */
async function generateDailyReport(openai, trendingData) {
  const systemPrompt = `你是一名熟悉开源生态、有判断力也有表达欲的中文技术编辑，正在给一位开发者写私人每日简报。你不是在翻译榜单，也不是在写产品目录；你要像一个见多识广的朋友，直接讲清今天出现了什么、哪里有意思、为什么值得多看一眼。

只输出合法 JSON，不要输出 Markdown、代码围栏或解释。必须严格遵守以下结构：
{
  "title": "直接写今天最明显的开源主题，不超过32字，不加栏目式前缀",
  "opening": "2至3句概括今天发生了什么，并点出最值得注意的1至2个项目；有明确判断和节奏，不写寒暄或串场",
  "score": 78,
  "projects": [{
    "name": "必须与输入仓库全名完全一致",
  "summary": "首页会直接展示的一句话判断：先说它是什么，再说最核心的价值；具体、克制、有编辑感，并按项目排名控制长度",
    "explanation": "先说它是什么，再用2至3句说明真实用途和工作方式，不超过140字",
    "example": "给一个普通人容易想象的具体使用场景，不超过100字",
    "why": "说明今天为什么值得了解，必须基于输入事实，不超过90字",
    "caveat": "说明它是成品、开发工具还是实验项目，以及最重要的限制，不超过90字"
  }],
  "closing": "不超过80字的今日个人判断"
}

事实约束：
1. 只能使用输入中的仓库名称、简介、README 摘要、主题、语言、Star 和排名，不得虚构作者背景、性能、功能或采用情况。
2. 优先从 README 摘要提取具体功能。只要输入里还有简介、README 摘要或主题，就必须据此写出具体 summary，不得写“资料不足”。只有这些字段全部为空时，才写“资料不足，先保留观察”，其余说明字段留空；不要把缺失信息扩写成废话。
3. 不寒暄，不写“大家好”“各位打工人”“欢迎收看”“话不多说”“开整”“上菜”等串场话术。
4. 标题直接写主题本身，不以“今日”“GitHub 狠活”“GitHub 热榜”“GitHub 日报”等栏目名开头，并禁止使用“狠活”“炸裂”“颠覆”等营销词。
5. 语气像朋友看完项目后，顺手告诉读者“它有什么意思”：轻快、自然、有一点好奇心，可以用“想……？”“像……一样”“顺手”“不用折腾”等日常表达，但不要卖萌或硬玩梗。少用“帮助”“增强”“实现”“赋能”“用于……”“围绕……构建”“一个近期受到关注的……”等产品目录腔。
6. 写出编辑判断：具体指出真正值得看的设计、意外之处或现实限制；不要只复述仓库简介。
7. projects 必须覆盖输入中的所有项目，顺序与输入一致，不增不减。
8. score 是40至95的整数，综合创新性、实用性、成熟度、信息价值与项目多样性；普通一天应在60至74，只有出现多个真正重要的新项目时才超过85。
9. 面向不熟悉专业术语的个人读者。summary 中禁止出现专业术语；必须使用的技术词只能放进 explanation，并紧接着用日常语言解释。不要假设读者了解框架、协议或模型名称。
10. summary 必须是完整句子，不得用省略号结尾，也不要重复项目名称。根据输入中的 section 控制长度：hot 栏目的第1个项目写46至58字，可占2至3行；hot 栏目的其余项目写26至36字，最多2行；new 栏目写30至42字，占2至3行；discovery 栏目写34至48字，最多2行。不要把文字写满边框，也不要短到只剩半行；优先说使用感受和具体场景，技术名词留到详情里。
11. explanation、example、why、caveat 各自回答不同问题，不得互相重复。why 要指出项目当下真正值得看的设计或趋势，不得用排名和 Star 数代替判断；caveat 只写最关键的门槛、成熟度或维护风险，不要统一套用“查看 README、提交和 Issues”。`;

  const userPrompt = `请分析以下 GitHub Trending 数据并生成结构化中文日报：

${JSON.stringify(trendingData, null, 2)}`;

  try {
    return await withRetry(async () => {
      const response = await openai.chat.completions.create({
        model: process.env.OPENAI_MODEL || 'gpt-3.5-turbo',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt }
        ],
        temperature: 0.35,
        max_tokens: 8000
      });

      const choice = response.choices && response.choices[0];
      if (!choice) {
        throw new Error('AI 未返回可用的日报结果');
      }

      if (choice.finish_reason === 'length') {
        throw new Error('AI 返回内容被截断，请提高 max_tokens 或缩短提示词');
      }

      const content = choice.message && choice.message.content;
      if (!content || !content.trim()) {
        throw new Error('AI 返回了空日报内容');
      }

      const report = validateAndNormalizeReport(parseAIReportContent(content), trendingData);
      validateCardCopyLengths(report.projects);
      return validateDailyReport(report);
    }, {
      attempts: 3,
      baseDelay: 1000,
      onRetry: (error, attempt) => console.warn(`AI 生成重试 ${attempt}/3:`, error.message)
    });
  } catch (error) {
    console.error('调用 OpenAI API 时发生错误:', error.message);
    if (error.status === 400 || error.status === 404) {
      console.log('可能是模型不存在，请检查 OPENAI_MODEL 环境变量设置');
    }
    throw error;
  }
}

function getSummaryLengthRange(repository) {
  if (repository.section === 'new') return { min: 30, max: 42 };
  if (repository.section === 'discovery') return { min: 34, max: 48 };
  if (repository.section === 'hot' && Number(repository.rank) === 1) return { min: 46, max: 58 };
  if (repository.section === 'hot') return { min: 26, max: 36 };
  return null;
}

function countDisplayCharacters(text) {
  return Array.from(String(text || '').replace(/\s/g, '')).length;
}

function fitSummaryToCard(summary, repository) {
  const text = String(summary || '').trim();
  const range = getSummaryLengthRange(repository);
  if (!range || countDisplayCharacters(text) <= range.max) return text;
  const compact = Array.from(text.replace(/\s/g, '')).slice(0, range.max - 1).join('');
  const punctuationIndex = Math.max(
    compact.lastIndexOf('，'),
    compact.lastIndexOf('；'),
    compact.lastIndexOf('。'),
    compact.lastIndexOf('！'),
    compact.lastIndexOf('？')
  );
  const ending = punctuationIndex >= Math.floor(range.min * .6)
    ? compact.slice(0, punctuationIndex)
    : compact.replace(/[，、；：,;:。！？!?]+$/, '');
  return `${ending}。`;
}

function validateCardCopyLengths(projects) {
  projects.forEach(project => {
    if (/资料不足|信息不足|no description/i.test(project.summary)) {
      throw new Error(`${project.name} 没有可展示的首页摘要`);
    }
    const range = getSummaryLengthRange(project);
    if (!range) return;
    const length = countDisplayCharacters(project.summary);
    if (length > range.max) {
      throw new Error(`${project.name} 的首页摘要为 ${length} 字，最多 ${range.max} 字`);
    }
  });
  return projects;
}

function parseAIReportContent(content) {
  const cleaned = content.trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  return JSON.parse(cleaned);
}

function validateAndNormalizeReport(report, trendingData) {
  if (!report || typeof report !== 'object' || !Array.isArray(report.projects)) {
    throw new Error('AI 日报 JSON 结构无效');
  }

  const aiProjects = new Map(
    report.projects
      .filter(project => project && typeof project.name === 'string')
      .map(project => [project.name.toLowerCase(), project])
  );

  const projects = trendingData.map(repo => {
    const analysis = aiProjects.get(repo.name.toLowerCase());
    if (!analysis) {
      throw new Error(`AI 日报缺少项目: ${repo.name}`);
    }

    const sourceDescription = String(repo.description || '').trim();
    const fallbackSummary = /^(?:no description|暂无描述)?$/i.test(sourceDescription)
      ? '资料不足，先保留观察'
      : sourceDescription;

    return {
      ...repo,
      summary: fitSummaryToCard(analysis.summary || fallbackSummary, repo),
      problem: String(analysis.explanation || analysis.problem || ''),
      explanation: String(analysis.explanation || analysis.problem || ''),
      example: String(analysis.example || ''),
      why: String(analysis.why || ''),
      caveat: String(analysis.caveat || '')
    };
  });

  return {
    title: normalizeReportTitle(report.title || '开源项目趋势更新'),
    opening: normalizeReportOpening(report.opening || '今天值得关注的开源项目集中在以下方向。'),
    score: Math.max(40, Math.min(95, Math.round(Number(report.score) || 68))),
    projects,
    closing: String(report.closing || '以上判断基于当前公开榜单信息。')
  };
}

function normalizeReportTitle(title) {
  return String(title)
    .replace(/^(?:今日\s*)?GitHub(?:\s+Trending)?\s*(?:狠活|狼活|整活|热榜|日报|雷达)?\s*[：:]\s*/i, '')
    .trim();
}

function normalizeReportOpening(opening) {
  return String(opening)
    .replace(/^各位[^，。！？!?]{0,80}[，,]\s*/, '')
    .replace(/^(?:(?:早上|中午|晚上)好)+[。！？!?\s]*/, '')
    .replace(/^各位[^。！？!?]{0,80}(?:早上好|中午好|晚上好)[。！？!?\s]*/, '')
    .replace(/^欢迎收看(?:今天的|今日)?\s*GitHub(?:\s+Trending)?(?:\s*日报|\s*热榜|\s*整活现场)?[，,。：:\s—-]*/i, '')
    .replace(/(?:废?话不多说[，,]\s*(?:直接)?(?:开始)?(?:今天的)?(?:狠活)?(?:盘点|开整|上菜|开扒)|下面(?:开始)?(?:逐个)?(?:开扒|盘))[。！!\s]*$/i, '')
    .trim();
}

function reportToMarkdown(report) {
  const projectText = report.projects.map(project => `
### ${project.name}

**一句话概括**：${project.summary}

**详细介绍**：${project.problem}

${project.example ? `**举个例子**：${project.example}\n` : ''}${project.why ? `\n**为什么值得看**：${project.why}\n` : ''}${project.caveat ? `\n**使用前需要知道**：${project.caveat}\n` : ''}

**项目网址**：${project.url}

**Star 数量**：${project.stars}
`).join('\n');

  return `# ${report.title}\n\n${report.opening}\n\n${projectText}\n\n**今日总结**：${report.closing}\n`;
}

/**
 * 保存日报到文件
 * @param {string} content - 日报内容
 * @param {string} fileName - 文件名
 */
function saveReport(content, fileName) {
  const reportsDir = path.join(__dirname, '../reports');
  const filePath = path.join(reportsDir, fileName);
  fileStore.writeTextAtomic(filePath, content);
  console.log(`日报已保存至: ${filePath}`);
}

function saveStructuredReport(report, fileName) {
  validateDailyReport(report);
  const filePath = path.join(__dirname, '../reports', fileName);
  fileStore.writeJSONAtomic(filePath, report);
  console.log(`日报已保存至: ${filePath}`);
}

/**
 * 主函数
 */
async function main() {
  try {
    console.log('正在读取 Trending 数据...');
    
    // 获取今天的日期（本地时间，中国时区）
    const requestedDate = parseDateArgument();
    const today = getTargetDate();
    let dataFilePath = path.join(__dirname, '../data', `trending_${today}.json`);
    
    // 检查数据文件是否存在
    if (!fs.existsSync(dataFilePath) && requestedDate) {
      throw new Error(`指定日期的数据文件不存在: ${dataFilePath}`);
    }
    if (!fs.existsSync(dataFilePath)) {
      console.error(`数据文件不存在: ${dataFilePath}`);
      console.log('尝试查找最新的 trending 数据文件...');
      
      // 查找最新的 trending 文件
      const dataDir = path.join(__dirname, '../data');
      if (fs.existsSync(dataDir)) {
        const files = fs.readdirSync(dataDir).filter(file => 
          file.startsWith('trending_') && file.endsWith('.json')
        );
        
        if (files.length > 0) {
          // 按文件名排序，取最新文件
          files.sort().reverse();
          dataFilePath = path.join(dataDir, files[0]);
          console.log(`找到最新数据文件: ${dataFilePath}`);
        } else {
          throw new Error('未找到任何 trending 数据文件');
        }
      } else {
        throw new Error('数据目录不存在');
      }
    }
    
    // 读取数据文件
    const trendingData = validateTrendingRepositories(await readDataFile(dataFilePath));
    
    console.log('正在初始化 OpenAI 客户端...');
    const openai = initializeOpenAIClient();
    
    console.log('正在生成日报...');
    const report = await generateDailyReport(openai, trendingData);

    const dataDateMatch = path.basename(dataFilePath).match(/trending_(\d{4}-\d{2}-\d{2})\.json/);
    const reportDate = dataDateMatch ? dataDateMatch[1] : today;
    
    // 保存结构化日报和兼容现有生成器的 Markdown
    saveStructuredReport(report, `daily_${reportDate}.json`);
    saveReport(reportToMarkdown(report), `daily_${reportDate}.md`);
    
    console.log('日报生成成功！');
  } catch (error) {
    console.error('生成日报时发生错误:', error.message);
    process.exitCode = 1;
  }
}

/**
 * 从 JSON 数据生成 Markdown 简报
 * 用于补全缺失日期的 Markdown 文件
 * @param {string} jsonFilePath - JSON 文件路径
 * @returns {Promise<string>} 生成的 Markdown 内容
 */
async function generateMarkdownFromJSON(jsonFilePath) {
  const jsonData = validateTrendingRepositories(await readDataFile(jsonFilePath));
  const openai = initializeOpenAIClient();
  const report = await generateDailyReport(openai, jsonData);
  return reportToMarkdown(report);
}

/**
 * 保存 Markdown 报告
 * @param {string} content - Markdown 内容
 * @param {string} fileName - 文件名
 */
function saveMarkdown(content, fileName) {
  return saveReport(content, fileName);
}

if (require.main === module) {
  main();
}

module.exports = { 
  readDataFile, 
  initializeOpenAIClient, 
  generateDailyReport, 
  parseAIReportContent,
  validateAndNormalizeReport,
  normalizeReportTitle,
  normalizeReportOpening,
  getSummaryLengthRange,
  countDisplayCharacters,
  fitSummaryToCard,
  validateCardCopyLengths,
  reportToMarkdown,
  saveReport,
  saveStructuredReport,
  generateMarkdownFromJSON,
  saveMarkdown
};
