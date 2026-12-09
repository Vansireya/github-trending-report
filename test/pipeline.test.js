const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { parseTrendingPage, selectDailyRepositories } = require('../src/scraper');
const { reportToMarkdown, validateAndNormalizeReport } = require('../src/summarize');
const markdownParser = require('../src/markdownParser');
const pageRenderer = require('../src/rendering/pageRenderer');

const fixtures = path.join(__dirname, 'fixtures');

test('offline fixture flows from Trending HTML to final report HTML', () => {
  const trendingHTML = fs.readFileSync(path.join(fixtures, 'trending.html'), 'utf8');
  const aiReport = JSON.parse(fs.readFileSync(path.join(fixtures, 'ai-report.json'), 'utf8'));
  const repositories = selectDailyRepositories(parseTrendingPage(trendingHTML), new Map());
  const report = validateAndNormalizeReport(aiReport, repositories);
  const markdown = reportToMarkdown(report);
  const content = markdownParser.convertMarkdownToHTML(markdown, report.projects);
  const html = pageRenderer.renderPage(content, '2026-01-02', {
    repositories: report.projects,
    generateRanking: false
  });

  assert.deepEqual(repositories.map(repo => repo.name), ['owner/alpha', 'owner/beta']);
  assert.match(markdown, /# 开发工具与自动化项目/);
  assert.match(html, /data-report-date="2026-01-02"/);
  assert.match(html, /owner\/alpha/);
  assert.match(html, /把常见开发步骤整理得更顺手/);
  assert.doesNotMatch(html, /\{\{[A-Z_]+\}\}/);
});
