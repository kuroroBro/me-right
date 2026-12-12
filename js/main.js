// UI and glue for Me Right. Rules live in game.js, the transport in room.js.
//
// Host = the shared screen. It owns the game state, runs the clock, and pushes
// a per-viewer redacted snapshot (game.toPublicState) to every phone. It
// renders from the same snapshot with viewerId = null, so the screen can never
// show something a phone could not. Phones send join / answer / rename.

import * as sound from "./audio.js";
import { person, castLook, portrait, CAST_SIZE } from "./cartoon.js";
import { mountThrone, mountWinner } from "./throne.js";
import * as G from "./game.js";
import { POOL } from "./questions.js";
const CATEGORY_LIST = G.categoriesOf(POOL);
let usedSet = new Set(); // questions this host already asked (loaded from storage when hosting starts)
import { hostRoom, joinRoom, normalizeCode } from "./room.js";
import * as store from "./storage.js";

const $ = (id) => document.getElementById(id);
const LETTERS = ["A", "B", "C", "D"];
const SCREENS = ["home", "lobby", "play", "over"];

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

let mode = null; // "host" | "player"
let room = null; // host only: authoritative game state
let net = null; // host only: { code, broadcast, broadcastEach, close }
let client = null; // phone only: { id, send, close }
let clockTimer = null;
let wakeLock = null;

let lastState = null; // newest snapshot rendered
let clockOffset = 0; // host clock minus this device's clock (phones)
let pendingChoice = null; // phone: choice tapped but not yet echoed back
let builtKey = null; // which screen layout is currently built, to update in place
let lobbyKey = null;

// ---------- Small helpers ----------

function show(name) {
  for (const s of SCREENS) $(`screen-${s}`).classList.toggle("hidden", s !== name);
}

let toastTimer = null;
function toast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add("hidden"), 3500);
}

function setHomeError(msg) {
  $("home-error").textContent = msg || "";
}

async function keepAwake() {
  try {
    wakeLock = await navigator.wakeLock?.request("screen");
  } catch {
    /* not supported or denied: the game still works */
  }
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && mode) keepAwake();
});

const pts = (n) => (n > 0 ? `+${n}` : "0");
const seconds = (ms) => `${(ms / 1000).toFixed(1)}s`;

function chips(players, { marks = false } = {}) {
  return players
    .map((p) => {
      const cls = ["chip", p.you ? "you" : "", p.connected ? "" : "off", marks && p.answered ? "done" : ""].join(" ");
      return `<span class="${cls}">${marks && p.answered ? "✓ " : ""}${esc(p.name)}${p.you ? " (you)" : ""}</span>`;
    })
    .join("");
}

// ---------- Native app bridge (GonGames) ----------
// Inside the GonGames app the page runs in a web view with ?native=1. The TV shows the
// page with no buttons (it cannot be touched); the phone or tablet holding the app shows
// native controls and drives the game through window.meRight, and hears about every state
// change through the "meRight" message handler.

const PARAMS = new URLSearchParams(location.search);
const NATIVE = PARAMS.has("native");
if (NATIVE) document.documentElement.classList.add("native");

function nativePost(msg) {
  try {
    window.webkit?.messageHandlers?.meRight?.postMessage(msg);
  } catch {
    /* not inside the app */
  }
}

// The host screen is a TV: size everything from the width so a 1920x1080 screen looks like the 1280x720 design.
function fitHostScreen() {
  const apply = () => { if (mode === "host" || document.body.classList.contains("is-host")) document.documentElement.style.fontSize = `${Math.max(16, window.innerWidth / 80)}px`; };
  apply();
  if (!fitHostScreen.bound) { fitHostScreen.bound = true; window.addEventListener("resize", apply); }
}

function nativeReport() {
  if (!NATIVE || !room) return;
  const st = G.toPublicState(room, null, Date.now());
  nativePost({
    event: "state",
    phase: st.phase,
    code: st.code,
    players: st.players.map((p) => ({ name: p.name, connected: p.connected, answered: p.answered, score: p.score })),
    settings: st.settings,
    categoryList: CATEGORY_LIST,
    pool: G.availableCount(POOL, st.settings, st.settings.noRepeat ? usedSet : null),
    usedCount: usedSet.size,
    repeated: room.repeatedCount || 0,
    qIndex: st.qIndex,
    total: st.total,
    flipAt: st.flipAt,
    mode: st.mode,
    minPlayers: G.MIN_PLAYERS,
    videoEnded: !!document.querySelector(".flip-ended"),
  });
}

window.__mrLog = (text) => nativePost({ event: "log", text });
// Test hook (only with ?debug=1 on the host page): lets the browser tests read the room and steer the scores.
if (/[?&]debug=1/.test(location.search)) Object.defineProperty(window, "__mr", { get: () => ({ room }) });
// Diagnostics for the native app: what the rules/flip video element is doing (a TV is hard to inspect).
if (NATIVE) {
  setInterval(() => {
    const v = hostVideo;
    nativePost({ event: "media", has: !!v, rs: v ? v.readyState : -1, ns: v ? v.networkState : -1,
      err: v && v.error ? v.error.code : 0, paused: v ? v.paused : true, t: v ? Math.round(v.currentTime * 10) / 10 : 0,
      src: v ? (v.currentSrc || v.src || "").split("/").pop() : "", w: window.innerWidth, h: window.innerHeight });
  }, 1500);
}

window.meRight = {
  startHost: () => startHost(),
  act: (a) => mode === "host" && hostAction(a),
  set(key, value) {
    if (mode !== "host") return;
    const v = key === "mix" ? String(value) : key === "categories" ? (Array.isArray(value) ? value : []) : key === "noRepeat" ? !!value : Number(value);
    const r = G.setSettings(room, { [key]: v });
    if (r.error) toast(r.error);
    else store.saveSettings(G.currentSettings(room));
    pushState();
  },
  resetUsed() {
    if (mode !== "host") return;
    usedSet = new Set(); store.clearUsed(); toast("Question history cleared.");
    pushState();
  },
  leave: () => leaveRoom(),
};

// ---------- Host ----------

async function startHost() {
  sound.unlock(); // the Host button is the tap browsers need before they allow sound
  setHomeError("");
  $("host-btn").disabled = true;
  room = G.createRoom("----", store.loadSettings());
  usedSet = store.loadUsed();
  try {
    net = await hostRoom({
      onMessage: onHostMessage,
      onPeerClose: (id) => {
        G.removePlayer(room, id);
        pushState();
      },
      onError: (m) => toast(m),
      onStatus: (ok, m) => { toast(m); nativePost({ event: "net", ok, message: ok ? "" : m }); },
    });
  } catch (err) {
    room = null;
    $("host-btn").disabled = false;
    setHomeError(err.message);
    nativePost({ event: "error", message: err.message });
    return;
  }
  room.code = net.code;
  mode = "host";
  document.body.classList.add("is-host");
  fitHostScreen();
  keepAwake();
  clockTimer = setInterval(() => {
    if (G.tickRoom(room, Date.now())) pushState();
  }, 250);
  pushState();
}

function pushState() {
  if (!room || !net) return;
  // The rapid-fire questions count as asked once that round really begins.
  if (room.rapid && !room.rapidMarked && room.noRepeat) {
    room.rapidMarked = true;
    for (const q of room.rapidDeck) usedSet.add(q.key);
    store.saveUsed(usedSet);
  }
  const now = Date.now();
  net.broadcastEach("state", (id) => G.toPublicState(room, id, now));
  render(G.toPublicState(room, null, now));
  nativeReport();
}

