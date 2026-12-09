const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');

const { createRunLog, finishStage, getRunLogPath, startStage } = require('../src/infrastructure/runLog');
const { parseFromStage } = require('../src/report');
const { verifyReport } = require('../src/validation/integrity');

test('run log records stage timing and status', () => {
  const date = '2099-01-01';
  try {
    const log = createRunLog(date);
    startStage(log, 'scrape');
    finishStage(log, 'scrape', 'success', { repositoryCount: 8 });

    assert.equal(log.stages.scrape.status, 'success');
    assert.equal(log.stages.scrape.repositoryCount, 8);
    assert.ok(log.stages.scrape.durationMs >= 0);
  } finally {
    if (fs.existsSync(getRunLogPath(date))) fs.unlinkSync(getRunLogPath(date));
  }
});

test('parseFromStage validates requested resume stage', () => {
  assert.equal(parseFromStage(['--from', 'render']), 'render');
  assert.equal(parseFromStage([]), null);
  assert.throws(() => parseFromStage(['--from', 'unknown']), /必须是以下阶段之一/);
});

test('verifyReport accepts the checked-in complete report', () => {
  const indexHTML = fs.readFileSync('index.html', 'utf8');
  const dateMatch = indexHTML.match(/data-report-date="(\d{4}-\d{2}-\d{2})"/);
  assert.ok(dateMatch, 'index.html should expose its report date');
  const result = verifyReport(dateMatch[1]);
  assert.equal(result.date, dateMatch[1]);
  assert.ok(result.repositoryCount > 0);
  assert.ok(result.files.includes('index.html'));
});
