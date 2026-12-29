// Keep a bundled FBI code only if it decodes to this release's actual asset.
// For new uploads the code can be built offline from the same URL as the button.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import jsQR from 'jsqr';
import qrcode from 'qrcode-generator';

const output = process.argv[2];
const { ports } = JSON.parse(readFileSync(join(output, 'data/port-releases.json')));
const bundled = {
  dusklight: 'assets/dusklight/qr-v1.2.png',
  windwaker: 'assets/wind-waker/qr-beta-01.png',
  doom: 'assets/doom/install-v1-qr.png',
};

function matches(path, url) {
  const { data, width, height } = PNG.sync.read(readFileSync(path));
  return (
    width === 490 &&
    height === 490 &&
    jsQR(new Uint8ClampedArray(data), width, height)?.data === url
  );
}

function draw(url) {
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  const size = 490;
  const modules = qr.getModuleCount();
  const scale = Math.floor(size / (modules + 8));
  const margin = Math.floor((size - scale * modules) / 2);
  const image = new PNG({ width: size, height: size });
  image.data.fill(255);
  for (let row = 0; row < modules; row++) {
    for (let col = 0; col < modules; col++) {
      if (!qr.isDark(row, col)) continue;
      for (let y = 0; y < scale; y++) {
        const offset = ((margin + row * scale + y) * size + margin + col * scale) * 4;
        for (let x = 0; x < scale; x++) image.data.writeUInt32BE(255, offset + x * 4);
      }
    }
  }
  return PNG.sync.write(image);
}

for (const [id, source] of Object.entries(bundled)) {
  const { cia, version } = ports[id].stable || ports[id].beta;
  const path = join(output, 'install-qr', id + '-' + version + '.png');
  const original = join(output, source);
  if (!cia) throw Error('Missing CIA for ' + id);
  mkdirSync(join(output, 'install-qr'), { recursive: true });
  if (existsSync(original) && matches(original, cia)) {
    writeFileSync(path, readFileSync(original));
  } else {
    writeFileSync(path, draw(cia));
    if (!matches(path, cia)) throw Error('Invalid installation QR for ' + id);
  }
}
