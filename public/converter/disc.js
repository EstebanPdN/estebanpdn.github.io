// GameCube disc images read on the visitor's own computer. openDisc(blob) gives
// { size, read(offset, size) } for an ISO or an RVZ; nothing is sent anywhere.
const HEADER_BYTES = 0x128;
const MAX_DISC = 1459978240;

export class ConvertError extends Error {}
export function require(test, message) {
  if (!test) throw new ConvertError(message);
}

const bytesOf = async (blob, offset, size) => {
  require(offset >= 0 && size >= 0 && offset + size <= blob.size, 'The file is incomplete.');
  return new Uint8Array(await blob.slice(offset, offset + size).arrayBuffer());
};

/** The helpers of disc.wasm (tools/converter-web/disc/disc.c). */
export async function loadTools(wasm) {
  const { instance } = await WebAssembly.instantiate(wasm, {
    env: { emscripten_notify_memory_growth() {} },
  });
  const x = instance.exports;
  x._initialize();
  const view = (at, size) => new Uint8Array(x.memory.buffer, at, size);
  const held = new Map();
  const room = (name, size) => {
    const old = held.get(name);
    if (old && old.size >= size) return old.at;
    if (old) x.free(old.at);
    const at = x.malloc(size);
    if (!at) throw new Error('Not enough memory.');
    held.set(name, { at, size });
    return at;
  };
  const put = (name, data) => {
    const at = room(name, Math.max(1, data.length));
    view(at, data.length).set(data);
    return at;
  };
  return {
    /** Expands a Zstandard frame of at most `limit` bytes. */
    unzstd(data, limit) {
      const from = put('in', data);
      const to = room('zstd', limit);
      const size = x.unzstd(from, data.length, to, limit);
      require(size >= 0, 'The RVZ file is damaged.');
      return view(to, size).slice();
    },
    /** Expands RVZ packing, with the disc's padding made again from its seed. */
    unpack(data, size, disc) {
      const from = put('in', data);
      const to = room('pack', size);
      require(x.unpack(from, data.length, to, size, disc % 0x8000) ===
        size, 'The RVZ file is damaged.');
      return view(to, size).slice();
    },
    sha256() {
      const state = x.shaNew();
      return {
        add(data) {
          for (let at = 0; at < data.length; at += 1 << 20) {
            const part = data.subarray(at, at + (1 << 20));
            x.shaAdd(state, put('sha', part), part.length);
          }
        },
        hex() {
          const out = room('digest', 32);
          x.shaEnd(state, out);
          return Array.from(view(out, 32), (b) => b.toString(16).padStart(2, '0')).join('');
        },
      };
    },
  };
}

async function openRvz(file, tools, workers) {
  const bad = 'The RVZ file is damaged.';
  const head = await bytesOf(file, 0, HEADER_BYTES);
  const h = new DataView(head.buffer);
  const u64 = (view, at) => Number(view.getBigUint64(at));
  const size = u64(h, 0x24);
  require(size >= 0x440 && size <= MAX_DISC, 'This is not a GameCube disc image.');
  require(u64(h, 0x2c) === file.size, 'The RVZ file is incomplete.');
  require(h.getUint32(0x48) === 1, 'This is not a GameCube disc image.');
  const method = h.getUint32(0x4c);
  require(method === 0 ||
    method ===
      5, 'This RVZ uses an uncommon compression. Save it again in Dolphin as RVZ with Zstandard, or as ISO.');
  const chunk = h.getUint32(0x54);
  require(chunk >= 0x8000 && chunk <= 0x200000 && chunk % 0x8000 === 0, bad);
  const table = async (at, count, entry, stored) => {
    require(count <= 1 << 20 && stored <= 1 << 26, bad);
    const raw = await bytesOf(file, at, stored);
    const data = method ? tools.unzstd(raw, count * entry) : raw;
    require(data.length >= count * entry, bad);
    return new DataView(data.buffer, data.byteOffset, data.length);
  };
  const raws = h.getUint32(0xfc);
  const groups = h.getUint32(0x10c);
  const rawTable = await table(u64(h, 0x100), raws, 24, h.getUint32(0x108));
  const groupTable = await table(u64(h, 0x110), groups, 12, h.getUint32(0x118));
  const areas = [];
  for (let i = 0; i < raws; i += 1) {
    const start = u64(rawTable, i * 24);
    const skipped = start % 0x8000;
    areas.push({
      start: start - skipped,
      end: start + u64(rawTable, i * 24 + 8),
      first: rawTable.getUint32(i * 24 + 16),
      count: rawTable.getUint32(i * 24 + 20),
    });
  }
  const cache = new Map();
  const group = async (area, index) => {
    const id = area.first + index;
    const known = cache.get(id);
    if (known) return known;
    require(index < area.count && id < groups, bad);
    const start = area.start + index * chunk;
    const want = Math.min(chunk, area.end - start);
    const flagged = groupTable.getUint32(id * 12 + 4);
    const stored = flagged & 0x7fffffff;
    const packed = groupTable.getUint32(id * 12 + 8);
    require(packed <= chunk * 2, bad);
    let data;
    if (!stored) data = new Uint8Array(want);
    else {
      require(stored <= chunk * 2, bad);
      data = await bytesOf(file, groupTable.getUint32(id * 12) * 4, stored);
      if (flagged >>> 31) data = tools.unzstd(data, packed || chunk);
      if (packed) data = tools.unpack(data.subarray(0, packed), want, start);
      require(data.length >= want, bad);
    }
    cache.set(id, data);
    if (cache.size > (workers === 1 ? 2 : 8)) cache.delete(cache.keys().next().value);
    return data;
  };
  return {
    size,
    async read(offset, length) {
      require(offset >= 0 && length >= 0 && offset + length <= size, 'The disc is incomplete.');
      const out = new Uint8Array(length);
      let done = 0;
      while (done < length) {
        const at = offset + done;
        if (at < 0x80) {
          const part = head.subarray(0x58 + at, 0x58 + Math.min(0x80, offset + length));
          out.set(part, done);
          done += part.length;
          continue;
        }
        const area = areas.find((a) => at >= a.start && at < a.end);
        require(area, bad);
        const index = Math.floor((at - area.start) / chunk);
        const data = await group(area, index);
        const from = at - area.start - index * chunk;
        const limit = Math.min(chunk, area.end - area.start - index * chunk);
        const part = data.subarray(from, Math.min(limit, from + length - done));
        out.set(part, done);
        done += part.length;
      }
      return out;
    },
  };
}

