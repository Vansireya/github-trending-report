const state = { library: { favorites: {}, later: {} }, activeCard: null, selectedFavorite: null };
const LIBRARY_STORAGE_KEY = 'github-radar-library-v1';

document.addEventListener('DOMContentLoaded', function() {
  initializeTheme();
  initializeProjectCards();
  initializeAppearanceTags();
  initializeLibrary();
  initializeRandomHistory();
  updateDiscoveries();
});

function initializeTheme() {
  const root = document.documentElement;
  const toggle = document.getElementById('themeToggle');
  const menu = document.getElementById('themeMenu');
  const options = Array.from(document.querySelectorAll('[data-theme-choice]'));
  if (!toggle || !menu) return;
  const apply = function(theme) {
    root.dataset.theme = theme;
    try { localStorage.setItem('github-radar-theme', theme); } catch (error) {}
    options.forEach(option => option.setAttribute('aria-checked', String(option.dataset.themeChoice === theme)));
  };
  apply(root.dataset.theme || 'cream');
  toggle.addEventListener('click', function(event) {
    event.stopPropagation();
    menu.hidden = !menu.hidden;
    toggle.setAttribute('aria-expanded', String(!menu.hidden));
  });
  options.forEach(option => option.addEventListener('click', function() { apply(option.dataset.themeChoice); menu.hidden = true; }));
  document.addEventListener('click', event => { if (!event.target.closest('.theme-picker')) menu.hidden = true; });
}

function initializeProjectCards() {
  const overlay = document.getElementById('readingOverlay');
  const close = document.getElementById('readingClose');
  document.querySelectorAll('.project-card').forEach(function(card, index) {
    card.style.setProperty('--card-index', index);
    card.addEventListener('click', function(event) {
      if (event.target.closest('a, button')) return;
      openReading(card);
    });
    card.addEventListener('keydown', function(event) {
      if ((event.key === 'Enter' || event.key === ' ') && !event.target.closest('a, button')) {
        event.preventDefault();
        openReading(card);
      }
    });
  });
  close?.addEventListener('click', closeReading);
  overlay?.addEventListener('click', event => { if (event.target === overlay) closeReading(); });
  document.addEventListener('keydown', function(event) {
    if (event.key !== 'Escape') return;
    if (!document.getElementById('libraryOverlay')?.hidden) closeLibrary();
    else if (!overlay?.hidden) closeReading();
  });
}

function openReading(card) {
  const template = card.querySelector('.project-detail-template');
  if (!template) return;
  state.activeCard = card;
  const content = document.getElementById('readingContent');
  content.replaceChildren(template.content.cloneNode(true));
  content.querySelector('.detail-project-name')?.setAttribute('id', 'readingTitle');
  const overlay = document.getElementById('readingOverlay');
  overlay.hidden = false;
  document.body.classList.add('overlay-open');
  syncReadingFavorite();
  document.getElementById('readingClose').focus();
}

function closeReading() {
  document.getElementById('readingOverlay').hidden = true;
  document.body.classList.remove('overlay-open');
  state.activeCard?.focus();
  state.activeCard = null;
}

function initializeAppearanceTags() {
  const reportDate = document.body.dataset.reportDate;
  const appearances = typeof rankingData === 'undefined' ? {} : (rankingData.appearances || {});
  document.querySelectorAll('.project-card').forEach(function(card) {
    const projectDates = appearances[card.dataset.projectName];
    if (!Array.isArray(projectDates) || !projectDates.includes(reportDate)) return;
    const dates = projectDates.filter(date => date <= reportDate).sort().reverse();
    const tag = card.querySelector('.appearance-tag');
    if (!tag) return;
    tag.textContent = dates.length === 1 ? '今天首次出现' : `近 30 天第 ${dates.length} 次出现`;
    tag.hidden = false;
  });
}

