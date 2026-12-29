import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { ports } from '../src/features/downloads/download-data.mjs';
import { selectReleases, updateCatalog } from './release-data.mjs';

const data = new URL('../public/data/', import.meta.url);
const read = (name) => JSON.parse(readFileSync(new URL(name, data)));
const write = (name, value) =>
  writeFileSync(new URL(name, data), JSON.stringify(value, null, 2) + '\n');
const snapshot = read('port-downloads.json');
const registry = read('port-releases.json');
const catalog = read('forge-store-catalog.json');
for (const [id, { repo }] of Object.entries(ports)) {
  const channels = selectReleases(repo, snapshot[id].versions);
  const release = channels.stable || channels.beta;
  if (['dusklight', 'windwaker', 'sm64ds', 'doom'].includes(id) && !release.cia)
    throw Error('Expected one public CIA for ' + repo);
  const previous = registry.ports[id];
  if (previous?.stable && !channels.stable) throw Error('Missing stable release for ' + repo);
  registry.ports[id] = { page: previous?.page, ...channels };
  updateCatalog(catalog, repo, release);
  console.log(repo, release.version);
}
const converter = JSON.parse(
  execFileSync('gh', ['api', 'repos/EstebanPdN/forge-3ds-converter/releases/latest'], {
    timeout: 30000,
  }),
);
if (converter.draft || converter.prerelease || !/^v\d+(?:\.\d+)+$/.test(converter.tag_name))
  throw Error('Invalid forge.converter release');
registry.converter = converter.tag_name;
registry.verified_at = new Date().toISOString().slice(0, 10);
write('port-releases.json', registry);
write('forge-store-catalog.json', catalog);
