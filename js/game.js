// Pure game logic for Me Right: no DOM, no network, fully unit-testable.
// See specs/001-me-right/{spec,plan}.md.
//
// The twist: you score by being WRONG, fast and far.
//  - A 2-choice question (non-number answer) has one right and one wrong choice.
//  - A 4-choice question (number answer) has one right and three wrong choices;
//    the wrong choice farthest from the truth pays the most.
//  - A wrong answer pays  base x speedFactor  (+ a bonus for the first wrong
//    answer of the round). A right answer, or no answer, pays 0.
// `now` (ms epoch) is always passed in so every rule is deterministic in tests.

export const MIN_PLAYERS = 1;
export const MAX_PLAYERS = 12;
export const CHARACTER_COUNT = 12; // selectable cartoon characters (one per seat; see cartoon.js)
export const MIN_TIMER = 5;
export const MAX_TIMER = 60;
export const MIN_QUESTIONS = 4; // always even: the second half plays by flipped rules
export const MAX_QUESTIONS = 30;
export const MIXES = ["mixed", "binary", "number"];
export const SCORING = {
  binaryBase: 200, // flat base for a 2-choice question's single wrong choice
  rankStep: 100, // 4-choice: base = rankStep x (1 nearest wrong .. 3 farthest wrong)
  firstWrongBonus: 100,
  rightBinary: 200, // second half: base for the single right choice of a 2-choice question
  rightNumber: 300, // second half: base for the right choice of a 4-choice question
  firstRightBonus: 100, // second half: first player to be right
  minSpeedFactor: 0.5, // speed factor at the buzzer; 1.0 for an instant answer
  roundTo: 5,
};
// Final round: after the last question the players vote on a rapid-fire bonus round.
export const RAPID_COUNT = 5;
export const RAPID_SECONDS = 6;
export const RAPID_REVEAL_MS = 3500;
export const RAPID_BASE = 100; // right answer; plus up to RAPID_SPEED more for speed
export const RAPID_SPEED = 100;
export const VOTE_MS = 10000;
export const FINAL_CARD_MS = 4000;
export const INTRO_AUTO_MS = 50000; // auto-pace mode only: how long the how-to-play video stays up (the video is ~43 s)
export const FLIP_AUTO_MS = 30000; // auto-pace mode only: how long the rules-flip video/card stays up (the video is ~21 s)
export const DEFAULT_SETTINGS = {
  questionCount: 10,
  timerSeconds: 15,
  revealAdvanceSeconds: 0, // 0 = the host taps Next
  mix: "mixed",
  categories: [], // empty = every category
  noRepeat: true, // the host remembers asked questions and avoids them while fresh ones remain
};

const clampInt = (v, lo, hi, fallback) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
};

// The game is split in half (wrong answers score, then right answers score), so the count is even.
const evenCount = (n) => (n % 2 === 0 ? n : n + 1 <= MAX_QUESTIONS ? n + 1 : n - 1);

export function sanitizeSettings(raw = {}) {
  return {
    questionCount: evenCount(clampInt(raw.questionCount, MIN_QUESTIONS, MAX_QUESTIONS, DEFAULT_SETTINGS.questionCount)),
    timerSeconds: clampInt(raw.timerSeconds, MIN_TIMER, MAX_TIMER, DEFAULT_SETTINGS.timerSeconds),
    revealAdvanceSeconds: clampInt(raw.revealAdvanceSeconds, 0, 30, DEFAULT_SETTINGS.revealAdvanceSeconds),
    mix: MIXES.includes(raw.mix) ? raw.mix : DEFAULT_SETTINGS.mix,
    categories: Array.isArray(raw.categories) ? [...new Set(raw.categories.filter((c) => typeof c === "string"))].slice(0, 80) : [],
    noRepeat: raw.noRepeat === undefined ? DEFAULT_SETTINGS.noRepeat : !!raw.noRepeat,
  };
}

// ---------- Deck building ----------

