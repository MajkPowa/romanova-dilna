(() => {
  'use strict';
  const section = document.getElementById('postup');
  if (!section) return;
  const panel = section.querySelector('.split');
  const list = section.querySelector('.stages');
  const renders = section.querySelector('.products');
  const items = [...list.querySelectorAll('details')];
  const images = [...renders.querySelectorAll('img')];
  const last = items.length - 1;
  const plain = matchMedia('(prefers-reduced-motion: reduce), (max-height: 609px), print');
  let pinned = false, current = 0, stride = 0, inset = 0, previous = 0;
  let gesture = null;

  function show(index) {
    current = index;
    items.forEach((item, i) => {
      if (item.open !== (index === i)) item.open = index === i;
      images[i].classList.toggle('active', index === i);
    });
  }
  function position() {
    return (inset - section.getBoundingClientRect().top) / stride;
  }
  function closest(value) {
    return Math.max(0, Math.min(last, Math.round(value)));
  }
  function align(index, value) {
    // At every stop the panel is in exactly the same place. Keep native
    // scrolling before the first and beyond the last, including inertia.
    const distance = (index - value) * stride;
    previous = index;
    if (Math.abs(distance) > 1) window.scrollBy({top: distance, behavior:'instant'});
  }
  function reset() { gesture = null }
  function begin(type, direction = 0) {
    if (!pinned || window.visualViewport?.scale > 1.01) return reset();
    // Chromium can composite a wheel delta before delivering a passive
    // listener. Start at the last sampled position, before that delta.
    const at = previous, now = performance.now();
    if (gesture && gesture.type === type && type !== 'touch' &&
        gesture.direction === direction && now - gesture.time < 165 &&
        (gesture.stop == null || now - gesture.stopped < 450)) {
      gesture.time = now;
      return;
    }
    const from = at < -.01 ? -1 : at > last + .01 ? last + 1 : closest(at);
    gesture = { type, direction, from, stop:null, time:now };
  }
  function scroll() {
    if (!pinned) return;
    const at = position(), now = performance.now(), g = gesture;
    previous = at;
    if (g && now - g.time < (g.type === 'touch' ? 1350 : 360)) {
      if (g.stop != null) {
        align(g.stop, at);
        return;
      }
      const direction = g.direction || Math.sign(at - g.from);
      const next = g.from + direction;
      const entering = g.from === -1 || g.from === last + 1;
      const distance = direction * (at - g.from);
      // One flick should land on one step, even when the OS would carry
      // the page several screens further. A fresh touch is never delayed.
      if (direction && next >= 0 && next <= last &&
          distance >= (entering ? 1 : .10)) {
        g.stop = next;
        g.stopped = now;
        show(next);
        align(next, at);
        return;
      }
    }
    // Scroll bar, anchors, history and assistive navigation move freely.
    const index = closest(at);
    if (current !== index) show(index);
  }
  addEventListener('touchstart', event => {
    reset();
    if (event.touches.length === 1 && !event.target.closest('dialog,nav'))
      begin('touch');
  }, {passive:true});
  function touchTime() {
    if (gesture?.type === 'touch') gesture.time = performance.now();
  }
  addEventListener('touchmove', touchTime, {passive:true});
  addEventListener('touchend', touchTime, {passive:true});
  addEventListener('wheel', event => {
    if (event.ctrlKey || Math.abs(event.deltaY) <= Math.abs(event.deltaX) ||
        event.target.closest('dialog,nav')) return reset();
    begin('wheel', Math.sign(event.deltaY));
  }, {passive:true});
  addEventListener('keydown', event => {
    const dir = {PageDown:1,PageUp:-1,ArrowDown:1,ArrowUp:-1,' ':event.shiftKey ? -1 : 1}[event.key];
    if (!dir || event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented ||
        event.target.closest('dialog,input,textarea,select') ||
        (event.key === ' ' && event.target.closest('button,summary'))) return reset();
    begin('key', dir);
  });
  addEventListener('scroll', scroll, {passive:true});
  addEventListener('click', reset, true);
  addEventListener('pointerdown', reset, true);
  addEventListener('hashchange', reset);
  addEventListener('popstate', reset);
  items.forEach((item, index) => {
    item.querySelector('summary').addEventListener('click', event => {
      if (!pinned || item.open) return;
      event.preventDefault();
      show(index);
      align(index, position());
    });
  });

  let measuredWidth, measuredHeight;
  function layout() {
    reset();
    pinned = false;
    if (!plain.matches) {
      section.classList.remove('in-flow');
      section.classList.add('is-pinned', 'measuring');
      section.style.removeProperty('--list-height');
      items.forEach((item, i) => {
        if (images[i].parentNode !== renders) renders.append(images[i]);
        item.open = true;
      });
      // Measure the actual typeface and wrapping, including user text scaling.
      const heights = items.map(item => item.querySelector('p').getBoundingClientRect().height);
      const longest = Math.max(...heights);
      const height = list.getBoundingClientRect().height - heights.reduce((a,b) => a+b,0) + longest;
      section.style.setProperty('--list-height', Math.ceil(height) + 'px');
      section.style.setProperty('--copy-height', Math.ceil(longest) + 'px');
      show(current);
      const style = getComputedStyle(panel);
      inset = parseFloat(style.top);
      stride = (section.offsetHeight - panel.offsetHeight) / last;
      pinned = stride > 0 && panel.scrollHeight <= panel.clientHeight + 1 &&
        panel.getBoundingClientRect().height <= innerHeight - inset + 1;
      section.classList.remove('measuring');
    }
    if (pinned) {
      measuredWidth = innerWidth;
      measuredHeight = panel.offsetHeight;
      previous = position();
      show(closest(previous));
    } else {
      section.classList.remove('is-pinned');
      section.classList.add('in-flow');
      items.forEach((item, i) => {
        if (images[i].parentNode !== item) item.querySelector('summary').after(images[i]);
        item.open = true;
      });
    }
  }
  let frame;
  function requestLayout() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(layout);
  }
  addEventListener('resize', () => {
    // Mobile browser controls can change innerHeight in the middle of
    // a flick without changing the usable small viewport (svh).
    if (pinned && innerWidth === measuredWidth && panel.offsetHeight === measuredHeight) return;
    if (!pinned && plain.matches) return;
    requestLayout();
  });
  plain.addEventListener('change', requestLayout);
  document.fonts.ready.then(requestLayout);
  layout();
})();