export async function openDisc(file, tools, workers) {
  require(file.size >= HEADER_BYTES, 'This is not a GameCube disc image.');
  const magic = await bytesOf(file, 0, 4);
  if (magic[0] === 0x52 && magic[1] === 0x56 && magic[2] === 0x5a && magic[3] === 1) {
    return { ...(await openRvz(file, tools, workers)), rvz: true };
  }
  return { size: file.size, read: (offset, size) => bytesOf(file, offset, size), rvz: false };
}

/** The disc's files in FST order, with the extent of its program. The same checks as the desktop converter. */
export async function discFiles(disc, ids, wrongDisc) {
  const fits = (offset, size) => offset <= disc.size && size <= disc.size - offset;
  require(disc.size >= 0x440 && disc.size <= 0x7fffffff, wrongDisc);
  const header = await disc.read(0, 0x440);
  const h = new DataView(header.buffer);
  const id = String.fromCharCode(...header.subarray(0, 6));
  require(ids.includes(id) &&
    !header[6] &&
    !header[7] &&
    h.getUint32(0x1c) === 0xc2339f3d, wrongDisc);
  const [dol, fst, fstSize] = [0x420, 0x424, 0x428].map((at) => h.getUint32(at));
  const damaged = 'The disc image is damaged.';
  require(dol >= 0x440 &&
    fst >= 0x440 &&
    fstSize >= 12 &&
    fstSize <= 4 << 20 &&
    fits(dol, 256) &&
    fits(fst, fstSize), damaged);
  const exe = new DataView((await disc.read(dol, 256)).buffer);
  let dolSize = 256;
  for (let i = 0; i < 18; i += 1) {
    const offset = exe.getUint32(i * 4);
    const size = exe.getUint32(0x90 + i * 4);
    if (!size) continue;
    require(offset >= 256 && fits(dol + offset, size), damaged);
    dolSize = Math.max(dolSize, offset + size);
  }
  const data = await disc.read(fst, fstSize);
  const f = new DataView(data.buffer);
  const count = f.getUint32(8);
  require(f.getUint32(0) === 0x01000000 &&
    count >= 1 &&
    count <= 65536 &&
    count * 12 <= fstSize, damaged);
  const stack = [{ index: 0, end: count, path: '' }];
  const files = [];
  for (let i = 1; i < count; i += 1) {
    while (stack.length > 1 && i === stack.at(-1).end) stack.pop();
    const word = f.getUint32(i * 12);
    const offset = f.getUint32(i * 12 + 4);
    const size = f.getUint32(i * 12 + 8);
    const start = count * 12 + (word & 0xffffff);
    const end = data.indexOf(0, start);
    require(word >>> 24 <= 1 && start < fstSize && end > start && end - start < 256, damaged);
    const path = stack.at(-1).path + '/' + String.fromCharCode(...data.subarray(start, end));
    if (word >>> 24) {
      require(offset === stack.at(-1).index &&
        size > i &&
        size <= stack.at(-1).end &&
        stack.length < 64, damaged);
      stack.push({ index: i, end: size, path });
    } else {
      require(fits(offset, size), damaged);
      files.push({ path, offset, size });
    }
  }
  return { id, files, dol: { offset: dol, size: dolSize } };
}

/** Writes the whole disc of an RVZ as a plain image in the working folder. */
export async function expandDisc(disc, folder, progress) {
  const { createSink } = await import('./storage.js');
  const sink = await createSink(folder, 'disc.iso');
  require(sink.onDisk, 'This browser gave no space on the disk. Use an ISO, or the desktop app.');
  const step = 2 << 20;
  for (let at = 0; at < disc.size; at += step) {
    sink.write(await disc.read(at, Math.min(step, disc.size - at)));
    progress(Math.min(1, (at + step) / disc.size));
  }
  return sink.finish();
}
