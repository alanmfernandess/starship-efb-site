export function createTerminalRedraw(main, indicator) {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const idleText = indicator.textContent;
  let animations = [];
  let timer;

  function finish() {
    clearTimeout(timer);
    for (const animation of animations) animation.cancel();
    animations = [];
    indicator.textContent = idleText;
  }

  function redraw(phase) {
    finish();
    if (reducedMotion.matches || typeof main.animate !== 'function') return;

    const screen = main.querySelector('#' + phase + '-view');
    const selectors = {
      mmel: '.mmel-bar, #mmel-index, #mmel-detail',
      logbook: '.log-title, .log-flight, .log-index, .log-detail, .log-footer',
    };
    const blocks = Array.from(screen.querySelectorAll(selectors[phase] ?? '.phase-card, .phase-inputs, .phase-details'));
    if (!Object.hasOwn(selectors, phase)) {
      blocks.unshift(main.querySelector('.flight-strip'));
      if (phase !== 'cruise') blocks.push(main.querySelector(phase === 'takeoff'
        ? '#oei-departure-review' : '#oei-arrival-review'));
    }
    const visible = blocks.filter(block => block.getClientRects().length)
      .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
    if (!visible.length) return;

    indicator.textContent = 'LOADING: PLEASE WAIT';
    // Reserve the existing layout and expose each panel in horizontal scan bands.
    const scanWindow = 2800;
    let end = 0;
    for (const [index, block] of visible.entries()) {
      const duration = index === 0 ? 480 : 1180;
      const delay = index === 0 ? 0 : 180 + (scanWindow - duration - 180) * index / (visible.length - 1);
      const bands = Math.min(14, Math.max(4, Math.round(block.offsetHeight / 34)));
      animations.push(block.animate([{ clipPath: 'inset(0 0 100% 0)' },
        { clipPath: 'inset(0 0 0% 0)' }],
      { delay, duration, easing: `steps(${bands}, end)`, fill: 'both' }));
      end = Math.max(end, delay + duration);
    }
    timer = setTimeout(finish, end);
  }

  // Any immediate interaction restores the full visual target, including keyboard focus.
  main.addEventListener('pointerdown', finish, { passive: true });
  main.addEventListener('focusin', finish);
  reducedMotion.addEventListener('change', finish);
  return { redraw };
}
