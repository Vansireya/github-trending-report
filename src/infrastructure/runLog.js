const path = require('path');

const config = require('../config');
const fileStore = require('./fileStore');

function getRunLogPath(date) {
  return path.join(config.directories.root, 'output', 'runs', `${date}.json`);
}

function createRunLog(date, previous) {
  return {
    date,
    startedAt: new Date().toISOString(),
    finishedAt: null,
    status: 'running',
    stages: previous && previous.stages ? previous.stages : {}
  };
}

function readRunLog(date) {
  return fileStore.readJSON(getRunLogPath(date), null);
}

function writeRunLog(log) {
  fileStore.writeJSONAtomic(getRunLogPath(log.date), log);
}

function startStage(log, stage) {
  log.stages[stage] = { status: 'running', startedAt: new Date().toISOString() };
  writeRunLog(log);
}

function finishStage(log, stage, status, details = {}) {
  const entry = log.stages[stage] || {};
  const finishedAt = new Date().toISOString();
  log.stages[stage] = {
    ...entry,
    ...details,
    status,
    finishedAt,
    durationMs: entry.startedAt ? Date.parse(finishedAt) - Date.parse(entry.startedAt) : 0
  };
  writeRunLog(log);
}

module.exports = {
  createRunLog,
  finishStage,
  getRunLogPath,
  readRunLog,
  startStage,
  writeRunLog
};
