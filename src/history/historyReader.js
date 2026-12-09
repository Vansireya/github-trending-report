const fs = require('fs');
const path = require('path');

const config = require('../config');

function readHistoryData(days) {
  if (!fs.existsSync(config.directories.data)) return [];

  try {
    const datedFiles = fs.readdirSync(config.directories.data)
      .map(file => {
        const match = file.match(/^trending_(\d{4}-\d{2}-\d{2})\.json$/);
        return match ? { file, date: match[1] } : null;
      })
      .filter(Boolean)
      .sort((a, b) => b.date.localeCompare(a.date));
    if (datedFiles.length === 0) return [];

    const latestDate = new Date(`${datedFiles[0].date}T00:00:00Z`);
    const cutoffDate = new Date(latestDate);
    cutoffDate.setUTCDate(cutoffDate.getUTCDate() - days + 1);

    return datedFiles
      .filter(item => {
        const fileDate = new Date(`${item.date}T00:00:00Z`);
        return fileDate >= cutoffDate && fileDate <= latestDate;
      })
      .map(item => {
        try {
          return {
            date: item.date,
            data: JSON.parse(fs.readFileSync(path.join(config.directories.data, item.file), 'utf8'))
          };
        } catch (error) {
          console.error('读取历史数据文件失败:', item.file, error.message);
          return null;
        }
      })
      .filter(Boolean);
  } catch (error) {
    console.error('读取历史数据时发生错误:', error.message);
    return [];
  }
}

function readCandidateHistory(targetDate, days) {
  if (!fs.existsSync(config.directories.data)) return [];
  const cutoff = new Date(`${targetDate}T00:00:00Z`);
  cutoff.setUTCDate(cutoff.getUTCDate() - days);
  return fs.readdirSync(config.directories.data)
    .map(file => {
      const match = file.match(/^candidates_(\d{4}-\d{2}-\d{2})\.json$/);
      return match ? { file, date: match[1] } : null;
    })
    .filter(item => item && item.date < targetDate && new Date(`${item.date}T00:00:00Z`) >= cutoff)
    .sort((a, b) => b.date.localeCompare(a.date))
    .map(item => ({
      date: item.date,
      data: JSON.parse(fs.readFileSync(path.join(config.directories.data, item.file), 'utf8'))
    }));
}

module.exports = { readCandidateHistory, readHistoryData };
