// One of the workers that convert Twilight Princess (twilight.js): a Python and the
// converter's programs. What it makes goes to a file on disk; the page gets its place.
import { programBridge, pythonReason, startPython } from './python.js';
import { createSink, mountBlob, openFolder } from './storage.js';

const PROGRAMS = [
  'decode',
  'inspect',
  'etc-encoder',
  'mesh_levels',
  'cook_models',
  'image_bank_build',
];
import createCore from './engine/forge_core.mjs';
let py;
let callPython;

// The C++ library owns its reply until the next call. Copy once directly into Python.
async function openCore(module) {
  const lib = await createCore({
    instantiateWasm(imports, done) {
      const instance = new WebAssembly.Instance(module, imports);
      done(instance, module);
      return instance.exports;
    },
  });
  const result = lib._malloc(4);
  return (what, input) => {
    const buffer = input.getBuffer('u8');
    let at = 0;
    try {
      const n = buffer.data.byteLength;
      at = lib._malloc(n || 1);
      if (!at) throw new Error('Not enough memory. Close other tabs and try again, or use the desktop app.');
      lib.HEAPU8.set(buffer.data, at);
      const length = Number(lib._forge_call(what, at, BigInt(n), result));
      if (length < 0) return undefined;
      const start = new DataView(lib.HEAPU8.buffer).getUint32(result, true);
      return lib.HEAPU8.subarray(start, start + length);
    } finally {
      lib._free(at);
      buffer.release();
    }
  };
}
let folder;
let index;
let sink = null;
let opened = 0;
const stored = new Set();
const files = new Map();

const call = (step, ...args) => JSON.parse(callPython(step, JSON.stringify(args)));

/** Moves files of a folder of Python to the disk. {name: place} */
async function store(path, wanted = () => true) {
  const places = {};
  for (const name of py.FS.readdir(path)) {
    if (name === '.' || name === '..') continue;
    const id = path + '/' + name;
    if (wanted(name) && !stored.has(id)) {
      if (!sink) {
        const file = `part-${index}-${opened++}`;
        sink = { file, ...(await createSink(folder, file)) };
        if (!sink.onDisk) throw new Error('This browser gave no space on the disk.');
      }
      const data = py.FS.readFile(id);
      places[name] = { file: sink.file, at: sink.written ?? 0, size: data.length };
      sink.write(data);
      sink.written = places[name].at + data.length;
      stored.add(id);
    }
    py.FS.unlink(id);
  }
  return places;
}

/** Brings stored files to a folder of Python: {name: place}. */
async function fetchFiles(path, places) {
  for (const [name, place] of Object.entries(places)) {
    if (!files.has(place.file)) {
      files.set(place.file, await (await folder.getFileHandle(place.file)).getFile());
    }
    const part = files.get(place.file).slice(place.at, place.at + place.size);
    py.FS.writeFile(path + '/' + name, new Uint8Array(await part.arrayBuffer()));
  }
}
const drop = (path) => {
  for (const name of py.FS.readdir(path))
    if (!name.startsWith('.')) py.FS.unlink(path + '/' + name);
};

const steps = {
  async start({ iso, engine, modules, number }) {
    index = number;
    folder = await openFolder();
    py = await startPython(engine);
    const programs = {};
    for (const name of PROGRAMS) {
      const { default: factory } = await import(`./engine/${name}.mjs`);
      programs[name] = { factory, module: modules[name] };
    }
    mountBlob(py.FS, '/disc/game.iso', iso);
    py.FS.mkdirTree('/w');
    self.forgeCore = await openCore(modules.forge_core);
    self.forgeBridge = await programBridge(py, programs, ['/w', '/disc']);
    py.runPython(`
import forge_twilight, js
from pyodide.ffi import to_js
def core(what, data):
    reply = js.forgeCore(what, data)
    return None if reply is None else reply.to_bytes()
forge_twilight.start('/engine', lambda name, argv, data, cwd: js.forgeBridge(name, argv, to_js(data), cwd), core)
forge_call = forge_twilight.call
`);
    callPython = py.globals.get('forge_call');
  },
  call: ({ name, args }) => call(name, ...args),
  async small({ name }) {
    call('small', name);
    return store('/w/small');
  },
  async archive({ name }) {
    const rows = call('archive', name);
    return { rows, places: await store('/w/banks'), packed: await store('/w/ready') };
  },
  async levels({ name, banks, places }) {
    await fetchFiles('/w/bare', places);
    const rows = call('levels', name, banks);
    drop('/w/bare');
    return { rows, places: await store('/w/levels') };
  },
  async cook({ lines, places }) {
    await fetchFiles('/w/packs', places);
    const rows = call('cook', lines);
    drop('/w/packs');
    return { rows, places: await store('/w/models') };
  },
  /** The end of a phase: other workers may read this one's file. */
  async finish() {
    if (sink) await sink.finish();
    sink = null;
  },
};

self.onmessage = async ({ data: { step, ...given } }) => {
  try {
    self.postMessage({ result: await steps[step](given) });
  } catch (error) {
    self.postMessage({
      error: pythonReason(error),
      detail: String(error?.stack ?? error).slice(-3000),
    });
  }
};