function initializeLibrary() {
  state.library = readLibrary();
  document.querySelectorAll('.project-card').forEach(card => bindFavorite(card));
  document.getElementById('readingFavorite')?.addEventListener('click', function() {
    if (!state.activeCard) return;
    toggleFavorite(state.activeCard);
  });
  document.getElementById('libraryOpen')?.addEventListener('click', openLibrary);
  document.getElementById('libraryClose')?.addEventListener('click', closeLibrary);
  document.getElementById('libraryOverlay')?.addEventListener('click', event => { if (event.target.id === 'libraryOverlay') closeLibrary(); });
  document.getElementById('libraryExport')?.addEventListener('click', exportLibrary);
  refreshLibraryUI();
}

function readLibrary() {
  try {
    const saved = JSON.parse(localStorage.getItem(LIBRARY_STORAGE_KEY));
    return { favorites: saved?.favorites && typeof saved.favorites === 'object' ? saved.favorites : {}, later: saved?.later || {} };
  } catch (error) { return { favorites: {}, later: {} }; }
}

function bindFavorite(card) {
  card.querySelector('.favorite-action')?.addEventListener('click', function(event) {
    event.stopPropagation();
    toggleFavorite(card);
  });
}

function toggleFavorite(card) {
  const key = projectKey(card);
  if (state.library.favorites[key]) delete state.library.favorites[key];
  else state.library.favorites[key] = projectRecord(card);
  localStorage.setItem(LIBRARY_STORAGE_KEY, JSON.stringify(state.library));
  refreshLibraryUI();
}

function projectKey(card) { return card.dataset.projectUrl && card.dataset.projectUrl !== '#' ? card.dataset.projectUrl : card.dataset.projectName; }
function projectRecord(card) {
  const template = card.querySelector('.project-detail-template');
  return { name: card.dataset.projectName || '未知项目', url: card.dataset.projectUrl || '#', summary: card.dataset.projectSummary || '', stars: card.dataset.projectStars || '0', language: card.dataset.language || '', date: document.body.dataset.reportDate || '', savedAt: new Date().toISOString(), detailHTML: template ? template.innerHTML : '' };
}

function refreshLibraryUI() {
  document.querySelectorAll('.project-card').forEach(function(card) {
    const active = Boolean(state.library.favorites[projectKey(card)]);
    const button = card.querySelector('.favorite-action');
    button?.classList.toggle('active', active);
    button?.setAttribute('aria-pressed', String(active));
    if (button) button.textContent = active ? '♥' : '♡';
  });
  const entries = favoriteEntries();
  document.getElementById('libraryCount').textContent = entries.length;
  document.getElementById('favoriteTabCount').textContent = entries.length;
  renderPocket(entries);
  renderLibrary(entries);
  syncReadingFavorite();
}

function favoriteEntries() { return Object.entries(state.library.favorites).sort((a, b) => (b[1].savedAt || '').localeCompare(a[1].savedAt || '')); }

function renderPocket(entries) {
  const preview = document.getElementById('favoritePreview');
  if (!preview) return;
  preview.replaceChildren();
  const samples = entries.slice(0, 8);
  if (entries.length > 8) samples[7] = ['', { name: `还有 ${entries.length - 7} 个`, summary: '打开收藏慢慢看' }];
  preview.style.setProperty('--extra-slips', Math.max(0, samples.length - 4));
  preview.classList.toggle('is-empty', samples.length === 0);
  if (samples.length === 0) samples.push(['', { name: '还没有收藏', summary: '点一下项目旁边的爱心' }]);
  samples.forEach(function([key, item]) {
    const slip = document.createElement('span');
    slip.className = 'pocket-slip';
    const name = document.createElement('strong');
    name.textContent = shortName(item.name);
    const summary = document.createElement('small');
    summary.textContent = item.summary || '';
    slip.append(name, summary);
    preview.appendChild(slip);
  });
}

function shortName(name) { return String(name || '').split('/').pop(); }

function syncReadingFavorite() {
  const button = document.getElementById('readingFavorite');
  if (!button || !state.activeCard) return;
  const active = Boolean(state.library.favorites[projectKey(state.activeCard)]);
  button.textContent = active ? '♥' : '♡';
  button.classList.toggle('active', active);
}

