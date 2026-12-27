// Runs one conversion away from the page. The game never leaves this computer.
import { ConvertError, loadTools, openDisc } from './disc.js';
import { pythonReason } from './python.js';
import { createSink, openFolder } from './storage.js';

const OUTPUTS = {
  zeldatp: 'data.twilight',
  worms: 'assets.worms',
  windwaker: 'data.waker',
  minish: 'minish.gba',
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
  if (port === 'minish') {
    report('Checking your GBA ROM', 10);
    const regions = {
      b4bd50e4131b027c334547b4524e2dbbd4227130: 'USA',
      cff199b36ff173fb6faf152653d1bccf87c26fb7: 'Europe',
    };
    if (file.size === 16 << 20) {
      const { digest } = await import('./windwaker.js');
      const region = regions[await digest(await file.arrayBuffer())];
      if (region) return { name, file, region };
    }
    throw new ConvertError('Choose an unmodified USA or European .gba ROM of The Minish Cap.');
  }
  if (port === 'windwaker') {
    const { convertWindWaker } = await import('./windwaker.js');
    const disc = await openDisc(file, await loadTools(await load('disc.wasm')), options?.workers);
    return { name, ...(await convertWindWaker({ file, disc, report })) };
  }
  if (port === 'zeldatp') {
    const { convertTwilight } = await import('./twilight.js');
    const disc = await openDisc(file, await loadTools(await load('disc.wasm')), options?.workers);
    return { name, ...(await convertTwilight({ file, disc, load, report, ...options })) };
  }
  const folder = await openFolder();
  if (!folder && port === 'worms')
    throw new ConvertError('Worms 3D needs disk storage. Use a normal window or the app.');
  const sink = await createSink(folder, name);
  if (port === 'worms' && !sink.onDisk)
    throw new ConvertError('This browser cannot write to disk. Try a normal window or the app.');
  let made;
  if (port === 'worms') {
    const { convertWorms } = await import('./worms.js');
    const tools = await loadTools(await load('disc.wasm'));
    made = await convertWorms({
      disc: await openDisc(file, tools, options?.workers),
      tools,
      sink,
      report,
    });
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
