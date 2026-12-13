const state = { library: { favorites: {}, later: {} }, activeCard: null, selectedFavorite: null };
const LIBRARY_STORAGE_KEY = 'github-radar-library-v1';

document.addEventListener('DOMContentLoaded', function() {
  initializeTheme();
  initializeProjectCards();
  initializeBoard();
  initializeLibrary();
  initializeRandomHistory();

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
  document.addEventListener('click', event => { if (!event.target.closest('.theme-picker') || event.target.closest('[data-theme-choice]')) { menu.hidden = true; toggle.setAttribute('aria-expanded', 'false'); } });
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
  const opening = overlay.hidden;
  document.querySelector('.felt-board').inert = true;
  overlay.hidden = false;
  paginateDetails(content, document.getElementById('readingPages'));
  if (opening) {
    const rect = card.getBoundingClientRect();
    const x = rect.left + rect.width / 2 - innerWidth / 2;
    const y = rect.top + rect.height / 2 - innerHeight / 2;
    animate(content.parentElement, [{ transform: 'translate(' + x + 'px,' + y + 'px) scale(.38)' }, { transform: 'none' }], 265);
  }
  loadAppearance(card);
  document.body.classList.add('overlay-open');
  syncReadingFavorite();
  document.getElementById('readingClose').focus();
}

function closeReading() {
  document.getElementById('readingOverlay').hidden = true;
  document.body.classList.remove('overlay-open');
  document.querySelector('.felt-board').inert = false;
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
  flySlip(card, Boolean(state.library.favorites[key]));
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
  if (!document.getElementById('libraryOverlay').hidden) renderLibrary(entries);
  syncReadingFavorite();
}

function favoriteEntries() { return Object.entries(state.library.favorites).sort((a, b) => (b[1].savedAt || '').localeCompare(a[1].savedAt || '')); }

function renderPocket(entries) {
  const preview = document.getElementById('favoritePreview');
  if (!preview) return;
  preview.replaceChildren();
  const samples = entries.slice(0, 5);
  preview.classList.toggle('is-empty', samples.length === 0);
  if (!samples.length) return;
  samples.forEach(function([key, item]) {
    const slip = document.createElement('span');
    slip.className = 'pocket-slip';
    const name = document.createElement('strong');
    name.textContent = shortName(item.name);
    const summary = document.createElement('small');
    summary.textContent = item.summary || '';
    slip.append(name, summary);
    if (key) slip.addEventListener('click', () => { state.selectedFavorite = key; });
    preview.appendChild(slip);
  });
}

function shortName(name) { return String(name || '').split('/').pop(); }

function syncReadingFavorite() {
  const button = document.getElementById('readingFavorite');
  if (!button || !state.activeCard) return;
  const active = Boolean(state.library.favorites[projectKey(state.activeCard)]);
  button.textContent = active ? '♥' : '♡';
  button.setAttribute('aria-pressed', String(active));
  button.classList.toggle('active', active);
}

function openLibrary() {
  document.querySelector('.felt-board').inert = true;
  const entries = favoriteEntries();
  document.getElementById('libraryOverlay').hidden = false;
  document.body.classList.add('overlay-open');
  if (!state.selectedFavorite || !state.library.favorites[state.selectedFavorite]) state.selectedFavorite = entries[0]?.[0] || null;
  renderLibrary(entries);
  document.getElementById('libraryClose').focus();
}
function closeLibrary() { document.querySelector('.felt-board').inert = false; document.getElementById('libraryOverlay').hidden = true; document.body.classList.remove('overlay-open'); document.getElementById('libraryOpen')?.focus(); }

function renderLibrary(entries = favoriteEntries()) {
  const list = document.getElementById('libraryList');
  if (!list) return;
  list.replaceChildren();
  if (entries.length === 0) {
    document.getElementById('libraryPages').replaceChildren();
    const empty = document.createElement('div'); empty.className = 'library-empty'; empty.textContent = '口袋还是空的，去收一张喜欢的项目纸条吧。'; list.appendChild(empty); renderLibraryDetail(null); return;
  }
  const selected = Math.max(0, entries.findIndex(([key]) => key === state.selectedFavorite));
  const page = Math.floor(selected / 4);
  renderPager(document.getElementById('libraryPages'), page, Math.ceil(entries.length / 4), next => {
    state.selectedFavorite = entries[next * 4][0];
    renderLibrary(entries);
  });
  entries.slice(page * 4, page * 4 + 4).forEach(function([key, item]) {
    const article = document.createElement('article'); article.className = `library-item${key === state.selectedFavorite ? ' is-selected' : ''}`; article.tabIndex = 0;
    const link = document.createElement('a'); link.href = item.url || '#'; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = item.name;
    const summary = document.createElement('p'); summary.textContent = item.summary || '暂无说明';
    const remove = document.createElement('button'); remove.type = 'button'; remove.textContent = '♡'; remove.setAttribute('aria-label', `移除 ${item.name}`);
    remove.addEventListener('click', function(event) { event.stopPropagation(); delete state.library.favorites[key]; localStorage.setItem(LIBRARY_STORAGE_KEY, JSON.stringify(state.library)); state.selectedFavorite = favoriteEntries()[0]?.[0] || null; refreshLibraryUI(); });
    article.addEventListener('click', function(event) { if (event.target.closest('a,button')) return; state.selectedFavorite = key; renderLibrary(); });
    article.onkeydown = event => { if (event.target === article && event.key === 'Enter') article.click(); };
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
  if (card) actions.append(read);
  actions.append(github); panel.append(title, summary, meta); if (detail.children.length) panel.append(detail); panel.append(actions);
  const pages = document.createElement('div');
  pages.className = 'detail-pages';
  panel.insertBefore(pages, actions);
  paginateDetails(detail, pages);
}

function exportLibrary() {
  const items = favoriteEntries().map(entry => entry[1]); if (items.length === 0) return;
  const lines = ['# GitHub Radar 收藏', '']; items.forEach(item => lines.push(`## [${item.name}](${item.url})`, '', item.summary || '', '', `- ${item.language || 'Other'} · ★ ${item.stars || '0'}${item.date ? ` · 收藏于 ${item.date}` : ''}`, ''));
  const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' })); const link = document.createElement('a'); link.href = url; link.download = 'github-radar-favorites.md'; link.click(); URL.revokeObjectURL(url);
}

function getAvailableDates() { const node = document.getElementById('availableDatesData'); if (!node) return []; try { return JSON.parse(node.textContent); } catch (error) { return []; } }
let availableDatesPromise;
async function getCurrentAvailableDates() {
  const fallback = getAvailableDates();
  if (location.protocol === 'file:') return fallback;
  const base = document.body.dataset.reportBasePath || ''; const path = base ? 'data/history_dates.json' : '../data/history_dates.json';
  if (!availableDatesPromise) availableDatesPromise = fetch(path, { cache: 'no-store' }).then(function(response) { return response.ok ? response.json() : fallback; }).then(function(dates) { return Array.isArray(dates) ? dates.filter(date => /^\d{4}-\d{2}-\d{2}$/.test(date)) : fallback; }).catch(function() { return fallback; });
  return availableDatesPromise;
}
function initializeRandomHistory() {
  const button = document.getElementById('randomHistoryButton'); const label = document.getElementById('randomHistoryDate'); if (!button || !label) return;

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

function renderPager(host, index, count, change) {
  host.replaceChildren();
  if (count < 2) return;
  function control(label, next) {
    const button = document.createElement('button');
    button.textContent = label;
    button.disabled = next < 0 || next >= count;
    button.onclick = () => change(next);
    return button;
  }
  host.append(control('上页', index - 1), ' ' + (index + 1) + ' / ' + count + ' ', control('下页', index + 1));
}

function paginateDetails(root, host) {
  const sections = Array.from(root.querySelectorAll('.detail-section'));
  const size = root.id === 'readingContent' ? 2 : 1;
  function show(index) {
    sections.forEach((section, i) => { section.hidden = Math.floor(i / size) !== index; });
    renderPager(host, index, Math.ceil(sections.length / size), show);
  }
  show(0);
}

function changeProject(step) {
  const cards = Array.from(document.querySelectorAll('.project-card'));
  if (!state.activeCard) return;
  openReading(cards[(cards.indexOf(state.activeCard) + step + cards.length) % cards.length]);
}

function loadAppearance(card) {
  function display() {
    if (card !== state.activeCard) return;
    const tag = card.querySelector('.appearance-tag');
    const meta = document.querySelector('#readingContent .detail-sheet-footer span');
    if (meta && tag && !tag.hidden) meta.append(' · ' + tag.textContent);
  }
  if (!state.ranking) {
    state.ranking = new Promise(resolve => {
      const script = document.createElement('script');
      script.src = document.body.dataset.ranking;
      script.onload = () => { initializeAppearanceTags(); resolve(); };
      script.onerror = () => resolve();
      document.head.append(script);
    });
  }
  state.ranking.then(display);
}

function animate(node, frames, duration) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  return node.animate(frames, { duration, easing: 'ease-out' });
}

function flySlip(card, adding) {
  const pocket = document.querySelector('.pocket-front');
  const heart = state.activeCard ? document.getElementById('readingFavorite') : card.querySelector('.favorite-action');
  animate(heart, [{ scale: 1 }, { scale: 1.35 }, { scale: 1 }], 260);
  if (state.activeCard) return;
  const start = (adding ? card : pocket).getBoundingClientRect();
  const end = (adding ? pocket : card).getBoundingClientRect();
  const slip = document.createElement('div');
  slip.className = 'pocket-slip flying';
  slip.textContent = shortName(card.dataset.projectName);
  slip.style.left = start.left + 'px';
  slip.style.top = start.top + 'px';
  document.body.append(slip);
  const x = end.left - start.left;
  const y = end.top - start.top;
  const flight = animate(slip, [
    { transform: 'scale(.8)' },
    { transform: `translate(${x / 2}px,${y / 2 - 64}px) rotate(-12deg)` },
    { transform: `translate(${x}px,${y}px) scale(.4)`, opacity: 0 }
  ], 510);
  if (!flight) return slip.remove();
  flight.onfinish = () => {
    slip.remove();
    animate(pocket, [{ rotate: '0deg' }, { rotate: '-4deg' }, { rotate: '0deg' }], 190);
  };
}

function fitNotes() {
  const labels = Array.from(document.querySelectorAll('.project-name, .project-summary'));
  labels.forEach(label => { label.style.fontSize = ''; });
  const sizes = labels.map(label => parseFloat(getComputedStyle(label).fontSize));
  for (let step = 1; step <= 10; step++) {
    const crowded = labels.map(label => label.matches('.project-name')
      ? label.offsetHeight > parseFloat(getComputedStyle(label).lineHeight) + 1
      : label.scrollHeight > label.clientHeight + 1);
    if (!crowded.some(Boolean)) break;
    labels.forEach((label, i) => {
      if (crowded[i]) label.style.fontSize = sizes[i] * (1 - step * .035) + 'px';
    });
  }
}

function initializeBoard() {
  document.querySelectorAll('.project-summary').forEach(summary => {
    summary.textContent = summary.textContent.replace(/([一-龥])([a-zA-Z])/g, '$1 $2').replace(/([a-zA-Z])([一-龥])/g, '$1 $2').replace(/([A-Z]{3,})([A-Z][a-z]+)/g, '$1 $2');
  });
  const day = new Date(document.body.dataset.reportDate + 'T12:00:00').getDay();
  const trims = ['pin', 'clip', 'tape', day === 0 || day === 6 ? 'star' : 'flower', '', '', 'tape', 'button'];
  document.querySelectorAll('.project-card').forEach((card, index) => {
    if (!trims[index]) return;
    const trim = document.createElement('span');
    trim.className = 'trim ' + trims[index];
    trim.setAttribute('aria-hidden', 'true');
    trim.onclick = event => {
      event.stopPropagation();
      animate(trim, [{ rotate: '-15deg' }, { rotate: '45deg' }, { rotate: '0deg' }], 360);
    };
    card.append(trim);
  });
  const photo = document.getElementById('photo');
  photo.onclick = () => photo.close();
  document.querySelectorAll('.photos button').forEach(button => {
    button.onclick = () => {
      photo.querySelector('img').src = button.querySelector('img').src.replace(/\.webp$/, '.png');
      photo.showModal();
    };
  });
  document.getElementById('previousProject').onclick = () => changeProject(-1);
  document.getElementById('nextProject').onclick = () => changeProject(1);
  document.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft') changeProject(-1);
    if (event.key === 'ArrowRight') changeProject(1);
  });
  fitNotes();
  let frame;
  window.addEventListener('resize', () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(fitNotes);
  });
}
