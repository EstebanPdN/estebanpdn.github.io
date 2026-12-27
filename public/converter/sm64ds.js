// Super Mario 64 DS: the desktop converter's packer, in Python.
import { require } from './disc.js';
import { mountBlob } from './storage.js';
import { startPython } from './python.js';

export async function convertMario64({ file, load, sink, report }) {
  require(file.size ===
    16 << 20, 'Choose the original European Super Mario 64 DS ROM (ASMP, revision 0).');
  report('Loading the converter', 0);
  const engine = await load('engine/sm64ds.zip');
  const py = await startPython(engine);
  mountBlob(py.FS, '/disc/game.nds', file);
  const convert = py.pyimport('forge_sm64ds').convert;
  const names = {
    'Checking ROM': 'Checking the ROM',
    'Creating .sm64ds': 'Reading the game files',
    'Cooking native banks': 'Preparing the models',
    'Writing native banks': 'Writing the game data',
    'Verifying .sm64ds': 'Checking the game data',
  };
  convert('/disc/game.nds', '/data.sm64ds', (label, percent) =>
    report(names[label] ?? label, percent),
  );
  const stream = py.FS.open('/data.sm64ds', 'r');
  try {
    const part = new Uint8Array(1 << 20);
    let count;
    while ((count = py.FS.read(stream, part, 0, part.length))) sink.write(part.subarray(0, count));
  } finally {
    py.FS.close(stream);
  }
  return {};
}
