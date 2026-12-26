// Reads the ZIP files of the converter: its own parts and Mario Kart 64's archive.

export function zipEntries(data) {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let end = data.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < 0) throw new Error('Not a ZIP file.');
  const count = view.getUint16(end + 10, true);
  const text = new TextDecoder();
  const entries = [];
  let at = view.getUint32(end + 16, true);
  for (let i = 0; i < count; i += 1) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new Error('Damaged ZIP file.');
    const names = view.getUint16(at + 28, true);
    entries.push({
      name: text.decode(data.subarray(at + 46, at + 46 + names)),
      method: view.getUint16(at + 10, true),
      crc: view.getUint32(at + 16, true),
      stored: view.getUint32(at + 20, true),
      size: view.getUint32(at + 24, true),
      at: view.getUint32(at + 42, true),
    });
    at += 46 + names + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return entries;
}

export async function zipRead(data, entry) {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const start =
    entry.at + 30 + view.getUint16(entry.at + 26, true) + view.getUint16(entry.at + 28, true);
  const stored = data.subarray(start, start + entry.stored);
  if (!entry.method) return stored;
  const stream = new Blob([stored]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
