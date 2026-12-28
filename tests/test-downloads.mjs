import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  createDownloads,
  portIds,
  ports,
  ranked,
  readReleases,
  refreshMs,
  summarize,
} from '../src/features/downloads/download-data.mjs';

const file = (name, download_count) => ({ name, download_count, state: 'uploaded' });
const release = (id, assets) => ({
  id,
  tag_name: 'v' + id,
  prerelease: false,
  draft: false,
  assets,
});
const read = (rows) => readReleases('doom', async () => rows);
const snapshot = JSON.parse(
  readFileSync(new URL('../public/data/port-downloads.json', import.meta.url)),
);
test('the included snapshot matches every public page and counts each asset once', () => {
  const registry = JSON.parse(
    readFileSync(new URL('../public/data/port-releases.json', import.meta.url)),
  );
  assert.deepEqual(Object.keys(snapshot).sort(), [...portIds].sort());
  assert.deepEqual(
    [...portIds].sort(),
    [
      ...Object.keys(registry.ports).filter(
        (id) => registry.ports[id].stable || registry.ports[id].beta,
      ),
      'mutiny',
    ].sort(),
  );
  const { projects, counts } = summarize(snapshot);
  assert.equal(new Set(portIds.map((id) => ports[id].repo)).size, portIds.length);
  for (const { id, counts: c } of projects) {
    const port = registry.ports[id];
    if (port?.stable) assert.ok(port.stable.url.includes('/' + ports[id].repo + '/releases/'));
    assert.ok(
      readFileSync(
        new URL(
          '../public/' +
            (ports[id].iconPath ?? 'assets/forge-store/icons/' + ports[id].icon + '.webp'),
          import.meta.url,
        ),
      ).length,
    );
    assert.equal(c.game, c.cia + c['3dsx'] + c.zip);
    assert.equal(c.all, c.game + c.qr + c.other);
  }
  const direct = Object.values(snapshot)
    .flatMap((x) => x.versions.flatMap((v) => v.files))
    .reduce((sum, f) => sum + f.count, 0);
  assert.equal(counts.all, direct);
});
test('includes public betas, FBI image files and ancillary files without adding a store multiplier', async () => {
  const first = release(1, [
    file('game.cia', 8),
    file('game.3DSX', 2),
    file('SHA256SUMS.txt', 5),
    file('QR-1.png', 30),
  ]);
  const second = {
    ...release(2, [
      file('legend-of-doom-3ds-v2.0.zip', 15),
      file('test-debug.zip', 2),
      file('art.png', 3),
      file('2-QR.png', 1),
    ]),
    prerelease: true,
  };
  const record = await read([first, second, first, { ...first, id: 3, draft: true }]);
  const { counts, versions } = summarize({ doom: record });
  assert.equal(versions.length, 2);
  assert.deepEqual(counts, { all: 66, game: 25, cia: 8, '3dsx': 2, zip: 15, qr: 31, other: 10 });
  assert.equal(ranked(versions, 'all')[0].tag, 'v1');
  assert.equal(ranked(versions, 'game')[0].tag, 'v2');
  assert.ok(versions[1].prerelease);
  assert.equal(versions[0].files[0].count, 8);
});
test('paginates and rejects partial or malformed readings, including invalid counts', async () => {
  const first = Array.from({ length: 100 }, (_, i) => release(i, [file('game.cia', 1)]));
  const data = await readReleases('alttp', async (url) =>
    url.endsWith('page=1') ? first : [first[99], release(100, [file('game.cia', 0)])],
  );
  assert.equal(data.versions.length, 101);
  await assert.rejects(read(first), /Repeated/);
  for (const value of [
    null,
    [],
    [release(1, [file('game.cia', -1)])],
    [release(1, [file('game.cia', '100')])],
  ])
    await assert.rejects(read(value));
});
test('deduplicates concurrent reads, recovers a failed port and keeps new values for one hour', async () => {
  let time = Date.now(),
    calls = 0;
  const old = { ...snapshot.doom, checkedAt: new Date(time - refreshMs).toISOString() };
  const storage = new Map();
  const options = {
    now: () => time,
    storage: { getItem: (k) => storage.get(k), setItem: (k, v) => storage.set(k, v) },
  };
  const store = createDownloads(
    { doom: old },
    async (path) => {
      calls++;
      if (calls === 1) throw Error('offline');
      return [release(3, [file('game.cia', 12)])];
    },
    options,
  );
  await Promise.all([store.refresh(['doom']), store.refresh(['doom'])]);
  assert.equal(calls, 1);
  assert.equal(store.records.doom, old);
  await store.refresh(['doom']);
  assert.equal(calls, 1);
  await store.refresh(['doom'], true);
  assert.equal(calls, 2);
  assert.equal(store.records.doom.versions[0].tag, 'v3');
  const restored = createDownloads(
    { doom: old },
    async () => {
      calls++;
      return [];
    },
    options,
  );
  await restored.refresh(['doom']);
  assert.equal(calls, 2);
  assert.equal(restored.records.doom.versions[0].tag, 'v3');
  time += refreshMs + 1000;
  await restored.refresh(['doom']);
  assert.equal(calls, 3);
  assert.equal(restored.records.doom.versions[0].tag, 'v3');
});
test('ignores corrupt caches, blocked writes and results after navigation', async () => {
  const controller = new AbortController();
  const storage = {
    getItem: () => '{',
    setItem: () => {
      throw Error('disabled');
    },
  };
  const store = createDownloads({}, async () => [release(4, [file('game.cia', 2)])], {
    signal: controller.signal,
    storage,
  });
  await store.refresh(['kart']);
  assert.equal(store.records.kart.versions[0].tag, 'v4');
  const next = store.refresh(['alttp']);
  controller.abort();
  await next;
  assert.equal(store.records.alttp, undefined);
});
test('partial pagination keeps the previous counts while other ports can advance', async () => {
  const previous = { ...snapshot.minish, checkedAt: '2026-01-01T00:00:00Z' };
  const store = createDownloads(
    { minish: previous },
    async (path) => {
      if (path.includes('/mutiny-3ds/')) return [release(1, [file('game.cia', 3)])];
      if (path.endsWith('page=2')) throw Error('Missing second page');
      return Array.from({ length: 100 }, (_, i) => release(i, [file('game.cia', 1)]));
    },
    { now: () => Date.UTC(2026, 11, 27) },
  );
  await store.refresh(['minish', 'mutiny']);
  assert.equal(store.records.minish, previous);
  assert.equal(store.records.mutiny.versions[0].files[0].count, 3);
});
test('a GitHub rate limit prevents retries until reset', async () => {
  let clock = Date.UTC(2026, 11, 27),
    calls = 0;
  const store = createDownloads(
    {},
    async () => {
      calls++;
      if (calls === 1) throw Object.assign(new Error('limited'), { retryAt: clock + 1000 });
      return [release(1, [file('game.cia', 7)])];
    },
    { now: () => clock },
  );
  await store.refresh(['viper']);
  await store.refresh(['viper', 'worms'], true);
  assert.equal(calls, 1);
  clock += 1001;
  await store.refresh(['viper', 'worms'], true);
  assert.equal(calls, 3);
});
