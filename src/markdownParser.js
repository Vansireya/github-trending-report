/**
 * Markdown 解析模块
 * 负责将 Markdown 内容转换为特定的 HTML 卡片格式
 */

const { marked, Renderer } = require('marked');
const { normalizeReportTitle, normalizeReportOpening } = require('./summarize');

/**
 * 将 Markdown 内容转换为 HTML 卡片格式
 * 主要功能：
 * 1. 使用 marked 库将 Markdown 转换为基本 HTML
 * 2. 提取项目信息并转换为美观的卡片样式
 * 3. 处理"狠活播报完毕"等特殊段落
 * @param {string} markdown - Markdown 格式的原始内容
 * @param {Array} repositories - 当日抓取的仓库事实数据
 * @returns {string} 转换后的 HTML 内容
 */
function convertMarkdownToHTML(markdown, repositories = []) {
  const repositoryMap = new Map();
  repositories.forEach(function(repository) {
    const name = String(repository.name || '').toLowerCase();
    if (!name) return;
    repositoryMap.set(name, repository);
    repositoryMap.set(name.split('/').pop(), repository);
  });
  const renderer = new Renderer();
  renderer.html = function(token) {
    return escapeHTML(token.text);
  };
  renderer.link = function(token) {
    const rawHref = token.href || '';
    const href = /^https?:\/\//i.test(rawHref) ? escapeHTML(rawHref) : '#';
    const text = escapeHTML(token.text || rawHref);
    return `<a href="${href}" target="_blank" rel="noopener noreferrer">${text}</a>`;
  };

  // 首先使用 marked 将 Markdown 转换为基本 HTML
  let html = marked.parse(markdown, { renderer });
  html = html.replace(/<h2>今日信号<\/h2>\s*<ul>[\s\S]*?<\/ul>\s*/i, '');

  // 提取项目信息并转换为卡片格式
  // 同时兼容 AI 生成的段落格式和旧版无序列表格式
  const projectRegex = /<h3>([^<]+)<\/h3>\s*([\s\S]*?)(?=<h3>|$)/g;
  const projectFieldNames = new Set([
    '一句话概括',
    '详细介绍',
    '举个例子',
    '为什么值得看',
    '使用前需要知道',
    '适合人群',
    '走红原因',
    '风险提示',
    '信息置信度',
    '项目网址',
    'Star 数量',
    '推荐指数'
  ]);

  let result = html;
  let match;
  let projects = [];

  // 遍历所有匹配的项目块
  while ((match = projectRegex.exec(result)) !== null) {
    const projectName = match[1];
    const projectContent = match[2];

    // 解析列表中的各项信息
    // 兼容新格式 **字段**：内容，以及旧格式 **字段：** 内容。
    const fieldRegex = /<(p|li)><strong>([^<：:]+)(?:[：:])?<\/strong>\s*(?:[：:]\s*)?([\s\S]*?)<\/\1>/g;
    let fieldMatch;
    const projectData = {
      name: projectName,
      summary: '',
      details: '',
      example: '',
      why: '',
      caveat: '',
      audience: '',
      whyTrending: '',
      risks: '',
      confidence: '',
      url: '',
      stars: '',
      rating: ''
    };

    // 提取每项信息
    while ((fieldMatch = fieldRegex.exec(projectContent)) !== null) {
      const key = fieldMatch[2];
      let value = fieldMatch[3].trim();

      // 根据不同的键名提取对应的值
      if (key === '一句话概括') {
        // 去除 HTML 标签，只保留纯文本
        projectData.summary = value.replace(/<[^>]+>/g, '');
      } else if (key === '详细介绍') {
        // 处理代码标签
        projectData.details = value.replace(/<code>/g, '`').replace(/<\/code>/g, '`');
      } else if (key === '举个例子') {
        projectData.example = value.replace(/<[^>]+>/g, '');
      } else if (key === '为什么值得看') {
        projectData.why = value.replace(/<[^>]+>/g, '');
      } else if (key === '使用前需要知道') {
        projectData.caveat = value.replace(/<[^>]+>/g, '');
      } else if (key === '适合人群') {
        projectData.audience = value.replace(/<[^>]+>/g, '');
      } else if (key === '走红原因') {
        projectData.whyTrending = value.replace(/<[^>]+>/g, '');
      } else if (key === '风险提示') {
        projectData.risks = value.replace(/<[^>]+>/g, '');
      } else if (key === '信息置信度') {
        projectData.confidence = value.replace(/<[^>]+>/g, '');
      } else if (key === '项目网址') {
        // 尝试提取 href 属性
        const linkMatch = value.match(/href="([^"]+)"/);
        if (linkMatch) {
          projectData.url = linkMatch[1];
        } else {
          // 如果没有链接标签，尝试提取纯 URL
          const urlMatch = value.match(/https?:\/\/[^\s<]+/);
          projectData.url = urlMatch ? urlMatch[0] : value.replace(/<[^>]+>/g, '');
        }
      } else if (key === 'Star 数量') {
        projectData.stars = value.replace(/<[^>]+>/g, '');
      } else if (key === '推荐指数') {
        projectData.rating = value.replace(/<[^>]+>/g, '');
      }
    }

    // 至少识别出核心字段后才转换，避免误伤普通三级标题
    if (projectData.summary || projectData.url) {
      const remainingContent = projectContent
        .replace(fieldRegex, (fieldHTML, tagName, key) =>
          projectFieldNames.has(key) ? '' : fieldHTML
        )
        .replace(/<ul>\s*<\/ul>/g, '')
        .trim();

      projects.push({
        original: match[0],
        data: projectData,
        remainingContent
      });
    }
  }

  // 将每个项目转换为卡片 HTML
  const renderedProjects = [];
  for (const [index, p] of projects.entries()) {
    const repository = repositoryMap.get(p.data.name.toLowerCase()) || {};
    if (Number(repository.rank) > 8) {
      result = result.replace(p.original, p.remainingContent);
      continue;
    }
    const summary = decodeHTMLEntities(repository.summary || p.data.summary || '');
    if (/资料不足|信息不足|no description/i.test(summary)) {
      result = result.replace(p.original, p.remainingContent);
      continue;
    }
    const marker = `<!--PROJECT_CARD_${index}-->`;
    renderedProjects.push({
      marker,
      cardHTML: generateProjectCard({ ...p.data, repository }),
      remainingContent: p.remainingContent,
      section: repository.section
    });
    result = result.replace(p.original, marker);
  }

  const sectionedProjects = renderedProjects.filter(project => ['hot', 'new', 'discovery'].includes(project.section));
  if (sectionedProjects.length === renderedProjects.length && renderedProjects.length > 0) {
    result = result.replace(renderedProjects[0].marker, buildProjectSections(renderedProjects));
    renderedProjects.slice(1).forEach(project => {
      result = result.replace(project.marker, '');
    });
  } else {
    renderedProjects.forEach(project => {
      const cardHTML = project.cardHTML + (project.remainingContent ? `\n${project.remainingContent}` : '');
      result = result.replace(project.marker, cardHTML);
    });
  }

  // 处理"狠活播报完毕"等特殊段落
  // 将其包装成总结区域
  result = result.replace(
    /<hr>\s*<p>([^<]+狠活播报完毕[\s\S]*?)<\/p>/g,
    '<div class="summary-section"><p>$1</p></div>'
  );

  result = result.replace(
    /<blockquote>\s*<p><strong>今日总结[：:]?<\/strong>\s*(?:[：:]\s*)?([\s\S]*?)<\/p>\s*<\/blockquote>/gi,
    function(match, summary) {
      return buildSummarySection(summary);
    }
  );

  result = result.replace(
    /<p><strong>今日总结[：:]?<\/strong>\s*(?:[：:]\s*)?([\s\S]*?)<\/p>/gi,
    function(match, summary) {
      return buildSummarySection(summary);
    }
  );

  result = result.replace(
    /<h2>今日总结<\/h2>\s*(?:<p>([\s\S]*?)<\/p>)?/gi,
    function(match, summary) {
      return buildSummarySection(summary);
    }
  );

  return result;
}

