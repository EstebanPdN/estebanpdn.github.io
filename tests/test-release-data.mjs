import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { ports } from '../src/features/downloads/download-data.mjs';
import { selectReleases, updateCatalog } from '../tools/release-data.mjs';

const build = (tag, prerelease = false, name = 'game.cia') => ({
  tag,
  prerelease,
  files: [{ name, size: 1234, count: 0 }],
  publishedAt: '2026-12-26T07:24:59Z',
});
test('stable releases use numeric tags and uploaded files, independent of API order', () => {
  const result = selectReleases('example', [
    build('v1.9'),
    build('v1.10', false, 'New 3DS.cia'),
    build('v2.0', true),
    build('v2.1-E3', true),
    build('beta-10', true),
    build('v2.1-E2', true),
    build('v3.0', false, 'QR.png'),
    { ...build('v4.0'), draft: true },
    build('v5.0-rc1'),
  ]);
  assert.equal(result.stable.version, 'v1.10');
  assert.equal(
    result.stable.cia,
    'https://github.com/EstebanPdN/example/releases/download/v1.10/New%203DS.cia',
  );
  assert.equal(result.experimental.version, 'v2.1-E3');
  assert.equal(result.beta, undefined);
  const catalog = { apps: [{ repo: 'EstebanPdN/example' }] };
  updateCatalog(catalog, 'example', result.stable);
  assert.deepEqual(catalog.apps[0].release, { tag: 'v1.10', date: '2026-12-26' });
  assert.equal(catalog.apps[0].download_bytes, 1234);
});
test('betas stay separate and incomplete releases cannot become public', () => {
  const result = selectReleases('example', [build('beta-02', true), build('beta-11', true)]);
  assert.equal(result.stable, null);
  assert.equal(result.beta.version, 'beta-11');
  assert.throws(() =>
    selectReleases('example', [build('v2.0-E1', true), build('v1.0', false, 'README.txt')]),
  );
});
test('the generated registry, download data and store agree for every port', () => {
  const data = (name) =>
    JSON.parse(readFileSync(new URL('../dist/data/' + name + '.json', import.meta.url)));
  const registry = data('port-releases').ports;
  const snapshot = data('port-downloads');
  const catalog = data('forge-store-catalog');
  for (const [id, { repo }] of Object.entries(ports)) {
    const { page, ...channels } = registry[id];
    assert.deepEqual(channels, selectReleases(repo, snapshot[id].versions));
    const app = catalog.apps.find((a) => a.repo === 'EstebanPdN/' + repo);
    if (app) assert.equal(app.release.tag, (channels.stable || channels.beta).version);
  }
});

test('a later Twilight Princess build changes the guide, history and scannable CIA together', async () => {
  const { execFileSync } = await import('node:child_process');
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { PNG } = await import('pngjs');
  const { default: jsQR } = await import('jsqr');
  const root = mkdtempSync(join(tmpdir(), 'forge-releases-'));
  try {
    const output = join(root, 'public');
    const data = join(output, 'data');
    mkdirSync(data, { recursive: true });
    const registry = JSON.parse(readFileSync('public/data/port-releases.json'));
    const snapshot = JSON.parse(readFileSync('public/data/port-downloads.json'));
    const version = 'v999.10';
    snapshot.dusklight.versions.unshift(build(version, false, 'Twilight-new.cia'));
    registry.ports.dusklight = selectReleases(ports.dusklight.repo, snapshot.dusklight.versions);
    writeFileSync(join(data, 'port-releases.json'), JSON.stringify(registry));
    writeFileSync(join(data, 'port-downloads.json'), JSON.stringify(snapshot));
    execFileSync(process.execPath, ['tools/build-qr.mjs', output]);
    const guide = execFileSync(
      'python3',
      [
        '-c',
        `
import sys
from pathlib import Path
sys.path.insert(0,'tools')
from port_releases import render_release_metadata
print(render_release_metadata(Path('src/pages/twilight-princess-3d.html').read_text(),sys.argv[1]))
`,
        root,
      ],
      { encoding: 'utf8' },
    );
    const url =
      'https://github.com/EstebanPdN/twilight-princess-3d/releases/download/' +
      version +
      '/Twilight-new.cia';
    const qr = 'install-qr/dusklight-' + version + '.png';
    assert.ok(guide.includes('Download ' + version) && guide.includes('Install ' + version));
    assert.ok(guide.includes('href="' + url + '"') && guide.includes('src="' + qr + '"'));
    assert.ok(guide.includes('<li class="is-current"><strong>' + version + '</strong>'));
    assert.equal(guide.match(/class="is-current"/g).length, 1);
    assert.ok(guide.includes('v1.1 averaged 57 FPS'));
    const { data: pixels, width, height } = PNG.sync.read(readFileSync(join(output, qr)));
    assert.deepEqual([width, height], [490, 490]);
    assert.equal(jsQR(new Uint8ClampedArray(pixels), width, height).data, url);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
