// Super Mario 64 DS: the desktop converter's packer, in Python.
import { startPython } from './python.js';

export async function convertMario64({ file, load, sink, report }) {
  report('Loading the converter', 0);
  const engine = await load('engine/sm64ds.zip');
  const py = await startPython(engine);
  py.FS.writeFile('/game.nds', new Uint8Array(await file.arrayBuffer()));
  const convert = py.pyimport('forge_sm64ds').convert;
  const names = {
    'Checking ROM': 'Checking the ROM',
    'Creating .sm64ds': 'Reading the game files',
    'Cooking native banks': 'Preparing the models',
    'Writing native banks': 'Writing the game data',
    'Verifying .sm64ds': 'Checking the game data',
  };
  convert('/game.nds', '/data.sm64ds', (label, percent) => report(names[label] ?? label, percent));
  sink.write(py.FS.readFile('/data.sm64ds'));
  return {};
}
