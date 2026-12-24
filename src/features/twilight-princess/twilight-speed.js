// Performance chart of the Twilight Princess 3D page. All the versions share the
// same bars: choosing one moves every bar and number from where it is now, even
// in the middle of a previous change.
(() => {
  const chart = document.querySelector('[data-speed]');
  const panel = chart.querySelector('[role=tabpanel]');
  const tabs = [...chart.querySelectorAll('[role=tab]')];
  const segments = [...chart.querySelectorAll('.speed-share-bar > span')];
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const DURATION = 700;
  const ease = (t) => 1 - (1 - t) ** 3;
  const level = (fps) => (fps < 20 ? 'is-red' : fps < 29.95 ? 'is-yellow' : 'is-green');

  const row = (element) => ({
    values: element.dataset.values.split(' ').map(Number),
    figure: element.querySelector('b'),
    element,
  });
  const rooms = [...chart.querySelectorAll('.speed-chart li')].map((element) => ({
    ...row(element),
    paint(fps, { element: item, figure }) {
      item.style.setProperty('--fps', fps);
      item.className = level(fps);
      figure.textContent = level(fps) === 'is-green' ? '30' : fps.toFixed(1);
    },
  }));
  const shares = [...chart.querySelectorAll('.speed-share li')].map((element, index) => ({
    ...row(element),
    paint(percent, { figure }) {
      segments[index].style.setProperty('--share', percent);
      figure.textContent = `${Math.round(percent)}%`;
    },
  }));
  const items = [...rooms, ...shares];
  items.forEach((item) => {
    item.now = item.values.at(-1);
  });

  let running = 0;
  function show(version) {
    const id = ++running;
    const from = items.map((item) => item.now);
    const started = performance.now();
    const frame = (time) => {
      if (id !== running || !chart.isConnected) return;
      const progress = reducedMotion.matches
        ? 1
        : Math.min(1, Math.max(0, (time - started) / DURATION));
      items.forEach((item, index) => {
        const target = item.values[version];
        item.now = progress === 1 ? target : from[index] + (target - from[index]) * ease(progress);
        item.paint(item.now, item);
      });
      if (progress < 1) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  function select(index, focus = false) {
    tabs.forEach((tab, position) => {
      tab.setAttribute('aria-selected', String(position === index));
      tab.tabIndex = position === index ? 0 : -1;
    });
    panel.setAttribute('aria-labelledby', tabs[index].id);
    if (focus) tabs[index].focus();
    show(index);
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => select(index));
    tab.addEventListener('keydown', (event) => {
      const next = {
        ArrowRight: (index + 1) % tabs.length,
        ArrowLeft: (index + tabs.length - 1) % tabs.length,
        Home: 0,
        End: tabs.length - 1,
      }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      select(next, true);
    });
  });
})();
