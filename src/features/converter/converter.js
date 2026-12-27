// forge.converter: chooses a port and a file, and shows how the conversion goes. The
// work happens in public/converter/worker.js, on the visitor's computer.
(() => {
  const panel = document.getElementById('converter');
  if (!panel) return;
  const part = (name) => document.getElementById('cv-' + name);
  const ports = [...panel.querySelectorAll('.cv-port')];
  const zone = part('zone');
  const input = part('file');
  const FOLDER = 'forge-converter';
  const urls = [];
  let port = ports[0].dataset;
  let state = 'ready';
  let worker = null;
  let started = 0;
  let release = null;
  let generation = 0;
  let wakeLock;
  const advice = part('advice');
  const phone =
    /iPhone|iPad|iPod|Android|Mobile/i.test(navigator.userAgent) ||
    (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  // deviceMemory is rounded installed RAM, never free RAM. Safari often omits it.
  function profile() {
    const ram = navigator.deviceMemory;
    const cpu = Math.max(1, (navigator.hardwareConcurrency || 2) - 1);
    const safe = ram ? Math.max(1, Math.floor(ram / 2)) : phone ? 1 : 2;
    return phone ? 1 : Math.min(4, cpu, safe);
  }
  function advise(workers, file) {
    const largeDisc =
      port.port === 'zeldatp' ||
      (['windwaker', 'worms'].includes(port.port) && /\.rvz$/i.test(file.name));
    advice.hidden = !largeDisc || workers > 1;
    advice.textContent = advice.hidden
      ? ''
      : 'Using less memory automatically. Conversion may take longer.' +
        (phone ? ' Keep this tab open.' : '');
  }
  async function stayAwake() {
    if (state !== 'working' || document.hidden || wakeLock || !navigator.wakeLock) return;
    const current = generation;
    try {
      const lock = await navigator.wakeLock.request('screen');
      if (current !== generation || state !== 'working') {
        await lock.release();
        return;
      }
      wakeLock = lock;
      lock.addEventListener('release', () => {
        if (wakeLock === lock) wakeLock = null;
      });
    } catch {
      /* Not every browser grants a wake lock. */
    }
  }
  document.addEventListener('visibilitychange', stayAwake, { signal: scope.signal });

  // One tab at a time uses the working folder; what an earlier visit left goes away.
  const alone = new Promise((resolve) => {
    if (!navigator.locks) return resolve(true);
    navigator.locks
      .request(FOLDER, { ifAvailable: true }, (lock) => {
        resolve(Boolean(lock));
        return lock ? new Promise((done) => (release = done)) : undefined;
      })
      .catch(() => resolve(true));
  });
  // Queue deletions so a cancelled run cannot delete files from the next one.
  let cleanup = Promise.resolve();
  function clear() {
    cleanup = cleanup.then(clearNow);
    return cleanup;
  }
  async function clearNow() {
    try {
      await (await navigator.storage.getDirectory()).removeEntry(FOLDER, { recursive: true });
    } catch {
      // Nothing was left, or this browser has no such folder.
    }
  }
  alone.then((free) => free && state === 'ready' && clear());

  function forget() {
    for (const url of urls.splice(0)) URL.revokeObjectURL(url);
  }
  function stop() {
    generation++;
    wakeLock?.release().catch(() => {});
    wakeLock = null;
    worker?.terminate();
    worker = null;
  }
  function size(bytes) {
    return bytes >= 1e9 ? (bytes / 1e9).toFixed(2) + ' GB' : (bytes / 1e6).toFixed(1) + ' MB';
  }
  function clock() {
    const seconds = Math.floor((Date.now() - started) / 1000);
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  }

  function show(next, title, note) {
    state = panel.dataset.state = next;
    const busy = next === 'working';
    if (!busy) advice.hidden = true;
    part('title').textContent = title;
    part('note').textContent = note;
    part('progress').hidden = !busy;
    part('choose').hidden = busy || next === 'done';
    part('choose').textContent = next === 'error' ? 'Choose another file' : 'Choose your file';
    part('cancel').hidden = !busy;
    part('save').hidden = part('again').hidden = next !== 'done';
    if (next !== 'done') part('extra').hidden = true;
    for (const button of ports) button.disabled = busy;
  }
  function ready() {
    show('ready', `Drop your ${port.formats} here`, port.note);
  }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const stage = panel.querySelector('.cv-stage');
  const online = document.getElementById('online');
  const active = new Set();
  let frame = 0;
  let choice = 0;

  function play(element, frames, duration, delay = 0, cleanup) {
    if (reduced.matches || !element.animate) return cleanup?.();
    const animation = element.animate(frames, {
      duration,
      delay,
      easing: 'cubic-bezier(.22,1,.36,1)',
      fill: 'backwards',
    });
    active.add(animation);
    animation.onfinish = animation.oncancel = () => {
      active.delete(animation);
      cleanup?.();
    };
  }
  function rise(element, delay) {
    play(
      element,
      [
        { opacity: 0, transform: 'translateY(18px)' },
        { opacity: 1, transform: 'none' },
      ],
      480,
      delay,
    );
  }
  function stopGlide() {
    cancelAnimationFrame(frame);
    frame = 0;
  }
  function settle() {
    stopGlide();
    for (const animation of active) animation.cancel();
    active.clear();
    stage.querySelector('.cv-outgoing')?.remove();
  }
  reduced.addEventListener('change', settle, { signal: scope.signal });
  scope.signal.addEventListener('abort', settle, { once: true });
  for (const type of ['wheel', 'touchstart', 'keydown', 'popstate']) {
    window.addEventListener(type, stopGlide, { passive: true, signal: scope.signal });
  }
  document.querySelector('.converter-hero a[href="#online"]').addEventListener('click', (event) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.shiftKey ||
      reduced.matches
    )
      return;
    event.preventDefault();
    settle();
    const root = document.scrollingElement || document.documentElement;
    const start = root.scrollTop;
    const padding = parseFloat(getComputedStyle(root).scrollPaddingTop) || 0;
    const distance = online.getBoundingClientRect().top - padding;
    if (location.hash !== '#online') {
      history.replaceState({ ...history.state, forgeScroll: [0, start] }, '', location.href);
      history.pushState({ forgeScroll: [0, start + distance] }, '', '#online');
    }
    online.focus({ preventScroll: true });
    const began = performance.now();
    const duration = Math.min(860, Math.max(460, Math.abs(distance) * 0.85));
    let revealed = false;
    function step(now) {
      const t = Math.min(1, Math.max(0, (now - began) / duration));
      root.scrollTop = start + distance * (t < 0.5 ? 4 * t * t * t : 1 - 4 * (1 - t) ** 3);
      if (!revealed && t >= 0.52) {
        revealed = true;
        rise(online.querySelector('.store-heading'), 0);
        ports.forEach((card, i) => rise(card, 60 + 45 * i));
        rise(stage, 220);
      }
      frame = t < 1 ? requestAnimationFrame(step) : 0;
    }
    frame = requestAnimationFrame(step);
  });

  // Keep the previous illustration in place until both new images are ready.
  async function swapArt(next, direction, token) {
    const art = part('art');
    const logo = part('logo');
    const incoming = [next.art, next.logo].map((src) => {
      const image = new Image();
      image.src = src;
      return image;
    });
    await Promise.allSettled(incoming.map((image) => image.decode()));
    if (token !== choice || scope.signal.aborted) return;
    if (!reduced.matches && art.naturalWidth) {
      const previous = art.cloneNode();
      previous.removeAttribute('id');
      previous.classList.add('cv-outgoing');
      art.after(previous);
      play(previous, [{ opacity: 1 }, { opacity: 0, transform: 'scale(1.06)' }], 500, 0, () =>
        previous.remove(),
      );
    }
    art.src = next.art;
    logo.src = next.logo;
    play(art, [{ transform: 'scale(1.09)' }, { transform: 'none' }], 720);
    play(
      logo,
      [
        { opacity: 0, transform: 'translateX(' + direction * 32 + 'px) scale(.89)' },
        { opacity: 1, transform: 'scale(1.035)', offset: 0.72 },
        { opacity: 1, transform: 'none' },
      ],
      550,
      50,
    );
  }

  function select(button, animate = true) {
    if (state === 'working' || (animate && port === button.dataset)) return;
    settle();
    const token = ++choice;
    const direction = Math.sign(
      ports.indexOf(button) - ports.findIndex((item) => item.dataset === port),
    );
    port = button.dataset;
    forget();
    for (const other of ports) other.setAttribute('aria-pressed', String(other === button));
    input.accept = port.accept;
    if (animate) {
      swapArt(port, direction, token);
      play(
        button.querySelector('img'),
        [
          { transform: 'scale(.88)' },
          { transform: 'scale(1.12) rotate(-5deg)', offset: 0.55 },
          { transform: 'none' },
        ],
        440,
      );
      rise(zone, 0);
      rise(part('target'), 60);
    } else {
      part('art').src = port.art;
      part('logo').src = port.logo;
    }
    const codes = part('target').querySelectorAll('code');
    codes[0].textContent = port.output;
    codes[1].textContent = port.folder;
    ready();
  }

  function progress(phase, percent) {
    part('title').textContent = phase;
    part('value').textContent = percent + ' %';
    part('bar').setAttribute('aria-valuenow', String(percent));
    part('bar').firstElementChild.style.transform = `scaleX(${Math.max(0.01, percent / 100)})`;
  }
  function link(element, name, file) {
    const url = URL.createObjectURL(file);
    urls.push(url);
    element.href = url;
    element.download = name;
    element.textContent = `Save ${name}`;
    element.hidden = false;
  }
  function done({ name, file, extra, region }) {
    stop();
    show(
      'done',
      region ? 'Ready for the ' + region + ' build' : 'Ready',
      `${size(file.size)}, in ${clock()}. Save it before you leave the page.`,
    );
    link(part('save'), name, file);
    if (extra) link(part('extra'), extra.name, extra.file);
    part('save').focus({ preventScroll: true });
  }
  function fail(message) {
    stop();
    forget();
    show('error', 'It could not be converted', message);
    alone.then((free) => free && state === 'error' && clear());
  }

  async function convert(file) {
    if (state === 'working' || !file) return;
    const extension = '.' + file.name.split('.').pop().toLowerCase();
    if (!port.accept.split(',').includes(extension)) {
      return fail(`${port.name} needs a file in ${port.formats}.`);
    }
    forget();
    const current = ++generation;
    show('working', 'Starting', file.name);
    const workers = profile();
    advise(workers, file);
    stayAwake();
    progress('Starting', 0);
    started = Date.now();
    part('time').textContent = clock();
    const free = await alone;
    if (current !== generation) return;
    if (!free) {
      return fail('Another tab is converting. Close it and load this page again.');
    }
    await clear();
    if (state !== 'working' || current !== generation) return;
    try {
      worker = new Worker(new URL('converter/worker.js?v=2.4-auto', document.baseURI), {
        type: 'module',
      });
    } catch {
      return fail('Cannot start a worker. Update your browser or use the app.');
    }
    worker.onmessage = ({ data }) => {
      if (current !== generation) return;
      if (data.type === 'progress') progress(data.phase, data.percent);
      else if (data.type === 'done') done(data);
      else fail(data.message);
    };
    worker.onerror = (event) => {
      if (current !== generation) return;
      event.preventDefault();
      fail('This browser could not start the converter. Update it, or use the app.');
    };
    worker.postMessage({ port: port.port, file, options: { workers } });
  }

  for (const button of ports) button.addEventListener('click', () => select(button));
  part('choose').addEventListener('click', () => input.click());
  input.addEventListener('change', () => {
    convert(input.files[0]);
    input.value = '';
  });
  part('cancel').addEventListener('click', () => {
    stop();
    alone.then((free) => free && state === 'ready' && clear());
    ready();
  });
  part('again').addEventListener('click', () => {
    forget();
    alone.then((free) => free && state === 'ready' && clear());
    ready();
  });
  // The page itself must not open a file that lands beside the zone.
  for (const type of ['dragenter', 'dragover', 'dragleave', 'drop']) {
    panel.addEventListener(type, (event) => {
      event.preventDefault();
      zone.classList.toggle('is-over', type === 'dragenter' || type === 'dragover');
      if (type === 'drop') convert(event.dataTransfer.files[0]);
    });
  }
  setInterval(() => {
    if (state === 'working') part('time').textContent = clock();
  }, 1000);

  // Leaving ends the conversion.
  const question = 'The conversion is not finished. Leave the page and stop it?';
  window.addEventListener('beforeunload', (event) => {
    if (state === 'working') event.preventDefault();
  });
  window.addEventListener(
    'click',
    (event) => {
      const anchor = event.target.closest?.('a[href]');
      if (state !== 'working' || !anchor || anchor.target === '_blank') return;
      const url = new URL(anchor.href);
      const here = url.pathname === window.location.pathname && url.hash;
      if (here || anchor.closest('.cv-systems')) return;
      if (!window.confirm(question)) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    },
    true,
  );
  scope.signal.addEventListener('abort', () => {
    stop();
    forget();
    release?.();
  });

  // The visitor's own system first.
  const agent = navigator.userAgent;
  const system = /Windows/.test(agent)
    ? 'windows'
    : /Macintosh/.test(agent) && navigator.maxTouchPoints < 2
      ? 'mac'
      : /Linux/.test(agent) && !/Android/.test(agent)
        ? 'linux'
        : '';
  for (const link of document.querySelectorAll('[data-system]')) {
    link.classList.toggle('is-yours', Boolean(system) && link.dataset.system.startsWith(system));
  }

  const wanted = new URLSearchParams(window.location.search).get('port');
  if (wanted === 'minish' && !location.hash) {
    requestAnimationFrame(() =>
      document.getElementById('direct-roms').scrollIntoView({ block: 'center' }),
    );
  }
  select(ports.find((button) => button.dataset.port === wanted) ?? ports[0], false);
})();
