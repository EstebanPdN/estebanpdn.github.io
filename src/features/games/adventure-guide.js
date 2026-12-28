// A capture and its explanation always change together. The active selection
// lives in the DOM, so history restores the same panel when a scene remounts.
(() => {
  const scenes = document.querySelector('[data-scenes]');
  const choices = [...scenes.querySelectorAll('button')];
  for (const button of choices) {
    button.addEventListener('click', () => {
      for (const choice of choices) {
        const selected = choice === button;
        choice.setAttribute('aria-pressed', String(selected));
        document.getElementById(choice.getAttribute('aria-controls')).hidden = !selected;
      }
    });
  }
  scenes.addEventListener('keydown', (event) => {
    const from = choices.indexOf(event.target);
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step || from < 0) return;
    event.preventDefault();
    const next = choices[(from + step + choices.length) % choices.length];
    next.focus();
    next.click();
  });

  const dial = document.querySelector('[data-compass]');
  if (!dial) return;
  const arrows = [...dial.querySelectorAll('button')];
  const label = document.querySelector('.swipe-label');
  const blade = dial.querySelector('.blade');
  let start;
  function point(index) {
    const selected = arrows[index];
    for (const button of arrows) button.setAttribute('aria-pressed', String(button === selected));
    blade.style.transform = 'rotate(' + index * 45 + 'deg)';
    label.textContent = 'Swipe ' + selected.getAttribute('aria-label').toLowerCase();
  }
  arrows.forEach((button, index) => button.addEventListener('click', () => point(index)));
  dial.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0 || event.target.closest('button')) return;
    start = { x: event.clientX, y: event.clientY, id: event.pointerId };
    dial.setPointerCapture(event.pointerId);
  });
  dial.addEventListener('pointerup', (event) => {
    if (start?.id !== event.pointerId) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    start = null;
    if (Math.hypot(dx, dy) >= 20) point((Math.round((Math.atan2(dx, -dy) * 4) / Math.PI) + 8) % 8);
  });
  dial.addEventListener('lostpointercapture', () => {
    start = null;
  });
})();
