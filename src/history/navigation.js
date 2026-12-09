const fs = require('fs');

const config = require('../config');

function getAllAvailableDates() {
  if (!fs.existsSync(config.directories.reports)) return [];
  return fs.readdirSync(config.directories.reports)
    .map(file => {
      const match = file.match(/^daily_(\d{4}-\d{2}-\d{2})\.html$/);
      return match ? match[1] : null;
    })
    .filter(Boolean)
    .sort()
    .reverse();
}

function getRecentDates() {
  return getAllAvailableDates().slice(0, config.sidebar.recentDays);
}

function getYearOptions(dates) {
  if (!dates || dates.length === 0) return '<option value="">年</option>';
  const years = [...new Set(dates.map(date => date.substring(0, 4)))].sort().reverse();
  return '<option value="">年</option>' + years.map(year => `<option value="${year}">${year}</option>`).join('');
}

function generateHistoryDatesHTML(recentDates, isIndex = false) {
  if (!recentDates || recentDates.length === 0) {
    return '<li style="color: #6a8a6a;">暂无历史记录</li>';
  }
  const prefix = isIndex ? 'reports/' : '';
  return recentDates.map(date => {
    const [year, month, day] = date.split('-');
    return `<li><a href="${prefix}daily_${date}.html">${year}年${parseInt(month, 10)}月${parseInt(day, 10)}日</a></li>`;
  }).join('');
}

function generateDateSelectorHTML(allAvailableDates) {
  return `
    <div class="date-filter-container">
      <select id="yearSelect" class="date-select" onchange="updateMonthOptions()">
        ${getYearOptions(allAvailableDates)}
      </select>
      <select id="monthSelect" class="date-select" onchange="updateDayOptions()">
        <option value="">月</option>
      </select>
      <select id="daySelect" class="date-select">
        <option value="">日</option>
      </select>
      <button class="view-history-btn" onclick="goToHistoryReport()">✓</button>
    </div>
    <div id="availableDatesData" style="display:none;">${JSON.stringify(allAvailableDates || [])}</div>
  `;
}

module.exports = {
  generateDateSelectorHTML,
  generateHistoryDatesHTML,
  getAllAvailableDates,
  getRecentDates,
  getYearOptions
};