function buildProjectSections(projects) {
  const definitions = [
    ['hot', '今天值得看', '先看这三个'],
    ['new', '新来的', '刚出现的新面孔'],
    ['discovery', '私心推荐', '不只看热度']
  ];

  return definitions.map(([section, title, note]) => {
    const cards = projects.filter(project => project.section === section);
    if (cards.length === 0) return '';
    const sectionNote = section === 'hot' && cards.length !== 3 ? `先看这${cards.length === 2 ? '两' : cards.length}个` : note;
    const content = cards.map(project => project.cardHTML).join('\n');
    return `<section class="project-section project-section--${section} project-section--count-${cards.length}" aria-labelledby="section-${section}">
  <header class="project-section-heading">
    <div class="project-section-tab"><h2 id="section-${section}">${title}</h2><span>${cards.length}</span></div>
    <p>${sectionNote}</p>
  </header>
  <div class="project-section-grid">${content}</div>
</section>`;
  }).join('\n');
}

function buildSummarySection(summary) {
  const content = String(summary || '').trim();
  if (!content) return '';
  return `<div class="summary-section"><span class="eyebrow">今日结论</span><p>${content}</p></div>`;
}

function extractReportLead(html) {
  const titleMatch = html.match(/<h1>([\s\S]*?)<\/h1>/);
  const title = normalizeReportTitle(titleMatch ? titleMatch[1] : '开源项目趋势更新');
  let content = titleMatch ? html.replace(titleMatch[0], '') : html;
  content = content.replace(
    /^\s*<blockquote>\s*<p>\s*\d{4}\s*年[^<]{0,60}(?:技术日报|日报)\s*<\/p>\s*<\/blockquote>\s*/i,
    ''
  );
  const quoteMatch = content.match(/^\s*<blockquote>\s*<p>([\s\S]*?)<\/p>\s*<\/blockquote>/);
  const paragraphMatch = content.match(/^\s*<p>([\s\S]*?)<\/p>/);
  const openingMatch = quoteMatch || paragraphMatch;
  const opening = normalizeReportOpening(openingMatch ? openingMatch[1] : '');

  if (openingMatch) {
    content = content.replace(openingMatch[0], '');
  }

  content = content.replace(
    /^\s*<p>(?:(?:废?话不多说[，,]\s*(?:直接)?(?:开始)?(?:今天的)?(?:狠活)?(?:盘点|开整|上菜|开扒))|(?:下面(?:开始)?(?:逐个)?(?:开扒|盘)))[。！!\s]*<\/p>\s*/i,
    ''
  );

  return { title, opening, content: content.trim() };
}

