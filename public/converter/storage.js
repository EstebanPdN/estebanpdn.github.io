// Working files on the visitor's own disk (the browser's private folder for this site).
// Without that folder, as in some private windows, small results stay in memory.

const FOLDER = 'forge-converter';

export async function openFolder() {
  try {
    const root = await navigator.storage.getDirectory();
    return await root.getDirectoryHandle(FOLDER, { create: true });
  } catch {
    return null;
  }
}

export async function clearFolder() {
  try {
    const root = await navigator.storage.getDirectory();
    await root.removeEntry(FOLDER, { recursive: true });
  } catch {
    // Nothing was there, or this browser has no such folder.
  }
}

/** A file to write from start to end. finish() gives it back as a File or Blob. */
export async function createSink(folder, name) {
  let handle = null;
  let file = null;
  try {
    file = await folder.getFileHandle(name, { create: true });
    handle = await file.createSyncAccessHandle();
    handle.truncate(0);
  } catch {
    handle = null;
  }
  const parts = [];
  let size = 0;
  return {
    onDisk: Boolean(handle),
    get size() {
      return size;
    },
    write(data) {
      if (handle) {
        let done = 0;
        while (done < data.length) {
          const count = handle.write(data.subarray(done), { at: size + done });
          if (!count) throw new Error('There is not enough free disk space.');
          done += count;
        }
      } else parts.push(new Blob([data]));
      size += data.length;
    },
    async finish() {
      if (!handle) return new Blob(parts);
      handle.flush();
      handle.close();
      return file.getFile();
    },
  };
}

const READ_AHEAD = 1 << 18;

/** Shows a Blob as a file of an Emscripten file system, read when it is asked for. */
export function mountBlob(FS, path, blob) {
  const slash = path.lastIndexOf('/');
  FS.mkdirTree(path.slice(0, slash) || '/');
  const node = FS.createFile(path.slice(0, slash) || '/', path.slice(slash + 1), {}, true, false);
  const reader = new FileReaderSync();
  // Thousands of small packed models can be mounted at once. Never cache a page per file.
  const cache = !path.startsWith('/models/');
  let held = new Uint8Array(0);
  let heldAt = 0;
  const bytes = (at, count) => new Uint8Array(reader.readAsArrayBuffer(blob.slice(at, at + count)));
  node.usedBytes = blob.size;
  node.stream_ops = {
    ...node.stream_ops,
    read(_, buffer, offset, length, position) {
      const count = Math.min(length, blob.size - position);
      if (count <= 0) return 0;
      if (!cache || count >= READ_AHEAD) {
        buffer.set(bytes(position, count), offset);
        return count;
      }
      if (position < heldAt || position + count > heldAt + held.length) {
        held = bytes(position, READ_AHEAD);
        heldAt = position;
      }
      buffer.set(held.subarray(position - heldAt, position - heldAt + count), offset);
      return count;
    },
    write() {
      throw new Error('This file is only for reading.');
    },
  };
  return node;
}

/** Shows an open access handle as a file that a program writes and reads back. */
export function mountHandle(FS, path, handle) {
  const slash = path.lastIndexOf('/');
  FS.mkdirTree(path.slice(0, slash));
  const node = FS.createFile(path.slice(0, slash), path.slice(slash + 1), {}, true, true);
  Object.defineProperty(node, 'usedBytes', {
    get: () => handle.getSize(),
    set: (size) => handle.truncate(size),
  });
  // Copies: a view of a program's growing memory is not always taken.
  node.stream_ops = {
    ...node.stream_ops,
    read(_, buffer, offset, length, position) {
      const data = new Uint8Array(length);
      const count = handle.read(data, { at: position });
      buffer.set(data.subarray(0, count), offset);
      return count;
    },
    write(_, buffer, offset, length, position) {
      const count = handle.write(new Uint8Array(buffer.subarray(offset, offset + length)), {
        at: position,
      });
      if (count !== length) throw new Error('There is not enough free disk space.');
      return count;
    },
  };
  node.node_ops = {
    ...node.node_ops,
    setattr(at, attributes) {
      if (attributes.size !== undefined) handle.truncate(attributes.size);
    },
  };
  return node;
}
