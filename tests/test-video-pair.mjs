import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src/features/collection/dual.js', import.meta.url), 'utf8');
const sync = vm.runInNewContext(
  '(' +
    source.slice(
      source.indexOf('function syncVideoPair('),
      source.indexOf('function consoleVideoAllowed('),
    ) +
    ')',
);
const tick = () => new Promise((resolve) => setImmediate(resolve));
class Video extends EventTarget {
  paused = true;
  isConnected = true;
  dataset = {};
  style = { opacity: '0' };
  currentTime = 0;
  readyState = 0;
  async play() {
    this.paused = false;
  }
  pause() {
    this.paused = true;
  }
  remove() {
    this.isConnected = false;
  }
  load() {
    this.readyState = 2;
    this.dispatchEvent(new Event('loadeddata'));
  }
}
function pair() {
  const videos = [new Video(), new Video()];
  const surfaces = videos.map((video) => ({
    querySelectorAll: () => (video.isConnected ? [video] : []),
  }));
  sync(surfaces, true);
  return { videos, surfaces };
}
test('both screens wait for data, pause together and correct drift after a loop', async () => {
  const {
    videos: [top, bottom],
    surfaces,
  } = pair();
  top.load();
  assert.ok(top.paused);
  assert.equal(top.style.opacity, '0');
  bottom.load();
  await tick();
  assert.ok(!top.paused && !bottom.paused);
  assert.equal(top.style.opacity, '1');
  assert.equal(bottom.style.opacity, '1');
  top.currentTime = 0.02;
  bottom.currentTime = 5;
  top.dispatchEvent(new Event('timeupdate'));
  assert.equal(bottom.currentTime, top.currentTime);
  sync(surfaces, false);
  assert.ok(top.paused && bottom.paused);
  sync(surfaces, true);
  await tick();
  assert.equal(top.currentTime, 0.02);
});
test('a broken stream or decoding failure restores both poster halves', async () => {
  for (const fail of ['load', 'play']) {
    const {
      videos: [top, bottom],
    } = pair();
    top.load();
    if (fail === 'load') bottom.dispatchEvent(new Event('error'));
    else {
      bottom.play = async () => {
        throw new Error('blocked');
      };
      bottom.load();
    }
    await tick();
    assert.ok(top.paused && bottom.paused && !top.isConnected && !bottom.isConnected);
  }
});

test('autoplay blocked on one screen keeps both stills and permits a manual retry', async () => {
  const {
    videos: [top, bottom],
    surfaces,
  } = pair();
  bottom.play = async () => {
    throw new DOMException('Tap to play', 'NotAllowedError');
  };
  top.load();
  bottom.load();
  await tick();
  assert.ok(top.paused && bottom.paused && top.isConnected && bottom.isConnected);
  assert.equal(top.dataset.blocked, 'true');
  delete bottom.play;
  sync(surfaces, true);
  assert.ok(top.paused && bottom.paused);
  sync(surfaces, true, true);
  await tick();
  assert.ok(!top.paused && !bottom.paused);
  assert.equal(top.style.opacity, '1');
  assert.equal(bottom.style.opacity, '1');
  assert.equal(top.dataset.blocked, undefined);
});