function onHostMessage(playerId, event, payload) {
  const now = Date.now();
  payload = payload && typeof payload === "object" ? payload : {};
  switch (event) {
    case "join": {
      const token = typeof payload.resumeToken === "string" ? payload.resumeToken.slice(0, 64) : null;
      let r = token ? G.rejoinPlayer(room, playerId, token) : { error: "no token" };
      if (r.error) r = G.addPlayer(room, playerId, payload.name, token);
      if (r.error) return { error: r.error };
      pushState();
      return { ok: true, name: r.player.name };
    }
    case "answer": {
      const r = G.submitAnswer(room, playerId, payload.choiceIndex, now);
      if (r.error) return r;
      G.tickRoom(room, now); // resolves the round early if everyone has answered
      pushState();
      return { ok: true };
    }
    case "vote": {
      const r = G.castVote(room, playerId, payload.yes === true);
      if (r.error) return r;
      G.tickRoom(room, now); // everyone has voted: no need to wait out the clock
      pushState();
      return { ok: true };
    }
    case "choose": {
      const r = G.chooseCharacter(room, playerId, payload.index);
      if (r.error) return r;
      pushState();
      return { ok: true };
    }
    case "rename": {
      const r = G.renamePlayer(room, playerId, payload.name);
      if (r.error) return r;
      pushState();
      return { ok: true };
    }
    default:
      return { error: "Unknown request" };
  }
}

function hostAction(act) {
  sound.unlock(); // any host click is the permission browsers want before playing sound
  const now = Date.now();
  let r = {};
  if (act === "start") {
    r = G.startGame(room, POOL, now, Math.random, usedSet);
    if (!r.error && room.noRepeat) { for (const q of room.deck) usedSet.add(q.key); store.saveUsed(usedSet); }
  }
  else if (act === "next") r = G.advanceQuestion(room, now);
  else if (act === "replay" && winScene) return winScene.restart();
  else if (act === "replay") { G.holdVideoPhase(room, now); return flipVideo((v) => { v.currentTime = 0; videoScreen().classList.remove("flip-ended"); nativeReport(); v.muted = false; v.volume = 1; syncSoundButton(v); v.play().catch(() => { v.muted = true; syncSoundButton(v); v.play().catch(() => {}); }); }); }
  else if (act === "sound") return flipVideo((v) => { v.muted = !v.muted; if (!v.muted) v.volume = 1; syncSoundButton(v); });
  else if (act === "again") r = G.playAgain(room);
  else if (act === "close") {
    closeHost();
    return;
  } else if (act === "copy") {
    copyText(joinLink(room.code, NATIVE ? PUBLIC_URL : undefined));
    return;
  }
  if (r.error) toast(r.error);
  pushState();
}

function closeHost() {
  try {
    net?.broadcast("roomClosed", {});
    net?.close();
  } catch {
    /* already closed */
  }
  clearInterval(clockTimer);
  if (NATIVE) {
    nativePost({ event: "closed" });
    return;
  }
  location.href = location.pathname;
}

// Where phones that scan the QR go. In the app the page is local, so the QR needs the public address (GitHub Pages);
// on the web the QR just points at the page being shown.
const PUBLIC_URL = "https://me-right.gondoit.work/";
function joinLink(code, base) {
  const q = new URLSearchParams({ join: code });
  const broker = new URLSearchParams(location.search).get("broker"); // keep a self-hosted broker so phones find the room
  if (broker) q.set("broker", broker);
  return `${base || location.origin + location.pathname.replace(/index\.html$/, "")}?${q}`;
}

// QR code to the join link: scan it and the code is already filled in. Drawn as one SVG path (dark on a white tile).
function qrSvg(url) {
  if (typeof qrcode !== "function") return "";
  const qr = qrcode(0, "M");
  qr.addData(url);
  qr.make();
  const n = qr.getModuleCount(), m = 2;
  let d = "";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + m},${r + m}h1v1h-1z`;
  return `<svg viewBox="0 0 ${n + m * 2} ${n + m * 2}" shape-rendering="crispEdges" role="img" aria-label="QR code to join this room"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#1b1030"/></svg>`;
}

// navigator.clipboard only exists on https / localhost, so a LAN http page needs the old way.
function copyText(text) {
  const done = () => toast("Join link copied");
  const fallback = () => {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;top:0;left:0;opacity:0";
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch { /* blocked */ }
    ta.remove();
    if (ok) done();
    else window.prompt("Copy the join link:", text);
  };
  if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(done, fallback);
  else fallback();
}

// ---------- Phone ----------

async function joinGame(rawCode, name, tokenIn) {
  const code = normalizeCode(rawCode);
  if (code.length !== 4) return { error: "Enter the 4-letter room code." };
  const trimmed = name.trim();
  if (!trimmed) return { error: "Enter your name first." };
  const saved = store.loadSession();
  const token = tokenIn || (saved && saved.code === code ? saved.token : store.newResumeToken());
  try {
    client = await joinRoom(code, { onPush, onClose });
  } catch (err) {
    client = null;
    return { error: err.message };
  }
  mode = "player"; // set before join: the host pushes state before the ack arrives
  let res;
  try {
    res = await client.send("join", { name: trimmed, resumeToken: token });
  } catch (err) {
    res = { error: err.message };
  }
  if (!res || res.error) {
    client.close();
    client = null;
    mode = null;
    return { error: (res && res.error) || "Could not join." };
  }
  store.saveName(res.name);
  store.saveSession({ code, token, name: res.name });
  document.body.classList.remove("is-host");
  keepAwake();
  nativePost({ event: "joined" });
  return {};
}

function onPush(event, payload) {
  if (event === "state") {
    clockOffset = payload.hostNow - Date.now();
    render(payload);
  } else if (event === "roomClosed") {
    leaveRoom("The host closed the room.");
  }
}

function onClose(message) {
  if (mode !== "player") return;
  $("overlay-msg").textContent = `${message} Your seat is saved. Reconnect to keep playing.`;
  $("overlay").classList.remove("hidden");
}

function leaveRoom(message) {
  try {
    client?.close();
  } catch {
    /* already closed */
  }
  client = null;
  mode = null;
  store.clearSession();
  nativePost({ event: "left", message: message || "" });
  $("overlay").classList.add("hidden");
  builtKey = lobbyKey = null;
  show("home");
  if (message) setHomeError(message);
  showRejoin();
}

async function reconnect() {
  const s = store.loadSession();
  if (!s) return leaveRoom("That seat has expired. Join again with the code.");
  $("overlay-retry").disabled = true;
  const r = await joinGame(s.code, s.name, s.token);
  $("overlay-retry").disabled = false;
  if (r.error) {
    $("overlay-msg").textContent = `${r.error} Try again, or leave.`;
    return;
  }
  $("overlay").classList.add("hidden");
}

async function pickChoice(i) {
  if (mode !== "player" || !lastState || lastState.phase !== "question") return;
  if (pendingChoice !== null || lastState.myChoice !== null) return;
  pendingChoice = i;
  navigator.vibrate?.(30);
  updateQuestion(lastState);
  try {
    const r = await client.send("answer", { choiceIndex: i });
    if (r && r.error) throw new Error(r.error);
  } catch (err) {
    pendingChoice = null;
    toast(err.message);
    updateQuestion(lastState);
  }
}

async function chooseMyCharacter(index) {
  if (mode !== "player" || !lastState || lastState.phase !== "lobby") return;
  const me = lastState.players.find((p) => p.you);
  if (!me || me.character === index) return;
  navigator.vibrate?.(20);
  try {
    const r = await client.send("choose", { index });
    if (r && r.error) throw new Error(r.error);
  } catch (err) {
    toast(err.message);
  }
}

async function castMyVote(yes) {
  if (mode !== "player" || !lastState || lastState.phase !== "vote") return;
  navigator.vibrate?.(30);
  document.querySelectorAll("[data-vote]").forEach((b) => b.classList.toggle("picked", (b.dataset.vote === "yes") === yes));
  try {
    const r = await client.send("vote", { yes });
    if (r && r.error) throw new Error(r.error);
  } catch (err) {
    toast(err.message);
  }
}

// ---------- Rendering ----------

