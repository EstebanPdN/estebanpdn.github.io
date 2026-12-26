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
  async function clear() {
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
  function select(button) {
    if (state === 'working') return;
    port = button.dataset;
    for (const other of ports) other.setAttribute('aria-pressed', String(other === button));
    input.accept = port.accept;
    part('art').src = port.art;
    part('logo').src = port.logo;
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
  function done({ name, file, extra }) {
    stop();
    show('done', 'Ready', `${size(file.size)}, in ${clock()}. Save it before you leave the page.`);
    link(part('save'), name, file);
    if (extra) link(part('extra'), extra.name, extra.file);
    part('save').focus({ preventScroll: true });
  }
  function fail(message) {
    stop();
    show('error', 'It could not be converted', message);
  }

  async function convert(file) {
    if (state === 'working' || !file) return;
    const extension = '.' + file.name.split('.').pop().toLowerCase();
    if (!port.accept.split(',').includes(extension)) {
      return fail(`${port.name} needs a file in ${port.formats}.`);
    }
    forget();
    show('working', 'Starting', file.name);
    progress('Starting', 0);
    started = Date.now();
    part('time').textContent = clock();
    if (!(await alone)) {
      return fail('Another tab is converting. Close it and load this page again.');
    }
    await clear();
    if (state !== 'working') return;
    worker = new Worker(new URL('converter/worker.js', document.baseURI), { type: 'module' });
    worker.onmessage = ({ data }) => {
      if (data.type === 'progress') progress(data.phase, data.percent);
      else if (data.type === 'done') done(data);
      else fail(data.message);
    };
    worker.onerror = (event) => {
      event.preventDefault();
      fail('This browser could not start the converter. Update it, or use the app.');
    };
    worker.postMessage({ port: port.port, file });
  }

  for (const button of ports) button.addEventListener('click', () => select(button));
  part('choose').addEventListener('click', () => input.click());
  input.addEventListener('change', () => {
    convert(input.files[0]);
    input.value = '';
  });
  part('cancel').addEventListener('click', () => {
    stop();
    clear();
    ready();
  });
  part('again').addEventListener('click', () => {
    forget();
    clear();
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
  select(ports.find((button) => button.dataset.port === wanted) ?? ports[0]);
})();
