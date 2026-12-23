const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { renderPage } = require('../src/rendering/pageRenderer');

test('index and history embed the pink cat favicon', () => {
  for (const isIndex of [true, false]) {
    const html = renderPage('', '2026-12-09', { isIndex, generateRanking: false });
    const icons = [...html.matchAll(/<link rel="icon" href="data:image\/svg\+xml,([^"]+)"/g)];
    assert.equal(icons.length, 1);
    const svg = decodeURIComponent(icons[0][1]);
    assert.match(svg, /#ed88aa/);
    assert.equal(svg.match(/<circle /g)?.length, 2);
  }
});

test('desktop reports use small previews and keep ranking off the critical path', () => {
  for (const isIndex of [true, false]) {
    const html = renderPage('', '2026-12-09', { isIndex, generateRanking: false });
    assert.doesNotMatch(html, /<script src="[^"]*ranking_data/);
    const previews = [...html.matchAll(/<img data-src="([^"]+\.webp)"/g)];
    assert.equal(previews.length, 3);
    assert.doesNotMatch(html, /按日期查找|yearSelect|⚄/);
    assert.match(html, /id="availableDatesData"/);
    assert.doesNotMatch(html, /game-die/);
    assert.equal((html.match(/class="swatch"/g) || []).length, 3);
    for (const [, src] of previews) {
      const file = path.resolve(__dirname, '..', isIndex ? '.' : 'reports', src);
      assert.ok(fs.statSync(file).size < 50000);
    }
    assert.match(html, /id="readingPages"/);
    assert.match(html, /id="libraryPages"/);
    assert.doesNotMatch(html, /libraryExport|导出收藏/);
  }
});

test('one click always picks a different palette without opening a menu', () => {
  const html = renderPage('', '2026-12-13', { isIndex: true, generateRanking: false });
  assert.match(html, /data-theme="academy"/);
  assert.match(html, /id="themeToggle"/);
  assert.doesNotMatch(html, /themeMenu|menuitemradio/);
  const script = fs.readFileSync(path.join(__dirname, '../src/templates/script-v2.js'), 'utf8');
  const document = { addEventListener() {} };
  const pick = require('node:vm').runInNewContext(script + '\nchooseTheme', { document });
  const themes = ['academy', 'matcha', 'sea', 'wisteria', 'berry', 'apricot', 'lagoon', 'denim'];
  assert.deepEqual(themes.map((_, i) => pick('midnight', (i + .5) / themes.length)), themes);
  for (const current of themes) {
    assert.equal(pick(current, .079), 'midnight');
    const choices = themes.slice(1).map((_, i) => pick(current, .08 + .92 * (i + .5) / (themes.length - 1)));
    assert.deepEqual(choices, themes.filter(theme => theme !== current));
  }
});

test('pocket preview ignores passing pointers and tolerates brief exits', () => {
  const script = fs.readFileSync(path.join(__dirname, '../src/templates/script-v2.js'), 'utf8');
  let pending;
  let shown = false;
  const listeners = {};
  const setup = require('node:vm').runInNewContext(script + '\ninitializePreview', {
    document: { addEventListener() {} },
    setTimeout(fn, delay) { pending = { fn, delay }; },
    clearTimeout() { pending = null; }
  });
  setup({
    addEventListener(name, fn) { listeners[name] = fn; },
    classList: { contains: () => false, toggle: (_, value) => { shown = value; } }
  });
  listeners.pointerenter();
  assert.equal(pending.delay, 400);
  listeners.pointerleave();
  pending.fn();
  assert.equal(shown, false);
  listeners.pointerenter();
  pending.fn();
  assert.equal(shown, true);
  listeners.pointerleave();
  assert.equal(pending.delay, 250);
  assert.equal(shown, true);
  pending.fn();
  assert.equal(shown, false);
});

