import { createDownloads, groups, portIds, ports, ranked, summarize } from './download-data.mjs';

(() => {
  const triggers = [...document.querySelectorAll('[data-dl-open]')];
  const home = triggers[0].dataset.dlOpen;
  // A restored history snapshot may already contain enabled controls.
  triggers.forEach((button) => {
    button.disabled = true;
  });
  const number = (value) => value.toLocaleString('en-US');
  const date = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
  const escape = (value) =>
    value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const icon = (id) =>
    `<img width="40" height="40" alt="" src="${ports[id].iconPath ?? `assets/forge-store/icons/${ports[id].icon}.webp`}">`;
  const glyph = (path) =>
    `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
  const arrow = glyph('m9 5 7 7-7 7');
  const cup = glyph(
    'M7 4h10v6a5 5 0 0 1-10 0ZM7 6H3v1a5 5 0 0 0 5 5m9-6h4v1a5 5 0 0 1-5 5m-4 3v5m-4 0h8',
  );
  const download = glyph('M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4');
  const sheet = document.createElement('dialog');
  sheet.className = 'dl-sheet';
  sheet.setAttribute('aria-labelledby', 'dl-title');
  sheet.innerHTML = `
    <div class="dl-top">
      <button type="button" class="dl-back">${glyph('m14 6-6 6 6 6')}All ports</button>
      <span class="dl-brand">${download} Downloads</span>
      <button type="button" class="dl-close" aria-label="Close download stats" autofocus>${glyph('M6 6l12 12M18 6 6 18')}</button>
    </div>
    <div class="dl-body">
      <div class="dl-heading"></div>
      <div class="dl-filters" role="group" aria-label="Count downloads by file type"></div>
      <p class="dl-breakdown"></p>
      <div class="dl-leader" aria-live="polite"></div>
      <div class="dl-results"></div>
    </div>
    <div class="dl-footer">
      <span role="status"></span>
      <button type="button" class="dl-info" aria-expanded="false" aria-controls="dl-note">What counts?</button>
      <p id="dl-note" hidden>GitHub counts each file download, including betas and experimental builds. Downloads through forge.store and FBI use the same counters. A QR image can load without a scan. One person can download several files.</p>
    </div>`;
  const find = (selector) => sheet.querySelector(selector);
  const body = find('.dl-body');
  const results = find('.dl-results');
  const status = find('[role="status"]');
  const info = find('.dl-info');
  let store,
    summary,
    current = home,
    group = 'all',
    caller,
    lastPort,
    lastScroll = 0;
  const selectedIds = () => (current === 'all' ? portIds : [current]);

  function drawStatus() {
    const ids = selectedIds();
    const times = ids
      .map((id) => store.records[id]?.checkedAt)
      .filter(Boolean)
      .map(Date.parse);
    const stale = ids.some(store.stale);
    status.textContent =
      times.length !== ids.length
        ? 'Some counts are unavailable'
        : (stale ? 'Saved data · ' : 'Updated ') + date.format(Math.min(...times));
  }

  function drawRows(items) {
    const sorted = ranked(items, group);
    const highest = sorted[0]?.counts[group] || 0;
    const overview = current === 'all';
    const opened = new Set(
      [...results.querySelectorAll('details[open]')].map((row) => row.dataset.version),
    );
    const list = sorted
      .map((row, n) => {
        const value = row.counts[group];
        const width = highest ? (100 * value) / highest : 0;
        const label = overview ? ports[row.id].name : escape(row.tag);
        const badge =
          !overview && row.prerelease && !/^beta/i.test(row.tag)
            ? ' <small>Pre-release</small>'
            : '';
        const cells = `<span class="dl-index" aria-hidden="true">${String(n + 1).padStart(2, '0')}</span>
        ${overview ? icon(row.id) : ''}
        <span class="dl-row-name">${label}${badge}</span>
        <span class="dl-track" aria-hidden="true"><span style="width:${width}%"></span></span>
        <strong>${number(value)}</strong>${arrow}`;
        if (overview)
          return `<button type="button" class="dl-row" data-dl-port="${row.id}">${cells}</button>`;
        const files = row.files
          .filter((file) => group === 'all' || file.group === group)
          .sort((a, b) => b.count - a.count);
        const lines = files
          .map((file) => `<li><span>${escape(file.name)}</span><b>${number(file.count)}</b></li>`)
          .join('');
        const version = encodeURIComponent(row.tag);
        return `<details data-version="${version}"${opened.has(version) ? ' open' : ''}><summary class="dl-row">${cells}</summary>
        ${files.length ? `<ul>${lines}</ul>` : '<p>No files in this category.</p>'}</details>`;
      })
      .join('');
    results.innerHTML = `<div class="dl-columns"><span>${overview ? 'Port' : 'Version'}</span><span>Downloads</span></div>${list}`;
  }

  function paint(reset = false) {
    const overview = current === 'all';
    const item = overview ? summary : summary.projects.find((p) => p.id === current);
    const active = document.activeElement;
    const focused = active?.closest('[data-dl-port]')?.dataset.dlPort;
    const expanded = active?.closest('details')?.dataset.version;
    const scroll = body.scrollTop;
    find('.dl-back').hidden = overview;
    find('.dl-brand').hidden = !overview;
    if (reset) results.replaceChildren();
    const title = overview ? 'All ports' : ports[current].name;
    const count = item?.versions.length || 0;
    const subtitle = overview
      ? `${item.projects.length} ports · ${count} versions`
      : count + ' ' + (count === 1 ? 'version' : 'versions');
    const art = overview
      ? `<img src="assets/brand/estebans-forge-icon.png" alt="" width="48" height="48">`
      : icon(current);
    find('.dl-heading').innerHTML =
      `${art}<div><h2 id="dl-title" tabindex="-1">${title}</h2><p>GitHub Releases · ${subtitle}</p></div>`;
    drawStatus();
    if (!item || !count) {
      find('.dl-filters').replaceChildren();
      find('.dl-breakdown').textContent = '';
      find('.dl-leader').textContent =
        'No download data available. Check your connection and try again.';
      results.replaceChildren();
      return;
    }
    const filters = find('.dl-filters');
    if (!filters.children.length)
      filters.innerHTML = Object.entries(groups)
        .map(
          ([key, name]) =>
            `<button type="button" data-dl-group="${key}"><span>${name}</span><strong></strong></button>`,
        )
        .join('');
    for (const button of filters.children) {
      const key = button.dataset.dlGroup;
      button.setAttribute('aria-pressed', String(key === group));
      button.querySelector('strong').textContent = number(item.counts[key]);
    }
    const counts = item.counts;
    const explanations = {
      all: 'Includes game files, QR images and extras.',
      game:
        [
          ['CIA', counts.cia],
          ['3DSX', counts['3dsx']],
          ['ZIP', counts.zip],
        ]
          .filter(([, value]) => value > 0)
          .map(([type, value]) => type + ' ' + number(value))
          .join(' · ') || 'No game files downloaded yet.',
      qr: 'QR image downloads. GitHub doesn’t track scans.',
      other: 'Tools, palettes, checksums and other release files.',
    };
    find('.dl-breakdown').textContent = explanations[group];
    const top = ranked(item.versions, group)[0];
    const best = top.counts[group];
    const tied = item.versions.filter((v) => v.counts[group] === best).length;
    const leader = best
      ? `${overview ? ports[top.id].name + ' · ' : ''}${escape(top.tag)}`
      : 'No downloads yet';
    const note =
      tied > 1 && best
        ? 'Tied for most downloads · ' + tied + ' versions'
        : 'Most downloaded version';
    find('.dl-leader').innerHTML =
      `${cup}<span><small>${note}</small><b>${leader}</b></span><strong>${number(best)}</strong>`;
    results.classList.toggle('dl-ports', overview);
    drawRows(overview ? item.projects : item.versions);
    if (!reset && focused) find(`[data-dl-port="${focused}"]`)?.focus({ preventScroll: true });
    if (!reset && expanded)
      find(`details[data-version="${expanded}"] summary`)?.focus({ preventScroll: true });
    body.scrollTop = reset ? 0 : scroll;
  }

  function display() {
    summary = summarize(store.records);
    for (const button of triggers) {
      const id = button.dataset.dlOpen;
      const item = id === 'all' ? summary : summary.projects.find((p) => p.id === id);
      if (item && (id !== 'all' || item.projects.length === portIds.length)) {
        button.querySelector('[data-dl-count]').textContent = number(item.counts.all);
      }
      button.disabled = false;
    }
    if (sheet.open) paint();
  }

  async function update(retry = false) {
    if (!store || scope.signal.aborted) return;
    const ids = sheet.open ? selectedIds() : home === 'all' ? portIds : [home];
    if (!ids.some(store.stale)) return;
    const before = ids.map((id) => store.records[id]);
    await store.refresh(ids, retry);
    if (scope.signal.aborted) return;
    if (ids.some((id, i) => before[i] !== store.records[id])) display();
    else if (sheet.open) drawStatus();
  }
  function switchPort(id) {
    current = id;
    paint(true);
    if (id === 'all' && lastPort) {
      const row = find(`[data-dl-port="${lastPort}"]`);
      body.scrollTop = lastScroll;
      row?.focus({ preventScroll: true });
      row?.scrollIntoView({ block: 'nearest' });
    } else find('#dl-title').focus({ preventScroll: true });
    update();
  }

  for (const trigger of triggers)
    trigger.addEventListener('click', () => {
      caller = trigger;
      current = home;
      group = 'all';
      lastPort = null;
      find('#dl-note').hidden = true;
      info.setAttribute('aria-expanded', 'false');
      if (!sheet.isConnected) document.body.append(sheet);
      paint(true);
      window.ForgeMotion.showDialog(sheet);
      body.scrollTop = 0;
      update();
    });
  sheet.addEventListener('keydown', (event) => {
    const row = event.target.closest('summary');
    if (row && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      if (!event.repeat) row.click();
    }
  });
  sheet.addEventListener('click', (event) => {
    const target = event.target.closest('button');
    if (event.target === sheet) {
      const r = sheet.getBoundingClientRect();
      if (
        event.clientX >= r.left &&
        event.clientX <= r.right &&
        event.clientY >= r.top &&
        event.clientY <= r.bottom
      )
        return;
    }
    if (event.target === sheet || target?.matches('.dl-close'))
      window.ForgeMotion.hideDialog(sheet);
    else if (target?.dataset.dlPort) {
      lastPort = target.dataset.dlPort;
      lastScroll = body.scrollTop;
      switchPort(lastPort);
    } else if (target?.matches('.dl-back')) switchPort('all');
    else if (target?.dataset.dlGroup && group !== target.dataset.dlGroup) {
      group = target.dataset.dlGroup;
      paint(true);
    } else if (target === info) {
      const note = find('#dl-note');
      note.hidden = !note.hidden;
      info.setAttribute('aria-expanded', String(!note.hidden));
    }
  });
  sheet.addEventListener('close', () => {
    if (sheet.open) return;
    sheet.remove();
    caller?.focus({ preventScroll: true });
  });

  async function readPage(path) {
    const response = await fetch('https://api.github.com/' + path, {
      credentials: 'omit',
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) {
      const error = Error('GitHub response ' + response.status);
      if ([403, 429].includes(response.status))
        error.retryAt =
          Number(response.headers.get('x-ratelimit-reset')) * 1000 || Date.now() + 300000;
      throw error;
    }
    return response.json();
  }

  async function init() {
    let snapshot, storage;
    try {
      storage = window.localStorage;
    } catch {}
    try {
      const response = await fetch('data/port-downloads.json');
      if (response.ok) snapshot = await response.json();
    } catch {}
    if (scope.signal.aborted) return;
    // Remove a live dialog before the scene runtime saves its history snapshot.
    scope.signal.addEventListener('abort', () => sheet.remove(), { once: true });
    store = createDownloads(snapshot, readPage, { storage, signal: scope.signal });
    display();
    const visible = () =>
      !document.hidden &&
      (sheet.open ||
        triggers.some((t) => {
          const r = t.getBoundingClientRect();
          return r.bottom > 0 && r.top < innerHeight;
        }));
    const check = () => {
      if (visible()) update();
    };
    const observer = new IntersectionObserver(check);
    triggers.forEach((t) => observer.observe(t));
    document.addEventListener('visibilitychange', check);
    window.addEventListener('online', () => {
      if (visible()) update(true);
    });
    setInterval(check, 60000);
    check();
  }
  init();
})();
