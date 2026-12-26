import { createDownloads, portIds, ports, summarize } from './download-data.mjs';

// Live download totals on the catalog cards. They share their readings with the
// download sheets of the port pages.
(() => {
  const cards = new Map(
    [...document.querySelectorAll('.store-app[data-store-repo]')].map((card) => [
      card.dataset.storeRepo.toLowerCase(),
      card,
    ]),
  );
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
  async function start() {
    let snapshot, storage;
    try {
      storage = window.localStorage;
    } catch {
      // Storage may be disabled.
    }
    try {
      const response = await fetch('data/port-downloads.json');
      if (response.ok) snapshot = await response.json();
    } catch {
      // Live readings can still arrive.
    }
    if (scope.signal.aborted) return;
    const store = createDownloads(snapshot, readPage, { storage, signal: scope.signal });
    function show() {
      for (const project of summarize(store.records).projects) {
        const label = cards
          .get(('EstebanPdN/' + ports[project.id].repo).toLowerCase())
          ?.querySelector('.store-app-downloads');
        if (!label || !project.counts.all) continue;
        label.hidden = false;
        label.querySelector('b').textContent = project.counts.all.toLocaleString('en-US');
      }
    }
    async function refresh() {
      if (document.hidden) return;
      await store.refresh(portIds);
      if (!scope.signal.aborted) show();
    }
    show();
    refresh();
    setInterval(refresh, 60000);
    document.addEventListener('visibilitychange', refresh);
  }
  start();
})();
