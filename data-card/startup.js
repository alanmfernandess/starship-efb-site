import { varyCrt } from './crt-timing.js';

const randomBetween = (min,max) => Math.round(min+(max-min)*Math.random());

export function startTerminal(document) {
  const get = id => document.getElementById(id);
  const startup = get('startup');
  const app = document.querySelector('.app');
  const inner = startup.querySelector('.startup-inner');
  const diagnostics = get('startup-diagnostics');
  const tests = [...diagnostics.querySelectorAll('[data-startup-test]')];
  const diagnosticStatus = get('startup-diagnostic-status');
  const mark = get('startup-mark');
  const progress = get('startup-progress');
  const status = get('startup-status');
  const percent = get('startup-percent');
  const sound = get('startup-sound');
  const clocks = [...document.querySelectorAll('[data-local-clock]')];
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let timer;
  let audio;
  let beepPlayed = false;
  let diagnosticStarted = false;

  function updateClock() {
    const date = new Date();
    const text = [date.getHours(), date.getMinutes(), date.getSeconds()]
      .map(part => String(part).padStart(2, '0')).join(':');
    for (const clock of clocks) {
      clock.dateTime = text;
      clock.textContent = text;
    }
  }

  function bootBeep() {
    if (beepPlayed || startup.hidden || audio?.state !== 'running') return;
    beepPlayed = true;
    const at = audio.currentTime;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = 'square';
    oscillator.frequency.value = 415;
    gain.gain.setValueAtTime(.001,at);
    gain.gain.exponentialRampToValueAtTime(.035,at+.012);
    gain.gain.exponentialRampToValueAtTime(.001,at+.07);
    oscillator.connect(gain);
    gain.connect(audio.destination);
    oscillator.start(at);
    oscillator.stop(at+.08);
    oscillator.addEventListener('ended',()=>audio.close().catch(()=>{}),{once:true});
  }

  const Audio = window.AudioContext || window.webkitAudioContext;
  async function enableSound() {
    if (!Audio || beepPlayed || startup.hidden) return;
    try {
      audio ??= new Audio();
      if (audio.state !== 'running') await audio.resume();
      if (startup.hidden) return;
      sound.hidden = true;
      if (diagnosticStarted) bootBeep();
    } catch { sound.hidden = true; }
  }

  function enter() {
    clearTimeout(timer);
    startup.hidden = true;
    app.inert = false;
    motion.removeEventListener('change',skipMotion);
    if (!beepPlayed && audio?.state !== 'closed') audio?.close().catch(()=>{});
  }

  function skipMotion() {
    if (motion.matches) enter();
  }

  function later(fn,min,max) {
    timer = setTimeout(fn,randomBetween(min,max));
  }

  function sweep(min,max,update,finish) {
    let amount = 0;
    let paused = false;
    const pauseAt = randomBetween(26,67);
    function advance() {
      amount = Math.min(100,amount+randomBetween(min,max));
      update(amount);
      if (amount === 100) { later(finish,260,650); return; }
      const stall=!paused&&amount>=pauseAt;
      if (stall) paused=true;
      later(advance,stall?850:130,stall?1850:460);
    }
    advance();
  }

  function presentation() {
    diagnostics.hidden = true;
    get('startup-presentation').hidden = false;
    later(()=>sweep(3,15,amount=>{
      progress.setAttribute('aria-valuenow',String(amount));
      percent.textContent = amount+'%';
      progress.firstElementChild.style.width = amount+'%';
      mark.style.clipPath = 'inset(0 0 '+(100-Math.min(100,amount*1.55))+'% 0)';
    },()=>{
      status.textContent = 'SYSTEM READY';
      later(enter,1400,2200);
    }),520,920);
  }

  function diagnose(index) {
    const display = tests[index];
    if (!display) {
      diagnosticStatus.textContent = 'STARTUP CHECKS COMPLETE';
      later(presentation,800,1350);
      return;
    }
    const check = display.dataset.startupTest;
    if (check === 'config') {
      get('startup-diagnostic-title').textContent = 'SYSTEM FILES';
      diagnosticStatus.textContent = 'PROCESSING STARTUP FILES';
    }
    if (check === 'sector') diagnosticStatus.textContent = 'READING BOOT SECTOR';
    const memory = check === 'memory' || check === 'extended';
    sweep(memory?7:18,memory?24:47,amount=>{
      display.textContent = String(amount).padStart(3,'0')+'%';
    },()=>{
      display.textContent = '100% · OK';
      later(()=>diagnose(index+1),250,530);
    });
  }

  updateClock();
  setInterval(updateClock,250);
  document.addEventListener('visibilitychange',updateClock);
  varyCrt(document.documentElement);
  if (motion.matches) { enter(); return; }
  if (Audio) {
    sound.hidden = false;
    sound.addEventListener('click',enableSound);
    if (navigator.userActivation?.hasBeenActive || navigator.getAutoplayPolicy?.('audiocontext') === 'allowed') enableSound();
  }
  const warm = randomBetween(3800,5800);
  inner.style.setProperty('--startup-warm',warm+'ms');
  inner.hidden = false;
  motion.addEventListener('change',skipMotion);
  timer = setTimeout(()=>{
    diagnosticStarted = true;
    bootBeep();
    diagnose(0);
  },warm);
}
