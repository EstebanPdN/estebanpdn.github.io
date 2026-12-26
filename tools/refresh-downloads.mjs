/** Refresh the local static fallback with public metadata only. No asset downloads or pushes. */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { writeFile, rename, rm } from 'node:fs/promises';
import {
  portIds,
  ports,
  readReleases,
  summarize,
} from '../src/features/downloads/download-data.mjs';

const run = promisify(execFile);
const target = new URL('../public/data/port-downloads.json', import.meta.url);
const temp = new URL(target.href + '.tmp-' + process.pid);
const records = {};
for (const id of portIds) {
  records[id] = await readReleases(id, async (path) => {
    const response = await run('gh', ['api', path], {
      timeout: 30000,
      maxBuffer: 16 * 1024 * 1024,
    });
    return JSON.parse(response.stdout);
  });
  console.log(ports[id].name, records[id].versions.length, 'releases');
}
// A partial API failure must never replace a complete snapshot.
try {
  await writeFile(temp, JSON.stringify(records, null, 2) + '\n');
  await rename(temp, target);
} finally {
  await rm(temp, { force: true });
}
console.log(summarize(records).counts);
