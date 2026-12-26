"""Puts the converter's engines for the browser in public/converter/engine.

usage: pack.py CONVERTER MK64_BUILD TWILIGHT_BUILD EMSCRIPTEN ZSTD

CONVERTER is forge-3ds-converter at the release the page offers, with its built Mario Kart 64
metadata; the builds are those of mk64/CMakeLists.txt and twilight/build.sh. The archives are
the same for the same input. No game data goes in them.
"""
from pathlib import Path
import shutil
import sys
import zipfile

HERE = Path(__file__).resolve().parent
OUTPUT = HERE.parents[1] / 'public/converter/engine'
SHIMS = HERE / 'py'


def pack(name, files):
    with zipfile.ZipFile(OUTPUT / name, 'w') as archive:
        for path, source in sorted(files.items()):
            entry = zipfile.ZipInfo(path, (1980, 1, 1, 0, 0, 0))
            entry.external_attr = 0o644 << 16
            archive.writestr(entry, source.read_bytes(), zipfile.ZIP_DEFLATED, 9)


def tree(folder, prefix=''):
    return {prefix + path.relative_to(folder).as_posix(): path for path in folder.rglob('*')
            if path.is_file() and '__pycache__' not in path.parts and path.name != '.DS_Store'}


LICENSES = (  # what the page runs, and where each notice comes from
    ('Pyodide 314.0.8, Mozilla Public License 2.0. Source: https://github.com/pyodide/pyodide', None),
    ('CPython 3.14 (inside Pyodide)', 'BACKEND/python/lib/python3.13/LICENSE.txt'),
    ('Emscripten', 'EMSCRIPTEN/LICENSE'),
    ('Torch', 'BACKEND/mk64/licenses/Torch-LICENSE.txt'),
    ('yaml-cpp', 'BACKEND/mk64/licenses/yaml-cpp-LICENSE.txt'),
    ('tinyxml2', 'BACKEND/mk64/licenses/tinyxml2-LICENSE.txt'),
    ('spdlog', 'BACKEND/mk64/licenses/spdlog-LICENSE.txt'),
    ('Zstandard', 'ZSTD/LICENSE'),
    ('LZ4', 'BACKEND/zeldatp/licenses/lz4-LICENSE'),
    ('rg_etc1', 'BACKEND/zeldatp/licenses/rg_etc1-LICENSE'),
    ('Aurora', 'BACKEND/zeldatp/licenses/aurora-LICENSE'),
    ('DuskLight', 'BACKEND/zeldatp/licenses/DuskLight-LICENSE.md'),
    ('Super Mario 64 DS converter credits', 'BACKEND/sm64ds/CREDITS.txt'),
    ('Mario Kart 64 converter credits', 'BACKEND/mk64/CREDITS.txt'),
)


def licenses(places):
    parts = []
    for name, path in LICENSES:
        text = ''
        if path:
            place, rest = path.split('/', 1)
            text = '\n\n' + (places[place] / rest).read_text().strip()
        parts.append(f'{"=" * 72}\n{name}{text}\n')
    (OUTPUT.parent / 'LICENSES.txt').write_text('\n'.join(parts))


def main(converter, mk64, twilight, emscripten, zstd):
    OUTPUT.mkdir(parents=True, exist_ok=True)
    shim = lambda *names: {name: SHIMS / name for name in names}
    pack('sm64ds.zip', tree(converter / 'engines/sm64ds', 'sm64ds/') | shim('forge_process.py', 'forge_sm64ds.py'))
    engine = converter / 'engines/zeldatp'
    tools = tree(engine / 'Tools', 'Tools/')
    pack('zeldatp.zip', tools | tree(engine / 'Source', 'Source/') | tree(engine / 'licenses', 'licenses/') | shim('forge_process.py', 'forge_twilight.py'))
    metadata, = converter.glob('Build/*.app/Contents/Resources/backend/mk64/runtime/metadata')
    pack('mk64-metadata.zip', tree(metadata))
    licenses({'BACKEND': metadata.parents[2], 'EMSCRIPTEN': emscripten, 'ZSTD': zstd})
    for built in (*mk64.glob('extractor/mk64-extract.js'), *mk64.glob('extractor/mk64-extract.wasm'), *twilight.glob('*.mjs'), *twilight.glob('*.wasm')):
        shutil.copyfile(built, OUTPUT / built.name)


if __name__ == '__main__':
    main(*map(Path, sys.argv[1:]))