function openLibrary() {
  const entries = favoriteEntries();
  document.getElementById('libraryOverlay').hidden = false;
  document.body.classList.add('overlay-open');
  if (!state.selectedFavorite || !state.library.favorites[state.selectedFavorite]) state.selectedFavorite = entries[0]?.[0] || null;
  renderLibrary(entries);
  document.getElementById('libraryClose').focus();
}
function closeLibrary() { document.getElementById('libraryOverlay').hidden = true; document.body.classList.remove('overlay-open'); document.getElementById('libraryOpen')?.focus(); }

function renderLibrary(entries = favoriteEntries()) {
  const list = document.getElementById('libraryList');
  if (!list) return;
  list.replaceChildren();
  if (entries.length === 0) {
    const empty = document.createElement('div'); empty.className = 'library-empty'; empty.textContent = '口袋还是空的，去收一张喜欢的项目纸条吧。'; list.appendChild(empty); renderLibraryDetail(null); return;
  }
  entries.forEach(function([key, item]) {
    const article = document.createElement('article'); article.className = `library-item${key === state.selectedFavorite ? ' is-selected' : ''}`; article.tabIndex = 0;
    const link = document.createElement('a'); link.href = item.url || '#'; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = item.name;
    const summary = document.createElement('p'); summary.textContent = item.summary || '暂无说明';
    const remove = document.createElement('button'); remove.type = 'button'; remove.textContent = '♡'; remove.setAttribute('aria-label', `移除 ${item.name}`);
    remove.addEventListener('click', function(event) { event.stopPropagation(); delete state.library.favorites[key]; localStorage.setItem(LIBRARY_STORAGE_KEY, JSON.stringify(state.library)); state.selectedFavorite = favoriteEntries()[0]?.[0] || null; refreshLibraryUI(); });
    article.addEventListener('click', function(event) { if (event.target.closest('a,button')) return; state.selectedFavorite = key; renderLibrary(); });
    article.append(link, summary, remove); list.appendChild(article);
  });
  renderLibraryDetail(state.selectedFavorite ? state.library.favorites[state.selectedFavorite] : entries[0][1]);
}

function renderLibraryDetail(item) {
  const panel = document.getElementById('libraryDetail'); if (!panel) return; panel.replaceChildren();
  if (!item) { const p = document.createElement('p'); p.textContent = '从左边选一张收藏纸条看看。'; panel.appendChild(p); return; }
  const title = document.createElement('h3'); title.textContent = item.name;
  const summary = document.createElement('p'); summary.textContent = item.summary || '暂无说明';
  const meta = document.createElement('p'); meta.className = 'library-preview-meta'; meta.textContent = `★ ${item.stars || '0'}${item.language ? ` · ${item.language}` : ''}${item.date ? ` · 收藏于 ${item.date}` : ''}`;
  const detail = document.createElement('div'); detail.className = 'library-preview-detail';
  const card = Array.from(document.querySelectorAll('.project-card')).find(card => card.dataset.projectUrl === item.url);
  const currentTemplate = card?.querySelector('.project-detail-template');
  const savedTemplate = document.createElement('template'); savedTemplate.innerHTML = item.detailHTML || '';
  const source = currentTemplate?.content || savedTemplate.content;
  detail.append(...Array.from(source.querySelectorAll('.detail-section')).map(section => section.cloneNode(true)));
  const actions = document.createElement('div'); actions.className = 'library-preview-actions';
  const read = document.createElement('button'); read.type = 'button'; read.textContent = '展开阅读'; read.addEventListener('click', function() { if (card) { closeLibrary(); openReading(card); } });
  const github = document.createElement('a'); github.href = item.url || '#'; github.target = '_blank'; github.rel = 'noopener noreferrer'; github.textContent = 'GitHub ↗';
  actions.append(read, github); panel.append(title, summary, meta); if (detail.children.length) panel.append(detail); panel.append(actions);
}

function exportLibrary() {
  const items = favoriteEntries().map(entry => entry[1]); if (items.length === 0) return;
  const lines = ['# GitHub Radar 收藏', '']; items.forEach(item => lines.push(`## [${item.name}](${item.url})`, '', item.summary || '', '', `- ${item.language || 'Other'} · ★ ${item.stars || '0'}${item.date ? ` · 收藏于 ${item.date}` : ''}`, ''));
  const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' })); const link = document.createElement('a'); link.href = url; link.download = 'github-radar-favorites.md'; link.click(); URL.revokeObjectURL(url);
}

