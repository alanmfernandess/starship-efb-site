export function loadingFrames(duration, random = Math.random) {
  const frames = [];
  let progress = 0;
  while (progress < 100) {
    progress = Math.min(100, progress + 2 + Math.floor(random() * 9));
    frames.push({ progress, weight: 0.25 + random() ** 2 * 2.75 });
  }

  const pauseIndex = 1 + Math.floor(random() * (frames.length - 2));
  const weight = frames.reduce((sum, frame) => sum + frame.weight, 0);
  const movingTime = duration * 0.82;
  let elapsed = 0;
  return frames.map((frame, index) => {
    elapsed += movingTime * frame.weight / weight + (index === pauseIndex ? duration * 0.18 : 0);
    return { progress: frame.progress, elapsed: index === frames.length - 1 ? duration : elapsed };
  });
}

export function playLoading({ min, max, update, finish }) {
  const duration = min + Math.random() * (max - min);
  const frames = loadingFrames(duration);
  const started = performance.now();
  let index = 0;
  let timer;

  function advance() {
    const elapsed = performance.now() - started;
    const firstIndex = index;
    while (index < frames.length && frames[index].elapsed <= elapsed) index++;
    if (index > firstIndex) update(frames[index - 1].progress);
    if (index === frames.length) finish();
    else timer = setTimeout(advance, Math.max(1, frames[index].elapsed - elapsed));
  }

  update(0);
  timer = setTimeout(advance, frames[0].elapsed);
  return () => clearTimeout(timer);
}

export function varyCrt(screen) {
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let timer;
  const randomBetween = (min, max) => min + Math.random() * (max - min);
  function vary() {
    clearTimeout(timer);
    if (motion.matches) {
      for (const key of ['--crt-line-step','--crt-line-strength','--crt-band-strength','--crt-period']) {
        screen.style.removeProperty(key);
      }
      return;
    }
    screen.style.setProperty('--crt-line-step', Math.round(randomBetween(2, 6)) + 'px');
    screen.style.setProperty('--crt-line-strength', randomBetween(0.12, 0.28).toFixed(3));
    screen.style.setProperty('--crt-band-strength', randomBetween(0.025, 0.095).toFixed(3));
    screen.style.setProperty('--crt-period', randomBetween(3.6, 13).toFixed(2) + 's');
    timer = setTimeout(vary, randomBetween(2400, 6600));
  }
  motion.addEventListener('change', vary);
  vary();
}
