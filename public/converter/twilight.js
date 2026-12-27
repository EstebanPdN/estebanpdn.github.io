// Twilight Princess: the desktop converter (data_twilight.py) with its steps shared
// among several workers. The phases, their order and the results are the converter's.
import { ConvertError, expandDisc, require } from './disc.js';
import { openFolder } from './storage.js';

const PROGRAMS = [
  'decode',
  'inspect',
  'etc-encoder',
  'mesh_levels',
  'cook_models',
  'image_bank_build',
];
const DISCS = ['GZ2E01', 'GZ2P01'];
export const OUTPUT = 'data.twilight';

/** How many workers this computer can feed: each takes a core and some hundred MB. */
export function poolSize({ hardwareConcurrency = 4, deviceMemory } = navigator) {
  return Math.max(1, Math.min(4, hardwareConcurrency - 1, Math.floor((deviceMemory || 2) / 2)));
}

class Pool {
  constructor(size) {
    this.workers = Array.from({ length: size }, () => {
      const url = new URL('./twilight-worker.js', import.meta.url);
      return new Worker(url, { type: 'module' });
    });
  }

  ask(worker, message) {
    return new Promise((resolve, reject) => {
      worker.onmessage = ({ data }) => {
        if (data.error === undefined) return resolve(data.result);
        console.error(data.detail);
        return reject(new ConvertError(data.error));
      };
      worker.onerror = (event) => {
        event.preventDefault?.();
        reject(
          new ConvertError(
            'The browser stopped a part of the conversion. Close other tabs and try again.',
          ),
        );
      };
      worker.postMessage(message);
    });
  }

  all(message) {
    return Promise.all(this.workers.map((w, number) => this.ask(w, { ...message, number })));
  }

  /** Shares tasks, in their order. progress(done weight / total weight). */
  async run(tasks, progress) {
    const total = tasks.reduce((sum, task) => sum + task.weight, 0) || 1;
    const results = new Array(tasks.length);
    let next = 0;
    let done = 0;
    await Promise.all(
      this.workers.map(async (worker) => {
        while (next < tasks.length) {
          const at = next++;
          results[at] = await this.ask(worker, tasks[at].message);
          done += tasks[at].weight;
          progress(done / total);
        }
      }),
    );
    await this.all({ step: 'finish' });
    return results;
  }

  end() {
    for (const worker of this.workers) worker.terminate();
  }
}

function write(message, progress) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./twilight-writer.js', import.meta.url), { type: 'module' });
    const end = (settle, value) => {
      worker.terminate();
      settle(value);
    };
    worker.onmessage = ({ data }) => {
      if (data.megabytes !== undefined) progress(data.megabytes);
      else if (data.error !== undefined) end(reject, new ConvertError(data.error));
      else end(resolve, data.result);
    };
    worker.onerror = () => end(reject, new ConvertError('The browser stopped the last part.'));
    worker.postMessage(message);
  });
}

const forms = (rows) => rows.flatMap((row) => [row, ...(row.variants ?? [])]);

