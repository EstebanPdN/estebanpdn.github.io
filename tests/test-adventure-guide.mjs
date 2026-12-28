import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const script = new vm.Script(
  readFileSync(new URL('../src/features/games/adventure-guide.js', import.meta.url), 'utf8'),
);

function guide(withDial) {
  const makeButton = (label) => ({
    attrs: { 'aria-controls': label, 'aria-label': label },
    getAttribute(key) {
      return this.attrs[key];
    },
    setAttribute(key, value) {
      this.attrs[key] = value;
    },
    addEventListener(type, fn) {
      this[type] = fn;
    },
    focus() {
      this.focused = true;
    },
  });
  const panels = { A: {}, B: {}, C: {} };
  const choices = Object.keys(panels).map(makeButton);
  const directions = [
    'Up',
    'Up right',
    'Right',
    'Down right',
    'Down',
    'Down left',
    'Left',
    'Up left',
  ].map(makeButton);
  const blade = { style: {} },
    label = {};
  const scenes = {
    querySelectorAll: () => choices,
    addEventListener(type, fn) {
      this[type] = fn;
    },
  };
  const dial = {
    ...scenes,
    querySelectorAll: () => directions,
    querySelector: () => blade,
    setPointerCapture() {},
  };
  const parts = {
    '[data-scenes]': scenes,
    '[data-compass]': withDial ? dial : null,
    '.swipe-label': label,
  };
  script.runInNewContext({
    document: { querySelector: (key) => parts[key], getElementById: (id) => panels[id] },
  });
  return { choices, scenes, panels, directions, dial, label, blade };
}

test('the three captures have one visible selection, with two-way keyboard wrapping', () => {
  for (const withDial of [true, false]) {
    const { choices, scenes, panels } = guide(withDial);
    choices[0].click();
    for (const [from, key, to] of [
      [0, 'ArrowLeft', 2],
      [2, 'ArrowDown', 0],
      [0, 'ArrowRight', 1],
      [1, 'ArrowUp', 0],
    ]) {
      scenes.keydown({ target: choices[from], key, preventDefault() {} });
      assert.equal(choices[to].focused, true);
      for (const [index, choice] of choices.entries()) {
        assert.equal(choice.attrs['aria-pressed'], String(index === to));
        assert.equal(panels[choice.attrs['aria-controls']].hidden, index !== to);
      }
    }
  }
});
test('swipes and buttons select the same eight directions and ignore jitter or cancelled gestures', () => {
  const { directions, dial, label, blade } = guide(true);
  const down = {
    pointerId: 1,
    isPrimary: true,
    button: 0,
    target: { closest: () => null },
    clientX: 0,
    clientY: 0,
  };
  for (let i = 0; i < 8; i++) {
    const radians = (i * Math.PI) / 4;
    directions[(i + 1) % 8].click();
    dial.pointerdown(down);
    dial.pointerup({
      pointerId: 1,
      clientX: 50 * Math.sin(radians),
      clientY: -50 * Math.cos(radians),
    });
    assert.equal(directions[i].attrs['aria-pressed'], 'true');
    assert.equal(label.textContent, 'Swipe ' + directions[i].attrs['aria-label'].toLowerCase());
    assert.equal(blade.style.transform, 'rotate(' + i * 45 + 'deg)');
  }
  dial.pointerdown(down);
  dial.pointerup({ ...down, clientX: 2 });
  dial.pointerdown(down);
  dial.lostpointercapture();
  dial.pointerup({ ...down, clientX: 80 });
  assert.equal(label.textContent, 'Swipe up left');
});
