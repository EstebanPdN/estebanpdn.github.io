# Changelog

## Unreleased

- forge.converter v2.4 adds The Minish Cap and The Wind Waker, shows the converter version during conversion, and starts with one worker on phones. Twilight Princess now prepares and packs each model in the same pass when possible.

- forge.converter: a page that converts Twilight Princess, Worms 3D, Mario Kart 64 and Super Mario 64 DS in the browser, on the visitor's computer, and offers the desktop app. It shares the homepage row with forge.store.
- Carousel: all ten ports, with full names in a strip that scrolls sideways.
- forge.store: current stars and downloads for each port, refreshed every hour.
- Twilight Princess 3D v1.0: the DuskLight page is written again under its new name and address (`twilight-princess-3d.html`), with the official logo, stereoscopic 3D with an eye-swap switch, gyroscope aiming, the three pages of the lower screen, a gallery of 24 captures from a real console, one performance chart that moves from version to version, the v1.0 installation with Forge 3DS Converter 2.2, how to convert a save that does not appear, and the road from Beta 01. The old DuskLight addresses lead to it and keep their section anchors.
- Collection: the released ports follow their numbers, 01 to 07, on cards of even proportions with the logo of each game as its title. The styles of the earlier mosaics are gone.
- Twilight Princess 3D: a performance section with one tab per version (Beta 1, Beta 2, Beta 3 and the full release) for the ten places that struggled the most, a table with all four and the share of rooms under 20 FPS and at 30 FPS. The figures live in `public/data/twilight-princess-3d-fps.json`, and the tests compare the page with them.
- Homepage: Twilight Princess 3D opens Released Ports and Completed ports, with a new clip of Hyrule Field on both screens and the logo outlined so that it reads on the light theme.
- forge.store 1.7.1: refresh the version and the QR of the store page; Twilight Princess 3D v1.0 replaces DuskLight in the interactive store.
- Twilight Princess 3D: the page offers the v1.0 CIA, its QR for FBI and the release notes.
- A port can announce a version before its download exists (`upcoming` in `public/data/port-releases.json`).
- Tab groups can crossfade their panels with `data-tab-pages`, and the build reads its controller list before Prettier can make the standard input non-blocking.

- Starwing v2.0: the page, homepage card and release label point to v2.0; it now runs on Old 3DS, Old 3DS XL and 2DS, stereoscopic 3D is no longer experimental, Auto Save is on by default (Y resumes), menus use A/B, forge.store is an install option and the START + SELECT hardware test joins the diagnostics. The superseded v1.2-E3 pre-release is no longer listed.
- forge.store 1.7: refresh the catalog snapshot (Starwing v2.0, Silent Hill v0.9.5.1, Celeste v1.5.7 and the apps the store lists today), the store QR, the Download mode feature and a question about files already on the SD card.
- Refresh the community snapshot from the public feeds.

- Move Super Mario 64 DS to Released Ports as v1.0 (homepage card, Forge Store snapshot, page description, FAQ and footer); its progress card notes that development continues.
- Set Dusklight to 60% in the Forge Store snapshot, call it "in development" rather than "early development", and label the Dusklight and Worms cards with their public betas instead of "Unreleased".
- Show A Link to the Past v4.1 as stable with v4.2-E2 as the pre-release, and fairies restoring ten hearts; list the Mario Kart 64 v2.1-E2 and Starwing v1.2-E3 pre-releases.
- Starwing: answer that v1.1 is downloadable, install its CIA from GitHub, and show v1.1 as out now.
- Fix the progress counts (nine ports, five in development) and sort the in-development cards by completion.
- Worms 3D: the lower screen already works, so list more lower-screen features as next, and say more mods are on the way.
- Put the igawa6 credit above the New 3DS testing note on the Beta 03 page.

- Add the Dusklight Public Beta 03 page: what's new with twelve native-resolution captures of both screens, the igawa6 lower-screen credit, the fix list, a Beta 02 → Beta 03 comparison of the same 80 rooms on a New Nintendo 3DS, the GitHub CIA and FBI QR, the extractor guide and the dump form with the new L+R+SELECT chord.
- Send the Public Beta 01 and 02 addresses to the Beta 03 page, keeping their section anchors, and let only the Beta 03 page reach the dump endpoint.
- Point the Dusklight release label, game page buttons and homepage card to Public Beta 03; the homepage card now plays a Beta 03 Death Mountain clip.
- Add a "Hyrule, on two screens" capture section to the Dusklight game page and say where its captures come from.

- Replace the Super Mario 64 DS beta guide with the v1.0 installation guide: Forge 3DS Converter (latest) makes `data.sm64ds`, the CIA installs with FBI, and beta users get upgrade steps.
- Add the Dusklight Public Beta 02 page with an animated twilight hero, section buttons, the GitHub CIA download and FBI QR, release notes link, a step-animated extractor guide, a restyled dump form and a chart-based FPS report measured on a New Nintendo 3DS.
- Point the Dusklight release label, game page buttons and homepage description to Public Beta 02, and state that public betas exist instead of calling the project unreleased.
- Send the old Public Beta 01 address to the Public Beta 02 page, keeping its section anchor; keep the Beta 01 extractor download.
- Add the Beta 02 Python extractor download and record the Beta 02 QR in the asset register.

- Rebuild the A Link to the Past page for v4.0 with current captures, gameplay clips, the startup home, languages, mods, randomizer and all fifteen quality-of-life options.
- Replace the A Link to the Past and Mario Kart 64 homepage clips with higher-quality recordings of their current versions.
- Hold the homepage console and backdrop back until they are ready, and remove the old composite screen image shown during slow loads.
- Remove unused images, videos, fonts, scripts, stylesheets and CSS rules.
- Replace the expired Discord invitation across the site.

- Add the Blog navigation, Mario Kart 64 v2.0 article, gameplay images and texture comparisons.
- Match the approved Forge headings, dotted backgrounds, gray blog cards and dark credits page.
- Update public port versions and completion notes, and add live Worms 3D progress with refresh tooling.

- Show verified public port versions in collection cards, progress cards and project headers.
- Distinguish stable and experimental releases, and identify ports without a public release.
- Centralize release metadata in a documented build-time registry shared with the ChatGPT-hosted edition.
- Center The Minish Cap release labels beneath its logo at each responsive breakpoint, and move the Legend of Doom welcome logo another 20% left on desktop.
- Stack the Legend of Doom welcome logo above its heading and description on phones, aligned to the text edge at every phone width.

## [1.0.0] — 2026-10-12

First public, maintainable GitHub Pages edition of Esteban’s Forge.

- Organized pages, application state, shared components, game features, and styles into clear source directories.
- Preserved existing URLs, assets, appearance, and animated navigation within one browser document.
- Added a reproducible static build, GitHub Pages workflow, and behavior, route, browser, and visual checks.
- Expanded the credits page and added a per-file provenance register with SHA-256 hashes and explicit permission uncertainty.
- Documented architecture, verification, publishing, contribution, and reuse rights.
