// Worms 3D: the European disc's files in one assets.worms, byte for byte the file
// that the desktop converter makes (worms_pack.py).
import { discFiles, require } from './disc.js';

const HEADER = 40;
const CHUNK = 4 << 20;
const SKIP = new Set(['createzip.bat', 'menutwkps2.xom', 'menutwkxbox.xom', 'menutwkbak.xom']);
const SIZE = 1048237800;
const SHA256 = '90e9b021856c274205329f937bcbe7358f6e4e8681be707ec72e55b5d93dc4ce';

const pathHash = (name) => {
  let value = 2166136261;
  for (let i = 0; i < name.length; i += 1) {
    value = Math.imul(value ^ name.charCodeAt(i), 16777619) >>> 0;
  }
  return value;
};
const latin = (text) => Uint8Array.from(text, (c) => c.charCodeAt(0));

export async function convertWorms({ disc, tools, sink, report }) {
  report('Checking the disc', 0);
  const { files, dol } = await discFiles(
    disc,
    ['GWMP8P'],
    'Choose the European Worms 3D GameCube disc (GWMP8P, revision 0).',
  );
  const payloads = files
    .filter((f) => !SKIP.has(f.path.split('/').pop().toLowerCase()))
    .map((f) => ({ name: f.path.slice(1).toLowerCase(), offset: f.offset, size: f.size }));
  payloads.push({ name: 'sys/main.dol', ...dol });
  for (const p of payloads) p.key = pathHash(p.name);
  payloads.sort((a, b) => a.key - b.key || (a.name < b.name ? -1 : 1));

  const entries = new DataView(new ArrayBuffer(payloads.length * 24));
  let names = '';
  let end = HEADER;
  payloads.forEach((p, i) => {
    p.start = Math.ceil(end / 64) * 64;
    entries.setUint32(i * 24, p.key, true);
    entries.setUint32(i * 24 + 4, names.length, true);
    entries.setBigUint64(i * 24 + 8, BigInt(p.start), true);
    entries.setUint32(i * 24 + 16, p.size, true);
    names += p.name + '\0';
    end = p.start + p.size;
  });
  require(end + entries.byteLength + names.length ===
    SIZE, 'The European disc files are incomplete or modified.');
  const header = new DataView(new ArrayBuffer(HEADER));
  new Uint8Array(header.buffer).set(latin('WORMSPK1'));
  header.setUint32(8, 1, true);
  header.setUint32(12, payloads.length, true);
  header.setBigUint64(16, BigInt(end), true);
  header.setUint32(24, entries.byteLength, true);
  header.setUint32(28, names.length, true);

  const sha = tools.sha256();
  let written = 0;
  const write = (data) => {
    sha.add(data);
    sink.write(data);
    written += data.length;
  };
  write(new Uint8Array(header.buffer));
  for (const p of payloads) {
    if (p.start > written) write(new Uint8Array(p.start - written));
    for (let at = 0; at < p.size; at += CHUNK) {
      write(await disc.read(p.offset + at, Math.min(CHUNK, p.size - at)));
      report('Packing the game files', Math.floor((99 * written) / SIZE));
    }
  }
  write(new Uint8Array(entries.buffer));
  write(latin(names));
  require(sha.hex() ===
    SHA256, 'The game data differs from the original European disc. Check your dump.');
  return { bytes: written, sha256: SHA256 };
}
