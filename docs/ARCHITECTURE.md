# Site architecture

## Browser experience

Each public URL has its own static HTML document, so direct visits and bookmarks work on GitHub Pages. After a page loads, `src/app/page-transitions.js` handles eligible internal links, fetches the next document, updates browser history, and swaps the scene and its styles. Supported transitions keep the same browser document and its shared listeners. Back and forward navigation restore the expected route.

Direct loading and animated navigation use the same destination pages. The build retains established resource names and produces readable HTML without a server runtime.

## Source and output

1. Maintained pages and modules live in `src/`.
2. Static media, public data, and source manifests live in `public/`.
3. `tools/build.py` assembles pages and shared headers, applies the content security policy, compiles page controllers with `tools/compile-controllers.mjs`, and copies static assets.
4. `tools/build-community.mjs` embeds maintained community data for static delivery.
5. `tools/build-provenance.mjs` inventories every file in `public/assets/` and generates `public/asset-provenance.json` and `docs/ASSET-CREDITS.md`.
6. The generated site is written to `dist/`, which Git ignores.

## Module ownership

- `src/app/`: startup state, scene runtime, and route transitions.
- `src/features/collection/`: collection cards and behavior.
- `src/features/community/`: community data and information views.
- `src/features/games/`: game-specific controllers and experiences.
- `src/features/blog/`: animated post navigation and game-specific articles.
- `src/shared/`: header, gallery, and shared interactions.
- `src/styles/`: common and page-specific styles.
- `src/partials/`: HTML fragments expanded at build time.

`tools/source-map.json` maps published JavaScript filenames to maintained source files. `src/app/index-state.js` is inserted into the homepage controller rather than shipped as a separate script.

GitHub Actions builds from `main` and deploys only `dist/`. The site has no database or server process. Static URLs and filenames are part of its compatibility contract.

## Public port versions

`public/data/port-releases.json` owns the displayed stable and experimental port
versions, their release links and the verification date. It describes public
distribution, independently of development percentages and upstream versions.
`tools/port_releases.py` expands explicit `port-status` and `port-release` HTML
comment markers during the build. Collection cards, progress cards and project
headers therefore use the same records without browser requests or listeners.
`src/styles/port-releases.css` owns the shared release labels; project themes
retain their layout and visual identity. Unknown project markers fail the build.

When a public release changes, verify its GitHub tag and channel, update the
registry and any version-specific download instructions, and rebuild both hosted
editions. Unreleased projects retain a null stable release instead of borrowing
an upstream or private candidate version.

## Blog and live project progress

The shared header opens `blog.html` between Progress and Info. Posts remain individual static routes registered with the scene runtime, so direct links, history and the saved theme work on GitHub Pages. `blog.css` owns the index and shared article layout; `blog-kart.css` applies the Mario Kart presentation. Author posts in `src/pages/` and their media manifests under `public/assets/blog/`.

Community cards refresh public per-version reports and repository activity independently. Worms 3D uses its public tracker feed and an origin-checked iframe bridge. The browser keeps dated data when a source is unavailable and refreshes after reconnecting. `node tools/refresh-community.mjs --watch --build` updates the local publication snapshot hourly; it does not commit or publish.

## forge.store

`forge-store.html` and the homepage section between the carousel and Released Ports
render `public/data/forge-store-catalog.json` at build time through `tools/forge_store.py`
(`<!-- forge-store: name -->` markers; unknown names fail the build). Refresh the snapshot,
icons, banners and screenshots from a forge.store checkout with
`python3 tools/sync-forge-store.py /path/to/forge.store`, then rebuild.
`store-showcase.js` plays the two-screen showcase on both pages; `forge-store.js` filters the
catalog. Butterscotch stays excluded, as on the rest of the site.

## Downloads and playback

The store page links to the repository and its releases index. The catalog sync
only imports app data and artwork. It does not select a store binary or import a QR.

The collection loads a destination when a visitor follows, hovers over or focuses
its link. Data Saver disables speculative requests. Each game uses two silent
H.264 streams from the same edit and one side-by-side WebP poster. Keep frame
counts, start times and frame rates identical. Reduced motion and blocked
playback use the still. Record the source in `public/assets/captures/sources.json`.

Only a direct visit to Twilight Princess grants the document permission to send
a diagnostic ZIP. When entering from the collection, the report section opens
the standalone form in a new tab before the visitor enters any information.

## Download statistics

The download summary shares the release label on each port page. Collection and
Progress open the cross-port view, which also includes Mutiny. Its ten public
repositories are listed in `src/features/downloads/download-data.mjs`.

Each uploaded file contributes its GitHub Releases counter once. The four views
show all files, playable packages (CIA, 3DSX and confirmed game ZIPs), QR images,
or extras. A QR image request is not proof of a scan. The store and FBI use
GitHub's release URLs, so there is no second counter to add. The numbers include
public prereleases. Drafts, private repositories, external mirrors and assets
that GitHub no longer lists are outside this data. The counts measure file
requests, not unique players or successful installs.

The build reads `public/data/port-downloads.json`. The browser checks visible
stats hourly and saves each complete repository reading locally. A failed page
leaves the previous count and check date intact. If GitHub limits requests, the
browser waits for the reset. No visitors need an API token. To refresh the
bundled fallback locally with GitHub CLI, run `npm run downloads:refresh` and
then `npm test`. Neither command commits or publishes. Check any new ZIP
layout before classifying it as a game package.
