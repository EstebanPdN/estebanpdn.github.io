// Run the single-threaded packer against a read-only disc and a disk-backed output.
import { discFiles, expandDisc, require } from './disc.js';
import { mountBlob, mountHandle, openFolder } from './storage.js';
import create from './engine/wwconvert.mjs';

const PROGRAM = {
  GZLE01: '8d28bab68bb5078c38e43f29206f0bd01f7e7a67',
  GZLP01: '9395f87830261193a3872db4b69f580303f7c4d6',
};
const WRONG = 'Choose The Wind Waker for GameCube, revision 0, USA (GZLE01) or Europe (GZLP01).';

export async function digest(data) {
  const sum = await crypto.subtle.digest('SHA-1', data);
  return Array.from(new Uint8Array(sum), (b) => b.toString(16).padStart(2, '0')).join('');
}

function check(handle, id, count) {
  const bad = 'The browser could not verify data.waker. Check your free space and try again.';
  const read = (at, length) => {
    const data = new Uint8Array(length);
    require(handle.read(data, { at }) === length, bad);
    return new DataView(data.buffer);
  };
  const head = read(0, 64);
  const word = (at) => head.getUint32(at, true);
  const tag = new TextDecoder().decode(head.buffer);
  const rows = word(20);
  require(tag.startsWith('WW3DSDAT') &&
    word(8) === 1 &&
    tag.slice(12, 18) === id &&
    rows >= 3 &&
    rows <= 65535 &&
    word(24) === 64 &&
    word(32) === 64 + 12 * rows &&
    word(36) === 3 &&
    word(40) === count &&
    word(44) === handle.getSize() &&
    word(56) === 0x31524b57, bad);
  const table = read(64, 12 * rows);
  let sum = 2166136261;
  let files = 0;
  for (let i = 0; i < rows; i++) {
    const start = table.getUint32(12 * i + 4, true);
    const size = table.getUint32(12 * i + 8, true);
    sum = Math.imul(Math.imul(sum ^ start, 16777619) ^ size, 16777619) >>> 0;
    if (!(table.getUint32(12 * i, true) >>> 31)) {
      files++;
      require(start >= word(32) + word(28) &&
        !(start % 512) &&
        size > 0 &&
        start + size <= word(44), bad);
    }
    if (i === rows - 1) {
      const parts = read(start, 12);
      require(parts.getUint32(0, true) === 0x54525057 &&
        parts.getUint16(4, true) === 3 &&
        parts.getUint16(6, true) === (id === 'GZLP01' ? 60 : 56) &&
        parts.getUint32(8, true) === size, bad);
    }
  }
  require(sum === word(60) && files === count + 1, bad);
}

export async function convertWindWaker({ file, disc, report }) {
  report('Checking the disc', 0);
  const { id, dol, files } = await discFiles(disc, Object.keys(PROGRAM), WRONG);
  require(dol.size <= 16 << 20 &&
    (await digest(await disc.read(dol.offset, dol.size))) === PROGRAM[id], WRONG);
  const paths = new Set(files.filter((f) => f.size).map((f) => f.path));
  require(paths.has('/thpdemo/title_loop.thp') &&
    paths.has('/thpdemo/end_st_epilogue.thp'), 'Missing movies on the disc.');
  const folder = await openFolder();
  require(folder, 'Open a normal browser window with local storage, or use the desktop app.');
  const { quota = Infinity, usage = 0 } = (await navigator.storage.estimate?.()) ?? {};
  require(quota - usage > (disc.rvz ? 3.2e9 : 1.6e9), 'Free 1.6 GB for ISO or 3.2 GB for RVZ.');
  const iso = disc.rvz
    ? await expandDisc(disc, folder, (p) => report('Opening the RVZ', p * 5))
    : file;
  const region = id === 'GZLP01' ? 'PAL' : 'USA';
  const output = await folder.getFileHandle('data.waker', { create: true });
  const handle = await output.createSyncAccessHandle();
  try {
    handle.truncate(0);
    report('Preparing the ' + region + ' disc', 5);
    let line = '';
    let problem = '';
    const program = await create({
      preRun: [
        ({ FS }) => {
          mountBlob(FS, '/disc/game.iso', iso);
          mountHandle(FS, '/out/data.waker', handle);
        },
      ],
      stdout: () => {},
      stderr(code) {
        if (code !== 10 && code !== null) {
          line += String.fromCharCode(code);
          return;
        }
        const match = /^\s*(\d+) %/.exec(line);
        if (match) report('Converting the ' + region + ' disc', 5 + Number(match[1]) * 0.92);
        else if (line.trim()) problem = line.slice(0, 160);
        line = '';
      },
    });
    require(program.callMain(['pack', '/disc/game.iso', '/out/data.waker', '1']) === 0, problem ||
      'Could not create data.waker.');
    handle.flush();
    report('Checking data.waker', 98);
    check(handle, id, files.length);
  } finally {
    handle.close();
  }
  return { file: await output.getFile(), region };
}
