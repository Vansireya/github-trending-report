const axios = require('axios');

const { withRetry } = require('../infrastructure/retry');

const apiHeaders = {
  'User-Agent': 'github-trending-report',
  'Accept': 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28'
};
if (process.env.GITHUB_TOKEN) apiHeaders.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

function request(url, options = {}) {
  return withRetry(
    () => axios.get(url, { timeout: 15000, ...options }),
    {
      attempts: 3,
      onRetry: (error, attempt) => console.warn(`请求重试 ${attempt}/3: ${url} - ${error.message}`)
    }
  );
}

function fetchTrendingPage(since = 'daily') {
  return request(`https://github.com/trending?since=${encodeURIComponent(since)}`, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; github-trending-report/1.0)',
      'Accept': 'text/html,application/xhtml+xml',
      'Accept-Language': 'en-US,en;q=0.5'
    }
  }).then(response => response.data);
}

function searchRecentRepositories(startDate, endDate, perPage = 30) {
  const query = `created:${startDate}..${endDate} stars:10..2000 archived:false fork:false`;
  const params = new URLSearchParams({ q: query, sort: 'stars', order: 'desc', per_page: String(perPage) });
  return request(`https://api.github.com/search/repositories?${params}`, { headers: apiHeaders })
    .then(response => Array.isArray(response.data && response.data.items) ? response.data.items : []);
}

function fetchRepository(name) {
  return request(`https://api.github.com/repos/${name}`, { headers: apiHeaders })
    .then(response => response.data || {});
}

function fetchReadme(name, defaultBranch) {
  return request(
    `https://raw.githubusercontent.com/${name}/${encodeURIComponent(defaultBranch)}/README.md`,
    { responseType: 'text' }
  ).then(response => response.data);
}

module.exports = { fetchReadme, fetchRepository, fetchTrendingPage, searchRecentRepositories };
