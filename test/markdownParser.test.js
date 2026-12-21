const test = require('node:test');
const assert = require('node:assert/strict');

const markdownParser = require('../src/markdownParser');

test('converts the current paragraph report format into a project card', () => {
  const html = markdownParser.convertMarkdownToHTML(`
# 今日简报

### owner/repo

**一句话概括**：项目摘要

**详细介绍**：项目详情

**项目网址**：https://github.com/owner/repo

**Star 数量**：123

**推荐指数**：★★★★★

**今日总结**：总结仍应保留。
`);

  assert.match(html, /class="project-card\b/);
  assert.match(html, /项目摘要/);
  const detail = html.match(/<template class="project-detail-template">([\s\S]*?)<\/template>/)[1];
  assert.equal(detail.match(/<a /g).length, 1);
  assert.match(detail, /detail-project-name[^>]+href="https:\/\/github.com\/owner\/repo"/);
  assert.match(detail, /class="detail-title">\s*<a [^>]+>[^<]+<\/a>\s*<span class="detail-stars">⭐ 123<\/span>/);
  assert.doesNotMatch(detail, /detail-sheet-footer|appearance-tag|在 GitHub 查看/);
  assert.match(html, /rel="noopener noreferrer"/);
  assert.match(html, /总结仍应保留/);
});

test('groups sectioned projects into compact 3-3-2 rows without labels or ranks', () => {
  const entries = Array.from({ length: 8 }, (_, index) => [
    `owner/repo-${index + 1}`,
    index < 3 ? 'hot' : index < 6 ? 'new' : 'discovery',
    index + 1
  ]);
  const markdown = entries.map(([name]) => `### ${name}\n\n**一句话概括**：项目摘要\n`).join('\n');
  const repositories = entries.map(([name, section, rank]) => ({ name, section, rank, stars: '100' }));
  const html = markdownParser.convertMarkdownToHTML(markdown, repositories);

  assert.match(html, /project-section--row-1/);
  assert.match(html, /project-section--row-2/);
  assert.match(html, /project-section--row-3/);
  assert.equal((html.match(/<article class="project-card/g) || []).length, 8);
  assert.doesNotMatch(html, /今天值得看|新来的|私心推荐|rank-badge|editorial-tag/);
});

test('omits projects whose summary has no useful information', () => {
  const html = markdownParser.convertMarkdownToHTML(`
### owner/repo

**一句话概括**：资料不足，先保留观察。
`, [{ name: 'owner/repo', rank: 3, section: 'hot', summary: '资料不足，先保留观察。' }]);

  assert.doesNotMatch(html, /project-card|资料不足/);
});

test('keeps compact row counts after omitting an unusable project', () => {
  const markdown = ['one', 'two', 'three'].map(name => `### owner/${name}\n\n**一句话概括**：${name === 'three' ? '资料不足，先保留观察。' : '有效摘要'}\n`).join('\n');
  const repositories = ['one', 'two', 'three'].map((name, index) => ({
    name: `owner/${name}`,
    rank: index + 1,
    section: 'hot',
    summary: name === 'three' ? '资料不足，先保留观察。' : '有效摘要'
  }));
  const html = markdownParser.convertMarkdownToHTML(markdown, repositories);

  assert.match(html, /project-section--count-2/);
  assert.doesNotMatch(html, /先看这两个/);
});

test('converts the legacy list report format into a project card', () => {
  const html = markdownParser.convertMarkdownToHTML(`
### owner/repo

- **一句话概括**：项目摘要
- **详细介绍**：项目详情
- **项目网址**：https://github.com/owner/repo
- **Star 数量**：123
- **推荐指数**：★★★★☆
`);

  assert.match(html, /class="project-card\b/);
  assert.doesNotMatch(html, /<ul>\s*<\/ul>/);
});

test('converts legacy report fields whose punctuation is inside bold text', () => {
  const html = markdownParser.convertMarkdownToHTML(`
### owner/repo

**一句话概括：** 项目摘要

**详细介绍：** 项目详情

**项目网址：** https://github.com/owner/repo

**Star 数量：** 123

**推荐指数：** ★★★★★
`);

  assert.match(html, /class="project-card\b/);
  assert.match(html, /项目摘要/);
  assert.doesNotMatch(html, /<strong>一句话概括/);
  assert.doesNotMatch(html, /<strong>详细介绍/);
});

test('rejects unsafe project links', () => {
  const html = markdownParser.generateProjectCard({
    name: 'owner/repo',
    url: 'javascript:alert(1)'
  });

  assert.match(html, /href="#"/);
  assert.doesNotMatch(html, /javascript:/);
});

test('shows the authoritative scraped star count beside the project name', () => {
  const html = markdownParser.convertMarkdownToHTML(`
### owner/repo

**一句话概括**：项目摘要

**详细介绍**：项目详情

**项目网址**：https://github.com/owner/repo

**Star 数量**：123

**推荐指数**：★★★★☆
`, [{ name: 'owner/repo', rank: 2, language: 'TypeScript', stars: '9,999', forks: '42', periodStars: '321' }]);

  assert.doesNotMatch(html, /rank-badge/);
  assert.match(html, />repo<\/a>/);
  assert.doesNotMatch(html, />owner\/repo<\/a>/);
  assert.match(html, /TypeScript/);
  assert.match(html, /class="star-pill"[^>]*>★ 9,999/);
  assert.match(html, /role="button"[^>]*aria-label="展开阅读 owner\/repo"/);
  assert.match(html, /project-card--featured/);
  assert.match(html, /class="[^"]*favorite-action/);
  assert.doesNotMatch(html, /later-action|repo-link|展开项目解读|收起项目解读/);
  assert.match(html, /class="project-detail-template"/);
  assert.doesNotMatch(html, /detail-rank/);
  assert.match(html, /<h3>它是什么？<\/h3>/);
  assert.match(html, /<h3>适合谁？<\/h3>/);
  assert.match(html, /data-project-stars="9,999"/);
  assert.match(html, /id="project-owner-repo">/);
  assert.doesNotMatch(html, /本期增长|Fork|编辑评分/);
  assert.doesNotMatch(html, /适合：|为什么上榜|使用提醒/);
});

test('hides unknown language and empty project details', () => {
  const html = markdownParser.generateProjectCard({
    name: 'owner/repo',
    summary: '资料不足，先保留观察',
    details: '信息不足，仅凭榜单信息暂无法确认。',
    repository: { rank: 1, url: 'https://github.com/owner/repo', stars: '1,234', language: 'Unknown' }
  });

  assert.doesNotMatch(html, /Unknown|detail-toggle|project-details/);
  assert.match(html, /资料不足，先保留观察/);
});

test('keeps the daily feed to a balanced top eight', () => {
  const html = markdownParser.convertMarkdownToHTML(`
### owner/repo

**一句话概括**：项目摘要

**项目网址**：https://github.com/owner/repo

**今日总结**：总结仍然保留。
`, [{ name: 'owner/repo', rank: 9 }]);

  assert.doesNotMatch(html, /project-card/);
  assert.match(html, /总结仍然保留/);
});

test('gives the first project a distinct editorial layout', () => {
  const html = markdownParser.generateProjectCard({
    name: 'owner/repo',
    summary: '摘要',
    details: '项目详情',
    repository: { rank: 1, url: 'https://github.com/owner/repo', stars: '1,234' }
  });

  assert.match(html, /project-card--rank-1/);
  assert.match(html, /class="project-detail-template"/);
});

test('matches legacy short project names to scraped repository facts', () => {
  const html = markdownParser.convertMarkdownToHTML(`
### repo

**一句话概括**：项目摘要
`, [{ name: 'owner/repo', rank: 3, stars: '321' }]);

  assert.doesNotMatch(html, /rank-badge/);
  assert.match(html, /project-card--featured/);
});

test('uses the same compact rows for historical projects without section metadata', () => {
  const entries = Array.from({ length: 8 }, (_, index) => `owner/legacy-${index + 1}`);
  const markdown = entries.map(name => `### ${name}\n\n**一句话概括**：历史项目摘要\n`).join('\n');
  const repositories = entries.map((name, index) => ({ name, rank: index + 1, stars: '100' }));
  const html = markdownParser.convertMarkdownToHTML(markdown, repositories);

  assert.match(html, /project-section--row-1/);
  assert.match(html, /project-section--row-2/);
  assert.match(html, /project-section--row-3/);
  assert.equal((html.match(/<article class="project-card/g) || []).length, 8);
});

test('moves the report heading and opening out of the project feed', () => {
  const lead = markdownParser.extractReportLead('<h1>当日标题</h1>\n<p>当日导语</p>\n<article>项目</article>');

  assert.equal(lead.title, '当日标题');
  assert.equal(lead.opening, '当日导语');
  assert.equal(lead.content, '<article>项目</article>');
});

test('moves a legacy blockquote opening out of the project feed', () => {
  const lead = markdownParser.extractReportLead('<h1>当日标题</h1>\n<blockquote>\n<p>旧版导语</p>\n</blockquote>\n<article>项目</article>');

  assert.equal(lead.title, '当日标题');
  assert.equal(lead.opening, '旧版导语');
  assert.equal(lead.content, '<article>项目</article>');
});

test('removes legacy editorial prefixes and filler from the report lead', () => {
  const lead = markdownParser.extractReportLead('<h1>今日 GitHub 狠活：AI 工具集中上榜</h1>\n<p>各位打工人早上好，欢迎收看今天的 GitHub 热榜。AI 工具集中出现。话不多说，开整。</p>\n<p>话不多说，开始今天的狠活盘点。</p>\n<article>项目</article>');

  assert.equal(lead.title, 'AI 工具集中上榜');
  assert.equal(lead.opening, 'AI 工具集中出现。');
  assert.equal(lead.content, '<article>项目</article>');
});

test('skips a legacy placeholder date before cleaning the real opening', () => {
  const lead = markdownParser.extractReportLead('<h1>今日 GitHub 狠活：AI 工具集中上榜</h1>\n<blockquote><p>2026 年某月某日 · 技术日报</p></blockquote>\n<p>各位打工人早上好，欢迎收看今天的 GitHub 热榜。AI 工具集中出现。</p>\n<article>项目</article>');

  assert.equal(lead.title, 'AI 工具集中上榜');
  assert.equal(lead.opening, 'AI 工具集中出现。');
  assert.equal(lead.content, '<article>项目</article>');
});

test('wraps the daily takeaway as a full-width summary panel', () => {
  const html = markdownParser.convertMarkdownToHTML('**今日总结**：保持判断。');
  assert.match(html, /class="summary-section"/);
  assert.match(html, /今日结论/);
  assert.match(html, /保持判断/);
});

test('normalizes legacy daily summary formats into the same panel', () => {
  const samples = [
    '> **今日总结：** 引号格式。',
    '**今日总结：** 粗体内冒号格式。',
    '## 今日总结\n\n标题格式。'
  ];

  samples.forEach(function(markdown) {
    const html = markdownParser.convertMarkdownToHTML(markdown);
    assert.match(html, /class="summary-section"/);
    assert.match(html, /今日结论/);
    assert.doesNotMatch(html, /<h2>今日总结<\/h2>|<blockquote>/);
  });
});

test('removes an empty legacy daily summary heading', () => {
  const html = markdownParser.convertMarkdownToHTML('**今日总结**');
  assert.doesNotMatch(html, /今日总结|summary-section/);
});

test('removes the redundant daily signals section', () => {
  const markdown = `# 今日标题

今天的直接导语。

## 今日信号

- 重复信号一
- 重复信号二

### owner/repo

**一句话概括**：项目摘要

**详细介绍**：项目详情

**项目网址**：https://github.com/owner/repo
`;

  const html = markdownParser.convertMarkdownToHTML(markdown, [{
    rank: 1,
    name: 'owner/repo',
    url: 'https://github.com/owner/repo',
    stars: '1,234',
    language: 'TypeScript'
  }]);

  assert.doesNotMatch(html, /今日信号|重复信号/);
  assert.match(html, /owner\/repo/);
});

test('escapes raw HTML and rejects unsafe Markdown links', () => {
  const html = markdownParser.convertMarkdownToHTML(`
<script>alert('xss')</script>

[危险链接](javascript:alert('xss'))
`);

  assert.doesNotMatch(html, /<script>/);
  assert.doesNotMatch(html, /href="javascript:/);
  assert.match(html, /href="#"/);
});

test('renders legacy encoded punctuation without exposing HTML', () => {
  const html = markdownParser.generateProjectCard({
    name: 'owner/repo',
    summary: '让 AI 拥有&quot;记忆&quot;与 &lt;script&gt; 标签'
  });

  assert.match(html, /拥有&quot;记忆&quot;/);
  assert.match(html, /&lt;script&gt;/);
  assert.doesNotMatch(html, /&amp;amp;quot;|<script>/);
});
