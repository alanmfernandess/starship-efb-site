export function startTerminal(document) {
  const startup = document.querySelector('#startup');
  const app = document.querySelector('.app');
  const mark = document.querySelector('#startup-mark');
  const progress = document.querySelector('#startup-progress');
  const status = document.querySelector('#startup-status');
  const percent = document.querySelector('#startup-percent');
  const enter = document.querySelector('#startup-enter');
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
  const duration = 8000 + Math.random() * 8000;
  const started = performance.now();
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let timer;

  function draw(elapsed) {
    const ready = elapsed >= duration;
    const logo = Math.min(1, Math.max(0, (elapsed - 300) / 1900));
    mark.style.clipPath = `inset(0 0 ${100 - Math.floor(logo * 19) / 19 * 100}% 0)`;
    const amount = Math.round(Math.max(0, (elapsed - 2400) / (duration - 2400)) * 100);
    progress.setAttribute('aria-valuenow', amount);
    percent.textContent = String(amount).padStart(2, '0') + '%';
    bars.forEach((bar, index) => bar.toggleAttribute('data-lit', amount >= (index + 1) * 4));
    const nextStatus = ready ? 'SYSTEM READY' : elapsed < 1800 ? 'CRT INITIALIZING' : 'LOADING: PLEASE WAIT';
    if (status.textContent !== nextStatus) status.textContent = nextStatus;
    if (!ready) return;
    clearInterval(timer);
    startup.setAttribute('data-ready', '');
    enter.hidden = false;
  }

  function skipMotion() {
    if (motion.matches) draw(duration);
  }

  enter.addEventListener('click', () => {
    startup.hidden = true;
    app.inert = false;
    motion.removeEventListener('change', skipMotion);
    document.querySelector('.phase-control[aria-pressed="true"]').focus({ preventScroll: true });
  });
  if (motion.matches) draw(duration);
  else {
    timer = setInterval(() => draw(Math.min(duration, performance.now() - started)), 150);
    motion.addEventListener('change', skipMotion);
  }
}
