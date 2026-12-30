/** Exercise every built route and the core single-document interactions. */
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { chromium, webkit } from 'playwright';
import { serve } from './helpers/server.mjs';

const root = new URL('../dist/', import.meta.url);
const dist = decodeURIComponent(root.pathname);
const server = await serve(dist);
const routes = (await readdir(dist)).filter((file) => file.endsWith('.html')).sort();
assert.deepEqual(
  routes,
  [
    'a-link-to-the-past.html',
    'blog.html',
    'credits.html',
    'dusklight-beta-01.html',
    'dusklight-beta-02.html',
    'dusklight-beta-03.html',
    'dusklight.html',
    'forge-converter.html',
    'forge-store.html',
    'index.html',
    'legend-of-doom.html',
    'mario-kart-64.html',
    'red-viper-color.html',
    'skyward-sword-3d.html',
    'star-fox.html',
    'super-mario-64-ds.html',
    'the-minish-cap.html',
    'twilight-princess-3d.html',
    'wind-waker-3d.html',
    'worms-3d.html',
  ],
  'Only the blog index is hosted locally alongside the project pages and redirects',
);

// Both engines by default. "npm run test:browser -- WebKit" checks one.
const engines = [
  ['Chromium', chromium],
  ['WebKit', webkit],
].filter(([name]) => !process.argv[2] || process.argv[2] === name);
assert.ok(engines.length, 'Choose Chromium or WebKit');

