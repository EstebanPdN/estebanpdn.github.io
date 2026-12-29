// GitHub release metadata is untrusted. Only use public, installable tags
// from the configured repository, and never infer a CIA filename from a tag.
const stable = /^v\d+(?:\.\d+)+$/;
const experimental = /^v\d+(?:\.\d+)+-E\d+$/i;
const beta = /^beta-(\d+)$/i;

export function selectReleases(repo, versions) {
  const base = 'https://github.com/EstebanPdN/' + repo + '/releases/';
  const builds = versions
    .filter((v) => !v.draft && v.files.some((file) => /\.(cia|3dsx)$/i.test(file.name)))
    .sort((a, b) => b.tag.localeCompare(a.tag, 'en', { numeric: true }));
  function channel(pattern, prerelease) {
    const build = builds.find((v) => v.prerelease === prerelease && pattern.test(v.tag));
    if (!build) return null;
    const { tag, publishedAt, files } = build;
    const release = { version: tag, url: base + 'tag/' + tag, publishedAt };
    const cias = files.filter((file) => /\.cia$/i.test(file.name));
    if (cias.length === 1) {
      release.cia = base + 'download/' + tag + '/' + encodeURIComponent(cias[0].name);
      release.bytes = cias[0].size;
    }
    return release;
  }
  const current = channel(stable, false);
  const preview = channel(experimental, true);
  const testing = !current && channel(beta, true);
  if (!current && !testing) throw Error('No installable public release for ' + repo);
  return {
    stable: current,
    ...(preview && { experimental: preview }),
    ...(testing && { beta: testing }),
  };
}

export function updateCatalog(catalog, repo, release) {
  const app = catalog.apps.find((item) => item.repo === 'EstebanPdN/' + repo);
  if (!app) return;
  app.release = { tag: release.version, date: release.publishedAt?.slice(0, 10) };
  app.download_bytes = release.bytes ?? null;
}
