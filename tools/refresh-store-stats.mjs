/** Read the stars and release downloads of every app in the forge.store catalog. Public metadata only. */
import { execFile } from 'node:child_process';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { promisify } from 'node:util';

const run = promisify(execFile);
const data = new URL('../public/data/', import.meta.url);
const target = new URL('store-stats.json', data);
const temp = new URL(target.href + '.tmp-' + process.pid);
const { apps } = JSON.parse(await readFile(new URL('forge-store-catalog.json', data)));
const previous = await readFile(target, 'utf8').then(JSON.parse, () => ({ repos: {} }));

async function api(path) {
  const { stdout } = await run('gh', ['api', path], {
    timeout: 30000,
    maxBuffer: 64 * 1024 * 1024,
  });
  return JSON.parse(stdout);
}

async function read(repo) {
  const { stargazers_count: stars } = await api('repos/' + repo);
  let downloads = 0;
  for (let page = 1; ; page++) {
    const releases = await api(`repos/${repo}/releases?per_page=100&page=${page}`);
    for (const release of releases)
      for (const asset of release.assets) downloads += asset.download_count;
    if (releases.length < 100) break;
  }
  if (!Number.isSafeInteger(stars) || !Number.isSafeInteger(downloads))
    throw Error('Incomplete numbers');
  return { stars, downloads };
}

const queue = [...new Set(apps.map((app) => app.repo).filter(Boolean))];
const total = queue.length;
const repos = {};
let failed = 0;
await Promise.all(
  Array.from({ length: 6 }, async () => {
    while (queue.length) {
      const repo = queue.shift();
      try {
        repos[repo] = await read(repo);
      } catch (error) {
        // A renamed or unreachable project keeps its last reading.
        failed += 1;
        console.warn(repo + ': ' + String(error.message).split('\n')[0]);
        if (previous.repos[repo]) repos[repo] = previous.repos[repo];
      }
    }
  }),
);
if (failed > total / 2) throw Error('Most readings failed; the previous numbers stay.');
const sorted = Object.fromEntries(Object.entries(repos).sort(([a], [b]) => a.localeCompare(b)));
try {
  await writeFile(
    temp,
    JSON.stringify({ checkedAt: new Date().toISOString(), repos: sorted }, null, 2) + '\n',
  );
  await rename(temp, target);
} finally {
  await rm(temp, { force: true });
}
console.log(`${Object.keys(sorted).length} of ${total} projects, ${failed} not reachable`);
