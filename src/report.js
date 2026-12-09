const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const config = require('./config');
const fileStore = require('./infrastructure/fileStore');
const { getTargetDate, parseDateArgument } = require('./infrastructure/cli');
const runLog = require('./infrastructure/runLog');
const { verifyReport } = require('./validation/integrity');
const { validateDailyReport, validateTrendingRepositories } = require('./validation/reportData');

const stages = [
  { id: 'scrape', name: '抓取', script: 'src/scraper.js' },
  { id: 'summarize', name: '生成日报', script: 'src/summarize.js' },
  { id: 'render', name: '生成页面', script: 'src/html_generator.js' },
  { id: 'cleanup', name: '清理历史', script: 'src/cleanup_history.js', usesDate: false },
  { id: 'verify', name: '完整性检查', script: 'src/validation/integrity.js' }
];

function runStage(stage, date) {
  console.log(`\n[${stage.name}]`);
  const args = [stage.script];
  if (stage.usesDate !== false) args.push('--date', date);
  const result = spawnSync(process.execPath, args, { stdio: 'inherit', env: process.env });
  if (result.status !== 0) throw new Error(`${stage.name}阶段失败`);
}

function hasValidArtifacts(stage, date) {
  try {
    if (stage === 'scrape') {
      return validateTrendingRepositories(fileStore.readJSON(
        path.join(config.directories.data, `trending_${date}.json`)
      )).length > 0;
    }
    if (stage === 'summarize') {
      const report = validateDailyReport(fileStore.readJSON(
        path.join(config.directories.reports, `daily_${date}.json`)
      ));
      return report.projects.length > 0 &&
        fs.existsSync(path.join(config.directories.reports, `daily_${date}.md`));
    }
    if (stage === 'render' || stage === 'verify') {
      verifyReport(date);
      return true;
    }
    return stage === 'cleanup';
  } catch (error) {
    return false;
  }
}

function parseFromStage(args) {
  const index = args.indexOf('--from');
  if (index === -1) return null;
  const value = args[index + 1];
  if (!stages.some(stage => stage.id === value)) {
    throw new Error(`--from 必须是以下阶段之一: ${stages.map(stage => stage.id).join(', ')}`);
  }
  return value;
}

function main(args = process.argv.slice(2)) {
  const requestedDate = parseDateArgument(args);
  const date = requestedDate || getTargetDate(args);
  const resume = args.includes('--resume');
  const fromData = args.includes('--from-data');
  const fromStage = parseFromStage(args);
  const previous = resume ? runLog.readRunLog(date) : null;
  const log = runLog.createRunLog(date, previous);
  runLog.writeRunLog(log);

  let startIndex = 0;
  if (fromData) startIndex = stages.findIndex(stage => stage.id === 'summarize');
  if (fromStage) startIndex = stages.findIndex(stage => stage.id === fromStage);

  try {
    for (let index = startIndex; index < stages.length; index++) {
      const stage = stages[index];
      const previousStage = previous && previous.stages && previous.stages[stage.id];
      const canResume = resume && stage.id !== 'verify' &&
        previousStage && previousStage.status === 'success' &&
        hasValidArtifacts(stage.id, date);

      if (canResume) {
        console.log(`\n[${stage.name}] 已完成且产物有效，跳过`);
        continue;
      }

      runLog.startStage(log, stage.id);
      try {
        runStage(stage, date);
        const details = stage.id === 'verify' ? verifyReport(date) : {};
        runLog.finishStage(log, stage.id, 'success', details);
      } catch (error) {
        runLog.finishStage(log, stage.id, 'failed', { error: error.message });
        throw error;
      }
    }

    log.status = 'success';
    log.finishedAt = new Date().toISOString();
    runLog.writeRunLog(log);
    console.log(`\n日报流水线完成，运行记录: ${runLog.getRunLogPath(date)}`);
    return log;
  } catch (error) {
    log.status = 'failed';
    log.finishedAt = new Date().toISOString();
    log.error = error.message;
    runLog.writeRunLog(log);
    throw error;
  }
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error('日报流水线失败:', error.message);
    process.exitCode = 1;
  }
}

module.exports = { hasValidArtifacts, main, parseFromStage, runStage, stages };
