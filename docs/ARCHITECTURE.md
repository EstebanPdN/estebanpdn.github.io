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

The hourly GitHub Pages job runs `npm run releases:refresh`. The download
reader records published tags and uploaded assets for the repositories in
`src/features/downloads/download-data.mjs`. The release sync chooses the highest
numeric stable tag with a CIA or 3DSX, tracks experimental tags separately and
uses public betas for ports without a stable release. It updates
`public/data/port-releases.json` and matching forge.store entries. The desktop
converter uses its own latest stable release. Refresh failures stop deployment
so the previous site stays online.

The build expands `port-status`, `port-release` and `{{release:project.field}}`
from that snapshot. Archive entries, benchmarks, feature descriptions and
development percentages retain their original context. Installation QR codes
must decode to the selected CIA URL. The build creates a new 490 × 490 PNG
when a bundled code does not match.

The carousel uses only stable games. The lower collection separates releases
and public betas. A port without a public build can still have a progress card
and a standalone guide. Add its repository and collection artwork when its
first public build becomes available.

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

## forge.converter

`forge-converter.html` converts a game on the visitor's computer. `src/features/converter/converter.js`
is the page; it starts `public/converter/worker.js`, and nothing is uploaded. The results are
those of the desktop app (forge-3ds-converter), because the same code makes them:

- Twilight Princess and Super Mario 64 DS run the app's Python in Pyodide. `tools/converter-web/py/`
  replaces what a browser lacks, above all processes. Twilight Princess shares its steps among
  several workers (`twilight.js`) and keeps its working files in the origin private file system.
- The Minish Cap reads the original GBA ROM directly. It appears with the SD card instructions outside the converter.
- The Wind Waker packer runs on one worker. It reads the ISO in ranges and writes data.waker into private browser storage. The worker checks the game revision, program, table, resource extents and region before offering the file.
- The v2.4 Twilight library validates reduction decisions against the model built from the visitor's disc. The original search handles unknown banks. The writer accepts both kinds of models. Run the desktop repository's `native/build.py web` after the original helper build to generate `forge_core` and replace `data_twilight` before packing. Use the matching Wind Waker WebAssembly build.
- Mario Kart 64 and the programs of Twilight Princess are WebAssembly builds of the C++ sources
  (`tools/converter-web/mk64/CMakeLists.txt`, `tools/converter-web/twilight/build.sh`, Emscripten 7.0.5).
- Worms 3D (`worms.js`) and RVZ discs (`disc.js`, `disc.wasm` from `tools/converter-web/disc/disc.c`)
  are written for the page.

After a new desktop release, build those programs, run `tools/converter-web/pack.py` to refresh
`public/converter/engine`, convert each game and compare it with the app's file. `public/converter/pyodide`
holds five unmodified files of the `pyodide` npm package, 314.0.8.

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
