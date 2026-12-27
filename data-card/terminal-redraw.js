import { playLoading } from './crt-timing.js';

export function createTerminalRedraw(main, indicator) {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const idleText = indicator.textContent;
  let activeBlocks = [];
  let cancelLoading;

  function finish() {
    cancelLoading?.();
    cancelLoading = undefined;
    for (const block of activeBlocks) block.style.removeProperty('clip-path');
    activeBlocks = [];
    indicator.textContent = idleText;
  }

  function redraw(phase) {
    finish();
    if (reducedMotion.matches) return;

    const screen = main.querySelector('#' + phase + '-view');
    const selectors = {
      takeoff: ':scope > .f1-panel',
      mmel: '.mmel-bar, #mmel-index, #mmel-detail',
      performance: '.perf-header, .perf-actions, [data-perf-screen]',
      logbook: '.log-title, .log-flight, .log-index, .log-detail, .log-footer',
    };
    const blocks = Array.from(screen.querySelectorAll(selectors[phase] ?? '.phase-card, .phase-inputs, .phase-details'));
    blocks.unshift(main.querySelector('.flight-strip'));
    if (phase === 'takeoff' || phase === 'landing') blocks.push(main.querySelector(phase === 'takeoff'
      ? '#oei-departure-review' : '#oei-arrival-review'));
    const visible = blocks.filter(block => block.getClientRects().length)
      .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
    if (!visible.length) return;

    activeBlocks = visible;
    cancelLoading = playLoading({
      min: 1700, max: 4300, finish,
      update(percent) {
        indicator.textContent = `LOADING ${percent}%`;
        for (const [index, block] of activeBlocks.entries()) {
          const start = 55 * index / Math.max(1, activeBlocks.length - 1);
          const bands = Math.min(14, Math.max(4, Math.round(block.offsetHeight / 34)));
          const progress = Math.min(1, Math.max(0, (percent - start) / 45));
          const shown = Math.floor(progress * bands) / bands * 100;
          block.style.clipPath = `inset(-2px -2px ${100 - shown}% -2px)`;
        }
      },
    });
  }

  // Any immediate interaction restores the full visual target, including keyboard focus.
  main.addEventListener('pointerdown', finish, { passive: true });
  main.addEventListener('focusin', finish);
  reducedMotion.addEventListener('change', finish);
  return { redraw };
}
