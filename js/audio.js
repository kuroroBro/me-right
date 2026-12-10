// Host-screen sound: a happy loop in the lobby, a background loop while questions are on, a countdown tick,
// a drum roll that builds over the last seconds, and applause on the reveal and for the winner. Browsers only allow sound after a tap, so unlock() runs from the host's
// button clicks. Everything is optional: with no audio support the game is silent.
const KEY = "meright.music";
const MUSIC_VOLUME = 0.22;

let ctx = null;
const TRACKS = { lobby: { src: "audio/lobby-loop.mp3", volume: 0.3 }, game: { src: "audio/game-loop.wav", volume: MUSIC_VOLUME } };
const tracks = {}; // name -> { el, fade }
let want = null; // which loop should be playing right now
let lastTick = null;
let ducked = false;
let prevPhase = null;
let rolled = false; // a drum roll already played for this question
const sfx = {}; // name -> Audio (primed on unlock)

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
  if (!on) stopRoll();
  apply();
}

// Call from a click handler (the native app has no such restriction).
export function unlock() {
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === "suspended") ctx.resume();
  } catch {
    ctx = null;
  }
  for (const [name, t] of Object.entries(TRACKS)) {
    if (tracks[name]) continue;
    const el = new Audio(t.src);
    el.loop = true;
    el.volume = 0;
    el.preload = "auto";
    tracks[name] = { el, fade: null };
  }
  for (const name of ["join-pop", "drumroll", "reveal-clap", "finale"]) {
    if (sfx[name]) continue;
    const el = new Audio(`audio/${name}.mp3`);
    el.preload = "auto";
    sfx[name] = el;
  }
  apply();
}

function ramp(name, to, ms) {
  const tr = tracks[name];
  if (!tr) return;
  clearInterval(tr.fade);
  const from = tr.el.volume;
  const steps = Math.max(1, Math.round(ms / 50));
  let i = 0;
  tr.fade = setInterval(() => {
    i += 1;
    tr.el.volume = Math.min(1, Math.max(0, from + ((to - from) * i) / steps));
    if (i >= steps) {
      clearInterval(tr.fade);
      if (to === 0) tr.el.pause();
    }
  }, 50);
}

function apply() {
  for (const name of Object.keys(tracks)) {
    const el = tracks[name].el;
    if (on && want === name) {
      if (el.paused) el.play().catch(() => {});
      ramp(name, TRACKS[name].volume * (ducked ? 0.35 : 1), ducked ? 200 : 800);
    } else if (!el.paused) {
      ramp(name, 0, want ? 400 : 500);
    }
  }
}

function play(name, volume = 0.85) {
  const el = sfx[name];
  if (!el || !on) return;
  try {
    el.pause();
    el.currentTime = 0;
    el.volume = volume;
    el.play().catch(() => {});
  } catch {
    /* sound is optional */
  }
}

function stopRoll() {
  const el = sfx.drumroll;
  if (el && !el.paused) el.pause();
  if (ducked) {
    ducked = false;
    apply();
  }
}

// The lobby, question and reveal screens have music (the lobby's is a different, happier loop); videos and the end
// screen do not. Phase changes also trigger the reveal applause and the winner's cheer.
export function scene(phase) {
  const was = prevPhase;
  prevPhase = phase;
  want = phase === "lobby" ? "lobby" : phase === "question" || phase === "reveal" || phase === "vote" || phase === "final" ? "game" : null;
  if (phase !== "question") lastTick = null;
  if (phase === "question" && was !== "question") rolled = false;
  if (phase === "reveal" && was === "question") {
    stopRoll();
    play("reveal-clap", 0.9);
  } else if (phase !== "question") {
    stopRoll();
  }
  apply();
}

// The end-of-game podium: a drum roll while the place is announced, applause when the name appears, and a
// fanfare with the winner. (Each plays only on the host, whose sounds are unlocked.)
export function podiumRoll() {
  play("drumroll", 0.85);
}
export function podiumHit(place) {
  const el = sfx.drumroll;
  if (el && !el.paused) el.pause();
  play("reveal-clap", place === 2 ? 1 : 0.85);
}
export function finale() {
  play("finale", 0.95);
}

// A new player appears in the lobby.
export function joined() {
  play("join-pop", 0.8);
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
  if (secondsLeft === 3 && !rolled) {
    rolled = true;
    ducked = true;
    apply();
    play("drumroll", 0.8);
  }
  if (secondsLeft >= 1 && secondsLeft <= 5) beep(secondsLeft === 1 ? 1175 : 880, secondsLeft === 1 ? 220 : 90, 0.12);
}
