<h1 align="center">Esteban’s Forge</h1>

<p align="center">
  <a href="https://github.com/EstebanPdN/estebanpdn.github.io/actions"><img src="https://img.shields.io/github/deployments/EstebanPdN/estebanpdn.github.io/github-pages?label=deployment" alt="Latest GitHub Pages deployment" height="22"></a>
  <a href="https://github.com/EstebanPdN/estebanpdn.github.io/actions/workflows/pages.yml"><img src="https://img.shields.io/github/actions/workflow/status/EstebanPdN/estebanpdn.github.io/pages.yml?branch=main&amp;label=GitHub%20Pages" alt="Status of GitHub Pages" height="22"></a>
  <a href="docs/PUBLISHING.md"><img src="https://img.shields.io/website?url=https%3A%2F%2Festebanpdn.github.io%2F&amp;label=site" alt="Website status" height="22"></a>
  <a href="https://github.com/EstebanPdN/estebanpdn.github.io/graphs/contributors"><img src="https://img.shields.io/github/languages/top/EstebanPdN/estebanpdn.github.io?color=7359a5" alt="Top language" height="22"></a>
  <a href="https://github.com/EstebanPdN/estebanpdn.github.io/commits/main/"><img src="https://img.shields.io/github/last-commit/EstebanPdN/estebanpdn.github.io?label=updated&amp;color=43678B" alt="Last commit" height="22"></a>
</p>

<p align="center">
  <img src="public/assets/brand/estebans-forge-icon.png" alt="Esteban’s Forge" width="96">
</p>

<p align="center">
  <strong>EstebanPdN’s static Nintendo 3DS project portfolio.</strong>
</p>

<p align="center">
  <a href="#run-locally">Run locally</a> ·
  <a href="docs/ARCHITECTURE.md">Architecture</a> ·
  <a href="docs/VERIFICATION.md">Verification</a> ·
  <a href="docs/PUBLISHING.md">Publishing</a> ·
  <a href="#license">License</a> ·
  <a href="https://github.com/EstebanPdN/estebanpdn.github.io/releases">Releases</a>
</p>

<p align="center">
  <a href="https://estebanpdn.github.io/"><img src="public/assets/brand/website.svg" alt="Website" width="142" height="46"></a>
  <a href="https://estebanpdn.github.io/discord"><img src="public/assets/brand/discord-official.svg" alt="Join Discord" width="166" height="46"></a>
  <a href="https://www.youtube.com/@EstebansForge"><img src="https://raw.githubusercontent.com/EstebanPdN/CitroGX/1954162cdf331aaa0b5793b4b95fcc43497b8c1d/docs/images/youtube.svg" alt="YouTube" width="142" height="46"></a>
  <a href="https://www.patreon.com/c/EstebanPdN"><img src="public/assets/brand/patreon.svg" alt="Support on Patreon" width="216" height="46"></a>
</p>

<!-- <a href="https://ko-fi.com/estebanpdn"><img src="public/assets/brand/kofi.svg" alt="Support on Ko-fi" width="190" height="46"></a> -->

This project was developed with the help of [OpenAI Codex](https://openai.com/codex/) and [Claude Code](https://claude.com/product/claude-code). Learn more about the development process [here](https://www.patreon.com/EstebanPdN/posts/how-i-develop-174402976).

[Read the Mario Kart 64 v2.0 post](https://www.patreon.com/EstebanPdN/posts/mario-kart-64-v2-174403058).

## Run locally

Requires Node.js 22+, npm 10+, Python 3, and `ffprobe` (from FFmpeg).

```sh
npm ci
npm test
npm run test:browser
npm run dev
```

Open `http://127.0.0.1:8080/`. The build creates `dist/`; GitHub Actions publishes that directory to GitHub Pages.

Source lives in `src/`, static assets in `public/`, and build tools in `tools/`. See the [architecture](docs/ARCHITECTURE.md), [verification record](docs/VERIFICATION.md), and [publishing guide](docs/PUBLISHING.md) for details.

## Use of AI

Everyone has explicit permission to let AI tools and agents access, clone and index this repository. You may provide EstebanPdN’s original code and documentation in this repository to any AI system for context, training or fine-tuning. You may also use AI to adapt and reuse those contributions in new projects, including commercial ones, without asking for further permission. Follow the licenses that apply to the code you use and keep all required notices. This permission excludes game data, game images and other third-party materials.

## License

The [asset register](docs/ASSET-CREDITS.md) records available sources and unresolved permissions for every bundled asset. A credit does not grant reuse rights; see [LICENSE.md](LICENSE.md).