function updateDiscoveries() {
  const list = document.getElementById('discoveryList'); if (!list) return;
  const visible = new Set(Array.from(document.querySelectorAll('.project-card')).map(card => card.dataset.projectName));
  const items = typeof rankingData === 'undefined' ? [] : (rankingData.discoveries || []).filter(item => !visible.has(item.name)).slice(0, 3);
  list.replaceChildren();
  if (!items.length) { const li = document.createElement('li'); li.textContent = '今天没有额外发现'; list.appendChild(li); return; }
  items.forEach(function(item) { const li = document.createElement('li'); const wrap = document.createElement('div'); wrap.className = 'ranking-project'; const a = document.createElement('a'); a.className = 'ranking-name'; a.href = item.url || '#'; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = item.name; const desc = document.createElement('p'); desc.className = 'ranking-desc'; desc.textContent = item.chineseDesc || item.description || ''; wrap.append(a, desc); li.appendChild(wrap); list.appendChild(li); });
}

function getAvailableDates() { const node = document.getElementById('availableDatesData'); if (!node) return []; try { return JSON.parse(node.textContent); } catch (error) { return []; } }
let availableDatesPromise;
async function getCurrentAvailableDates() {
  const fallback = getAvailableDates(); const base = document.body.dataset.reportBasePath || ''; const path = base ? 'data/history_dates.json' : '../data/history_dates.json';
  if (!availableDatesPromise) availableDatesPromise = fetch(path, { cache: 'no-store' }).then(function(response) { return response.ok ? response.json() : fallback; }).then(function(dates) { return Array.isArray(dates) ? dates.filter(date => /^\d{4}-\d{2}-\d{2}$/.test(date)) : fallback; }).catch(function() { return fallback; });
  return availableDatesPromise;
}
function initializeRandomHistory() {
  const button = document.getElementById('randomHistoryButton'); const label = document.getElementById('randomHistoryDate'); if (!button || !label) return;
  getCurrentAvailableDates();
  button.addEventListener('click', async function() {
    if (button.disabled) return; button.disabled = true; button.classList.add('is-shuffling'); label.textContent = '正在抽一天…';
    const dates = (await getCurrentAvailableDates()).filter(date => date !== document.body.dataset.reportDate && date !== sessionStorage.getItem('github-radar-last-random-date'));
    if (!dates.length) { button.disabled = false; button.classList.remove('is-shuffling'); label.textContent = '暂时没有其他日期'; return; }
    const target = dates[Math.floor(Math.random() * dates.length)]; label.textContent = `抽到 ${target}`;
    window.setTimeout(function() { sessionStorage.setItem('github-radar-last-random-date', target); const base = document.body.dataset.reportBasePath || ''; window.location.href = `${base}daily_${target}.html`; }, 560);
  });
}

function updateMonthOptions() {
  const year = document.getElementById('yearSelect'), month = document.getElementById('monthSelect'), day = document.getElementById('daySelect'); if (!year || !month || !day) return;
  const months = [...new Set(getAvailableDates().filter(date => date.startsWith(year.value)).map(date => date.slice(5,7)))].sort().reverse(); month.replaceChildren(new Option('月','')); day.replaceChildren(new Option('日','')); months.forEach(value => month.add(new Option(String(Number(value)), value)));
}
function updateDayOptions() {
  const year = document.getElementById('yearSelect')?.value, month = document.getElementById('monthSelect')?.value, day = document.getElementById('daySelect'); if (!day) return; day.replaceChildren(new Option('日','')); getAvailableDates().filter(date => date.startsWith(`${year}-${month}`)).sort().reverse().forEach(date => day.add(new Option(String(Number(date.slice(8))), date)));
}
function goToHistoryReport() { const date = document.getElementById('daySelect')?.value; if (date) window.location.href = `${document.body.dataset.reportBasePath || ''}daily_${date}.html`; }
