const fs = require('fs');
const path = require('path');

const config = require('../config');
const fileStore = require('../infrastructure/fileStore');
const { getTargetDate } = require('../infrastructure/cli');
const { validateCandidatePool, validateDailyReport, validateRankingData, validateTrendingRepositories } = require('./reportData');

function assertFile(filePath) {
  if (!fs.existsSync(filePath) || fs.statSync(filePath).size === 0) {
    throw new Error(`缺少生成文件: ${path.relative(config.directories.root, filePath)}`);
  }
}

function assertRenderedHTML(filePath, date) {
  assertFile(filePath);
  const html = fs.readFileSync(filePath, 'utf8');
  if (/\{\{[A-Z_]+\}\}/.test(html)) throw new Error(`HTML 仍包含模板占位符: ${filePath}`);
  if (!html.includes(`data-report-date="${date}"`)) throw new Error(`HTML 报告日期不正确: ${filePath}`);
  return html;
}

function readRankingData() {
  const filePath = path.join(config.directories.data, config.filePatterns.rankingDataFile);
  assertFile(filePath);
  const source = fs.readFileSync(filePath, 'utf8').trim();
  const match = source.match(/^var rankingData = ([\s\S]+);$/);
  if (!match) throw new Error('ranking_data.js 格式无效');
  return validateRankingData(JSON.parse(match[1]));
}

function verifyReport(date) {
  const dataPath = path.join(config.directories.data, `trending_${date}.json`);
  const reportJSONPath = path.join(config.directories.reports, `daily_${date}.json`);
  const markdownPath = path.join(config.directories.reports, `daily_${date}.md`);
  const htmlPath = path.join(config.directories.reports, `daily_${date}.html`);
  const indexPath = path.join(config.directories.root, 'index.html');
  const candidatesPath = path.join(config.directories.data, `candidates_${date}.json`);

  assertFile(dataPath);
  assertFile(reportJSONPath);
  assertFile(markdownPath);
  const repositories = validateTrendingRepositories(fileStore.readJSON(dataPath));
  const report = validateDailyReport(fileStore.readJSON(reportJSONPath));
  if (fs.existsSync(candidatesPath)) validateCandidatePool(fileStore.readJSON(candidatesPath));
  if (report.projects.length !== repositories.length) {
    throw new Error(`日报项目数量不一致: 抓取 ${repositories.length}，日报 ${report.projects.length}`);
  }
  assertRenderedHTML(htmlPath, date);
  assertRenderedHTML(indexPath, date);
  readRankingData();

  return {
    date,
    repositoryCount: repositories.length,
    files: [dataPath, reportJSONPath, markdownPath, htmlPath, indexPath]
      .map(filePath => path.relative(config.directories.root, filePath))
  };
}

if (require.main === module) {
  try {
    const result = verifyReport(getTargetDate());
    console.log(`完整性检查通过: ${result.date}，${result.repositoryCount} 个项目`);
  } catch (error) {
    console.error('完整性检查失败:', error.message);
    process.exitCode = 1;
  }
}

module.exports = { assertRenderedHTML, readRankingData, verifyReport };