/**
 * 生成单个项目卡片的 HTML
 * @param {Object} projectData - 项目数据对象
 * @returns {string} 项目卡片的 HTML 字符串
 */
function generateProjectCard(projectData) {
  // 安全处理：确保所有字段都有值
  const repository = projectData.repository || {};
  const name = escapeHTML(projectData.name || '未知项目');
  const displayName = escapeHTML(String(projectData.name || '未知项目').split('/').pop());
  const summary = escapeHTML(decodeHTMLEntities(projectData.summary || '暂无'));
  const details = escapeHTML(decodeHTMLEntities(repository.explanation || projectData.details || '暂无'));
  const example = escapeHTML(decodeHTMLEntities(repository.example || projectData.example || ''));
  const why = escapeHTML(decodeHTMLEntities(repository.why || projectData.why || ''));
  const caveat = escapeHTML(decodeHTMLEntities(repository.caveat || projectData.caveat || ''));
  const rawUrl = repository.url || projectData.url || '';
  const url = /^https?:\/\//i.test(rawUrl) ? escapeHTML(rawUrl) : '#';
  const stars = escapeHTML(repository.stars || projectData.stars || '0');
  const rank = Number(repository.rank) || 0;
  const section = ['hot', 'new', 'discovery'].includes(repository.section) ? repository.section : '';
  const rawLanguage = String(repository.language || '').trim();
  const language = /^(?:unknown|other)?$/i.test(rawLanguage) ? '' : escapeHTML(rawLanguage);
  const hasDetails = Boolean(details) && !/^(?:暂无|信息不足|仅凭榜单信息)/.test(decodeHTMLEntities(details));
  const cardId = `project-${String(projectData.name || 'unknown').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`;
  const layoutClass = rank === 1
    ? ' project-card--rank-1'
    : rank > 1 && rank <= 3
      ? ' project-card--featured'
      : ' project-card--compact';
  const sectionClass = section ? ` project-card--${section}` : '';
  const detailSections = [
    ['它是什么？', details, 'sage'],
    ['用在什么地方？', example, 'blue'],
    ['为什么值得看？', why || (rank ? `它今天进入精选第 ${rank} 位，当前累计 ${stars} Star。排名只能说明当下关注度，真正是否值得继续了解，还要结合上面的用途和你的实际需要。` : ''), 'butter'],
    ['适合谁？', caveat || `如果它正好对应你的工作场景，可以继续查看仓库的安装条件、最近提交和 Issues，再判断是否值得投入时间。`, 'pink']
  ].filter(section => section[1]);

  return `
<article class="project-card${layoutClass}${sectionClass}" tabindex="0" role="button" aria-label="展开阅读 ${name}" data-project-name="${name}" data-project-url="${url}" data-project-summary="${summary}" data-project-stars="${stars}" data-language="${language}">
  <div class="project-card-header">
    <div class="rank-badge">${rank || 'NEW'}</div>
    <div class="project-identity">
      <div class="project-title-line">
        <a class="project-name" href="${url}" target="_blank" rel="noopener noreferrer">${displayName}</a>
        <span class="star-pill" aria-label="${stars} stars">★ ${stars}</span>
      </div>
      <div class="project-tags">
        ${language ? `<span class="language-tag"><i></i>${language}</span>` : ''}
        <span class="appearance-tag" hidden></span>
      </div>
    </div>
    <div class="project-actions">
      <button class="card-action favorite-action" type="button" aria-label="收藏 ${name}" aria-pressed="false" title="收藏">♡</button>
    </div>
  </div>
  <p class="project-summary">${summary}</p>
  <template class="project-detail-template">
    <div class="detail-sheet-content" id="${cardId}">
      <div class="detail-sheet-heading">
        <span class="detail-rank">${String(rank || 0).padStart(2, '0')}</span>
        <div><a class="detail-project-name" href="${url}" target="_blank" rel="noopener noreferrer">${displayName}</a><p>${summary}</p></div>
      </div>
      ${hasDetails ? detailSections.map(section => `<section class="detail-section detail-section--${section[2]}"><h3>${section[0]}</h3><p>${section[1]}</p></section>`).join('') : '<p class="detail-empty">目前公开资料不多，先保留观察。</p>'}
      <div class="detail-sheet-footer"><span>★ ${stars}${language ? ` · ${language}` : ''}</span><a href="${url}" target="_blank" rel="noopener noreferrer">在 GitHub 查看 ↗</a></div>
    </div>
  </template>
</article>`;
}

