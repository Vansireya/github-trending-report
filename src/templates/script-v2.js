const state = { library: { favorites: {}, later: {} }, activeCard: null, selectedFavorite: null };
const LIBRARY_STORAGE_KEY = 'github-radar-library-v1';

document.addEventListener('DOMContentLoaded', function() {
  initializeTheme();
  updatePhotos(true);
  initializeProjectCards();
  initializeBoard();
  initializePaper();
  initializeLibrary();
  initializeRandomHistory();

});

function chooseTheme(current, value = Math.random()) {
  const rareChance = current === 'midnight' ? 0 : .08;
  if (value < rareChance) return 'midnight';
  const choices = ['academy', 'matcha', 'sea', 'wisteria', 'berry', 'apricot', 'lagoon', 'denim'].filter(theme => theme !== current);
  const fraction = (value - rareChance) / (1 - rareChance);
  return choices[Math.floor(fraction * choices.length)];
}

const regularPhotos = [
  'corner-holiday', 'corner-rain', 'corner-reading',
  ...Array.from({ length: 19 }, (_, i) => 'snap-' + String(i + 1).padStart(2, '0'))
];
let photoGroup = [];

function choosePhotos(theme, previous, random = Math.random) {
  const pool = regularPhotos.filter(name => !previous.includes(name));
  const group = [];
  while (group.length < 3) {
    if (group.length === 1 && theme === 'midnight') group.push('snap-20');
    else group.push(pool.splice(Math.floor(random() * pool.length), 1)[0]);
  }
  return group;
}

function savedPhotos(theme) {
  try {
    const group = JSON.parse(localStorage.getItem('github-radar-photos'));
    if (Array.isArray(group) && group.length === 3 && new Set(group).size === 3 &&
        group.every((name, i) => theme === 'midnight' && i === 1 ? name === 'snap-20' : regularPhotos.includes(name))) {
      return group;
    }
  } catch (error) {}
}

function updatePhotos(initial) {
  const theme = document.documentElement.dataset.theme;
  const group = (initial && savedPhotos(theme)) || choosePhotos(theme, photoGroup);
  photoGroup = group;
  try { localStorage.setItem('github-radar-photos', JSON.stringify(group)); } catch (error) {}
  document.querySelectorAll('.photos button').forEach(async (button, index) => {
    const img = button.querySelector('img');
    const name = group[index];
    const base = img.dataset.src.slice(0, img.dataset.src.lastIndexOf('/') + 1);
    const url = base + name + '.webp';
    if (!initial) {
      const preview = new Image();
      preview.src = url;
      try { await preview.decode(); } catch (error) { return; }
      if (group !== photoGroup) return;
      const fold = animate(button, [
        { translate: '0 0', opacity: 1, scale: 1 },
        { translate: (1 - index) * 22 + '% .3rem', opacity: 0, scale: .91 }
      ], 150 + index * 28, 'ease-in');
      if (fold) await fold.finished.catch(() => {});
      if (group !== photoGroup) return;
    }
    img.src = url;
    img.dataset.full = base + name + (name.startsWith('snap-') ? '-full.webp' : '.png');
    button.style.rotate = (regularPhotos.indexOf(name) % 5 - 2) + 'deg';
    if (!initial) animate(button, [
      { translate: (1 - index) * 22 + '% .3rem', opacity: 0, scale: .91 },
      { translate: '0 0', opacity: 1, scale: 1 }
    ], 340, 'cubic-bezier(.22,.84,.3,1.09)');
  });
}

function initializeTheme() {
  const toggle = document.getElementById('themeToggle');
  const root = document.documentElement;
  const names = { academy: '复古学院', matcha: '抹茶草莓', sea: '海盐奶盖', wisteria: '藤花暮色', berry: '莓果茶会', apricot: '杏仁烘焙', lagoon: '青瓷庭院', denim: '靛蓝牛仔', midnight: '午夜书房' };
  function updateLabel() {
    toggle.title = '随机换配色 · 当前为' + names[root.dataset.theme];
    toggle.setAttribute('aria-label', toggle.title);
  }
  updateLabel();
  toggle.onclick = () => {
    const theme = chooseTheme(root.dataset.theme);
    root.dataset.theme = theme;
    updatePhotos(false);
    document.querySelectorAll('.felt-daisy, .corner-patch, .trim.tape').forEach(patch => {
      animate(patch, [{ opacity: .35, scale: .92 }, { opacity: 1, scale: 1 }], 360);
    });
    if (theme === 'midnight') sparkle(toggle);
    updateLabel();
    try { localStorage.setItem('github-radar-theme', theme); } catch (error) {}
    Array.from(toggle.children).forEach((sample, index) => {
      animate(sample, [{ rotate: '0deg' }, { rotate: (index - 1) * 21 - 8 + 'deg' }, { rotate: '0deg' }], 420);
    });
  };
}