export function shuffle(arr, rng = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function formatNumber(n, unit = "") {
  return Number(n).toLocaleString("en-US") + unit;
}

// Pool entries:
//   { t: "b", c, q, r, w }          2-choice: right answer r, wrong answer w
//   { t: "n", c, q, a, w: [x,y,z], u? }  4-choice: number a, three wrong numbers, optional unit suffix u
// Deck entries (what the engine plays):
//   { key, type, c, q, choices: [string], correctIndex, base: [points per choice, 0 for the right one] }
export function makeQuestion(e, rng = Math.random) {
  if (e.t === "b") {
    const flip = rng() < 0.5;
    const choices = flip ? [e.w, e.r] : [e.r, e.w];
    const correctIndex = flip ? 1 : 0;
    return {
      key: `b:${e.q}`,
      type: "binary",
      c: e.c,
      q: e.q,
      choices,
      correctIndex,
      base: choices.map((_, i) => (i === correctIndex ? 0 : SCORING.binaryBase)),
      rightBase: SCORING.rightBinary,
    };
  }
  const values = [e.a, ...e.w].sort((x, y) => x - y);
  const correctIndex = values.indexOf(e.a);
  const dists = [...new Set(values.filter((v) => v !== e.a).map((v) => Math.abs(v - e.a)))].sort((x, y) => x - y);
  return {
    key: `n:${e.q}`,
    type: "number",
    c: e.c,
    q: e.q,
    choices: values.map((v) => formatNumber(v, e.u || "")),
    correctIndex,
    base: values.map((v) => (v === e.a ? 0 : (dists.indexOf(Math.abs(v - e.a)) + 1) * SCORING.rankStep)),
    rightBase: SCORING.rightNumber,
  };
}

// Identity of a pool entry across games (the host remembers these to avoid repeats).
export const entryKey = (e) => `${e.t}:${e.q}`;

export function categoriesOf(pool) {
  const counts = new Map();
  for (const e of pool) counts.set(e.c, (counts.get(e.c) || 0) + 1);
  return [...counts].map(([name, count]) => ({ name, count }));
}

const inSelection = (pool, mix, categories) => {
  const wanted = mix === "binary" ? ["b"] : mix === "number" ? ["n"] : ["b", "n"];
  return pool.filter((e) => wanted.includes(e.t) && (!categories || !categories.length || categories.includes(e.c)));
};

// How many questions match the mix and categories, and how many of those the host has not used yet.
export function availableCount(pool, { mix = "mixed", categories = [] } = {}, used = null) {
  const all = inSelection(pool, mix, categories);
  return { total: all.length, fresh: used ? all.filter((e) => !used.has(entryKey(e))).length : all.length };
}

// Fresh (unused) questions first; if there are not enough, the rest is topped up with used ones.
export function buildDeck(pool, { count = DEFAULT_SETTINGS.questionCount, mix = "mixed", categories = [], used = null } = {}, rng = Math.random) {
  const all = inSelection(pool, mix, categories);
  let n = Math.min(count, all.length);
  if (n > 1) n -= n % 2; // keep the two halves the same size
  const shuffled = shuffle(all, rng);
  const ordered = used ? [...shuffled.filter((e) => !used.has(entryKey(e))), ...shuffled.filter((e) => used.has(entryKey(e)))] : shuffled;
  return ordered.slice(0, n).map((e) => makeQuestion(e, rng));
}

// Rapid-fire questions: words first (two choices read fast), never one already asked this game.
// They come from the chosen categories, unused ones first.
export function buildRapid(pool, asked, count = RAPID_COUNT, rng = Math.random, { categories = [], used = null } = {}) {
  const taken = new Set(asked.map((q) => q.q));
  const fresh = shuffle(inSelection(pool, "mixed", categories).filter((e) => !taken.has(e.q)), rng);
  const unused = used ? fresh.filter((e) => !used.has(entryKey(e))) : fresh;
  const rest = used ? fresh.filter((e) => used.has(entryKey(e))) : [];
  const words = (list) => [...list.filter((e) => e.t === "b"), ...list.filter((e) => e.t !== "b")];
  return [...words(unused), ...words(rest)].slice(0, count).map((e) => makeQuestion(e, rng));
}

// ---------- Room ----------

export function createRoom(code, settings = {}) {
  const s = sanitizeSettings(settings);
  return {
    code,
    phase: "lobby", // lobby | intro | question | reveal | flip | vote | final | over
    players: [],
    deck: [],
    qIndex: 0,
    questionStartedAt: null,
    revealStartedAt: null,
    flipStartedAt: null,
    introStartedAt: null,
    lastResult: null,
    winnerIds: null,
    answerSeq: 0,
    mainCount: 0,
    repeatedCount: 0, // questions in this game's deck that the host had already used (ran out of fresh ones)
    rapidDeck: [],
    rapid: false,
    votes: {},
    voteStartedAt: null,
    voteResult: null,
    finalStartedAt: null,
    leadersBefore: [],
    dethroned: false,
    ...s,
  };
}

export function getPlayer(room, playerId) {
  return room.players.find((p) => p.id === playerId) || null;
}

export function connectedPlayers(room) {
  return room.players.filter((p) => p.connected);
}

function firstFreeCharacter(room) {
  const used = new Set(room.players.map((p) => p.character));
  for (let i = 0; i < CHARACTER_COUNT; i++) if (!used.has(i)) return i;
  return 0;
}

// Lobby only: a player picks the cartoon character the TV will show for them. Each character is used once per room.
export function chooseCharacter(room, playerId, index) {
  if (room.phase !== "lobby") return { error: "Characters can only change in the lobby" };
  const player = getPlayer(room, playerId);
  if (!player) return { error: "You are not in this room" };
  if (!Number.isInteger(index) || index < 0 || index >= CHARACTER_COUNT) return { error: "Not a valid character" };
  if (room.players.some((p) => p.id !== playerId && p.character === index)) return { error: "Someone already picked that character" };
  player.character = index;
  return {};
}

const cleanName = (name) => String(name || "").trim().slice(0, 20);
const nameTaken = (room, name, exceptId = null) =>
  room.players.some((p) => p.id !== exceptId && p.name.toLowerCase() === name.toLowerCase());

export function addPlayer(room, playerId, name, resumeToken = null) {
  if (room.phase !== "lobby") return { error: "Game already in progress" };
  if (room.players.length >= MAX_PLAYERS) return { error: `Room is full (${MAX_PLAYERS} players max)` };
  const trimmed = cleanName(name);
  if (!trimmed) return { error: "Name is required" };
  if (nameTaken(room, trimmed)) return { error: "That name is already taken in this room" };
  const player = {
    id: playerId,
    name: trimmed,
    character: firstFreeCharacter(room),
    score: 0,
    connected: true,
    resumeToken, // private; never included in a public snapshot
    choiceIndex: null,
    answeredAt: null,
    answerSeq: null,
    lastPoints: 0,
  };
  room.players.push(player);
  return { player };
}

// Rebind a returning phone's new ephemeral PeerJS id to its old seat. Only the
// private resume token counts: names are visible to everyone.
export function rejoinPlayer(room, playerId, resumeToken) {
  if (!resumeToken) return { error: "No saved seat found" };
  const player = room.players.find((p) => p.resumeToken === resumeToken);
  if (!player) return { error: "No saved seat found" };
  player.id = playerId;
  player.connected = true;
  return { player };
}

export function renamePlayer(room, playerId, name) {
  const player = getPlayer(room, playerId);
  if (!player) return { error: "You are not in this room" };
  const trimmed = cleanName(name);
  if (!trimmed) return { error: "Name is required" };
  if (nameTaken(room, trimmed, playerId)) return { error: "That name is already taken in this room" };
  player.name = trimmed;
  return {};
}

// In the lobby a leaving player simply disappears (their name is freed).
// Once the game has started the seat is kept, offline, so the phone can rejoin.
export function removePlayer(room, playerId) {
  const player = getPlayer(room, playerId);
  if (!player) return;
  if (room.phase === "lobby") room.players = room.players.filter((p) => p !== player);
  else player.connected = false;
}

export function setSettings(room, patch) {
  if (room.phase !== "lobby") return { error: "Settings can only change in the lobby" };
  Object.assign(room, sanitizeSettings({ ...currentSettings(room), ...patch }));
  return {};
}

export function currentSettings(room) {
  return {
    questionCount: room.questionCount,
    timerSeconds: room.timerSeconds,
    revealAdvanceSeconds: room.revealAdvanceSeconds,
    mix: room.mix,
    categories: room.categories,
    noRepeat: room.noRepeat,
  };
}

// ---------- Play ----------

export function currentQuestion(room) {
  return room.deck[room.qIndex] || null;
}

export function timerOf(room) {
  return room.rapid ? RAPID_SECONDS : room.timerSeconds;
}

export function deadlineOf(room) {
  return room.questionStartedAt === null ? null : room.questionStartedAt + timerOf(room) * 1000;
}

function resetAnswers(room) {
  for (const p of room.players) {
    p.choiceIndex = null;
    p.answeredAt = null;
    p.answerSeq = null;
    p.lastPoints = 0;
  }
}

// First half: wrong answers score. Second half: right answers score.
export function flipIndex(deckLength) {
  const half = Math.floor(deckLength / 2);
  return half > 0 ? deckLength - half : null;
}
export function modeOf(room, index = room.qIndex) {
  const main = room.mainCount || room.deck.length;
  if (room.rapid && index >= main) return "rapid";
  const f = flipIndex(main);
  return f !== null && index >= f ? "right" : "wrong";
}

// `used`: a Set of entryKey()s the host has already asked (only consulted when room.noRepeat is on).
export function startGame(room, pool, now, rng = Math.random, used = null) {
  if (room.phase !== "lobby") return { error: "Game already started" };
  if (connectedPlayers(room).length < MIN_PLAYERS) return { error: "Need at least one player" };
  const avoid = room.noRepeat ? used : null;
  const deck = buildDeck(pool, { count: room.questionCount, mix: room.mix, categories: room.categories, used: avoid }, rng);
  if (deck.length === 0) return { error: "No questions match these categories and question types" };
  room.repeatedCount = avoid ? deck.filter((q) => avoid.has(q.key)).length : 0;
  room.deck = deck;
  room.mainCount = deck.length;
  room.rapidDeck = buildRapid(pool, deck, RAPID_COUNT, rng, { categories: room.categories, used: avoid });
  room.rapid = false;
  room.rapidMarked = false;
  room.votes = {};
  room.voteResult = null;
  room.leadersBefore = [];
  room.dethroned = false;
  room.qIndex = 0;
  room.winnerIds = null;
  room.lastResult = null;
  room.answerSeq = 0;
  for (const p of room.players) p.score = 0;
  resetAnswers(room);
  room.phase = "intro"; // the how-to-play video; the host starts question 1
  room.introStartedAt = now;
  return {};
}

export function submitAnswer(room, playerId, choiceIndex, now) {
  if (room.phase !== "question") return { error: "No question is open" };
  const player = getPlayer(room, playerId);
  if (!player) return { error: "You are not in this room" };
  if (player.choiceIndex !== null) return { error: "You already locked in" };
  const q = currentQuestion(room);
  if (!Number.isInteger(choiceIndex) || choiceIndex < 0 || choiceIndex >= q.choices.length) {
    return { error: "Not a valid choice" };
  }
  if (now > deadlineOf(room)) return { error: "Time's up" };
  player.choiceIndex = choiceIndex;
  player.answeredAt = now;
  player.answerSeq = ++room.answerSeq;
  return {};
}

export function allAnswered(room) {
  const live = connectedPlayers(room);
  return live.length > 0 && live.every((p) => p.choiceIndex !== null);
}

const roundTo = (n, step) => Math.round(n / step) * step;

export function speedFactor(elapsedMs, timerSeconds) {
  const total = timerSeconds * 1000;
  const remaining = Math.min(1, Math.max(0, (total - elapsedMs) / total));
  return SCORING.minSpeedFactor + (1 - SCORING.minSpeedFactor) * remaining;
}

export function resolveQuestion(room, now) {
  if (room.phase !== "question") return { error: "No question is open" };
  const q = currentQuestion(room);
  const mode = modeOf(room);
  const scores = (p) => p.choiceIndex !== null && (mode === "wrong" ? p.choiceIndex !== q.correctIndex : p.choiceIndex === q.correctIndex);
  const scorers = room.players.filter(scores);
  const first = scorers.length && mode !== "rapid" ? scorers.reduce((a, b) => (a.answerSeq < b.answerSeq ? a : b)) : null;
  const results = room.players.map((p) => {
    let status = "none";
    let points = 0;
    const elapsedMs = p.answeredAt === null ? null : p.answeredAt - room.questionStartedAt;
    if (p.choiceIndex !== null) {
      status = p.choiceIndex === q.correctIndex ? "right" : "wrong";
      if (scores(p)) {
        if (mode === "rapid") {
          const left = Math.min(1, Math.max(0, (RAPID_SECONDS * 1000 - elapsedMs) / (RAPID_SECONDS * 1000)));
          points = roundTo(RAPID_BASE + RAPID_SPEED * left, SCORING.roundTo);
        } else {
          const base = mode === "right" ? q.rightBase : q.base[p.choiceIndex];
          points = roundTo(base * speedFactor(elapsedMs, room.timerSeconds), SCORING.roundTo);
        }
        if (p === first) points += mode === "right" ? SCORING.firstRightBonus : SCORING.firstWrongBonus;
      }
    }
    p.lastPoints = points;
    p.score += points;
    return {
      playerId: p.id,
      name: p.name,
      choiceIndex: p.choiceIndex,
      status,
      points,
      elapsedMs,
      first: p === first,
      firstWrong: p === first && mode === "wrong",
    };
  });
  room.lastResult = { qIndex: room.qIndex, mode, correctIndex: q.correctIndex, results };
  room.phase = "reveal";
  room.revealStartedAt = now;
  return {};
}

export function standings(room) {
  const sorted = room.players.slice().sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  let rank = 0;
  let prev = null;
  return sorted.map((p, i) => {
    if (p.score !== prev) rank = i + 1;
    prev = p.score;
    return { playerId: p.id, name: p.name, score: p.score, rank, connected: p.connected };
  });
}

function openQuestion(room, now) {
  resetAnswers(room);
  room.phase = "question";
  room.questionStartedAt = now;
}

function leadersOf(room) {
  const top = standings(room);
  return top.length && top[0].score > 0 ? top.filter((s) => s.rank === 1).map((s) => s.playerId) : [];
}

function finishGame(room) {
  const top = standings(room);
  room.winnerIds = top.filter((s) => s.rank === 1).map((s) => s.playerId);
  room.dethroned = room.rapid && room.leadersBefore.length > 0 && !room.winnerIds.some((id) => room.leadersBefore.includes(id));
  room.phase = "over";
  return {};
}

// After the last question: should the table play the rapid-fire final round?
function enterVote(room, now) {
  room.leadersBefore = leadersOf(room);
  room.votes = {};
  room.voteResult = null;
  room.voteStartedAt = now;
  room.phase = "vote";
  return {};
}

export function castVote(room, playerId, yes) {
  if (room.phase !== "vote") return { error: "No vote is open" };
  const player = getPlayer(room, playerId);
  if (!player) return { error: "You are not in this room" };
  room.votes[playerId] = yes === true;
  return {};
}

export function voteTally(room) {
  const live = connectedPlayers(room);
  const yes = live.filter((p) => room.votes[p.id] === true).length;
  const no = live.filter((p) => room.votes[p.id] === false).length;
  return { yes, no, waiting: live.length - yes - no };
}

// Not voting counts as yes; a tie plays. Only a strict majority of No skips the final round.
export function resolveVote(room, now) {
  if (room.phase !== "vote") return { error: "No vote is open" };
  const t = voteTally(room);
  const play = t.no * 2 <= t.yes + t.no + t.waiting;
  room.voteResult = { ...t, play };
  if (!play) return finishGame(room);
  room.deck = room.deck.concat(room.rapidDeck);
  room.rapid = true;
  room.qIndex = room.mainCount;
  room.phase = "final";
  room.finalStartedAt = now;
  return {};
}

// reveal -> next question (or the "rules flip" card, or the end); flip -> the first flipped question.
export function advanceQuestion(room, now) {
  if (room.phase === "flip" || room.phase === "intro" || room.phase === "final") {
    openQuestion(room, now);
    return {};
  }
  if (room.phase === "vote") return resolveVote(room, now);
  if (room.phase !== "reveal") return { error: "Nothing to advance" };
  if (room.qIndex + 1 >= room.deck.length) {
    if (!room.rapid && room.rapidDeck.length > 0) return enterVote(room, now);
    return finishGame(room);
  }
  room.qIndex += 1;
  if (!room.rapid && room.qIndex === flipIndex(room.mainCount)) {
    room.phase = "flip";
    room.flipStartedAt = now;
    return {};
  }
  openQuestion(room, now);
  return {};
}

// The host replayed the rules video: keep the intro / flip card up for another full video
// (only matters on auto pace, where it would otherwise start the round on its original timer).
export function holdVideoPhase(room, now) {
  if (room.phase === "intro") room.introStartedAt = now;
  else if (room.phase === "flip") room.flipStartedAt = now;
  else return { error: "No rules video is showing" };
  return {};
}

// Drives the clock. Returns true when the phase changed (caller should push state).
export function tickRoom(room, now) {
  if (room.phase === "question") {
    if (now >= deadlineOf(room) || allAnswered(room)) {
      resolveQuestion(room, now);
      return true;
    }
  } else if (room.phase === "intro") {
    if (room.revealAdvanceSeconds > 0 && now - room.introStartedAt >= INTRO_AUTO_MS) {
      advanceQuestion(room, now);
      return true;
    }
  } else if (room.phase === "flip") {
    // The host decides when to continue (skip / replay the video), unless the game runs on auto pace.
    if (room.revealAdvanceSeconds > 0 && now - room.flipStartedAt >= FLIP_AUTO_MS) {
      advanceQuestion(room, now);
      return true;
    }
  } else if (room.phase === "vote") {
    const t = voteTally(room);
    if (t.waiting === 0 || now - room.voteStartedAt >= VOTE_MS) {
      resolveVote(room, now);
      return true;
    }
  } else if (room.phase === "final") {
    if (now - room.finalStartedAt >= FINAL_CARD_MS) {
      advanceQuestion(room, now);
      return true;
    }
  } else if (room.phase === "reveal" && room.rapid) {
    if (now - room.revealStartedAt >= RAPID_REVEAL_MS) {
      advanceQuestion(room, now);
      return true;
    }
  } else if (room.phase === "reveal" && room.revealAdvanceSeconds > 0) {
    if (now - room.revealStartedAt >= room.revealAdvanceSeconds * 1000) {
      advanceQuestion(room, now);
      return true;
    }
  }
  return false;
}

export function playAgain(room) {
  if (room.phase !== "over") return { error: "The game is not over" };
  room.players = room.players.filter((p) => p.connected);
  for (const p of room.players) p.score = 0;
  resetAnswers(room);
  room.deck = [];
  room.mainCount = 0;
  room.rapidDeck = [];
  room.rapid = false;
  room.votes = {};
  room.voteResult = null;
  room.leadersBefore = [];
  room.dethroned = false;
  room.qIndex = 0;
  room.questionStartedAt = null;
  room.revealStartedAt = null;
  room.lastResult = null;
  room.winnerIds = null;
  room.introStartedAt = null;
  room.phase = "lobby";
  return {};
}

// ---------- Redacted snapshot ----------

// What a device is allowed to see. viewerId = a player's id for their own
// phone, or null for the shared screen. The right answer, the per-choice
// points and everyone else's pick are only included once the round has been
// revealed: nothing secret ever leaves the host before that.
export function toPublicState(room, viewerId, now) {
  const revealed = room.phase === "reveal" || room.phase === "over";
  const q = currentQuestion(room);
  const state = {
    code: room.code,
    phase: room.phase,
    hostNow: now,
    settings: currentSettings(room),
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      score: p.score,
      character: p.character,
      connected: p.connected,
      answered: p.choiceIndex !== null,
      you: p.id === viewerId,
    })),
    qIndex: room.qIndex,
    total: room.mainCount || room.deck.length,
    timerSeconds: timerOf(room),
    rapid: room.rapid ? { index: Math.max(0, room.qIndex - room.mainCount), count: room.deck.length - room.mainCount } : null,
    vote: null,
    leadersBefore: null,
    mode: room.phase === "lobby" || room.phase === "over" ? null : modeOf(room),
    flipAt: flipIndex(room.mainCount || room.deck.length),
    question: null,
    deadline: null,
    myChoice: null,
    result: null,
    standings: null,
    winnerIds: null,
  };
  if (q && room.phase !== "lobby" && room.phase !== "flip" && room.phase !== "intro" && room.phase !== "vote" && room.phase !== "final") {
    state.question = { type: q.type, c: q.c, q: q.q, choices: q.choices };
    if (room.phase === "question") state.deadline = deadlineOf(room);
    const me = viewerId ? getPlayer(room, viewerId) : null;
    if (me) state.myChoice = me.choiceIndex;
    if (revealed && room.lastResult) {
      state.question.correctIndex = room.lastResult.correctIndex;
      state.question.base = q.base;
      state.question.rightBase = q.rightBase;
      state.result = room.lastResult;
    }
  }
  if (revealed || room.phase === "flip") state.standings = standings(room);
  if (room.phase === "vote" || room.phase === "final") {
    const mine = viewerId && room.votes[viewerId] !== undefined ? room.votes[viewerId] : null;
    state.vote = { ...voteTally(room), mine, deadline: room.voteStartedAt === null ? null : room.voteStartedAt + VOTE_MS, result: room.voteResult };
    if (room.phase === "vote") state.standings = null;
  }
  if (room.phase === "over") {
    state.winnerIds = room.winnerIds;
    state.rapidPlayed = room.rapid;
    if (room.dethroned) state.leadersBefore = room.leadersBefore;
  }
  return state;
}