export async function convertTwilight({ file, disc, load, report, workers = poolSize() }) {
  const wrong =
    'Choose the GameCube disc of Twilight Princess, from the USA (GZ2E01) or Europe (GZ2P01), revision 0.';
  const head = await disc.read(0, 8);
  require(DISCS.includes(String.fromCharCode(...head.subarray(0, 6))) &&
    !head[6] &&
    !head[7], wrong);
  const folder = await openFolder();
  require(folder, 'This browser window has no disk space for sites. Use a normal window, or the desktop app.');
  const { quota = Infinity, usage = 0 } = (await navigator.storage.estimate?.()) ?? {};
  require(quota - usage >
    (disc.rvz ? 5.5e9 : 4e9), 'The conversion needs 6 GB of free disk space.');
  const iso = disc.rvz
    ? await expandDisc(disc, folder, (part) => report('Opening the RVZ', part * 3))
    : file;

  report('Loading the converter', 3);
  const engine = await load('engine/zeldatp.zip');
  const modules = Object.fromEntries(
    await Promise.all(
      [...PROGRAMS, 'forge_core', 'data_twilight'].map(async (name) => [
        name,
        await WebAssembly.compile(await load(`engine/${name}.wasm`)),
      ]),
    ),
  );
  const pool = new Pool(workers);
  try {
    await pool.all({ step: 'start', iso, engine, modules });
    const python = (name, ...args) => pool.ask(pool.workers[0], { step: 'call', name, args });
    report('Checking the disc', 4);
    const archives = await python('disc');

    const total = archives.reduce((sum, [, size]) => sum + size, 0);
    const small = ['looks', 'images', 'clouds', 'grass'];
    const made = await pool.run(
      [
        ...small.map((step, i) => ({
          weight: i ? 1 : total / 150,
          message: { step: 'small', name: step },
        })),
        ...archives.map(([name, size]) => ({ weight: size, message: { step: 'archive', name } })),
      ],
      (part) => report('Converting the models', 5 + 65 * part),
    );
    const screens = Object.assign({}, ...made.slice(0, small.length));
    const converted = made.slice(small.length);
    const banks = Object.assign({}, ...converted.map((one) => one.places));
    const byName = archives.map(([name], i) => [name, converted[i].rows]);
    byName.sort(([a], [b]) => (a < b ? -1 : 1));
    const rows = byName.flatMap(([, its]) => its);
    const sums = Object.fromEntries(
      forms(rows)
        .filter((form) => form.bank_key)
        .map((form) => [form.bank_key, form.native_sha256]),
    );

    // Distant models: every bank once, with the archive that shows it best.
    const owned = Object.entries(await python('level_steps', rows)).map(([name, its]) => {
      const places = Object.fromEntries(
        Object.keys(its).map((key) => [key + '.dna', banks[key + '.dna']]),
      );
      return {
        weight: Object.values(places).reduce((sum, place) => sum + place.size, 0),
        message: {
          step: 'levels',
          name,
          places,
          banks: Object.fromEntries(
            Object.entries(its).map(([key, one]) => [key, [...one, sums[key]]]),
          ),
        },
      };
    });
    owned.sort((a, b) => b.weight - a.weight);
    const levels = !owned.length
      ? []
      : await pool.run(owned, (part) => report('Preparing distant models', 70 + 8 * part));
    const packs = Object.assign({}, banks, ...levels.map((one) => one.places));

    // In groups, those of an archive together.
    const lines = !Object.keys(packs).length
      ? []
      : await python(
          'model_jobs',
          rows,
          Object.keys(packs).map((name) => name.slice(0, -4)),
        );
    const count = Math.max(1, Math.ceil(lines.length / (workers * 8)));
    const groups = [];
    for (let at = 0; at < lines.length; at += count) {
      const some = lines.slice(at, at + count);
      const places = Object.fromEntries(
        some.map((line) => line.split(' ')[0] + '.dna').map((name) => [name, packs[name]]),
      );
      groups.push({ weight: some.length, message: { step: 'cook', lines: some, places } });
    }
    const cooked = !groups.length
      ? []
      : await pool.run(groups, (part) =>
          report('Preparing the models for the console', 78 + 3 * part),
        );
    const models = Object.assign(
      {},
      ...converted.map((one) => one.packed),
      ...cooked.map((one) => one.places),
    );
    const plan = await python(
      'plan',
      rows,
      cooked.flatMap((one) => one.rows),
      Object.keys(screens),
    );
    pool.end();

    const mounts = [
      ...Object.entries(models).map(([name, place]) => ({ path: '/models/' + name, place })),
      ...Object.entries(screens).map(([name, place]) => ({ path: '/small/' + name, place })),
    ];
    const message = { iso, plan, mounts, output: OUTPUT, module: modules.data_twilight };
    report('Writing data.twilight', 81);
    await write({ ...message, mode: 'build' }, (megabytes) =>
      report('Writing data.twilight', 81 + (14 * megabytes) / 100),
    );
    report('Comparing it with your disc', 95);
    await write({ ...message, mode: 'check' }, () => {});
    return { file: await (await folder.getFileHandle(OUTPUT)).getFile() };
  } finally {
    pool.end();
  }
}