function sparkle(toggle) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = toggle.getBoundingClientRect();
  for (let i = 0; i < 7; i++) {
    const star = document.createElement('span');
    star.className = 'spark';
    star.setAttribute('aria-hidden', 'true');
    star.style.rotate = (i * 360 / 7) + 'deg';
    star.style.left = box.left + box.width / 2 + 'px';
    star.style.top = box.top + box.height / 2 + 'px';
    document.body.append(star);
    const shine = animate(star, [
      { transform: 'translateY(-1rem) scale(0)' },
      { transform: 'translateY(-2rem) scale(1)' },
      { transform: 'translateY(-3.4rem) scale(0)' }
    ], 520 + i * 32);
    shine.finished.then(() => star.remove(), () => star.remove());
  }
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
    if (!document.getElementById('libraryDetail').hidden) showLibraryList();
    else if (!document.getElementById('libraryOverlay')?.hidden) closeLibrary();
    else if (!overlay?.hidden) closeReading();
  });
}

function foldedPosition(card) {
  const rect = card.getBoundingClientRect();
  const x = rect.left + rect.width / 2 - innerWidth / 2;
  const y = rect.top + rect.height / 2 - innerHeight / 2;
  return { transform: 'translate(' + x + 'px,' + y + 'px) rotate(-4deg) scale(.36)', opacity: .4 };
}

function openReading(card, step = 1) {
  if (state.closing) return;
  state.activeCard?.classList.remove('lifted');
  const template = card.querySelector('.project-detail-template');
  if (!template) return;
  state.activeCard = card;
  const content = document.getElementById('readingContent');
  const detail = template.content.cloneNode(true);
  content.replaceChildren(detail);
  content.querySelector('.detail-project-name')?.setAttribute('id', 'readingTitle');
  const overlay = document.getElementById('readingOverlay');
  const opening = overlay.hidden;
  document.querySelector('.felt-board').inert = true;
  overlay.hidden = false;
  paginateDetails(content, document.getElementById('readingPages'));
  card.classList.add('lifted');
  if (opening) {
    animate(overlay, [{ opacity: 0 }, { opacity: 1 }], 230);
    animate(content.parentElement, [
      { translate: '0 1rem', scale: .96 }, { translate: '0 0', scale: 1 }
    ], 320, 'cubic-bezier(.2,.8,.25,1)');
  } else {
    animate(content, [{ translate: step * 1.2 + 'rem 0', opacity: .45 }, { translate: '0 0', opacity: 1 }], 240);
  }
  const date = document.createElement('time');
  date.textContent = document.body.dataset.reportDate.replaceAll('-', ' · ');
  date.dateTime = document.body.dataset.reportDate;
  content.querySelector('.detail-meta').prepend(date);
  document.body.classList.add('overlay-open');
  syncReadingFavorite();
  document.getElementById('readingClose').focus();
}

async function closeReading() {
  if (state.closing || !state.activeCard) return;
  state.closing = true;
  const overlay = document.getElementById('readingOverlay');
  animate(overlay.firstElementChild, [{ translate: '0 0', scale: 1 }, { translate: '0 .55rem', scale: .98 }], 175);
  const flight = animate(overlay, [{ opacity: 1 }, { opacity: 0 }], 175, 'ease-in');
  if (flight) await flight.finished;
  overlay.hidden = true;
  state.activeCard.classList.remove('lifted');
  state.closing = false;
  document.body.classList.remove('overlay-open');
  document.querySelector('.felt-board').inert = false;
  state.activeCard?.focus();
  state.activeCard = null;
}

function librarySwipeStep(x, y) {
  if (Math.abs(x) < 45 || Math.abs(x) < Math.abs(y) * 1.5) return 0;
  return x < 0 ? 1 : -1;
}