test('pointer tilt clears on exit and respects reduced motion', () => {
  const script = fs.readFileSync(path.join(__dirname, '../src/templates/script-v2.js'), 'utf8');
  const listeners = {};
  const properties = new Map();
  let reduced = false;
  const bind = require('node:vm').runInNewContext(script + '\nfollowPointer', {
    document: { addEventListener() {} },
    matchMedia: () => ({ matches: reduced }),
    requestAnimationFrame(fn) { fn(); },
    cancelAnimationFrame() {}
  });
  bind({
    addEventListener(name, fn) { listeners[name] = fn; },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 200, height: 100 }),
    style: {
      setProperty: (key, value) => properties.set(key, value),
      removeProperty: key => properties.delete(key)
    }
  });
  const pointer = { clientX: 150, clientY: 25 };
  listeners.pointermove(pointer);
  assert.equal(properties.get('--yaw'), '1deg');
  assert.equal(properties.get('--pitch'), '1.25deg');
  listeners.pointerleave();
  assert.equal(properties.size, 0);
  reduced = true;
  listeners.pointermove(pointer);
  assert.equal(properties.size, 0);
});

test('returning from a saved note keeps the current page and restores focus', () => {
  const script = fs.readFileSync(path.join(__dirname, '../src/templates/script-v2.js'), 'utf8');
  const nodes = {
    libraryDetail: { hidden: false },
    '.library-index': { hidden: true },
    '.library-note[aria-current]': { focus() { this.focused = true; } }
  };
  const show = require('node:vm').runInNewContext(script + '\nstate.library.favorites.example = {}; showLibraryList', {
    document: {
      addEventListener() {},
      getElementById: id => nodes[id],
      querySelector: name => nodes[name]
    }
  });
  show();
  assert.equal(nodes.libraryDetail.hidden, true);
  assert.equal(nodes['.library-index'].hidden, false);
  assert.equal(nodes['.library-note[aria-current]'].focused, true);
});

test('library swipes ignore taps and diagonal drags', () => {
  const script = fs.readFileSync(path.join(__dirname, '../src/templates/script-v2.js'), 'utf8');
  const step = require('node:vm').runInNewContext(script + '\nlibrarySwipeStep', {
    document: { addEventListener() {} }
  });
  assert.equal(step(-80, 12), 1);
  assert.equal(step(60, 4), -1);
  assert.equal(step(10, 0), 0);
  assert.equal(step(50, 70), 0);
});

test('seasonal date patches use small local WebP files', () => {
  const root = path.join(__dirname, '../src/templates');
  const css = fs.readFileSync(path.join(root, 'style-v2.css'), 'utf8');
  for (const name of ['maple', 'strawberry', 'shell', 'croissant', 'butterfly', 'cherries', 'koi', 'cactus', 'moon', 'acorn', 'bow', 'cookie', 'starfish']) {
    const asset = 'assets/felt-' + name + '.webp';
    assert.ok(css.includes(asset));
    const image = fs.readFileSync(path.join(root, asset));
    assert.equal(image.toString('ascii', 8, 12), 'WEBP');
    assert.ok(image.length < 20000);
  }
});

test('photo groups avoid repeats and reserve fireworks for midnight', () => {
  const script = fs.readFileSync(path.join(__dirname, '../src/templates/script-v2.js'), 'utf8');
  const pick = require('node:vm').runInNewContext(script + '\nchoosePhotos', { document: { addEventListener() {} } });
  let previous = [];
  for (const theme of ['academy', 'matcha', 'midnight', 'sea']) {
    const group = pick(theme, previous, () => .999);
    assert.equal(new Set(group).size, 3);
    assert.ok(group.every(name => !previous.includes(name)));
    assert.equal(group.indexOf('snap-20'), theme === 'midnight' ? 1 : -1);
    previous = group;
  }
  for (let i = 1; i <= 20; i++) {
    const base = path.join(__dirname, '../src/templates/assets/snap-' + String(i).padStart(2, '0'));
    assert.ok(fs.statSync(base + '.webp').size < 50000);
    assert.ok(fs.statSync(base + '-full.webp').size > 0);
  }
});
