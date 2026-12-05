import { playLoading, varyCrt } from './crt-timing.js';

export function startTerminal(document) {
  const startup = document.querySelector('#startup');
  const app = document.querySelector('.app');
  const mark = document.querySelector('#startup-mark');
  const progress = document.querySelector('#startup-progress');
  const status = document.querySelector('#startup-status');
  const percent = document.querySelector('#startup-percent');
  const clocks = [...document.querySelectorAll('[data-local-clock]')];

  function updateClock() {
    const date = new Date();
    const text = [date.getHours(), date.getMinutes(), date.getSeconds()]
      .map(part => String(part).padStart(2, '0')).join(':');
    for (const clock of clocks) {
      clock.dateTime = text;
      clock.textContent = text;
    }
  }

  updateClock();
  setInterval(updateClock, 250);
  document.addEventListener('visibilitychange', updateClock);

  const bars = Array.from({ length: 25 }, () => document.createElement('span'));
  progress.append(...bars);
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let cancelLoading;
  let logoAnimation;

  function update(amount) {
    progress.setAttribute('aria-valuenow', amount);
    percent.textContent = String(amount).padStart(2, '0') + '%';
    bars.forEach((bar, index) => bar.toggleAttribute('data-lit', amount >= (index + 1) * 4));
    if (amount > 0 && status.textContent !== 'LOADING: PLEASE WAIT') status.textContent = 'LOADING: PLEASE WAIT';
  }

  function enter() {
    cancelLoading?.();
    logoAnimation?.cancel();
    startup.hidden = true;
    app.inert = false;
    motion.removeEventListener('change', skipMotion);
  }

  function skipMotion() {
    if (motion.matches) {
      update(100);
      enter();
    }
  }

  varyCrt(document.documentElement);
  if (motion.matches) skipMotion();
  else {
    logoAnimation = mark.animate([{ clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0)' }],
      { duration: 1900, delay: 300, easing: 'steps(19, end)', fill: 'both' });
    cancelLoading = playLoading({ min: 8000, max: 16000, update, finish: enter });
    motion.addEventListener('change', skipMotion);
  }
}