function bindLibraryPaging(list, pages) {
  let start;
  let distance = 0;
  let lastWheel = -Infinity;
  let turned = false;
  function control(step) {
    return step > 0 ? pages.lastElementChild : pages.firstElementChild;
  }
  list.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button || !pages.childElementCount || event.target.closest('.library-remove')) return;
    start = { id: event.pointerId, x: event.clientX, y: event.clientY };
  });
  list.addEventListener('pointermove', event => {
    if (event.pointerId !== start?.id || !event.buttons) return;
    const x = event.clientX - start.x;
    const y = event.clientY - start.y;
    if (!list.hasPointerCapture(start.id)) {
      if (Math.abs(x) < 8 || Math.abs(y) > Math.abs(x)) return;
      list.setPointerCapture(start.id);
    }
    const limit = control(-x)?.disabled ? 10 : 52;
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      list.style.translate = Math.max(-limit, Math.min(limit, x * .4)) + 'px 0';
    }
  });
  function finish(event) {
    if (event.pointerId !== start?.id) return;
    const step = librarySwipeStep(event.clientX - start.x, event.clientY - start.y);
    start = null;
    list.style.removeProperty('translate');
    if (step && event.type === 'pointerup') control(step)?.click();
  }
  list.addEventListener('pointerup', finish);
  list.addEventListener('pointercancel', finish);
  list.addEventListener('lostpointercapture', finish);
  list.addEventListener('wheel', event => {
    if (event.ctrlKey || !pages.childElementCount) return;
    event.preventDefault();
    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    if (event.timeStamp - lastWheel > 180 || delta * distance < 0) {
      distance = 0;
      turned = false;
    }
    lastWheel = event.timeStamp;
    distance += delta * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1);
    if (!turned && Math.abs(distance) >= 45) {
      turned = true;
      control(distance)?.click();
    }
  }, { passive: false });
}