for (const [engineName, browserType] of engines) {
  const browser = await browserType.launch();
  try {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      colorScheme: 'light',
      reducedMotion: 'reduce',
    });
    await context.route('**/*', (request) => {
      if (new URL(request.request().url()).origin === new URL(server.url).origin)
        request.continue();
      else request.abort();
    });
    await context.addInitScript(() => {
      localStorage.setItem('forge-theme', 'light');
      localStorage.setItem('forge-welcome-seen-v1', '1');
    });
    for (const route of routes) {
      // A fresh tab avoids treating aborted preloads from the previous route
      // as failures of the new route, which WebKit reports on Linux.
      const routePage = await context.newPage();
      const routeErrors = [];
      routePage.on('pageerror', (error) => routeErrors.push(error.message));
      routePage.on('response', (response) => {
        if (response.status() >= 400 && response.url().startsWith(server.url))
          routeErrors.push(`HTTP ${response.status()} ${response.url().replace(server.url, '')}`);
      });
      await routePage.goto(`${server.url}${route}`, { waitUntil: 'networkidle' });
      await routePage.locator('body').waitFor();
      const pageState = await routePage.evaluate(() => ({
        title: document.title,
        bodyText: document.body.innerText.trim(),
        controller: document.querySelector('meta[name="forge-controller"]')?.content,
        theme: document.documentElement.dataset.theme,
      }));
      assert.ok(pageState.title, `${engineName} ${route}: page title exists`);
      assert.ok(pageState.bodyText.length > 40, `${engineName} ${route}: content rendered`);
      assert.ok(pageState.controller, `${engineName} ${route}: page controller compiled`);
      assert.equal(pageState.theme, 'light', `${engineName} ${route}: saved theme is applied`);
      if (route === 'blog.html') {
        const links = await routePage
          .locator('.blog-feature-link')
          .evaluateAll((cards) => cards.map((card) => card.href).sort());
        assert.deepEqual(
          links,
          [
            'https://www.patreon.com/EstebanPdN/posts/mario-kart-64-v2-174403058',
            'https://www.patreon.com/EstebanPdN/posts/legend-of-doom-1-168241411',
            'https://www.patreon.com/EstebanPdN/posts/how-i-develop-174402976',
            'https://www.patreon.com/EstebanPdN/posts/welcome-to-my-166325486',
          ].sort(),
        );
      }
      if (route === 'a-link-to-the-past.html') {
        for (const width of [1280, 375]) {
          await routePage.setViewportSize({ width, height: 900 });
          const chapters = await routePage
            .locator('.quest-index a')
            .evaluateAll((items) => items.map((item) => item.offsetTop));
          assert.equal(chapters.length, 5);
          assert.equal(new Set(chapters).size, 1);
          const layout = await routePage.evaluate(async () => {
            await document.fonts.ready;
            const rail = document.querySelector('.scene-thumbs');
            const first = rail.querySelector('.gallery-thumb');
            const fullCards = () => {
              const box = rail.getBoundingClientRect();
              const visible = [...rail.children]
                .map((el) => el.getBoundingClientRect())
                .filter((rect) => rect.right > box.left + 1 && rect.left < box.right - 1);
              return (
                visible.length > 0 &&
                visible.every((rect) => rect.left >= box.left - 1 && rect.right <= box.right + 1)
              );
            };
            rail.scrollLeft = 0;
            const start =
              fullCards() &&
              first.getBoundingClientRect().left >= rail.getBoundingClientRect().left - 1;
            await new Promise((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(resolve)),
            );
            document.getElementById('gallery-scroll-next').click();
            await new Promise((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(resolve)),
            );
            const moved = rail.scrollLeft > 0 && fullCards();
            rail.scrollLeft = 0;
            const top = (id) => document.getElementById(id).getBoundingClientRect().top;
            return {
              start,
              moved,
              aligned: Math.abs(top('gallery-title') - top('mode-title')) <= 2,
            };
          });
          assert.ok(
            layout.start && layout.moved,
            engineName + ': complete gallery cards at ' + width,
          );
          if (width === 1280) assert.ok(layout.aligned, engineName + ': aligned view captions');
        }
        await routePage.setViewportSize({ width: 1280, height: 900 });
      }
      // The page skin may change between games, but a release group uses one scale.
      const group = routePage.locator('[data-port-release]');
      if (await group.count()) {
        for (const width of [1280, 375]) {
          await routePage.setViewportSize({ width, height: 900 });
          const aligned = await group.evaluate(async (row) => {
            await document.fonts.ready;
            const link = row.querySelector('a');
            const style = getComputedStyle(link);
            const button = row.querySelector('[data-dl-open]');
            return (
              !button.disabled &&
              [...row.children].every(
                (control) => Math.abs(control.offsetHeight - link.offsetHeight) <= 1,
              ) &&
              [
                button,
                button.querySelector('[data-dl-count]'),
                button.querySelector('.dl-more'),
              ].every((element) => {
                const font = getComputedStyle(element);
                return font.fontFamily === style.fontFamily && font.fontSize === style.fontSize;
              })
            );
          });
          assert.ok(aligned, engineName + ' ' + route + ': release controls at ' + width + 'px');
        }
      }
      if (route === 'wind-waker-3d.html') {
        for (const width of [375, 820, 1280]) {
          await routePage.setViewportSize({ width, height: 900 });
          for (const panel of ['items', 'map', 'options']) {
            await routePage.locator(`[data-scenes] [aria-controls="${panel}"]`).click();
            const screens = routePage.locator(`#${panel} .sea-screens`);
            const aligned = await screens.evaluate((pair) => {
              const [top, bottom] = pair.querySelectorAll('img');
              const a = top.getBoundingClientRect();
              const b = bottom.getBoundingClientRect();
              return (
                top.naturalWidth === 400 &&
                bottom.naturalWidth === 320 &&
                top.naturalHeight === 240 &&
                bottom.naturalHeight === 240 &&
                a.width > 0 &&
                a.width <= 400 &&
                Math.abs(a.left + a.width / 2 - (b.left + b.width / 2)) < 1 &&
                Math.abs(a.height - (a.width * 3) / 5) < 1 &&
                Math.abs(b.height - (b.width * 3) / 4) < 1 &&
                Math.abs(a.height - b.height) < 1
              );
            });
            assert.ok(aligned, `${engineName}: Wind Waker ${panel} screen alignment at ${width}px`);
          }
        }
      }
      if (route === 'the-minish-cap.html') {
        for (const width of [320, 441, 480]) {
          await routePage.setViewportSize({ width, height: 850 });
          const clear = await routePage.evaluate(() => {
            const bounds = (selector) => document.querySelector(selector).getBoundingClientRect();
            const art = bounds('.cover-link');
            return (
              bounds('.cover-ribbon').bottom <= art.top &&
              art.right <= bounds('.cover-copy h2').left &&
              bounds('.cover-link figcaption').bottom <= bounds('.contents').top
            );
          });
          assert.ok(clear, engineName + ': Minish Cap artwork needs space at ' + width + 'px');
        }
      }
      assert.deepEqual(
        routeErrors,
        [],
        `${engineName} ${route}: no script errors or missing local resources`,
      );
      await routePage.close();
    }

    // Use the same tab throughout, including a return from a project page.
    const collection = await context.newPage();
    const errorsOnMobile = [];
    collection.on('pageerror', (error) => errorsOnMobile.push(error.message));
    await collection.setViewportSize({ width: 375, height: 812 });
    await collection.goto(server.url + 'index.html#collection', { waitUntil: 'networkidle' });
    await collection.locator('html.stage-ready').waitFor({ state: 'attached' });
    assert.equal(
      await collection.locator('.console-screen-surface video').count(),
      0,
      'Reduced motion uses stills',
    );
    const rail = collection.locator('.rail-project');
    const registry = JSON.parse(await readFile(new URL('data/port-releases.json', root)));
    const stable = Object.keys(registry.ports).filter((key) => registry.ports[key].stable);
    assert.equal(await rail.count(), stable.length);
    assert.equal(
      await collection.locator('#dual-collection [href="skyward-sword-3d.html"]').count(),
      0,
    );
    assert.equal(
      await collection.locator('#dual-progress [href="skyward-sword-3d.html"]').count(),
      1,
    );
    assert.equal(
      await collection.locator('.feature-position span').last().textContent(),
      String(stable.length).padStart(2, '0'),
    );
    for (const button of await rail.all()) {
      await button.press('Enter');
      const key = await button.getAttribute('data-console');
      assert.ok(stable.includes(key));
      await collection.locator('#dual[data-game="' + key + '"]').waitFor({ state: 'attached' });
      assert.equal(await button.getAttribute('aria-pressed'), 'true');
      assert.equal(await collection.locator('.console-screen-surface video').count(), 0);
    }
    const stats = collection.locator('dialog.dl-sheet');
    const openDownloads = collection.locator('#dual-collection [data-dl-open]');
    await openDownloads.press('Enter');
    await stats.waitFor({ state: 'visible' });
    assert.equal(await stats.locator('[data-dl-port]').count(), 11);
    await stats.locator('[data-dl-port="mutiny"]').click();
    await stats.locator('[data-dl-group="game"]').press('Enter');
    await stats.locator('summary').first().press('Enter');
    await stats.locator('details[open] li').first().waitFor({ state: 'visible' });
    assert.match(await stats.locator('details[open]').innerText(), /\.cia/);
    await stats.locator('.dl-back').click();
    assert.equal(
      await stats.locator('[data-dl-group="game"]').getAttribute('aria-pressed'),
      'true',
    );
    await collection.keyboard.press('Escape');
    await stats.waitFor({ state: 'hidden' });
    assert.equal(await openDownloads.evaluate((button) => button === document.activeElement), true);
    await collection.locator('.game-channel.game-dusklight').press('Enter');
    await collection.locator('#open-report').waitFor({ state: 'visible' });
    assert.equal(await collection.locator('#beta-report').isVisible(), false);
    await collection.locator('[data-dl-open="dusklight"]').click();
    await stats.locator('[data-dl-group="qr"]').click();
    await stats.locator('summary').first().click();
    assert.match(await stats.locator('details[open] li').first().innerText(), /QR/i);
    await collection.keyboard.press('Escape');
    await collection.goBack();
    await collection.waitForURL('**/index.html#collection');
    await collection.locator('a[href="forge-store.html"]').first().press('Enter');
    await collection.locator('#store-search').waitFor({ state: 'visible' });
    for (const width of [360, 768, 1280]) {
      await collection.setViewportSize({ width, height: 812 });
      await collection.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      );
      assert.ok(
        await collection.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        engineName + ' store overflow at ' + width,
      );
    }
    const search = collection.locator('#store-search');
    await search.fill('  TWILIGHT  ');
    assert.equal(await collection.locator('.store-app:not([hidden])').count(), 1);
    await search.fill('missing-title-000');
    assert.equal(await collection.locator('#store-empty').isVisible(), true);
    await search.fill('');
    assert.equal(await collection.locator('#store-empty').isVisible(), false);
    await collection.goBack();
    await collection.locator('a[href="forge-converter.html"]').first().press('Enter');
    await collection.locator('#cv-choose').waitFor({ state: 'visible' });
    for (const width of [360, 768, 1280]) {
      await collection.setViewportSize({ width, height: 812 });
      await collection.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      );
      const rows = await collection.locator('.cv-port').evaluateAll((items) =>
        items.map((item) => {
          const { left, width, top, bottom } = item.getBoundingClientRect();
          return { left, width, top, bottom };
        }),
      );
      assert.equal(rows.length, 5);
      assert.ok(
        rows.every(
          (row, index) =>
            row.left === rows[0].left &&
            row.width === rows[0].width &&
            (!index || row.top >= rows[index - 1].bottom - 1),
        ),
        'Converter games must form a single list',
      );
      const layout = await collection.evaluate(() => ({
        page: document.documentElement.scrollWidth,
        window: innerWidth,
        wide: [...document.querySelectorAll('body *')]
          .filter((element) => element.getBoundingClientRect().right > innerWidth + 1)
          .slice(0, 5)
          .map((element) => element.tagName + '.' + element.getAttribute('class')),
      }));
      assert.ok(
        layout.page <= layout.window + 1,
        engineName + ' converter overflow at ' + width + ': ' + JSON.stringify(layout),
      );
    }
    await collection.locator('.cv-version').getByText('v2.4').waitFor();
    assert.equal(await collection.locator('.cv-port').count(), 5);
    assert.equal(
      await collection.locator('#converter select, .cv-port[data-port="minish"]').count(),
      0,
    );
    assert.match(await collection.locator('#direct-roms').textContent(), /The Minish Cap 3DS/);
    for (const id of ['windwaker', 'zeldatp', 'windwaker']) {
      await collection.locator(`.cv-port[data-port="${id}"]`).click();
      assert.match(await collection.locator('#cv-note').textContent(), /GameCube only/);
      assert.equal(await collection.locator('#cv-file').getAttribute('accept'), '.iso,.rvz');
    }
    assert.match(await collection.locator('#cv-target').textContent(), /data\.waker/);
    // Both refusals: the page's own, and the one of the worker once it has read the file.
    await collection.locator('.cv-port[data-port="mk64"]').click();
    const game = { mimeType: 'application/octet-stream', buffer: Buffer.alloc(12 << 20) };
    await collection.locator('#cv-file').setInputFiles({ ...game, name: 'game.txt' });
    await collection.getByText('Mario Kart 64 needs a file in').waitFor();
    game.buffer.writeUInt32BE(0x80371240);
    await collection.locator('#cv-file').setInputFiles({ ...game, name: 'game.z64' });
    await collection.getByText('An unmodified USA Mario Kart 64 ROM is needed').waitFor();
    await collection.goto(server.url + 'twilight-princess-3d.html#report', {
      waitUntil: 'networkidle',
    });
    assert.equal(await collection.locator('#beta-report').isVisible(), true);
    assert.equal(await collection.locator('#open-report').isVisible(), false);
    assert.deepEqual(errorsOnMobile, []);
    await collection.close();

    // Simulate a blocked automatic start. The retry uses the real media player.
    const preview = await context.newPage();
    const h264 = await preview.evaluate(() =>
      document.createElement('video').canPlayType('video/mp4; codecs="avc1.64001e"'),
    );
    if (h264) {
      await preview.emulateMedia({ reducedMotion: 'no-preference' });
      await preview.addInitScript(() => {
        const play = HTMLMediaElement.prototype.play;
        let clicked = false;
        document.addEventListener(
          'click',
          (event) => {
            if (event.target.closest('.preview-play')) clicked = true;
          },
          true,
        );
        HTMLMediaElement.prototype.play = function () {
          if (this.tagName === 'VIDEO' && !clicked)
            return Promise.reject(new DOMException('Play requires a click', 'NotAllowedError'));
          return play.call(this);
        };
      });
      await preview.goto(server.url + 'index.html#collection');
      await preview.locator('.preview-play').click({ timeout: 15000 });
      await preview.waitForFunction(
        () => {
          const pair = [...document.querySelectorAll('#dual-top video, #dual-bottom video')];
          return (
            pair.length === 2 &&
            pair.every((v) => !v.paused && v.currentTime > 0.2 && v.style.opacity === '1') &&
            Math.abs(pair[0].currentTime - pair[1].currentTime) < 0.12
          );
        },
        null,
        { timeout: 10000 },
      );
      console.log(
        'PASS: ' + engineName + ' started both H.264 screens after a blocked autoplay attempt.',
      );
    } else console.log('SKIP: ' + engineName + ' lacks an H.264 decoder.');
    await preview.close();

    if (engineName === 'Chromium') {
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('response', (response) => {
        if (response.status() >= 400 && response.url().startsWith(server.url))
          errors.push(`HTTP ${response.status()} ${response.url().replace(server.url, '')}`);
      });
      await page.goto(server.url + 'index.html', { waitUntil: 'networkidle' });
      await page.evaluate(() => {
        window.__forgeOriginalDocument = document;
      });
      await page.locator('a[href="the-minish-cap.html"]').first().click();
      await page.waitForURL('**/the-minish-cap.html');
      await page.locator('#gallery-image').waitFor();
      await page.locator('.gallery-thumb').nth(1).click();
      await page.waitForFunction(
        () =>
          document.querySelectorAll('.gallery-thumb')[1].getAttribute('aria-pressed') === 'true',
      );
      await page.locator('#gallery-open').click();
      await page.waitForFunction(() => document.getElementById('gallery-lightbox').open);
      await page.locator('[data-gallery-screen="lower"]').click();
      await page.waitForFunction(
        () => document.querySelector('#lightbox-image').dataset.screen === 'lower',
      );
      await page.locator('#lightbox-close').click();
      await page.waitForFunction(() => !document.getElementById('gallery-lightbox').open);

      await page.locator('#theme-toggle').click();
      await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
      assert.equal(await page.locator('#theme-toggle').getAttribute('aria-pressed'), 'true');

      await page.locator('details.art-credits summary').click();
      await page.locator('main a[href="credits.html"]').first().click();
      await page.waitForURL('**/credits.html');
      await page.getByRole('heading', { name: 'Image credits', exact: true }).waitFor();
      assert.equal(
        await page.evaluate(() => document === window.__forgeOriginalDocument),
        true,
        'Internal navigation retains the same document',
      );
      assert.equal(
        await page.evaluate(() => performance.getEntriesByType('navigation').length),
        1,
        'Internal navigation does not reload the document',
      );
      assert.equal(
        await page.locator('html').getAttribute('data-theme'),
        'dark',
        'The theme survives page transitions',
      );

      await page.locator('main a[href="index.html#collection"]').first().click();
      await page.waitForURL('**/index.html#collection');
      assert.equal(
        await page.evaluate(() => document === window.__forgeOriginalDocument),
        true,
        'Returning to the collection remains in the same document',
      );
      await page.goBack();
      await page.waitForURL('**/credits.html');
      await page.getByRole('heading', { name: 'Image credits', exact: true }).waitFor();
      assert.equal(
        await page.evaluate(() => document === window.__forgeOriginalDocument),
        true,
        'Browser history restores a page in the same document',
      );
      assert.deepEqual(
        errors,
        [],
        'Single-document journey has no script errors or missing local resources',
      );
      await page.close();
    }

    await context.close();
    console.log(
      `PASS: ${engineName} loaded all ${routes.length} pages${engineName === 'Chromium' ? ' and checked gallery, theme, and single-document history' : ''}.`,
    );
  } finally {
    await browser.close();
  }
}

await server.close();
