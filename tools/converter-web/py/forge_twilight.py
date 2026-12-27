"""The steps of the desktop converter (data_twilight.py) for the browser's workers.

data_twilight.py runs its steps in processes that share a folder. Here each worker has a
Python and a folder of its own, and public/converter/twilight.js moves the results: a
step returns JSON, and says which files it left in WORK for the page to take. What makes
the data is the converter's own code, so the file is the same.
"""
import json
import os
from pathlib import Path
import re
import shutil
import sys
import tempfile
import types

for name in ('_multiprocessing', 'fcntl'):  # imported by the converter, never used here
    try:
        __import__(name)
    except ImportError:
        sys.modules[name] = types.ModuleType(name)

import forge_process

WORK, ISO = Path('/w'), Path('/disc/game.iso')
TOOLS = WORK / 'tools'


def shared(path, data):
    path = Path(path)
    if path.exists():
        if path.read_bytes() != data:
            raise RuntimeError(f'Different existing bank at {path}')
    else:
        path.write_bytes(data)


def start(engine, bridge, core):
    forge_process.install(bridge)
    sys.path.insert(0, engine + '/Tools/3ds')
    for folder in ('tmp', 'ready', 'tools', 'banks', 'bare', 'levels', 'packs', 'models', 'small'):
        (WORK / folder).mkdir(parents=True, exist_ok=True)
    global steps
    import data_twilight_steps as steps
    import forge_core
    import zlib
    forge_core.use(core)
    forge_core.IMAGES = 4 << 20
    if not forge_core.known(zlib.decompress(steps.KNOWN.read_bytes())):
        raise RuntimeError("Could not load the model table. Reload the page.")
    steps.KNOWN.unlink()
    for name in steps.READY:
        (TOOLS / name).write_text(forge_process.MARK + name)
    steps.WORK, steps.ISO, steps.JOBS, steps.SEEN, steps.TOOLS = WORK, ISO, 1, set(), TOOLS
    steps.shared = shared
    tempfile.tempdir = str(WORK / 'tmp')
    import j3d_native_textures
    import native_image_bank
    j3d_native_textures.build_decoder = lambda _, output: shutil.copy(TOOLS / 'decode', output)
    native_image_bank.converter = lambda _: TOOLS / 'image_bank_build'


def disc():
    """Checks the disc. Its archives with their sizes, the longest first."""
    import data_twilight
    try:
        files, _, _ = data_twilight.open_disc(ISO, False, fingerprint=False)
    except SystemExit as error:
        raise ValueError(str(error.code).removeprefix('data_twilight.py: ')) from None
    names = [name for name in files if name.lower().endswith('.arc')]
    return sorted(((name, files[name][1]) for name in names), key=lambda one: (-one[1], one[0]))


def small(step):
    """One of the small banks: looks, images, clouds, grass."""
    _, wrote = getattr(steps, step)()
    return [Path(path).name for path in wrote]


def archive(name):
    """The banks of an archive's models, read back by the game's own reader."""
    rows, _ = steps.archive(name)
    if any(not form.get('finished') for form in steps.forms(rows)):
        steps.inspect({name: rows})
    return rows


def level_steps(rows):
    """{archive: {bank key: what the step `levels` asks of it}}."""
    import native_mesh_levels
    unfinished = {form['bank_key'] for form in steps.forms(rows) if not form.get('finished')}
    if not unfinished:
        return {}
    wanted = {}
    for name, entries in native_mesh_levels.owners(rows).items():
        if pending := {key: job for key, job in entries.items() if key in unfinished}:
            wanted[name] = pending
    return wanted


def levels(name, banks):
    return steps.levels(name, banks)[0]


def model_jobs(rows, keys):
    """The lines that cook_models reads, one for each bank."""
    import cook_models
    packs = WORK / 'packs'
    for key in keys:
        (packs / (key + '.dna')).touch()
    report = WORK / 'report.json'
    report.write_text(json.dumps(dict(models=[dict(archive=row['archive'], model=row['model'],
        source_sha256=row['source_sha256'], bank_key=form['bank_key'])
        for row in rows for form in steps.forms([row]) if form['bank_key'] in keys])))
    try:
        return cook_models.jobs(packs, ISO, [report])
    except SystemExit as error:
        raise ValueError(str(error.code)) from None
    finally:
        report.unlink()
        steps.empty(packs)


def cook(lines):
    """The rows of cook_models for some of those lines, whose banks are in WORK/packs."""
    import subprocess
    with tempfile.TemporaryFile('w+') as given:
        given.write('\n'.join(lines) + '\n')
        given.seek(0)
        done = subprocess.run([str(TOOLS / 'cook_models'), 'cook', str(WORK / 'packs'), str(WORK / 'models'), str(ISO)],
                              stdin=given, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    made = [json.loads(line) for line in done.stdout.splitlines()]
    if done.returncode or len(made) != len(lines):
        raise ValueError(done.stderr.strip() or f'{len(lines) - len(made)} models have no result')
    return made


def plan(rows, made, banks):
    """The plan that data_twilight reads (the end of convert() in data_twilight.py)."""
    import cook_models
    packed = set()
    for form in steps.forms(rows):
        if form.get('finished'):
            key = form['bank_key']
            if key not in packed:
                made.append(dict(key=key, refused=form['refused']) if form.get('refused') else dict(key=key, bytes=form['bytes']))
            packed.add(key)
    wrong = [row for row in made if 'refused' in row and
             (row['key'] not in cook_models.TOO_LARGE or row['refused'] != 'Mesh handles')]
    if wrong:
        raise ValueError(f"{len(wrong)} models were refused, the first: {wrong[0]['refused']}")
    size = {row['key']: row['bytes'] for row in made if 'refused' not in row}
    header = (steps.NATIVE / 'native/cooked_model.hpp').read_text()
    version = int(re.search(r'inline constexpr std::uint32_t version=(\d+);', header)[1])
    lines = [('iso', ISO), ('model-version', version)]
    for key in sorted(size):
        stem = f'/models/{key}.pack|' if key in packed else f'/models/{key}.'
        lines.append(('model', key, size[key], stem+'cpu', stem+'gpu'))
    variants, borrowers = set(), {}
    for row in rows:
        forms = [(v['provider'], v.get('bank_key')) for v in row.get('variants', ())]
        if row.get('stage_dependencies') and not forms:
            forms = [('stage:' + row['archive'].split('/')[3], row['bank_key'])]
        for provider, key in forms:
            if key in size:
                borrowers[row['source_sha256']] = size[key]
                if provider.startswith('stage:'):
                    variants.add((row['source_sha256'], provider[6:], key))
    lines += [('model', key, bytes_, '-', '-') for key, bytes_ in sorted(borrowers.items()) if key not in size]
    lines += [('variant', *v) for v in sorted(variants)]
    lines += [('bank', name, f'/small/{name}') for name in banks]
    return ''.join('\t'.join(map(str, line)) + '\n' for line in lines)


def call(step, arguments):
    """What the page calls: JSON in, JSON out."""
    return json.dumps(globals()[step](*json.loads(arguments)))