function initializeLibrary() {
  bindLibraryPaging(document.getElementById('libraryList'), document.getElementById('libraryPages'));
  state.library = readLibrary();
  document.querySelectorAll('.project-card').forEach(card => bindFavorite(card));
  document.getElementById('readingFavorite')?.addEventListener('click', function() {
    if (!state.activeCard) return;
    toggleFavorite(state.activeCard);
  });
  document.getElementById('libraryOpen')?.addEventListener('click', openLibrary);
  document.getElementById('libraryClose')?.addEventListener('click', closeLibrary);
  document.getElementById('libraryOverlay')?.addEventListener('click', event => { if (event.target.id === 'libraryOverlay') closeLibrary(); });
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

function toggleFavorite(card, fly = true) {
  const key = projectKey(card);
  if (state.library.favorites[key]) delete state.library.favorites[key];
  else state.library.favorites[key] = projectRecord(card);
  localStorage.setItem(LIBRARY_STORAGE_KEY, JSON.stringify(state.library));
  refreshLibraryUI();
  if (fly) flySlip(card, Boolean(state.library.favorites[key]));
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
  preview.style.setProperty('--closed', Math.min(entries.length, 3));
  preview.style.setProperty('--samples', Math.min(entries.length, 5));
  const samples = entries.slice(0, 5);
  preview.classList.toggle('is-empty', samples.length === 0);
  if (!samples.length) return;
  samples.forEach(function([key, item], index) {
    const slip = document.createElement('span');
    slip.className = 'pocket-slip';
    const name = document.createElement('strong');
    name.textContent = shortName(item.name);
    slip.style.setProperty('--offset', index - (samples.length - 1) / 2);
    slip.style.setProperty('--order', index);
    slip.append(name);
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
  animate(document.querySelector('.library-drawer'), [
    { translate: '0 1rem', scale: .95, opacity: .2 }, { translate: '0 0', scale: 1, opacity: 1 }
  ], 340, 'cubic-bezier(.2,.8,.25,1)');
  document.getElementById('libraryClose').focus();
}
function closeLibrary() { document.getElementById('libraryDetail').hidden = true; document.querySelector('.felt-board').inert = false; document.getElementById('libraryOverlay').hidden = true; document.body.classList.remove('overlay-open'); document.getElementById('libraryOpen')?.focus(); }

function showLibraryList() {
  document.getElementById('libraryDetail').hidden = true;
  document.querySelector('.library-index').hidden = false;
  document.querySelector('.library-note[aria-current]')?.focus();
}

function renderLibrary(entries = favoriteEntries()) {
  const list = document.getElementById('libraryList');
  const pages = document.getElementById('libraryPages');
  list.replaceChildren();
  pages.replaceChildren();
  showLibraryList();
  if (!entries.length) {
    const empty = document.createElement('div');
    empty.className = 'library-empty';
    empty.textContent = '点一下便签上的爱心，喜欢的项目就会收在这里。';
    list.append(empty);
    return;
  }
  const selected = Math.max(0, entries.findIndex(([key]) => key === state.selectedFavorite));
  const page = Math.floor(selected / 4);
  renderPager(pages, page, Math.ceil(entries.length / 4), next => {
    state.selectedFavorite = entries[next * 4][0];
    renderLibrary(entries);
    list.querySelector('button').focus();
    animate(list, [{ translate: (next > page ? '2rem' : '-2rem') + ' 0', opacity: .3 }, { translate: '0 0', opacity: 1 }], 240);
  });
  entries.slice(page * 4, page * 4 + 4).forEach(([key, item], index) => {
    const article = document.createElement('article');
    article.className = 'library-item';
    const note = document.createElement('button');
    note.className = 'library-note';
    const name = document.createElement('strong');
    name.textContent = shortName(item.name);
    name.title = item.name;
    const summary = document.createElement('span');
    summary.textContent = item.summary || '暂无说明';
    const meta = document.createElement('small');
    meta.textContent = ['★ ' + (item.stars || '0'), item.language, item.date].filter(Boolean).join('   ·   ');
    note.append(name, summary, meta);
    note.onclick = () => {
      state.selectedFavorite = key;
      list.querySelector('[aria-current]')?.removeAttribute('aria-current');
      note.setAttribute('aria-current', 'true');
      renderLibraryDetail(item);
    };
    const remove = document.createElement('button');
    remove.className = 'library-remove';
    remove.title = '取消收藏';
    remove.setAttribute('aria-label', '取消收藏 ' + item.name);
    remove.onclick = () => {
      delete state.library.favorites[key];
      localStorage.setItem(LIBRARY_STORAGE_KEY, JSON.stringify(state.library));
      const remaining = favoriteEntries();
      state.selectedFavorite = remaining[Math.min(page * 4 + index, remaining.length - 1)]?.[0] || null;
      refreshLibraryUI();
      const notes = list.querySelectorAll('.library-note');
      (notes[index] || notes[notes.length - 1] || document.getElementById('libraryClose')).focus();
    };
    article.append(note, remove);
    list.append(article);
  });
}

function renderLibraryDetail(item) {
  const panel = document.getElementById('libraryDetail');
  document.querySelector('.library-index').hidden = true;
  panel.hidden = false;
  const back = document.createElement('button');
  back.textContent = '← 我的收藏';
  back.onclick = showLibraryList;
  panel.replaceChildren(back);
  back.focus();
  const title = document.createElement('h3');
  title.textContent = shortName(item.name);
  title.title = item.name;
  animate(panel, [{ opacity: .25, translate: '.7rem 0' }, { opacity: 1, translate: '0 0' }], 280);
  const summary = document.createElement('p'); summary.textContent = item.summary || '暂无说明';
  const meta = document.createElement('p'); meta.className = 'library-preview-meta'; meta.textContent = `★ ${item.stars || '0'}${item.language ? ` · ${item.language}` : ''}${item.date ? ` · 日报 ${item.date}` : ''}`;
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
  let skip;
  window.addEventListener('pageshow', event => {
    if (event.persisted) {
      button.disabled = false;
      skip = null;
      button.classList.remove('is-shuffling');
      label.textContent = '从最近 30 天里随机挑选';
      document.querySelectorAll('.project-card, .date-note').forEach(card => card.getAnimations().forEach(animation => animation.cancel()));
    }
  });
  const button = document.getElementById('randomHistoryButton'); const label = document.getElementById('randomHistoryDate'); if (!button || !label) return;

  button.addEventListener('click', async function() {
    if (skip) return skip();
    if (button.disabled) return;
    button.disabled = true; button.classList.add('is-shuffling'); label.textContent = '正在抽一天…';
    const dates = (await getCurrentAvailableDates()).filter(date => date !== document.body.dataset.reportDate && date !== sessionStorage.getItem('github-radar-last-random-date'));
    if (!dates.length) { button.disabled = false; button.classList.remove('is-shuffling'); label.textContent = '暂时没有其他日期'; return; }
    const target = dates[Math.floor(Math.random() * dates.length)]; label.textContent = `抽到 ${target}`;
    const base = document.body.dataset.reportBasePath || '';
    const navigate = () => {
      skip = null;
      button.disabled = true;
      sessionStorage.setItem('github-radar-last-random-date', target);
      window.location.href = base + 'daily_' + target + '.html';
    };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return navigate();
    const flip = animate(document.querySelector('.date-note'), [
      { transform: 'none' }, { transform: 'perspective(38rem) rotateX(85deg)', opacity: 0 }
    ], 285);
    flip.effect.updateTiming({ fill: 'forwards' });
    document.querySelectorAll('.project-card').forEach((card, index) => {
      const exit = animate(card, [
        { translate: '0 0' }, { translate: '0 .25rem', offset: .25 },
        { translate: '0 -2rem', rotate: '-4deg', scale: .9, opacity: 0 }
      ], 190);
      exit.effect.updateTiming({ delay: index * 14, fill: 'forwards' });
    });
    const timer = setTimeout(navigate, 295);
    button.disabled = false;
    skip = () => {
      clearTimeout(timer);
      navigate();
    };
  });
}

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
  let current = 0;
  function show(index) {
    if (current !== index) {
      animate(root, [{ translate: (index > current ? '.65rem' : '-.65rem') + ' 0', opacity: .55 }, { translate: '0 0', opacity: 1 }], 220);
      current = index;
    }
    sections.forEach((section, i) => { section.hidden = Math.floor(i / size) !== index; });
    renderPager(host, index, Math.ceil(sections.length / size), show);
  }
  show(0);
}

function changeProject(step) {
  const cards = Array.from(document.querySelectorAll('.project-card'));
  if (!state.activeCard) return;
  openReading(cards[(cards.indexOf(state.activeCard) + step + cards.length) % cards.length], step);
}

function animate(node, frames, duration, easing = 'ease-out') {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  return node.animate(frames, { duration, easing });
}

function flySlip(card, adding) {
  const pocket = document.querySelector('.pocket-front');
  const heart = state.activeCard ? document.getElementById('readingFavorite') : card.querySelector('.favorite-action');
  animate(heart, [{ scale: 1 }, { scale: '1.15 .72' }, { scale: '1.24 1.4' }, { scale: 1 }], 340);
  if (state.activeCard || !adding || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const start = heart.getBoundingClientRect();
  const end = pocket.getBoundingClientRect();
  const slip = document.createElement('span');
  slip.className = 'flying';
  slip.setAttribute('aria-hidden', 'true');
  slip.style.left = start.left + start.width / 2 + 'px';
  slip.style.top = start.top + start.height / 2 + 'px';
  document.body.append(slip);
  const x = end.left + end.width / 2 - start.left - start.width / 2;
  const y = end.top + end.height / 2 - start.top - start.height / 2;
  const flight = animate(slip, [
    { transform: 'scale(.6)' },
    { transform: `translate(${x / 2}px,${y / 2 - 64}px) rotate(-22deg) scale(1.3)` },
    { transform: `translate(${x}px,${y}px) scale(.4)`, opacity: 0 }
  ], 480);
  flight.oncancel = () => slip.remove();
  flight.onfinish = () => {
    slip.remove();
    animate(pocket, [{ scale: 1 }, { scale: '1.06 .92' }, { scale: '.98 1.06' }, { scale: 1 }], 320);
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

function followPointer(card) {
  let frame;
  card.addEventListener('pointermove', event => {
    if (event.buttons || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const rect = card.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width - .5;
      const y = (event.clientY - rect.top) / rect.height - .5;
      card.style.setProperty('--pitch', -y * 5 + 'deg');
      card.style.setProperty('--yaw', x * 4 + 'deg');
    });
  });
  card.addEventListener('pointerleave', () => {
    cancelAnimationFrame(frame);
    card.style.removeProperty('--pitch');
    card.style.removeProperty('--yaw');
  });
}

function initializeBoard() {
  const trims = ['pin', 'clip', 'tape', 'flower', '', '', 'tape', 'corner-patch'];
  document.querySelectorAll('.project-card').forEach((card, index) => {
    followPointer(card);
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
      photo.querySelector('img').src = button.querySelector('img').dataset.full;
      photo.showModal();
      animate(photo, [foldedPosition(button), { transform: 'none' }], 350);
      photo.onclose = () => {
        photo.querySelector('img').removeAttribute('src');
        animate(button, [{ translate: '0 -.55rem' }, { translate: '0 0' }], 320, 'cubic-bezier(.22,.84,.3,1.12)');
      };
    };
  });
  document.getElementById('previousProject').onclick = () => changeProject(-1);
  document.getElementById('nextProject').onclick = () => changeProject(1);
  document.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft') changeProject(-1);
    if (event.key === 'ArrowRight') changeProject(1);
  });
  fitNotes();
  document.fonts.ready.then(fitNotes);
  let frame;
  window.addEventListener('resize', () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(fitNotes);
  });
}

