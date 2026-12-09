// Host-screen sound: a background loop while questions are on, and a countdown tick in the
// last seconds. Browsers only allow sound after a tap, so unlock() runs from the host's
// button clicks. Everything is optional: with no audio support the game is silent.
const KEY = "meright.music";
const MUSIC_VOLUME = 0.22;

let ctx = null;
let music = null;
let wanted = false; // should the loop be playing right now?
let fade = null;
let lastTick = null;

function stored() {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}
let on = stored();

export function isOn() {
  return on;
}

export function setOn(value) {
  on = value;
  try {
    localStorage.setItem(KEY, value ? "on" : "off");
  } catch {
    /* storage blocked */
  }
  apply();
}

// Call from a click handler.
export function unlock() {
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === "suspended") ctx.resume();
    if (!music) {
      music = new Audio("audio/game-loop.wav");
      music.loop = true;
      music.volume = 0;
      music.preload = "auto";
    }
  } catch {
    ctx = null;
  }
  apply();
}

function ramp(to, ms) {
  if (!music) return;
  clearInterval(fade);
  const from = music.volume;
  const steps = Math.max(1, Math.round(ms / 50));
  let i = 0;
  fade = setInterval(() => {
    i += 1;
    music.volume = Math.min(1, Math.max(0, from + ((to - from) * i) / steps));
    if (i >= steps) {
      clearInterval(fade);
      if (to === 0) music.pause();
    }
  }, 50);
}

function apply() {
  if (!music) return;
  if (wanted && on) {
    if (music.paused) music.play().catch(() => {});
    ramp(MUSIC_VOLUME, 800);
  } else if (!music.paused) {
    ramp(0, wanted ? 150 : 500);
  }
}

// Question and reveal screens have music; videos, lobby and the end screen do not.
export function scene(phase) {
  wanted = phase === "question" || phase === "reveal";
  apply();
}

function beep(freq, ms, gain) {
  if (!ctx || !on) return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = "square";
  osc.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + ms / 1000);
  osc.connect(g).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + ms / 1000 + 0.02);
}

// Called every frame with the whole seconds left; ticks once per second from 5 down to 1.
export function countdown(secondsLeft) {
  if (secondsLeft === lastTick) return;
  lastTick = secondsLeft;
  if (secondsLeft >= 1 && secondsLeft <= 5) beep(secondsLeft === 1 ? 1175 : 880, secondsLeft === 1 ? 220 : 90, 0.12);
}
