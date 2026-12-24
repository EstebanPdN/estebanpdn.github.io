// Gallery of the Twilight Princess 3D page. Only the large picture changes: the
// next one fades in over the current one and the rest of the section stays still.
(() => {
  const gallery = document.querySelector('[data-gallery]');
  const picture = gallery.querySelector('.tp-gallery-picture');
  const place = gallery.querySelector('figcaption [role=status]');
  const thumbs = [...gallery.querySelectorAll('.tp-gallery-thumbs button')];
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let current = 0;

  async function show(index) {
    if (index === current) return;
    current = index;
    thumbs.forEach((thumb, position) =>
      thumb.setAttribute('aria-pressed', String(position === index)),
    );
    const source = thumbs[index].querySelector('img');
    const next = new Image(source.width, source.height);
    next.src = source.src;
    next.alt = source.alt;
    place.textContent = source.dataset.place;
    await next.decode().catch(() => {});
    if (index !== current) return;
    picture.append(next);
    const older = [...picture.children].slice(0, -1);
    const removeOlder = () => older.forEach((image) => image.remove());
    if (reducedMotion.matches) removeOlder();
    else
      next.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 320,
        easing: 'ease-out',
      }).onfinish = removeOlder;
  }

  thumbs.forEach((thumb, index) => thumb.addEventListener('click', () => show(index)));
  gallery.querySelectorAll('[data-gallery-step]').forEach((button) =>
    button.addEventListener('click', () => {
      show((current + Number(button.dataset.galleryStep) + thumbs.length) % thumbs.length);
    }),
  );
})();
