import { varyCrt } from './crt-timing.js';

const between = (min, max) => min + (max - min) * Math.random();

export function startTerminal(document,onReady=()=>{}) {
  const get = id => document.getElementById(id);
  const startup = get('startup');
  const app = document.querySelector('.app');
  const inner = startup.querySelector('.startup-inner');
  const terminal = get('startup-terminal');
  const drive = get('startup-drive');
  const progress = get('startup-progress');
  const clocks = [...document.querySelectorAll('[data-utc-clock]')];
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const Audio = window.AudioContext || window.webkitAudioContext;
  const activationEvents = ['pointerup', 'keydown'];
  let frame;
  let audio;
  let recording;
  let soundScheduled = false;
  const lines = [];

  function updateClock() {
    const text = new Date().toISOString().slice(11, 19);
    for (const clock of clocks) {
      clock.dateTime = text + 'Z';
      clock.textContent = text + ' UTC';
    }
  }

  function removeAudioListeners() {
    for (const event of activationEvents) document.removeEventListener(event, enableSound, true);
  }

  function enter() {
    cancelAnimationFrame(frame);
    if(startup.hidden)return;
    startup.hidden = true;
    app.inert = false;
    motion.removeEventListener('change', skipMotion);
    removeAudioListeners();
    if (audio && audio.state !== 'closed') audio.close().catch(() => {});
    onReady();
  }

  function skipMotion() {
    if (motion.matches) enter();
  }

  updateClock();
  setInterval(updateClock, 250);
  document.addEventListener('visibilitychange', updateClock);
  varyCrt(document.documentElement);
  if (motion.matches) { enter(); return; }

  const warm = between(3800, 5800);
  let duration = between(26000, 42000);
  try {
    const key = 'starship.efb.boot-duration';
    const previous = Number(sessionStorage.getItem(key));
    if (Math.abs(duration - previous) < 1000) duration += duration <= 34000 ? 2000 : -2000;
    sessionStorage.setItem(key, String(duration));
  } catch { /* Timing remains randomized when storage is unavailable. */ }
  const finishMemory = duration * between(.35, .45);
  const startDisk = duration * between(.49, .54);
  const stopDisk = duration * between(.88, .92);
  const events = [];
  const clips = [];
  const event = (time, apply) => events.push({ time, apply });
  const clip = (time, offset, length) => clips.push({ time, offset, length });
  const write = (time, text) => event(time, () => {
    lines.push(text);
    terminal.textContent = lines.join('\n');
  });

  write(warm, 'STARSHIP SYSTEM ROM');
  write(warm + 220, '');
  const steps = Array.from({ length: 10 }, () => between(.35, 1.8));
  const totalWeight = steps.reduce((sum, weight) => sum + weight, 0);
  let memoryTime = warm + 600;
  for (const [index, weight] of steps.entries()) {
    memoryTime += weight / totalWeight * (finishMemory - warm - 600);
    event(memoryTime, () => {
      lines[2] = String((index + 1) * 64).padStart(3, ' ') + ' KB OK';
      terminal.textContent = lines.join('\n');
    });
  }
  clip(finishMemory + 250, 2.19, .115);

  write(startDisk - 800, '');
  write(startDisk - 530, 'Booting from drive A:');
  event(startDisk, () => { drive.hidden = false; });
  clip(startDisk, 2.67, between(.88, 1.20));
  const diskSpan = stopDisk - startDisk;
  for (const [part, text, offset, length] of [
    [.17, 'Reading boot sector... OK', 3.59, 1.05],
    [.36, 'Loading CONFIG.SYS', 4.81, .63],
    [.57, 'Loading AUTOEXEC.BAT', 5.41, .67],
    [.79, 'Loading EFB.EXE', 6.16, 1.01],
  ]) {
    const time = startDisk + diskSpan * (part + between(-.035, .035));
    clip(time - 320, offset, length);
    write(time, text);
  }
  event(stopDisk, () => { drive.hidden = true; });
  write((stopDisk + duration) / 2 - 200, '');
  write((stopDisk + duration) / 2, 'STARSHIP EFB READY');
  event(duration, () => {
    get('startup-diagnostics').hidden = true;
    get('startup-presentation').hidden = false;
  });

  let percent = 0;
  let loadingTime = duration + between(520, 920);
  const pauseAt = between(26, 67);
  let paused = false;
  while (percent < 100) {
    percent = Math.min(100, percent + Math.round(between(3, 15)));
    const amount = percent;
    event(loadingTime, () => {
      progress.setAttribute('aria-valuenow', String(amount));
      progress.firstElementChild.style.width = amount + '%';
      get('startup-percent').textContent = amount + '%';
      get('startup-mark').style.clipPath = 'inset(0 0 ' + (100 - Math.min(100, amount * 1.55)) + '% 0)';
    });
    const stall = !paused && amount >= pauseAt && amount < 100;
    if (stall) paused = true;
    loadingTime += stall ? between(850, 1850) : between(130, 460);
  }
  event(loadingTime + 400, () => { get('startup-status').textContent = 'SYSTEM READY'; });
  event(loadingTime + 400 + between(1400, 2200), enter);

  inner.style.setProperty('--startup-warm', warm + 'ms');
  inner.hidden = false;
  const started = performance.now();
  let index = 0;
  function advance(now) {
    while (index < events.length && now - started >= events[index].time) events[index++].apply();
    if (index < events.length) frame = requestAnimationFrame(advance);
  }

  async function enableSound() {
    if (!Audio || startup.hidden || soundScheduled) return;
    try {
      audio ??= new Audio();
      if (audio.state !== 'running') await audio.resume();
      if (startup.hidden || soundScheduled || audio.state !== 'running') return;
      recording ??= fetch(new URL('./assets/startup-floppy.wav', import.meta.url))
        .then(response => {
          if (!response.ok) throw new Error('Startup audio unavailable');
          return response.arrayBuffer();
        })
        .then(bytes => audio.decodeAudioData(bytes));
      const buffer = await recording;
      if (startup.hidden || soundScheduled) return;
      soundScheduled = true;
      removeAudioListeners();
      const elapsed = performance.now() - started;
      for (const { time, offset, length } of clips) {
        if (time <= elapsed) continue;
        const voice = audio.createBufferSource();
        voice.buffer = buffer;
        voice.playbackRate.value = between(.85, 1.12);
        voice.connect(audio.destination);
        voice.onended = () => voice.disconnect();
        voice.start(audio.currentTime + (time - elapsed) / 1000, offset, length);
      }
    } catch { /* Playback restrictions and unavailable audio do not delay the boot. */ }
  }

  motion.addEventListener('change', skipMotion);
  frame = requestAnimationFrame(advance);
  if (Audio) {
    for (const event of activationEvents) document.addEventListener(event, enableSound, true);
    enableSound();
  }
}