function initializePreview(pocket) {
  let timer;
  function schedule(show, delay) {
    clearTimeout(timer);
    timer = setTimeout(() => {
      pocket.classList.toggle('previewing', show && !pocket.classList.contains('waiting'));
    }, delay);
  }
  pocket.addEventListener('pointerenter', () => schedule(true, 400));
  pocket.addEventListener('pointerleave', () => schedule(false, 250));
  pocket.addEventListener('pointerdown', () => clearTimeout(timer));
  pocket.addEventListener('click', () => schedule(false, 0));
}

function initializePaper() {
  const pocket = document.getElementById('libraryOpen');
  initializePreview(pocket);
  const front = pocket.querySelector('.pocket-front');
  let drag;

  function move(event) {
    if (!drag) return;
    const { card, x, y } = drag;
    if (!drag.copy) {
      if (Math.hypot(event.clientX - x, event.clientY - y) < 6) return;
      card.setPointerCapture(event.pointerId);
      const copy = document.createElement('div');
      copy.className = 'paper-copy';
      copy.textContent = shortName(card.dataset.projectName);
      copy.style.backgroundColor = getComputedStyle(card).backgroundColor;
      document.body.append(copy);
      drag.copy = copy;
      card.classList.add('lifted');
      pocket.classList.remove('previewing');
      pocket.classList.add('waiting');
    }
    const over = pocket.contains(document.elementFromPoint(event.clientX, event.clientY));
    pocket.classList.toggle('receiving', over);
    drag.copy.style.transform = 'translate(' + event.clientX + 'px,' + event.clientY + 'px) translate(-50%,-50%) rotate(' + (over ? 2 : -7) + 'deg)';
  }

  function finish(event) {
    if (!drag) return;
    const { card, copy } = drag;
    drag = null;
    if (!copy) return;
    const save = event.type === 'pointerup' && pocket.contains(document.elementFromPoint(event.clientX, event.clientY));
    pocket.classList.remove('waiting', 'receiving');
    card.classList.remove('lifted');
    if (!save) {
      copy.remove();
      return;
    }
    const tuck = animate(copy, [{ scale: 1 }, { translate: '0 2rem', scale: .68, opacity: 0 }], 180);
    if (tuck) tuck.onfinish = () => copy.remove();
    else copy.remove();
    if (!state.library.favorites[projectKey(card)]) toggleFavorite(card, false);
    animate(front, [{ translate: '0 0' }, { translate: '0 .8rem' }, { translate: '0 -.25rem' }, { translate: '0 0' }], 420);
  }

  document.querySelectorAll('.project-card').forEach(card => {
    let moved = false;
    card.addEventListener('pointerdown', event => {
      moved = false;
      if (event.button || !event.isPrimary || event.target.closest('a, button, .trim')) return;
      drag = { card, x: event.clientX, y: event.clientY };
    });
    card.addEventListener('click', event => {
      if (moved && event.detail) event.stopImmediatePropagation();
    }, true);
    card.addEventListener('gotpointercapture', () => { moved = true; });
  });
  document.addEventListener('pointermove', move);
  document.addEventListener('pointerup', finish);
  document.addEventListener('pointercancel', finish);
  window.addEventListener('blur', finish);
  document.addEventListener('keydown', event => { if (event.key === 'Escape') finish(event); });
}
