// Writes data.twilight, or reads it back and compares it with the disc, with the
// converter's own program (data_twilight.cpp), from files on the disk.
import create from './engine/data_twilight.mjs';
import { mountBlob, mountHandle, openFolder } from './storage.js';

self.onmessage = async ({ data: { mode, iso, plan, mounts, output, module } }) => {
  let handle = null;
  try {
    const folder = await openFolder();
    const file = await folder.getFileHandle(output, { create: true });
    handle = await file.createSyncAccessHandle();
    const opened = new Map();
    for (const { place } of mounts) {
      if (!opened.has(place.file)) {
        opened.set(place.file, await (await folder.getFileHandle(place.file)).getFile());
      }
    }
    const lines = { out: '', err: '' };
    const program = await create({
      instantiateWasm(imports, done) {
        const instance = new WebAssembly.Instance(module, imports);
        done(instance, module);
        return instance.exports;
      },
      preRun: [
        ({ FS }) => {
          FS.writeFile('/plan.txt', plan);
          mountBlob(FS, '/disc/game.iso', iso);
          for (const { path, place } of mounts) {
            mountBlob(FS, path, opened.get(place.file).slice(place.at, place.at + place.size));
          }
          mountHandle(FS, '/out/' + output, handle);
          FS.chdir('/out');
        },
      ],
      stdout(code) {
        if (code !== 10) return void (lines.out += String.fromCharCode(code ?? 0));
        const megabytes = /^progress (\d+)$/.exec(lines.out);
        lines.out = '';
        if (megabytes) self.postMessage({ megabytes: Number(megabytes[1]) });
      },
      stderr: (code) => (lines.err += String.fromCharCode(code ?? 0)),
    });
    if (
      program.callMain([mode, '/plan.txt', output, '1', ...(mode === 'build' ? ['32'] : [])]) !== 0
    ) {
      throw new Error(lines.err.trim() || 'The writer stopped.');
    }
    handle.flush();
    self.postMessage({ result: handle.getSize() });
  } catch (error) {
    self.postMessage({ error: String(error?.message ?? error) });
  } finally {
    handle?.close();
  }
};