/**
 * HTML 实体转义
 * 防止 XSS 攻击和数据展示问题
 * @param {string} str - 需要转义的字符串
 * @returns {string} 转义后的字符串
 */
function escapeHTML(str) {
  if (!str) return '';
  const htmlEntities = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  };
  return str.replace(/[&<>"']/g, char => htmlEntities[char]);
}

function decodeHTMLEntities(str) {
  const namedEntities = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    '#39': "'"
  };

  return str.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|#39);/gi, function(entity, code) {
    if (code[0] !== '#') return namedEntities[code.toLowerCase()] || entity;
    const value = code[1].toLowerCase() === 'x'
      ? Number.parseInt(code.slice(2), 16)
      : Number.parseInt(code.slice(1), 10);
    return Number.isFinite(value) ? String.fromCodePoint(value) : entity;
  });
}

/**
 * 读取并解析 Markdown 文件
 * @param {string} filePath - Markdown 文件的完整路径
 * @returns {Promise<string>} 解析后的 HTML 内容
 */
function parseMarkdownFile(filePath) {
  const fs = require('fs');

  return new Promise((resolve, reject) => {
    fs.readFile(filePath, 'utf8', (err, data) => {
      if (err) {
        reject(err);
        return;
      }

      try {
        const htmlContent = convertMarkdownToHTML(data);
        resolve(htmlContent);
      } catch (parseError) {
        reject(parseError);
      }
    });
  });
}

module.exports = {
  convertMarkdownToHTML,
  extractReportLead,
  generateProjectCard,
  escapeHTML,
  parseMarkdownFile
};