function render(st) {
  lastState = st;
  document.title = `Me Right${st.code ? ` · ${st.code}` : ""}`;
  if (mode === "host") sound.scene(st.phase);
  if (st.phase === "lobby" || st.phase === "question" || st.phase === "reveal") stopHostVideo();
  if (st.phase !== "over") { clearPodium(); stopWinScene(); }
  if (st.phase === "lobby") renderLobby(st);
  else if (st.phase === "over") renderOver(st);
  else renderPlay(st);
}

// The host's lobby shows each player as a little stick figure with their name. A figure pops in once, when its
// player joins, then keeps waving; it is not rebuilt on every state update, so the animation never restarts.
// Ranking animation: after each question the leaderboard rows slide from where they were to where they are now,
// totals count up, and a small arrow shows how far each player moved.
const lastShown = new Map(); // player name -> { score, order } as last displayed
function animateRanking(st) {
  const rows = [...document.querySelectorAll(".results .row[data-name]")];
  if (!rows.length) return;
  const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const prevOrder = rows
    .map((r) => ({ name: r.dataset.name, score: (lastShown.get(r.dataset.name) || { score: 0 }).score }))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .map((x) => x.name);
  const hadHistory = lastShown.size > 0;
  rows.forEach((row, newIdx) => {
    const name = row.dataset.name;
    const score = Number(row.dataset.score);
    const prev = lastShown.get(name);
    const from = prev ? prev.score : 0;
    const oldIdx = prevOrder.indexOf(name);
    const delta = oldIdx - newIdx; // > 0: climbed
    const mv = row.querySelector(".mv");
    if (hadHistory && delta !== 0 && mv) {
      mv.textContent = delta > 0 ? `▲${delta}` : `▼${-delta}`;
      mv.classList.add(delta > 0 ? "up" : "down");
    }
    if (reduce) return;
    const h = row.offsetHeight;
    const delay = 700;
    if (hadHistory && delta !== 0) {
      row.animate([{ transform: `translateY(${delta * h}px)`, zIndex: delta > 0 ? 2 : 1 }, { transform: "none", zIndex: delta > 0 ? 2 : 1 }], { duration: 900, delay, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)", fill: "backwards" });
      if (delta > 0) row.animate([{ background: "rgba(255, 210, 63, 0.35)" }, { background: "transparent" }], { duration: 1600, delay, fill: "backwards" });
    }
    const tot = row.querySelector(".tot");
    const gain = row.querySelector(".pts:not(.zero)");
    if (gain) gain.animate([{ transform: "scale(0.2)", opacity: 0 }, { transform: "scale(1.35)", opacity: 1, offset: 0.6 }, { transform: "none", opacity: 1 }], { duration: 500, delay: 250, easing: "ease-out", fill: "backwards" });
    if (tot && score !== from) {
      const start = performance.now() + delay;
      tot.textContent = String(from);
      const step = (now) => {
        const k = Math.min(1, Math.max(0, (now - start) / 900));
        tot.textContent = String(Math.round(from + (score - from) * k));
        if (k < 1 && tot.isConnected) requestAnimationFrame(step);
        else tot.textContent = String(score);
      };
      requestAnimationFrame(step);
    }
  });
  lastShown.clear();
  rows.forEach((row, i) => lastShown.set(row.dataset.name, { score: Number(row.dataset.score), order: i }));
}

const crowd = new Map(); // player name -> element
// A lobby figure: the cartoon character the player picked, waving, with their name under it.
function crowdFigure(character) {
  return `<svg viewBox="-70 -300 140 320" class="cartoon-fig" aria-hidden="true">${person({ look: castLook(character), cls: true, mood: "smile", y: 6 })}</svg>`;
}
function renderCrowd(players) {
  const box = $("lobby-roster");
  box.classList.add("crowd");
  box.classList.remove("roster");
  let fresh = 0;
  const names = new Set(players.map((p) => p.name));
  for (const [name, el] of crowd) {
    if (!names.has(name)) { el.remove(); crowd.delete(name); }
  }
  for (const p of players) {
    let el = crowd.get(p.name);
    if (!el) {
      el = document.createElement("div");
      el.className = "crowd-item new";
      el.innerHTML = `<span class="crowd-fig"></span><span class="crowd-name"></span>`;
      el.querySelector(".crowd-name").textContent = p.name;
      box.appendChild(el);
      crowd.set(p.name, el);
      if (p.connected) fresh += 1;
    }
    if (el.dataset.char !== String(p.character)) {
      // joined, or picked a different character: show it with a little pop
      el.dataset.char = String(p.character);
      el.querySelector(".crowd-fig").innerHTML = crowdFigure(p.character);
      el.classList.remove("swap");
      void el.offsetWidth;
      if (!el.classList.contains("new")) el.classList.add("swap");
    }
    el.classList.toggle("off", !p.connected);
  }
  if (fresh) sound.joined();
}

// Player lobby: pick your character. Taken ones are greyed out and show whose they are.
function charPicker(players) {
  return `<div class="cast-grid">${Array.from({ length: CAST_SIZE }, (_, i) => `<button class="cast-pick" data-char="${i}" aria-label="Character ${i + 1}">${portrait(i, 64)}<span class="cast-tag"></span></button>`).join("")}</div>`;
}
function updateCharPicker(players) {
  const me = players.find((p) => p.you);
  document.querySelectorAll(".cast-pick").forEach((b) => {
    const i = Number(b.dataset.char);
    const owner = players.find((p) => p.character === i);
    b.classList.toggle("mine", !!owner && !!me && owner.id === me.id);
    b.classList.toggle("taken", !!owner && (!me || owner.id !== me.id));
    b.disabled = !!owner && (!me || owner.id !== me.id);
    b.querySelector(".cast-tag").textContent = owner && me && owner.id !== me.id ? owner.name : owner ? "You" : "";
  });
}

function renderLobby(st) {
  show("lobby");
  builtKey = null;
  const host = mode === "host";
  const key = `${mode}:${st.code}`;
  const el = $("screen-lobby");
  const live = st.players.filter((p) => p.connected);
  if (lobbyKey !== key) {
    lobbyKey = key;
    crowd.clear();
    lastShown.clear();
    const s = st.settings;
    const opt = (vals, cur, label) => vals.map((v) => `<option value="${v}"${v === cur ? " selected" : ""}>${label(v)}</option>`).join("");
    el.innerHTML = host
      ? `<h1 class="title" style="font-size:clamp(2rem,6vw,3.4rem)">Me <span>Right</span></h1>
         <div class="lobby-split">
         <div class="room-code-box">
           ${NATIVE
             ? `<span>On your phone, open GonGames, choose Join, then Me Right, and enter the code</span>`
             : `<span>On your phone, go to</span>
           <div class="room-link"><strong style="font-size:1.1rem;letter-spacing:0;padding:0;color:var(--text)">${esc(location.host + location.pathname.replace(/index\.html$/, ""))}</strong></div>
           <span>and enter the code</span>`}
           <div class="room-codeline">
             <strong id="lobby-code">${esc(st.code)}</strong>
             <div class="room-qr" title="Scan to join">${qrSvg(NATIVE ? joinLink(st.code, PUBLIC_URL) : joinLink(st.code))}<span>scan to join</span></div>
           </div>
           <button class="btn btn-small" data-act="copy">Copy join link</button>
         </div>
         <div class="lobby-players"><div id="lobby-roster" class="roster"></div></div>
         </div>
         <p id="lobby-hint" class="muted" style="text-align:center"></p>
         <div class="panel">
           <h2>Game settings</h2>
           <div class="settings">
             <div><label for="set-count">Questions</label><select id="set-count" data-set="questionCount">${opt([6, 10, 16, 20], s.questionCount, (v) => `${v} (rules flip after ${v / 2})`)}</select></div>
             <div><label for="set-timer">Seconds per question</label><select id="set-timer" data-set="timerSeconds">${opt([10, 15, 20, 30], s.timerSeconds, (v) => v)}</select></div>
             <div><label for="set-mix">Question types</label><select id="set-mix" data-set="mix">${opt(["mixed", "binary", "number"], s.mix, (v) => ({ mixed: "Words and numbers", binary: "Words only (2 choices)", number: "Numbers only (4 choices)" })[v])}</select></div>
             <div><label for="set-reveal">After each answer</label><select id="set-reveal" data-set="revealAdvanceSeconds">${opt([0, 5, 8], s.revealAdvanceSeconds, (v) => (v === 0 ? "Host taps Next" : `Auto after ${v}s`))}</select></div>
           </div>
         </div>
         <div class="panel">
           <h2>Categories</h2>
           <div class="cat-tools">
             <button class="btn btn-small" data-cat-all="1">All</button>
             <label class="norepeat"><input type="checkbox" id="set-norepeat" ${s.noRepeat ? "checked" : ""}> Don't repeat questions</label>
             <button class="btn btn-small" id="reset-used" type="button">Reset history</button>
           </div>
           <div class="catchips">${CATEGORY_LIST.map((c) => `<button type="button" class="catchip" data-cat="${esc(c.name)}">${esc(c.name)} <small>${c.count}</small></button>`).join("")}</div>
           <p id="cat-info" class="muted" style="margin:8px 0 0;font-size:.85rem"></p>
         </div>
         <div class="lobby-actions">
           <button id="start-btn" class="btn btn-gold btn-big" data-act="start">Start game</button>
           <button class="btn" data-act="close">Close room</button>
         </div>`
      : `<h1 class="title" style="font-size:clamp(2rem,8vw,3rem)">Me <span>Right</span></h1>
         <div class="room-code-box">
           <span>Room</span><strong id="lobby-code">${esc(st.code)}</strong>
         </div>
         <p style="text-align:center">You're in as <strong id="my-name"></strong></p>
         <div class="panel"><h2>Pick your character</h2>${charPicker()}<p class="muted" style="margin:8px 0 0;text-align:center;font-size:.85rem">This is who appears on the big screen.</p></div>
         <div id="lobby-roster" class="roster"></div>
         <p class="muted" style="text-align:center">Waiting for the host to start. First half: be <strong>wrong</strong>. Halfway, the rules flip.</p>
         <div class="panel">
           <label for="rename-input">Change your name</label>
           <div class="rename-row"><input id="rename-input" maxlength="20" autocomplete="off" /><button class="btn btn-small" id="rename-btn">Save</button></div>
         </div>
         <div class="lobby-actions"><button class="btn" id="leave-btn">Leave room</button></div>`;
  }
  if (host) renderCrowd(st.players);
  else $("lobby-roster").innerHTML = chips(st.players);
  if (host) {
    $("start-btn").disabled = live.length < G.MIN_PLAYERS;
    $("lobby-hint").textContent = live.length ? `${live.length} player${live.length === 1 ? "" : "s"} joined` : "Waiting for players to join…";
    for (const sel of el.querySelectorAll("select[data-set]")) {
      if (document.activeElement !== sel) sel.value = String(st.settings[sel.dataset.set]);
    }
    const chosen = st.settings.categories.length ? st.settings.categories : CATEGORY_LIST.map((c) => c.name);
    for (const b of el.querySelectorAll("[data-cat]")) b.classList.toggle("on", chosen.includes(b.dataset.cat));
    $("set-norepeat").checked = st.settings.noRepeat;
    const pool = G.availableCount(POOL, st.settings, st.settings.noRepeat ? usedSet : null);
    $("cat-info").textContent = `${pool.total} questions in this selection` + (st.settings.noRepeat ? `, ${pool.fresh} not used yet` : "") + (pool.total < st.settings.questionCount ? ". Fewer than the game length: choose more categories." : "");
    $("start-btn").disabled = live.length < G.MIN_PLAYERS || pool.total === 0;
  } else {
    updateCharPicker(st.players);
    const me = st.players.find((p) => p.you);
    if (me) {
      $("my-name").textContent = me.name;
      const ri = $("rename-input");
      if (document.activeElement !== ri && ri.dataset.init !== me.name) {
        ri.value = me.name;
        ri.dataset.init = me.name;
      }
    }
  }
}

function renderPlay(st) {
  show("play");
  lobbyKey = null;
  const key = `${mode}:${st.phase}:${st.qIndex}`;
  const builtNow = builtKey !== key;
  if (builtNow) {
    builtKey = key;
    pendingChoice = null;
    $("screen-play").classList.remove("flip-ended", "flip-novideo", "flip-muted");
    $("screen-play").innerHTML =
      st.phase === "intro" ? buildIntro(st) : st.phase === "flip" ? buildFlip(st) : st.phase === "vote" ? buildVote(st) : st.phase === "final" ? buildFinal(st) : st.phase === "question" ? buildQuestion(st) : buildReveal(st);
  }
  if (st.phase === "vote") updateVote(st);
  if (st.phase === "question") updateQuestion(st);
  if (st.phase === "reveal" && builtNow) animateRanking(st);
  if ((st.phase === "flip" || st.phase === "intro") && mode === "host" && builtNow) setupFlipVideo();
}

// ---------- Rules-flip video (host screen only) ----------

// One <video> element is reused for every clip. Browsers only allow sound for an element that a
// tap has started once, so it is primed by the host's first click and later clips (flip, winner)
// can start with sound on their own, even minutes after the last tap.
let hostVideo = null;
let videoPrimed = false;
const SILENT = "data:audio/wav;base64,UklGRmQGAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YUAGAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
function getHostVideo() {
  if (!hostVideo) {
    hostVideo = document.createElement("video");
    hostVideo.id = "flip-video";
    hostVideo.playsInline = true;
    hostVideo.preload = "auto";
  }
  return hostVideo;
}
function primeVideo() {
  if (videoPrimed) return;
  videoPrimed = true;
  const v = getHostVideo();
  v.muted = false;
  v.src = SILENT;
  v.play().catch(() => {
    videoPrimed = false; // not allowed yet: try again on the next tap
  });
}
document.addEventListener("click", primeVideo, true);
function stopHostVideo() {
  if (hostVideo && !hostVideo.paused) hostVideo.pause();
}

const videoScreen = () => ($("flip-video") && $("flip-video").closest(".screen")) || $("screen-play");

function flipVideo(fn) {
  const v = $("flip-video");
  if (v) fn(v);
}
function syncSoundButton(v) {
  const b = document.querySelector(".flip-controls [data-act='sound']");
  if (b) b.textContent = v.muted ? "Sound off · turn on" : "Sound on";
  videoScreen().classList.toggle("flip-muted", v.muted); // shows the big "Tap for sound" button over the video
}
let revealScoresTimer = null;
function setupFlipVideo() {
  const slot = document.querySelector(".video-slot");
  if (!slot) return;
  const v = getHostVideo();
  slot.appendChild(v);
  const screen = videoScreen();
  const nameEl = document.querySelector(".win-name"); // winner video: the name appears with the reveal
  // Winner screen: the title and scoreboard stay hidden until the name has been announced (3.2 s into the video).
  const winHost = document.querySelector(".win-host.win-wait");
  let announced = false;
  const reveal = () => { if (winHost) winHost.classList.remove("win-wait"); };
  clearTimeout(revealScoresTimer);
  if (winHost) revealScoresTimer = setTimeout(reveal, champion ? 6000 : 9000); // never leave them hidden if the video cannot play
  v.ontimeupdate = nameEl
    ? () => {
        const on = v.currentTime >= 3.2;
        nameEl.classList.toggle("on", on);
        if (on && !announced) { announced = true; sound.finale(); }
        if (v.currentTime >= 5.4) reveal();
      }
    : null;
  v.onended = () => { screen.classList.add("flip-ended"); reveal(); nativeReport(); };
  v.onerror = () => { screen.classList.add("flip-ended", "flip-novideo"); reveal(); };
  v.muted = false;
  v.volume = 1;
  v.src = slot.dataset.src;
  // If the browser still refuses sound, fall back to muted playback and the "Tap for sound" button.
  v.play().catch(() => {
    v.muted = true;
    syncSoundButton(v);
    v.play().catch(() => {});
  });
  syncSoundButton(v);
}

function head(st) {
  const badge =
    st.mode === "rapid" ? `<span class="mode rapid">Rapid fire</span>` : st.mode === "right" ? `<span class="mode right">Be RIGHT</span>` : `<span class="mode wrong">Be WRONG</span>`;
  const count = st.rapid ? `Final round ${st.rapid.index + 1} of ${st.rapid.count}` : `Question ${st.qIndex + 1} of ${st.total}`;
  return `<div class="play-head"><span class="qcount">${count}</span>${badge}<span class="cat">${esc(st.question.c)}</span></div>`;
}

// Halfway: the rules flip. The host screen plays the explainer video (skip / replay / sound);
// phones show the short text card.
// Players see only their own score: the full ranking belongs to the host screen.
function myScoreCard(st, compact = false) {
  // st.standings is only sent after a reveal, so read the score from the player list (always present).
  const me = st.players.find((p) => p.you);
  return `<div class="my-score${compact ? " compact" : ""}">${me && me.character !== undefined ? `<i class="my-avatar">${portrait(me.character, compact ? 40 : 56)}</i>` : ""}<span>Your score</span><strong>${me ? me.score : 0}</strong></div>`;
}

// After the last question the table votes on a rapid-fire final round.
function buildVote(st) {
  const host = mode === "host";
  const n = G.RAPID_COUNT;
  const info = `${n} rapid-fire questions · ${G.RAPID_SECONDS} seconds each · right answers only, bonus points for speed`;
  if (host) {
    return `<div class="vote vote-host">
      <p class="vote-kicker">The main game is over</p>
      <h2 class="vote-title">Play a <span>FINAL ROUND?</span></h2>
      <p class="vote-info">${info}</p>
      <div class="vote-bars"><div class="vote-bar yes"><b id="vote-yes">0</b><span>Yes</span></div><div class="vote-secs" id="vote-secs"></div><div class="vote-bar no"><b id="vote-no">0</b><span>No</span></div></div>
      <div class="timer" id="vote-timer"><i id="vote-timer-bar"></i></div>
      <p class="muted vote-note">Vote on your phone. Not voting counts as yes. Only a majority of No ends the game now.</p>
    </div>`;
  }
  return `<div class="vote">
    <p class="vote-kicker">The main game is over</p>
    <h2 class="vote-title">Play a <span>FINAL ROUND?</span></h2>
    <p class="vote-info">${info}</p>
    <div class="vote-buttons"><button class="btn btn-gold btn-big" data-vote="yes">Yes, bring it!</button><button class="btn btn-big" data-vote="no">No, we're done</button></div>
    ${myScoreCard(st, true)}
    <p class="status" id="vote-status"></p>
  </div>`;
}

function updateVote(st) {
  const v = st.vote;
  if (!v) return;
  if (mode === "host") {
    $("vote-yes").textContent = v.yes;
    $("vote-no").textContent = v.no;
    return;
  }
  document.querySelectorAll("[data-vote]").forEach((b) => b.classList.toggle("picked", v.mine !== null && (b.dataset.vote === "yes") === v.mine));
  $("vote-status").textContent = v.mine === null ? "Not voting counts as yes." : "Vote locked. You can still change it.";
}

function buildFinal(st) {
  const r = st.vote && st.vote.result;
  const tally = r ? `Yes ${r.yes} · No ${r.no}${r.waiting ? ` · ${r.waiting} didn't vote (counts as yes)` : ""}` : "";
  return `<div class="vote vote-final">
    <p class="vote-kicker">${esc(tally)}</p>
    <h2 class="vote-title final-title"><span>FINAL ROUND</span></h2>
    <p class="vote-info">${st.rapid ? st.rapid.count : G.RAPID_COUNT} rapid-fire questions · ${G.RAPID_SECONDS} seconds each</p>
    <p class="vote-info">Only right answers score. Fast is worth more.</p>
    ${mode === "host" ? "" : myScoreCard(st, true)}
  </div>`;
}

function buildFlip(st) {
  const host = mode === "host";
  const rows = st.standings
    .map((s) => `<div class="row"><span class="rk">${s.rank}</span><span class="nm">${esc(s.name)}</span><span></span><span class="tot">${s.score}</span></div>`)
    .join("");
  const text = `<p class="flip-kicker">Halfway there</p>
      <h2 class="flip-title">RULES FLIP!</h2>
      <p class="flip-text">From now on you score by being <strong>RIGHT</strong>.<br>Wrong answers score nothing.</p>`;
  if (!host) {
    return `<div class="flip">${text}${myScoreCard(st)}<p class="status">Watch the big screen…</p></div>`;
  }
  const auto = st.settings.revealAdvanceSeconds > 0;
  return `<div class="flip flip-host">
      <div class="flip-video"><div class="video-slot" data-src="video/flip.mp4"></div><button class="unmute" data-act="sound">🔊 Tap for sound</button></div>
      <div class="flip-side">
        ${text}
        <div class="standings">${rows}</div>
        <div class="flip-controls">
          <button class="btn btn-gold btn-big" data-act="next"><span class="when-playing">Skip rules &amp; start</span><span class="when-ended">Start round</span></button>
          <button class="btn" data-act="replay">Replay rules</button>
          <button class="btn btn-small" data-act="sound">Sound on</button>
        </div>
        <p class="muted flip-note">${auto ? "Auto pace: the round starts by itself shortly after the video." : "Start the round when everyone is ready."}</p>
      </div>
    </div>`;
}

// Before question 1: the how-to-play video on the host screen (skip / replay / sound); phones get a short card.
function buildIntro(st) {
  const text = `<p class="flip-kicker">How to play</p>
      <h2 class="flip-title">BE WRONG!</h2>
      <p class="flip-text">First half: pick the <strong>WRONG</strong> answer, fast. <br>On number questions the farther from the truth, the more it pays. <br>Halfway, the rules flip.</p>`;
  if (mode !== "host") {
    return `<div class="flip">${text}<p class="status">Watch the big screen…</p></div>`;
  }
  const auto = st.settings.revealAdvanceSeconds > 0;
  return `<div class="flip flip-host flip-stack">
      <div class="flip-video"><div class="video-slot" data-src="video/intro.mp4"></div><button class="unmute" data-act="sound">🔊 Tap for sound</button></div>
      <div class="flip-side">
        ${text}
        <div class="flip-controls">
          <button class="btn btn-gold btn-big" data-act="next"><span class="when-playing">Skip rules &amp; start</span><span class="when-ended">Start game</span></button>
          <button class="btn" data-act="replay">Replay rules</button>
          <button class="btn btn-small" data-act="sound">Sound on</button>
        </div>
        <p class="muted flip-note">${auto ? "Auto pace: question 1 starts by itself shortly after the video." : "Start the first question when everyone is ready."}</p>
      </div>
    </div>`;
}

function buildQuestion(st) {
  const q = st.question;
  const four = q.choices.length === 4;
  const host = mode === "host";
  const hint =
    st.mode === "rapid"
      ? "RAPID FIRE: pick the RIGHT answer. Fastest scores most!"
      : st.mode === "right"
      ? four
        ? "Pick the RIGHT number. Fast!"
        : "Pick the RIGHT answer. Fast!"
      : four
        ? "Number question: pick a WRONG number. The farther from the truth, the more it pays."
        : "Pick the WRONG answer. Fast!";
  const choices = q.choices
    .map((c, i) =>
      host
        ? `<div class="choice"><span class="letter">${LETTERS[i]}</span><span class="txt">${esc(c)}</span></div>`
        : `<button class="choice" data-choice="${i}"><span class="letter">${LETTERS[i]}</span><span class="txt">${esc(c)}</span></button>`
    )
    .join("");
  return `${head(st)}
    <div class="timer" id="timer"><i id="timer-bar"></i></div><div class="secs" id="secs"></div>
    <p class="rule-hint">${hint}</p>
    <h2 class="question">${esc(q.q)}</h2>
    <div class="choices ${four ? "four" : "two"}" id="choices">${choices}</div>
    ${host ? `<div id="answered" class="roster"></div>` : `<p class="status" id="status"></p>${myScoreCard(st, true)}`}`;
}

// Updates only what changes while a question is open, so a phone's tap is never
// swallowed by a re-render.
function updateQuestion(st) {
  if (mode === "host") {
    $("answered").innerHTML = chips(st.players.filter((p) => p.connected), { marks: true });
    return;
  }
  const mine = st.myChoice !== null ? st.myChoice : pendingChoice;
  const choices = $("choices");
  if (!choices) return;
  choices.classList.toggle("locked", mine !== null);
  choices.querySelectorAll(".choice").forEach((b) => {
    const i = Number(b.dataset.choice);
    b.classList.toggle("picked", mine === i);
    b.disabled = mine !== null;
  });
  const waiting = st.players.filter((p) => p.connected && !p.answered).length;
  const status = $("status");
  status.className = `status${mine !== null ? " ok" : ""}`;
  status.textContent = mine === null ? "" : waiting > 0 ? `Locked in. Waiting for ${waiting} more…` : "Locked in!";
}

function buildReveal(st) {
  const q = st.question;
  const res = st.result;
  const four = q.choices.length === 4;
  const host = mode === "host";
  const choices = q.choices
    .map((c, i) => {
      const right = i === q.correctIndex;
      const who = res.results.filter((r) => r.choiceIndex === i).map((r) => esc(r.name)).join(", ");
      const tag = st.mode === "rapid" ? (right ? "Right" : "Wrong · scores 0") : st.mode === "right" ? (right ? `Right · scores ${q.rightBase}` : "Wrong · scores 0") : right ? "Right · scores 0" : `Wrong · up to ${q.base[i]}`;
      return `<div class="choice ${right ? "right" : "wrong"}">
        <span class="letter">${LETTERS[i]}</span>
        <span class="txt">${esc(c)}<span class="tag">${tag}</span>${who ? `<span class="who">${who}</span>` : ""}</span>
      </div>`;
    })
    .join("");
  // The table is the leaderboard (overall order), so you can watch players climb and fall each question.
  const byId = Object.fromEntries(res.results.map((r) => [r.playerId, r]));
  const me = st.players.find((p) => p.you);
  const rows = st.standings
    .map((sr) => {
      const r = byId[sr.playerId] || { name: sr.name, points: 0, status: "none", first: false, playerId: sr.playerId };
      const note = r.status === "right" ? " (right)" : r.status === "none" ? " (no answer)" : "";
      const flop = r.first ? (st.mode === "right" ? `<small>first to be right +${G.SCORING.firstRightBonus}</small>` : `<small>first to flop +${G.SCORING.firstWrongBonus}</small>`) : "";
      return `<div class="row${me && me.id === r.playerId ? " you" : ""}" data-name="${esc(sr.name)}" data-score="${sr.score}"><span class="rk">${sr.rank}</span><span class="nm">${esc(sr.name)}${note}${flop}</span><span class="pts${r.points ? "" : " zero"}">${pts(r.points)}</span><span class="tot">${sr.score}</span><span class="mv"></span></div>`;
    })
    .join("");
  let banner = "";
  if (!host && me) {
    const mineRes = res.results.find((r) => r.playerId === me.id);
    if (mineRes && mineRes.points > 0) {
      const label = st.mode === "wrong" ? "Wrong!" : "Right!";
      const bonus = mineRes.first ? (st.mode === "right" ? `First to be right: +${G.SCORING.firstRightBonus} bonus · ` : `First to flop: +${G.SCORING.firstWrongBonus} bonus · `) : "";
      banner = `<div class="banner win">${label} ${pts(mineRes.points)}<small>${bonus}locked in at ${seconds(mineRes.elapsedMs)}</small></div>`;
    } else if (mineRes && mineRes.status === "right") {
      banner = `<div class="banner">Oops, you got it right<small>0 points</small></div>`;
    } else if (mineRes && mineRes.status === "wrong") {
      banner = `<div class="banner">Oops, wrong<small>0 points</small></div>`;
    } else {
      banner = `<div class="banner">Too slow<small>0 points</small></div>`;
    }
  }
  const last = st.qIndex + 1 >= st.total;
  const hush = st.qIndex + 2 >= st.total; // the last two questions: names and scores are blurred so the podium stays a surprise
  const next = host
    ? st.rapid
      ? `<p class="muted" style="text-align:center">Next rapid-fire question coming up…</p>`
      : st.settings.revealAdvanceSeconds > 0
      ? `<p class="muted" style="text-align:center">Next question in ${st.settings.revealAdvanceSeconds}s…</p>`
      : `<div class="next-row"><button class="btn btn-gold btn-big" data-act="next">${last ? "Continue" : "Next question"}</button></div>`
    : `<p class="status">${st.settings.revealAdvanceSeconds > 0 || st.rapid ? "" : "Waiting for the host…"}</p>`;
  return `${head(st)}
    ${banner}
    <h2 class="question">${esc(q.q)}</h2>
    <div class="play-grid">
      <div class="choices ${four ? "four" : "two"}">${choices}</div>
      <div>${host ? `<div class="results${st.standings.length > 8 ? " dense" : ""}${hush ? " hushed" : ""}">${hush ? `<p class="hush-note">Standings are hidden until the podium</p>` : ""}${rows}</div>` : myScoreCard(st)}</div>
    </div>
    ${next}`;
}

// "And the winner is…": the live winner scene with the players' own characters. The name plaque and the scoreboard
// appear on cue (3.2 s and 5.4 s), the same timing the old clip had.
let winScene = null;
function stopWinScene() {
  if (winScene) winScene.stop();
  winScene = null;
}
function startWinScene(st, winners) {
  stopWinScene();
  // the throne scene just announced the new winner: no drum roll, no second "and the winner is"
  const champion = !!st.leadersBefore;
  const at = (s) => (champion ? Math.max(0, s - 3.0) : s);
  const charOf = (id) => castLook((st.players.find((p) => p.id === id) || {}).character || 0);
  const scores = [...new Set(st.standings.map((s) => s.score))];
  const place = (n) => (scores[n] === undefined ? null : charOf(st.standings.find((s) => s.score === scores[n]).playerId));
  const scene = mountWinner($("win-root"), { winners: winners.slice(0, 3).map((w) => castLook(w.character || 0)), second: place(1), third: place(2), champion });
  const nameEl = document.querySelector(".win-name");
  const winHost = document.querySelector(".win-host.win-wait");
  let raf = 0, t0 = 0, rolled, announced;
  const reveal = () => winHost && winHost.classList.remove("win-wait");
  const run = () => {
    cancelAnimationFrame(raf);
    t0 = performance.now();
    rolled = announced = false;
    if (nameEl) nameEl.classList.remove("on");
    const tick = () => {
      const t = (performance.now() - t0) / 1000;
      scene.render(Math.min(t, scene.duration));
      if (!champion && !rolled && t >= 0.2) { rolled = true; sound.podiumRoll(); }
      if (t >= at(3.2) && !announced) { announced = true; if (nameEl) nameEl.classList.add("on"); if (!champion) sound.finale(); }
      if (t >= at(5.4)) reveal();
      if (t < scene.duration) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  };
  clearTimeout(revealScoresTimer);
  revealScoresTimer = setTimeout(reveal, 9000);
  winScene = { restart: run, stop: () => { cancelAnimationFrame(raf); clearTimeout(revealScoresTimer); } };
  run();
}

function renderOver(st) {
  show("over");
  lobbyKey = null;
  const key = `${mode}:over`;
  if (builtKey === key) return;
  builtKey = key;
  const host = mode === "host";
  const winners = st.players.filter((p) => st.winnerIds.includes(p.id));
  const top = st.standings[0] ? st.standings[0].score : 0;
  const title =
    top === 0
      ? `Nobody scored.<br><span>Tough crowd.</span>`
      : `🏆 <span>${winners.map((w) => esc(w.name)).join(" &amp; ")}</span><br>${winners.length > 1 ? "win" : "wins"}`;
  const me = st.players.find((p) => p.you);
  const rows = st.standings
    .map(
      (s) =>
        `<div class="row${me && me.id === s.playerId ? " you" : ""}"><span class="rk">${s.rank}</span><span class="nm">${esc(s.name)}</span><span></span><span class="tot">${s.score}</span></div>`
    )
    .join("");
  const finish = () => {
    const winnerNames = winners.map((w) => esc(w.name)).join(" &amp; ");
    if (host) {
      const small = winners.map((w) => w.name).join(" & ").length > 14 ? " small" : "";
      $("screen-over").classList.remove("flip-ended", "flip-novideo", "flip-muted");
      $("screen-over").innerHTML = `<div class="flip flip-host win-host${top > 0 ? " win-wait" : ""}">
        ${top > 0 ? `<div class="flip-video"><div id="win-root"></div><div class="win-name${small}">${winnerNames}</div></div>` : ""}
        <div class="flip-side">
          <h2 class="winner">${title}</h2>
          <div class="standings">${rows}</div>
          <div class="next-row"><button class="btn btn-gold btn-big" data-act="again">Play again</button><button class="btn" data-act="close">Close room</button></div>
          ${top > 0 ? `<div class="flip-controls"><button class="btn btn-small" data-act="replay">Replay</button></div>` : ""}
        </div>
      </div>`;
      if (top > 0) startWinScene(st, winners);
      return;
    }
    $("screen-over").innerHTML = `<h2 class="winner">${title}</h2>
      ${myScoreCard(st)}
      <p class="status">Waiting for the host…</p><div class="lobby-actions"><button class="btn" id="leave-btn">Leave room</button></div>`;
  };
  const steps = top > 0 ? podiumSteps(st) : [];
  if (top > 0 && st.leadersBefore) {
    // The final round knocked the leader off the top: they step down and the new winner takes the throne.
    const charOf = (p) => (p ? p.character : 0);
    const olds = st.players.filter((p) => st.leadersBefore.includes(p.id));
    steps.push({
      kind: "throne",
      oldNames: olds.map((p) => p.name).join(" & "),
      oldChar: charOf(olds[0]),
      newNames: winners.map((w) => w.name).join(" & "),
      newChar: charOf(winners[0]),
    });
  }
  if (!steps.length) return finish();
  playPodium(steps, finish, host);
}

// ---------- Podium reveal: third place, then second, then the winner video ----------

const PODIUM_STEP_MS = 9800; // the roll builds for 3 s, then the name lands and gets its applause
const PODIUM_REVEAL_MS = 3000;
let podiumTimer = null;
let throneTimers = [];
function clearPodium() {
  throneTimers.forEach(clearTimeout);
  throneTimers = [];
  clearTimeout(revealTimer);
  clearTimeout(podiumTimer);
  podiumTimer = null;
}
const ORD = { 2: "Second", 3: "Third" };
// A cartoon person (a look made from the name, so it is the same character everywhere) on a small round podium,
// bowing forward three times.
function bowFigure(character) {
  const look = castLook(character);
  const disc = `<ellipse cx="0" cy="22" rx="84" ry="17" fill="#b98a12" stroke="#1b1030" stroke-width="5"/><ellipse cx="0" cy="12" rx="84" ry="17" fill="#ffd23f" stroke="#1b1030" stroke-width="5"/>`;
  return `<div class="pod"><svg viewBox="-100 -300 200 340" width="150" height="255">${disc}${person({ look, cls: true, mood: "smile", y: 6 })}</svg></div>`;
}
// Confetti pieces fly out of the card and fall; pure CSS, so it works on phones and the TV alike.
const CONFETTI = ["#ff3d7f", "#ffd23f", "#35e0d3", "#9b7bff", "#ff7a59"];
function confettiBurst(host, seed) {
  const box = document.createElement("div");
  box.className = "confetti-burst";
  for (let n = 0; n < 48; n++) {
    const i = document.createElement("i");
    const a = (Math.random() - 0.5) * Math.PI * 1.25; // fan upwards
    const v = 160 + Math.random() * 260;
    i.style.cssText = `--dx:${Math.sin(a) * v * 1.4}px;--dy:${-Math.cos(a) * v}px;--rot:${Math.random() * 900 - 450}deg;--d:${1.3 + Math.random() * 0.9}s;background:${CONFETTI[(n + seed) % 5]};width:${8 + Math.random() * 8}px;height:${5 + Math.random() * 7}px`;
    box.appendChild(i);
  }
  host.appendChild(box);
  setTimeout(() => box.remove(), 2600);
}
function podiumSteps(st) {
  const out = [];
  // Places by distinct score (1st, 2nd, 3rd), so a tie for 2nd still leaves a "third place" step to reveal.
  const scores = [...new Set(st.standings.map((s) => s.score))];
  for (const place of [3, 2]) {
    const score = scores[place - 1];
    if (score === undefined) continue;
    const group = st.standings.filter((s) => s.score === score);
    out.push({ rank: place, names: group.map((g) => g.name).join(" & "), score, character: (st.players.find((p) => p.id === group[0].playerId) || {}).character || 0 });
  }
  return out;
}
let revealTimer = null;
function playPodium(steps, finish, host) {
  clearPodium();
  const el = $("screen-over");
  let i = 0;
  const showStep = () => {
    if (i >= steps.length) {
      clearPodium();
      finish();
      return;
    }
    const s = steps[i++];
    if (s.kind === "throne") return showThrone(s);
    if (host) sound.podiumRoll();
    el.innerHTML = `<div class="podium-step" data-rank="${s.rank}">
        <p class="podium-kicker">And in ${ORD[s.rank].toLowerCase()} place…</p>
        <div class="bow-fig" aria-hidden="true">${bowFigure(s.character)}</div>
        <div class="podium-card hidden-card"><span class="podium-rank">${s.rank}</span><span class="podium-name">${esc(s.names)}</span><span class="podium-score">${s.score} pts</span></div>
        <button class="btn btn-small podium-skip" id="podium-skip">${host ? "Skip reveal" : "Skip"}</button>
      </div>`;
    $("podium-skip").addEventListener("click", () => {
      clearTimeout(revealTimer);
      i = steps.length;
      showStep();
    });
    // Hold the name back while the drum roll builds, then reveal it with the applause.
    clearTimeout(revealTimer);
    revealTimer = setTimeout(() => {
      const card = el.querySelector(".podium-card");
      if (card) card.classList.remove("hidden-card");
      const stepEl = el.querySelector(".podium-step");
      if (stepEl) {
        stepEl.classList.add("bowing"); // the figure takes a bow while the confetti goes off
        confettiBurst(stepEl, s.rank);
      }
      if (host) sound.podiumHit(s.rank);
    }, PODIUM_REVEAL_MS);
    podiumTimer = setTimeout(showStep, PODIUM_STEP_MS);
  };
  // The dethroning scene, drawn live with the two players' own characters (host screen and phones alike).
  const showThrone = (s) => {
    el.innerHTML = `<div class="throne-host"><div class="throne-frame"><div id="throne-root"></div>
        <div class="tt tt-lead"><b>${esc(s.oldNames)}</b> is in the lead…</div>
        <div class="tt tt-new">${esc(s.newNames)}</div>
        <div class="tt tt-old">${esc(s.oldNames)}</div></div>
        <button class="btn btn-small podium-skip" id="podium-skip">${host ? "Skip reveal" : "Skip"}</button></div>`;
    const scene = mountThrone($("throne-root"), { oldLook: castLook(s.oldChar), newLook: castLook(s.newChar) });
    const tt = (c) => el.querySelector(c);
    let done = false;
    let raf = 0;
    const end = () => {
      if (done) return;
      done = true;
      cancelAnimationFrame(raf);
      showStep();
    };
    $("podium-skip").addEventListener("click", () => {
      done = true;
      cancelAnimationFrame(raf);
      clearPodium();
      i = steps.length;
      showStep();
    });
    const t0 = performance.now();
    let rolled = false, hit = false, cheered = false;
    const tick = () => {
      if (done) return;
      const t = (performance.now() - t0) / 1000;
      scene.render(Math.min(t, scene.duration));
      tt(".tt-lead")?.classList.toggle("on", t >= 0.3 && t < 2.0);
      tt(".tt-new")?.classList.toggle("on", t >= 4.7);
      tt(".tt-old")?.classList.toggle("on", t >= 5.3);
      if (host) {
        if (!rolled && t >= 0.4) { rolled = true; sound.podiumRoll(); }
        if (!hit && t >= 4.7) { hit = true; sound.podiumHit(1); }
        if (!cheered && t >= 4.6) { cheered = true; sound.finale(); }
      }
      if (t >= scene.duration + 0.4) return end();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    throneTimers.push(setTimeout(() => cancelAnimationFrame(raf), 20000)); // cleanup guard
  };
  showStep();
}

// ---------- Timer bar (every frame, off the host clock) ----------

function frame() {
  const st = lastState;
  const bar = $("timer-bar");
  if (st && st.phase === "question" && st.deadline && bar) {
    const now = Date.now() + (mode === "host" ? 0 : clockOffset);
    const total = (st.timerSeconds || st.settings.timerSeconds) * 1000;
    const left = Math.max(0, st.deadline - now);
    bar.style.transform = `scaleX(${Math.min(1, left / total)})`;
    $("timer").classList.toggle("low", left < 5000);
    $("secs").textContent = `${Math.ceil(left / 1000)}s`;
    if (mode === "host") sound.countdown(Math.ceil(left / 1000));
  }
  if (st && st.phase === "vote" && st.vote && st.vote.deadline && $("vote-timer-bar")) {
    const left = Math.max(0, st.vote.deadline - (Date.now() + (mode === "host" ? 0 : clockOffset)));
    $("vote-timer-bar").style.transform = `scaleX(${Math.min(1, left / G.VOTE_MS)})`;
    $("vote-secs").textContent = `${Math.ceil(left / 1000)}`;
  }
  requestAnimationFrame(frame);
}

// ---------- Wiring ----------

function showRejoin() {
  const old = $("rejoin-panel");
  if (old) old.remove();
  const s = store.loadSession();
  if (!s) return;
  const panel = document.createElement("div");
  panel.className = "panel";
  panel.id = "rejoin-panel";
  panel.innerHTML = `<h2>Welcome back</h2><p class="muted">Rejoin room <strong>${esc(s.code)}</strong> as <strong>${esc(s.name)}</strong>?</p><button class="btn btn-primary" id="rejoin-btn">Rejoin</button>`;
  $("screen-home").insertBefore(panel, $("screen-home").querySelector(".panel"));
  $("rejoin-btn").addEventListener("click", async () => {
    $("rejoin-btn").disabled = true;
    const r = await joinGame(s.code, s.name, s.token);
    if (r.error) {
      setHomeError(r.error);
      $("rejoin-btn").disabled = false;
    }
  });
}

document.addEventListener("click", (e) => {
  const act = e.target.closest("[data-act]");
  if (act && mode === "host") return hostAction(act.dataset.act);
  const choice = e.target.closest("[data-choice]");
  if (choice) return pickChoice(Number(choice.dataset.choice));
  const pick = e.target.closest("[data-char]");
  if (pick) return chooseMyCharacter(Number(pick.dataset.char));
  const vote = e.target.closest("[data-vote]");
  if (vote) return castMyVote(vote.dataset.vote === "yes");
  if (e.target.closest("#leave-btn")) return leaveRoom();
  if (e.target.closest("#rename-btn") && client) {
    client.send("rename", { name: $("rename-input").value }).then((r) => r && r.error && toast(r.error), (err) => toast(err.message));
  }
});

function applySetting(patch) {
  const r = G.setSettings(room, patch);
  if (r.error) toast(r.error);
  else store.saveSettings(G.currentSettings(room));
  pushState();
}
document.addEventListener("click", (e) => {
  if (mode !== "host" || !room) return;
  const cat = e.target.closest("[data-cat]");
  if (cat) {
    const all = CATEGORY_LIST.map((c) => c.name);
    const cur = room.categories.length ? room.categories : all;
    const next = cur.includes(cat.dataset.cat) ? cur.filter((n) => n !== cat.dataset.cat) : [...cur, cat.dataset.cat];
    if (!next.length) return toast("Keep at least one category.");
    return applySetting({ categories: next.length === all.length ? [] : next });
  }
  if (e.target.closest("[data-cat-all]")) return applySetting({ categories: [] });
  if (e.target.closest("#reset-used")) { usedSet = new Set(); store.clearUsed(); toast("Question history cleared."); pushState(); }
});
document.addEventListener("change", (e) => {
  if (e.target.id === "set-norepeat" && mode === "host" && room) return applySetting({ noRepeat: e.target.checked });
  const sel = e.target.closest("select[data-set]");
  if (!sel || mode !== "host") return;
  const v = sel.dataset.set === "mix" ? sel.value : Number(sel.value);
  const r = G.setSettings(room, { [sel.dataset.set]: v });
  if (r.error) toast(r.error);
  else store.saveSettings(G.currentSettings(room));
  pushState();
});

async function doJoin() {
  setHomeError("");
  $("join-btn").disabled = true;
  const r = await joinGame($("code-input").value, $("name-input").value);
  $("join-btn").disabled = false;
  if (r.error) setHomeError(r.error);
}

$("host-btn").addEventListener("click", startHost);
$("join-btn").addEventListener("click", doJoin);
$("code-input").addEventListener("keydown", (e) => e.key === "Enter" && doJoin());
$("name-input").addEventListener("keydown", (e) => e.key === "Enter" && doJoin());
function syncAudioButton() {
  $("audio-toggle").textContent = sound.isOn() ? "♪ Sound on" : "♪ Sound off";
}
$("audio-toggle").addEventListener("click", () => {
  sound.unlock();
  sound.setOn(!sound.isOn());
  syncAudioButton();
});
syncAudioButton();
$("overlay-retry").addEventListener("click", reconnect);
$("overlay-home").addEventListener("click", () => leaveRoom());
window.addEventListener("pagehide", () => {
  if (mode === "host") {
    try {
      net?.broadcast("roomClosed", {});
    } catch {
      /* page is going away */
    }
  }
});

$("name-input").value = store.loadName();
const joinParam = new URLSearchParams(location.search).get("join");
if (joinParam) {
  $("code-input").value = normalizeCode(joinParam).slice(0, 4);
  if (!$("name-input").value) $("name-input").focus();
}
showRejoin();
show("home");
requestAnimationFrame(frame);
if (NATIVE) {
  // The app opens the page ready to host, or ready to join with the name it already knows.
  if (PARAMS.get("host")) startHost();
  else if (joinParam && PARAMS.get("name")) {
    joinGame(joinParam, PARAMS.get("name")).then((r) => {
      if (r.error) nativePost({ event: "error", message: r.error });
    });
  }
}
