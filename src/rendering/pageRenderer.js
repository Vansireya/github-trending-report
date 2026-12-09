const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const config = require('../config');
const dataProcessor = require('../dataProcessor');
const markdownParser = require('../markdownParser');

function readTemplateFile(fileName) {
  const templatePath = path.join(config.directories.templates, fileName);
  try {
    return fs.readFileSync(templatePath, 'utf8');
  } catch (error) {
    console.error('读取模板文件失败:', templatePath, error.message);
    return '';
  }
}

function getTemplateVersion(fileName) {
  return crypto.createHash('sha1').update(readTemplateFile(fileName)).digest('hex').slice(0, 8);
}

function findLatestMarkdownFile() {
  if (!fs.existsSync(config.directories.reports)) return null;
  try {
    const files = fs.readdirSync(config.directories.reports)
      .filter(file => file.startsWith(config.filePatterns.markdownPrefix) && file.endsWith('.md'))
      .sort()
      .reverse();
    return files.length > 0 ? path.join(config.directories.reports, files[0]) : null;
  } catch (error) {
    console.error('查找 Markdown 文件失败:', error.message);
    return null;
  }
}

function readRepositoryData(dateStr) {
  const repositories = dataProcessor.safeReadJSON(
    path.join(config.directories.data, `trending_${dateStr}.json`),
    []
  );
  const report = dataProcessor.safeReadJSON(
    path.join(config.directories.reports, `daily_${dateStr}.json`),
    {}
  );
  const analysisByName = new Map(
    (Array.isArray(report.projects) ? report.projects : [])
      .map(project => [String(project.name || '').toLowerCase(), project])
  );
  return repositories.map(repository => ({
    ...repository,
    ...(analysisByName.get(String(repository.name || '').toLowerCase()) || {})
  }));
}

function getReportScore(dateStr, repositories = []) {
  const report = dataProcessor.safeReadJSON(
    path.join(config.directories.reports, `daily_${dateStr}.json`),
    {}
  );
  const explicitScore = Math.round(Number(report.score));
  if (explicitScore >= 40 && explicitScore <= 95) return explicitScore;

  const languages = new Set(repositories.map(item => item.language).filter(Boolean));
  const detailed = repositories.filter(item => item.readmeExcerpt && item.summary).length;
  const usable = repositories.filter(item => !/资料不足|no description/i.test(`${item.summary || ''} ${item.description || ''}`)).length;
  return Math.max(48, Math.min(88, 55 + languages.size * 2 + Math.min(10, detailed) + Math.round(usable / 2)));
}

function renderPage(htmlContent, dateStr, options = {}) {
  const isIndex = Boolean(options.isIndex);
  const repositories = options.repositories || [];
  const baseTemplate = readTemplateFile('base.html');
  if (!baseTemplate) throw new Error('无法读取基础模板文件');

  const reportLead = markdownParser.extractReportLead(htmlContent);
  const date = new Date(`${dateStr}T12:00:00`);
  const dateCN = date.toLocaleDateString('zh-CN', config.page.dateFormat);
  const allAvailableDates = dataProcessor.getAllAvailableDates();
  const historyDatesHTML = dataProcessor.generateHistoryDatesHTML(dataProcessor.getRecentDates(), isIndex);
  const dateSelectorHTML = dataProcessor.generateDateSelectorHTML(allAvailableDates);

  const latestMarkdownPath = findLatestMarkdownFile();
  if (latestMarkdownPath) {
    try {
      dataProcessor.loadProjectSummaries(fs.readFileSync(latestMarkdownPath, 'utf8'));
    } catch (error) {
      console.warn('加载项目摘要失败:', error.message);
    }
  }
  if (options.generateRanking !== false) dataProcessor.generateRankingData();

  const getFrontendPath = filePath => isIndex ? filePath.replace(/^\.\.\//, '') : filePath;
  let resultHTML = baseTemplate;
  resultHTML = resultHTML.replace('{{TITLE}}', `${config.page.titlePrefix} - ${dateCN}`);
  resultHTML = resultHTML.replace('{{DATE_CN}}', dateCN);
  resultHTML = resultHTML.replaceAll('{{REPORT_DATE}}', dateStr);
  resultHTML = resultHTML.replace('{{REPORT_SCORE}}', String(getReportScore(dateStr, repositories)));
  resultHTML = resultHTML.replace('{{TODAY_LINK}}', isIndex ? '' : '<a class="today-link" href="../index.html">← 返回今日</a>');
  resultHTML = resultHTML.replace('{{REPORT_HEADLINE}}', () => reportLead.title);
  resultHTML = resultHTML.replace('{{REPORT_OPENING}}', () => reportLead.opening);
  resultHTML = resultHTML.replace('{{RANKING_DATA_PATH}}', getFrontendPath(config.frontend.rankingDataPath));
  resultHTML = resultHTML.replace('{{STYLESHEET_PATH}}', `${getFrontendPath(config.frontend.stylesheetPath)}?v=${getTemplateVersion('style-v2.css')}`);
  resultHTML = resultHTML.replace('{{SCRIPT_PATH}}', `${getFrontendPath(config.frontend.scriptPath)}?v=${getTemplateVersion('script-v2.js')}`);
  resultHTML = resultHTML.replaceAll('{{REPORT_BASE_PATH}}', isIndex ? 'reports/' : '');
  resultHTML = resultHTML.replaceAll('{{ASSET_BASE_PATH}}', getFrontendPath('../src/templates/assets/'));
  resultHTML = resultHTML.replace('{{SIDEBAR_HISTORY_TITLE}}', config.sidebar.historyTitle);
  resultHTML = resultHTML.replace('{{SIDEBAR_RANKING_TITLE}}', config.sidebar.rankingTitle);
  resultHTML = resultHTML.replace('{{TIME_RANGE_LABEL}}', config.sidebar.timeRangeLabel);
  resultHTML = resultHTML.replace('{{RANKING_SECTION_TITLE}}', config.sidebar.rankingTitle);
  resultHTML = resultHTML.replace('{{HISTORY_DATES_HTML}}', historyDatesHTML);
  resultHTML = resultHTML.replace('{{DATE_SELECTOR_HTML}}', dateSelectorHTML);
  resultHTML = resultHTML.replace('{{CONTENT}}', reportLead.content);
  return resultHTML.replace(/[ \t]+$/gm, '');
}

function renderMarkdownFile(markdownFilePath, dateStr, options = {}) {
  const repositories = options.repositories || readRepositoryData(dateStr);
  const markdownContent = fs.readFileSync(markdownFilePath, 'utf8');
  const htmlContent = markdownParser.convertMarkdownToHTML(markdownContent, repositories);
  return renderPage(htmlContent, dateStr, { ...options, repositories });
}

module.exports = {
  findLatestMarkdownFile,
  getReportScore,
  readRepositoryData,
  renderMarkdownFile,
  renderPage
};
