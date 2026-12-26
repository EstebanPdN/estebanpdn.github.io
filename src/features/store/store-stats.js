// Live stars. The build carries numbers refreshed on a schedule; one request, shared
// by every page and kept for a while, brings the ports of Esteban’s Forge up to the minute.
(() => {
  const KEY = 'forge-stars-v1';
  const FRESH = 10 * 60 * 1000;
  const targets = [...document.querySelectorAll('[data-store-repo]')];
  if (!targets.length) return;

  function show(stars) {
    for (const target of targets) {
      const count = stars[target.dataset.storeRepo.toLowerCase()];
      if (!Number.isSafeInteger(count) || count < 1) continue;
      const text = '★ ' + count.toLocaleString('en-US');
      if (target.classList.contains('fs-icon')) {
        target.dataset.stars = text;
        if (target.classList.contains('is-selected')) {
          const field = target.closest('[data-store-showcase]')?.querySelector('[data-fs="stars"]');
          if (field) field.textContent = text;
        }
      } else {
        const label = target.querySelector('.store-app-stars');
        label.hidden = false;
        label.textContent = text;
        label.setAttribute('aria-label', count.toLocaleString('en-US') + ' GitHub stars');
      }
    }
  }
  function cached() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY));
      if (saved?.at <= Date.now() && Date.now() - saved.at < FRESH) return saved;
    } catch {
      // Storage may be disabled.
    }
    return null;
  }
  let busy = false;
  async function refresh() {
    if (busy || document.hidden) return;
    const saved = cached();
    if (saved) return show(saved.stars);
    busy = true;
    try {
      const response = await fetch('https://api.github.com/users/EstebanPdN/repos?per_page=100', {
        credentials: 'omit',
        signal: AbortSignal.timeout(12000),
      });
      if (!response.ok) return;
      const stars = Object.fromEntries(
        (await response.json()).map((repo) => [
          repo.full_name.toLowerCase(),
          repo.stargazers_count,
        ]),
      );
      show(stars);
      try {
        localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), stars }));
      } catch {
        // The current view already has the new numbers.
      }
    } catch {
      // Without a connection the numbers of the last build stay.
    } finally {
      busy = false;
    }
  }
  refresh();
  setInterval(refresh, 60000);
  document.addEventListener('visibilitychange', refresh);
})();
