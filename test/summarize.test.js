const test = require('node:test');
const assert = require('node:assert/strict');

const {
  parseAIReportContent,
  generateDailyReport,
  validateAndNormalizeReport,
  getSummaryLengthRange,
  countDisplayCharacters,
  fitSummaryToCard,
  validateCardCopyLengths,
  reportToMarkdown
} = require('../src/summarize');

const repositories = [{
  rank: 1,
  name: 'owner/repo',
  url: 'https://github.com/owner/repo',
  description: 'Source description',
  stars: '1,234',
  language: 'TypeScript',
  periodStars: '321'
}];

test('parses JSON wrapped in a model code fence', () => {
  const parsed = parseAIReportContent('```json\n{"projects":[]}\n```');
  assert.deepEqual(parsed, { projects: [] });
});

test('compacts oversized model copy without retrying the whole report', async () => {
  let calls = 0;
  const openai = {
    chat: {
      completions: {
        create: async () => {
          calls++;
          const summary = '太'.repeat(66);
          return {
            choices: [{
              finish_reason: 'stop',
              message: {
                content: JSON.stringify({
                  title: '测试日报',
                  opening: '测试导语。',
                  score: 70,
                  projects: [{ name: 'owner/repo', summary }],
                  closing: '测试结论。'
                })
              }
            }]
          };
        }
      }
    }
  };
  const report = await generateDailyReport(openai, [{ ...repositories[0], rank: 2, section: 'hot' }]);

  assert.equal(calls, 1);
  assert.equal(report.projects[0].summary.length, 58);
  assert.match(report.projects[0].summary, /。$/);
});

test('uses section-specific homepage summary lengths', () => {
  assert.deepEqual(getSummaryLengthRange({ section: 'hot', rank: 1 }), { min: 42, max: 58 });
  assert.deepEqual(getSummaryLengthRange({ section: 'hot', rank: 2 }), { min: 42, max: 58 });
  assert.deepEqual(getSummaryLengthRange({ section: 'new', rank: 4 }), { min: 42, max: 58 });
  assert.deepEqual(getSummaryLengthRange({ section: 'discovery', rank: 7 }), { min: 48, max: 66 });
  assert.equal(countDisplayCharacters('一 二\n三'), 3);
});

test('rejects homepage summaries that cannot fit their assigned card', () => {
  assert.throws(
    () => validateCardCopyLengths([{ name: 'owner/repo', section: 'hot', rank: 2, summary: '资料不足，先保留观察' }]),
    /没有可展示的首页摘要/
  );
  assert.throws(() => validateCardCopyLengths([{ name: 'owner/repo', section: 'hot', rank: 2, summary: '太短' }]), /至少需要 42 字/);
  assert.equal(fitSummaryToCard('长'.repeat(66), { section: 'hot', rank: 2 }).length, 58);
  assert.equal(
    fitSummaryToCard('专为显卡写的本地推理引擎，显存装不下的部分会自动挪到内存，还能继续处理更多任务。', { section: 'hot', rank: 2 }),
    '专为显卡写的本地推理引擎，显存装不下的部分会自动挪到内存，还能继续处理更多任务。'
  );
  assert.doesNotThrow(() => validateCardCopyLengths([{
    name: 'owner/repo',
    section: 'new',
    rank: 4,
    summary: '这是一段长度刚好适合新项目卡片的中文摘要，说明它是什么、解决什么问题，以及为何值得你顺手点开继续看看。'
  }]));
});

test('keeps scraped facts authoritative and normalizes model fields', () => {
  const report = validateAndNormalizeReport({
    title: '今日 GitHub 狠活：TypeScript 工具集中上榜',
    opening: '各位打工人早上好，欢迎收看今天的 GitHub 热榜。TypeScript 工具集中出现。话不多说，开整。',
    projects: [{
      name: 'owner/repo',
      url: 'https://example.com/fake',
      stars: '999,999',
      summary: '一句话',
      problem: '解决问题'
    }]
  }, repositories);

  assert.equal(report.projects[0].url, repositories[0].url);
  assert.equal(report.projects[0].stars, repositories[0].stars);
  assert.equal(report.projects[0].problem, '解决问题');
  assert.equal(report.title, 'TypeScript 工具集中上榜');
  assert.equal(report.opening, 'TypeScript 工具集中出现。');
  assert.equal('audience' in report.projects[0], false);
  assert.equal('score' in report.projects[0], false);
  assert.equal('risks' in report.projects[0], false);
});

test('fails when the model omits a trending repository', () => {
  assert.throws(
    () => validateAndNormalizeReport({ projects: [] }, repositories),
    /AI 日报缺少项目/
  );
});

test('keeps missing repository data compact instead of repeating uncertainty', () => {
  const report = validateAndNormalizeReport({
    projects: [{ name: 'owner/repo', summary: '', problem: '' }]
  }, [{ ...repositories[0], description: 'No description', language: 'Unknown' }]);

  assert.equal(report.projects[0].summary, '资料不足，先保留观察');
  assert.equal(report.projects[0].problem, '');
});

test('renders normalized reports into backward-compatible Markdown', () => {
  const report = validateAndNormalizeReport({
    projects: [{ name: 'owner/repo', summary: '摘要' }]
  }, repositories);
  const markdown = reportToMarkdown(report);

  assert.match(markdown, /### owner\/repo/);
  assert.match(markdown, /\*\*Star 数量\*\*：1,234/);
  assert.doesNotMatch(markdown, /今日信号/);
  assert.doesNotMatch(markdown, /适合人群|走红原因|风险提示|推荐指数/);
});
