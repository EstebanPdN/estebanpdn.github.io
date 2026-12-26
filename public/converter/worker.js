// Runs one conversion away from the page. The game never leaves this computer.
import { ConvertError, loadTools, openDisc } from './disc.js';
import { pythonReason } from './python.js';
import { createSink, openFolder } from './storage.js';

const OUTPUTS = {
  zeldatp: 'data.twilight',
  worms: 'assets.worms',
  mk64: 'mk64.o2r',
  sm64ds: 'data.sm64ds',
};

async function load(path) {
  const response = await fetch(new URL(path, import.meta.url));
  if (!response.ok)
    throw new ConvertError('A part of the converter did not load. Check your connection.');
  return new Uint8Array(await response.arrayBuffer());
}

let last = '';
function report(phase, percent) {
  const whole = Math.max(0, Math.min(99, Math.floor(percent)));
  if (last === phase + whole) return;
  last = phase + whole;
  self.postMessage({ type: 'progress', phase, percent: whole });
}

async function convert(port, file, options) {
  const name = OUTPUTS[port];
  if (port === 'zeldatp') {
    const { convertTwilight } = await import('./twilight.js');
    const disc = await openDisc(file, await loadTools(await load('disc.wasm')));
    return { name, ...(await convertTwilight({ file, disc, load, report, ...options })) };
  }
  const sink = await createSink(await openFolder(), name);
  let made;
  if (port === 'worms') {
    const { convertWorms } = await import('./worms.js');
    const tools = await loadTools(await load('disc.wasm'));
    made = await convertWorms({ disc: await openDisc(file, tools), tools, sink, report });
  } else if (port === 'mk64') {
    const { convertMarioKart } = await import('./mk64.js');
    made = await convertMarioKart({ file, load, sink, report });
  } else {
    const { convertMario64 } = await import('./sm64ds.js');
    made = await convertMario64({ file, load, sink, report });
  }
  return { name, file: await sink.finish(), extra: made.extra };
}

self.onmessage = async ({ data: { port, file, options } }) => {
  try {
    self.postMessage({ type: 'done', ...(await convert(port, file, options)) });
  } catch (error) {
    if (!(error instanceof ConvertError)) console.error(error);
    const message = error instanceof ConvertError ? error.message : pythonReason(error);
    self.postMessage({ type: 'error', message });
  }
};
