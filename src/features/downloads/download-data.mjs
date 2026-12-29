// Only public 3DS ports. Use canonical repository names, even when an old store
// catalog redirects from a former name. Mutiny currently has no standalone page.
export const ports = {
  alttp: { name: 'A Link to the Past', repo: 'zelda-alttp-3ds', icon: 'alttp' },
  minish: { name: 'The Minish Cap', repo: 'zelda-tmc-3ds', icon: 'minish' },
  kart: { name: 'Mario Kart 64', repo: 'mario-kart-64-3ds', icon: 'mk64' },
  doom: { name: 'Legend of Doom', repo: 'legend-of-doom-3ds', icon: 'doom' },
  starwing: { name: 'Starwing', repo: 'starwing-3ds', icon: 'starwing' },
  dusklight: { name: 'Twilight Princess 3D', repo: 'twilight-princess-3d', icon: 'dusklight' },
  sm64ds: { name: 'Super Mario 64 3DS', repo: 'super-mario-64-3ds', icon: 'sm64ds' },
  worms: { name: 'Worms 3D', repo: 'worms-3ds', icon: 'worms' },
  viper: { name: 'Red Viper Color', repo: 'red-viper-color-3ds', icon: 'rvc' },
  windwaker: {
    name: 'Wind Waker 3D',
    repo: 'wind-waker-3d',
    iconPath: 'assets/forge-converter/windwaker.webp',
  },
  mutiny: { name: 'Mutiny', repo: 'mutiny-3ds', icon: 'mutiny' },
};

export const portIds = Object.keys(ports);
export const refreshMs = 20 * 60 * 1000;
export const groups = { all: 'All files', game: 'Game files', qr: 'QR codes', other: 'Extras' };

// These two archives include a playable 3DSX. Other ZIP files include palettes,
// debug builds and desktop converters, so a ZIP extension alone isn't enough.
function kind(id, name) {
  if (/\.cia$/i.test(name)) return 'cia';
  if (/\.3dsx$/i.test(name)) return '3dsx';
  if (
    (id === 'doom' && /^legend-of-doom-3ds-v[\d.]+\.zip$/i.test(name)) ||
    (id === 'starwing' && /^Starwing-3DS-Homebrew\.zip$/i.test(name))
  )
    return 'zip';
  if (/qr/i.test(name) && /\.(png|webp|gif|svg|jpe?g)$/i.test(name)) return 'qr';
  return 'other';
}

function isFile(file) {
  return (
    typeof file?.name === 'string' &&
    file.name.length > 0 &&
    Number.isSafeInteger(file.count) &&
    file.count >= 0
  );
}

export function validRecord(record) {
  return Boolean(
    record &&
    Number.isFinite(Date.parse(record.checkedAt)) &&
    Array.isArray(record.versions) &&
    record.versions.length &&
    record.versions.every(
      (v) =>
        typeof v?.tag === 'string' &&
        v.tag.length &&
        typeof v.prerelease === 'boolean' &&
        Array.isArray(v.files) &&
        v.files.every(isFile),
    ) &&
    record.versions.some((v) => v.files.length),
  );
}

export async function readReleases(id, readPage, now = Date.now) {
  const seen = new Set();
  const versions = [];
  for (let page = 1; ; page++) {
    const rows = await readPage(
      `repos/EstebanPdN/${ports[id].repo}/releases?per_page=100&page=${page}`,
    );
    if (!Array.isArray(rows)) throw Error('Invalid release list');
    const previousSize = seen.size;
    for (const release of rows) {
      if (seen.has(release.id)) continue;
      if (!Number.isSafeInteger(release.id) || !Array.isArray(release.assets))
        throw Error('Incomplete release');
      seen.add(release.id);
      if (release.draft) continue;
      const files = release.assets
        .filter((asset) => asset.state === 'uploaded')
        .map((asset) => ({ name: asset.name, count: asset.download_count, size: asset.size }));
      versions.push({
        tag: release.tag_name,
        prerelease: release.prerelease,
        publishedAt: release.published_at,
        files,
      });
    }
    if (rows.length < 100) break;
    if (seen.size === previousSize) throw Error('Repeated release page');
  }
  const record = { checkedAt: new Date(now()).toISOString(), versions };
  if (!validRecord(record)) throw Error('Missing or incomplete public downloads');
  return record;
}

function counts() {
  return { all: 0, game: 0, cia: 0, '3dsx': 0, zip: 0, qr: 0, other: 0 };
}

export function summarize(records) {
  const total = counts();
  const projects = [];
  const versions = [];
  for (const id of portIds) {
    const record = records[id];
    if (!record) continue;
    const project = { id, counts: counts(), checkedAt: record.checkedAt, versions: [] };
    for (const entry of record.versions) {
      const version = {
        id,
        tag: entry.tag,
        prerelease: entry.prerelease,
        counts: counts(),
        files: [],
      };
      for (const file of entry.files) {
        const type = kind(id, file.name);
        const group = type === 'qr' || type === 'other' ? type : 'game';
        version.files.push({ ...file, type, group });
        for (const sums of [version.counts, project.counts, total]) {
          sums.all += file.count;
          sums[group] += file.count;
          if (group === 'game') sums[type] += file.count;
        }
      }
      project.versions.push(version);
      versions.push(version);
    }
    projects.push(project);
  }
  return { counts: total, projects, versions };
}

export function ranked(items, group) {
  return [...items].sort((a, b) => b.counts[group] - a.counts[group]);
}

// The dated public snapshot is usable immediately. Each repository refreshes
// independently so a failed page can never overwrite the last complete reading.
export function createDownloads(snapshot, readPage, { storage, signal, now = Date.now } = {}) {
  const records = {};
  const pending = new Map();
  const failed = new Map();
  let limitedUntil = 0;
  const key = (id) => 'forge-downloads-v1:' + ports[id].repo;
  for (const id of portIds) {
    if (validRecord(snapshot?.[id])) records[id] = snapshot[id];
    try {
      const cached = JSON.parse(storage?.getItem(key(id)) || 'null');
      if (
        validRecord(cached) &&
        Date.parse(cached.checkedAt) <= now() &&
        (!records[id] || Date.parse(cached.checkedAt) > Date.parse(records[id].checkedAt))
      ) {
        records[id] = cached;
      }
    } catch {
      // Storage may be disabled or contain an older, incompatible record.
    }
  }
  const stale = (id) => !records[id] || now() - Date.parse(records[id].checkedAt) >= refreshMs;
  async function update(id, retry) {
    if (signal?.aborted || !stale(id) || now() < limitedUntil) return;
    if (pending.has(id)) return pending.get(id);
    if (!retry && failed.get(id) > now()) return;
    const request = readReleases(id, readPage, now)
      .then((record) => {
        if (signal?.aborted) return;
        records[id] = record;
        failed.delete(id);
        try {
          storage?.setItem(key(id), JSON.stringify(record));
        } catch {
          // The current view can still use the new numbers.
        }
      })
      .catch((error) => {
        if (signal?.aborted) return;
        if (error?.retryAt) limitedUntil = Math.max(limitedUntil, error.retryAt);
        failed.set(id, now() + 300000);
      })
      .finally(() => pending.delete(id));
    pending.set(id, request);
    return request;
  }

  return {
    records,
    stale,
    async refresh(ids, retry = false) {
      const queue = ids.filter(stale);
      async function worker() {
        while (queue.length && !signal?.aborted) await update(queue.shift(), retry);
      }
      await Promise.all(Array.from({ length: Math.min(3, queue.length) }, worker));
    },
  };
}
