// Same-page links on the Twilight Princess 3D page glide to their section instead of
// jumping. Reduced motion keeps the browser's instant jump.
//
// The page runs inside a mounted controller scope, so this works on the
// document's scrolling element directly instead of window globals, and turns
// the stylesheet's `scroll-behavior: smooth` off while it drives each frame.
(() => {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
  let running = 0;

  function glide(target) {
    const root = document.scrollingElement || document.documentElement;
    const padding = parseFloat(getComputedStyle(root).scrollPaddingTop) || 0;
    const start = root.scrollTop;
    const end = Math.max(
      0,
      Math.min(
        target.getBoundingClientRect().top + start - padding,
        root.scrollHeight - root.clientHeight,
      ),
    );
    const distance = end - start;
    // Long enough to be seen, never sluggish: about 0.9 s to 1.6 s.
    const duration = Math.min(1600, Math.max(900, Math.abs(distance) * 0.7));
    const started = performance.now();
    const id = ++running;
    const previous = root.style.scrollBehavior;
    root.style.scrollBehavior = 'auto';
    const stop = () => {
      running++;
    };
    root.addEventListener('wheel', stop, { once: true, passive: true });
    root.addEventListener('touchstart', stop, { once: true, passive: true });
    const finish = () => {
      root.style.scrollBehavior = previous;
      root.removeEventListener('wheel', stop);
      root.removeEventListener('touchstart', stop);
    };
    const frame = (now) => {
      if (id !== running) return finish();
      const progress = Math.min(1, (now - started) / duration);
      root.scrollTop = start + distance * ease(progress);
      if (progress < 1) requestAnimationFrame(frame);
      else finish();
    };
    requestAnimationFrame(frame);
  }

  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest?.('a[href^="#"]');
    if (!link || reducedMotion.matches) return;
    const id = decodeURIComponent(link.getAttribute('href').slice(1));
    const target = id && document.getElementById(id);
    if (!target) return;
    event.preventDefault();
    history.pushState(history.state, '', `#${encodeURIComponent(id)}`);
    glide(target);
  });
})();
