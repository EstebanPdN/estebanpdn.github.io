// Mario Kart 64: the desktop converter's extractor (Torch), compiled to WebAssembly.
import { require } from './disc.js';
import { zipEntries, zipRead } from './zip.js';

const SIZE = 12 << 20;
const ROM = '579c48e211ae952530ffc8738709f078d5dd215e';
// SHA-256 of the archive's list of names, CRCs and sizes, as the desktop extractor makes it.
const CONTENTS = 'e8b2bbebd9e1840786ecb88e2081472ed16896c6f07eb91b63fe1d61050493fe';
const ORDERS = { 0x80371240: 1, 0x37804012: 2, 0x40123780: 4 };

const hex = (buffer) =>
  Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');

/** The ROM in the N64's own byte order (.z64). */
export async function normalizeRom(file) {
  require(file.size === SIZE, 'Choose an unmodified 12 MB USA Mario Kart 64 ROM.');
  const source = new Uint8Array(await file.arrayBuffer());
  const order = ORDERS[new DataView(source.buffer).getUint32(0)];
  require(order, 'This file is not a Nintendo 64 ROM.');
  // This buffer is private to the worker. Normalize in place.
  const rom = source;
  if (order !== 1) {
    for (let at = 0; at < SIZE; at += order) {
      for (let i = 0; i < order / 2; i++) {
        const j = at + order - i - 1;
        const saved = rom[j];
        rom[j] = rom[at + i];
        rom[at + i] = saved;
      }
    }
  }
  require(hex(await crypto.subtle.digest('SHA-1', rom)) ===
    ROM, 'An unmodified USA Mario Kart 64 ROM is needed. Japanese, European and modified ROMs do not work.');
  return { rom, swapped: order !== 1 };
}

export async function convertMarioKart({ file, load, sink, report }) {
  report('Checking the ROM', 0);
  const { rom, swapped } = await normalizeRom(file);
  report('Loading the converter', 2);
  const [metadata, wasmBinary, { default: create }] = await Promise.all([
    load('engine/mk64-metadata.zip'),
    load('engine/mk64-extract.wasm'),
    import('./engine/mk64-extract.js'),
  ]);
  const files = zipEntries(metadata).filter((entry) => !entry.name.endsWith('/'));
  const total = files.filter((entry) => /^yamls\/.*\.ya?ml$/.test(entry.name)).length;
  const recent = [];
  let done = 0;
  const line = (text) => {
    if (text.startsWith('MK64_PROGRESS')) {
      done += 1;
      report('Preparing your game', 5 + Math.min(85, Math.floor((85 * done) / total)));
    } else {
      recent.push(text);
      if (recent.length > 12) recent.shift();
    }
  };
  const program = await create({ wasmBinary, print: line, printErr: line });
  const { FS } = program;
  FS.mkdirTree('/w');
  FS.chdir('/w');
  for (const entry of files) {
    const path = '/w/metadata/' + entry.name;
    FS.mkdirTree(path.slice(0, path.lastIndexOf('/')));
    FS.writeFile(path, await zipRead(metadata, entry));
  }
  FS.writeFile('/w/input.z64', rom);
  let code;
  try {
    code = program.callMain(['input.z64', 'metadata', 'output']);
  } catch (error) {
    recent.push(String(error?.message ?? error));
    code = 1;
  }
  require(!code, 'The extractor could not finish. ' + recent.slice(-2).join(' '));
  report('Checking the game data', 92);
  const archive = FS.readFile('/w/output/mk64.o2r');
  const list = zipEntries(archive).map(
    (e) => `${e.name} ${e.crc.toString(16).padStart(8, '0')} ${e.size}`,
  );
  const sum = hex(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(list.sort().join('\n'))),
  );
  require(sum === CONTENTS, 'The game data came out incomplete. Convert the ROM again.');
  sink.write(archive);
  return { extra: swapped ? { name: 'mk64.z64', file: new Blob([rom]) } : null };
}
