import test from "node:test";
import assert from "node:assert";
import * as g from "../js/game.js";

function seeded(seed) {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Fixed pool: one 2-choice and one 4-choice question.
const B = { t: "b", c: "Geo", q: "Capital of Australia?", r: "Canberra", w: "Sydney" };
const N = { t: "n", c: "Sci", q: "Bones in an adult?", a: 206, w: [156, 306, 606] };
const noFlip = () => 0.9; // makeQuestion: rng() < .5 flips; 0.9 keeps [right, wrong]

function room(opts = {}) {
  const r = g.createRoom("ABCD", opts);
  g.addPlayer(r, "p1", "Ann", "tok1");
  g.addPlayer(r, "p2", "Ben", "tok2");
  g.addPlayer(r, "p3", "Cy", "tok3");
  return r;
}
const T0 = 1_000_000;
// startGame opens the how-to-play video (phase "intro"); most tests want question 1 right away.
function begin(r, pool, now, rng) {
  const x = g.startGame(r, pool, now, rng);
  if (!x.error) g.advanceQuestion(r, now);
  return x;
}

test("binary question: one right, one wrong at the flat base", () => {
  const q = g.makeQuestion(B, noFlip);
  assert.deepEqual(q.choices, ["Canberra", "Sydney"]);
  assert.equal(q.correctIndex, 0);
  assert.deepEqual(q.base, [0, 200]);
  const flipped = g.makeQuestion(B, () => 0.1);
  assert.deepEqual(flipped.choices, ["Sydney", "Canberra"]);
  assert.equal(flipped.correctIndex, 1);
});

test("number question: 4 sorted choices, farthest wrong choice pays most", () => {
  const q = g.makeQuestion(N);
  assert.deepEqual(q.choices, ["156", "206", "306", "606"]);
  assert.equal(q.correctIndex, 1);
  assert.deepEqual(q.base, [100, 0, 200, 300]); // 156 nearest, 606 farthest
});

test("number choices are formatted with separators and unit", () => {
  const q = g.makeQuestion({ t: "n", c: "x", q: "d", a: 384400, w: [104400, 344400, 684400], u: " km" });
  assert.ok(q.choices.includes("384,400 km"));
});

test("buildDeck honours count and mix", () => {
  const pool = [B, N, { ...B, q: "b2" }, { ...N, q: "n2" }];
  assert.equal(g.buildDeck(pool, { count: 2, mix: "binary" }).every((q) => q.type === "binary"), true);
  assert.equal(g.buildDeck(pool, { count: 9, mix: "number" }).length, 2);
  assert.equal(g.buildDeck(pool, { count: 3, mix: "mixed" }).length, 2); // never an odd deck
  assert.equal(g.buildDeck([B, N, { ...B, q: "b2" }], { count: 10, mix: "mixed" }).length, 2);
});

test("speed factor: 1.0 instant, 0.5 at the buzzer, clamped", () => {
  assert.equal(g.speedFactor(0, 15), 1);
  assert.equal(g.speedFactor(15000, 15), 0.5);
  assert.equal(g.speedFactor(99999, 15), 0.5);
  assert.equal(g.speedFactor(7500, 15), 0.75);
});

test("only wrong answers score; right and no answer score 0", () => {
  const r = room({ timerSeconds: 20 });
  begin(r, [B], T0, noFlip);
  g.submitAnswer(r, "p1", 1, T0); // wrong, instant
  g.submitAnswer(r, "p2", 0, T0 + 1000); // right
  // p3 never answers
  g.resolveQuestion(r, T0 + 20000);
  const by = Object.fromEntries(r.lastResult.results.map((x) => [x.name, x]));
  assert.equal(by.Ann.status, "wrong");
  assert.equal(by.Ann.points, 200 + g.SCORING.firstWrongBonus); // 200 x 1.0 + 100
  assert.equal(by.Ben.status, "right");
  assert.equal(by.Ben.points, 0);
  assert.equal(by.Cy.status, "none");
  assert.equal(by.Cy.points, 0);
  assert.equal(r.players[0].score, 300);
});

test("faster wrong answer scores more, and only the first wrong gets the bonus", () => {
  const r = room({ timerSeconds: 20 });
  begin(r, [B], T0, noFlip);
  g.submitAnswer(r, "p1", 1, T0 + 10000); // wrong at half time: 200 x 0.75 = 150
  g.submitAnswer(r, "p2", 1, T0 + 2000); // wrong early: 200 x 0.95 = 190, first wrong? no: p1 answered first
  // answerSeq decides "first", not elapsed time: p1 locked in first
  g.resolveQuestion(r, T0 + 12000);
  const by = Object.fromEntries(r.lastResult.results.map((x) => [x.name, x]));
  assert.equal(by.Ann.firstWrong, true);
  assert.equal(by.Ben.firstWrong, false);
  assert.equal(by.Ann.points, 150 + 100);
  assert.equal(by.Ben.points, 190);
});

test("4-choice: the farthest wrong answer pays 3x the nearest", () => {
  const r = room({ timerSeconds: 10 });
  begin(r, [N], T0);
  const q = g.currentQuestion(r);
  const far = q.base.indexOf(300);
  const near = q.base.indexOf(100);
  g.submitAnswer(r, "p1", far, T0);
  g.submitAnswer(r, "p2", near, T0);
  g.resolveQuestion(r, T0 + 1);
  const by = Object.fromEntries(r.lastResult.results.map((x) => [x.name, x]));
  assert.equal(by.Ann.points, 300 + 100); // farthest, instant, first wrong
  assert.equal(by.Ben.points, 100);
});

test("points are rounded to the nearest 5", () => {
  const r = room({ timerSeconds: 15 });
  begin(r, [B], T0, noFlip);
  g.submitAnswer(r, "p1", 1, T0 + 1234);
  g.resolveQuestion(r, T0 + 2000);
  assert.equal(r.lastResult.results[0].points % 5, 0);
});

test("answers lock: no second answer, invalid index, late answer", () => {
  const r = room({ timerSeconds: 10 });
  begin(r, [B], T0, noFlip);
  assert.deepEqual(g.submitAnswer(r, "p1", 1, T0), {});
  assert.match(g.submitAnswer(r, "p1", 0, T0 + 1).error, /already/i);
  assert.match(g.submitAnswer(r, "p2", 5, T0).error, /valid/i);
  assert.match(g.submitAnswer(r, "p2", 0, T0 + 10001).error, /time/i);
  assert.match(g.submitAnswer(r, "ghost", 0, T0).error, /not in/i);
});

test("tick resolves when the timer ends or everyone has answered", () => {
  const r = room({ timerSeconds: 10 });
  begin(r, [B], T0, noFlip);
  assert.equal(g.tickRoom(r, T0 + 5000), false);
  g.submitAnswer(r, "p1", 0, T0); g.submitAnswer(r, "p2", 0, T0);
  assert.equal(g.tickRoom(r, T0 + 5000), false); // p3 still thinking
  assert.equal(g.tickRoom(r, T0 + 10000), true);
  assert.equal(r.phase, "reveal");

  const r2 = room({ timerSeconds: 10 });
  begin(r2, [B], T0, noFlip);
  for (const id of ["p1", "p2", "p3"]) g.submitAnswer(r2, id, 0, T0 + 100);
  assert.equal(g.tickRoom(r2, T0 + 200), true); // early finish
});

test("an offline player does not stall the round", () => {
  const r = room({ timerSeconds: 10 });
  begin(r, [B], T0, noFlip);
  g.removePlayer(r, "p3");
  g.submitAnswer(r, "p1", 0, T0); g.submitAnswer(r, "p2", 0, T0);
  assert.equal(g.allAnswered(r), true);
});

test("reveal auto-advances only when configured; otherwise the host taps Next", () => {
  const manual = room({ revealAdvanceSeconds: 0 });
  begin(manual, [B, N], T0, noFlip);
  g.resolveQuestion(manual, T0 + 1);
  assert.equal(g.tickRoom(manual, T0 + 999999), false);
  assert.deepEqual(g.advanceQuestion(manual, T0 + 5), {});
  assert.equal(manual.qIndex, 1);
  assert.equal(manual.phase, "flip"); // a 2-question deck flips after the first question
  assert.equal(g.tickRoom(manual, T0 + 10 * 60 * 1000), false, "with manual pacing the host decides when the flip video ends");
  assert.equal(manual.phase, "flip");

  const auto = room({ revealAdvanceSeconds: 5 });
  begin(auto, [B, N], T0, noFlip);
  g.resolveQuestion(auto, T0 + 1);
  assert.equal(g.tickRoom(auto, T0 + 3000), false);
  assert.equal(g.tickRoom(auto, T0 + 6001), true);
  assert.equal(auto.phase, "flip");
  assert.equal(g.tickRoom(auto, T0 + 6001 + g.FLIP_AUTO_MS - 1), false);
  assert.equal(g.tickRoom(auto, T0 + 6001 + g.FLIP_AUTO_MS), true);
  assert.equal(auto.phase, "question");
});

test("a full game ends with winners; ties share the win", () => {
  const r = room({ timerSeconds: 10 });
  begin(r, [B], T0, noFlip);
  g.submitAnswer(r, "p1", 1, T0 + 5000);
  g.submitAnswer(r, "p2", 0, T0 + 5000);
  g.resolveQuestion(r, T0 + 10000);
  g.advanceQuestion(r, T0 + 11000);
  assert.equal(r.phase, "over");
  assert.deepEqual(r.winnerIds, ["p1"]);
  const st = g.standings(r);
  assert.equal(st[0].rank, 1);
  assert.equal(st[1].rank, 2); // Ben and Cy tie on 0
  assert.equal(st[2].rank, 2);

  const tie = room();
  begin(tie, [B], T0, noFlip);
  g.resolveQuestion(tie, T0 + 1); // nobody answered
  g.advanceQuestion(tie, T0 + 2);
  assert.equal(tie.winnerIds.length, 3);
});

test("play again returns to the lobby, keeps connected players, resets scores", () => {
  const r = room();
  begin(r, [B], T0, noFlip);
  g.submitAnswer(r, "p1", 1, T0);
  g.removePlayer(r, "p3");
  g.resolveQuestion(r, T0 + 1);
  g.advanceQuestion(r, T0 + 2);
  assert.deepEqual(g.playAgain(r), {});
  assert.equal(r.phase, "lobby");
  assert.equal(r.players.length, 2);
  assert.ok(r.players.every((p) => p.score === 0 && p.choiceIndex === null));
});

test("lobby rules: unique names, trimming, full room, late join", () => {
  const r = g.createRoom("ABCD");
  assert.match(g.addPlayer(r, "a", "  ").error, /required/i);
  assert.equal(g.addPlayer(r, "a", "  Ann  ").player.name, "Ann");
  assert.match(g.addPlayer(r, "b", "ann").error, /taken/i);
  assert.equal(g.addPlayer(r, "c", "x".repeat(40)).player.name.length, 20);
  for (let i = 0; i < g.MAX_PLAYERS - 2; i++) g.addPlayer(r, `p${i}`, `P${i}`);
  assert.match(g.addPlayer(r, "late", "Late").error, /full/i);
  const r2 = room();
  begin(r2, [B], T0);
  assert.match(g.addPlayer(r2, "z", "Zed").error, /in progress/i);
});

test("start needs a player and a non-empty deck", () => {
  const empty = g.createRoom("ABCD");
  assert.match(begin(empty, [B], T0).error, /one player/i);
  const r = room({ mix: "number" });
  assert.match(begin(r, [B], T0).error, /no questions/i);
});

test("settings are sanitised and lobby-only", () => {
  const r = g.createRoom("ABCD");
  g.setSettings(r, { timerSeconds: 1, questionCount: 9999, mix: "nope", revealAdvanceSeconds: -4 });
  assert.equal(r.timerSeconds, g.MIN_TIMER);
  assert.equal(r.questionCount, g.MAX_QUESTIONS);
  assert.equal(r.mix, "mixed");
  assert.equal(r.revealAdvanceSeconds, 0);
  g.addPlayer(r, "a", "Ann");
  begin(r, [B], T0);
  assert.match(g.setSettings(r, { timerSeconds: 30 }).error, /lobby/i);
});

test("rejoin rebinds a seat only with the private token", () => {
  const r = room();
  begin(r, [B], T0, noFlip);
  g.submitAnswer(r, "p1", 1, T0);
  g.removePlayer(r, "p1");
  assert.equal(r.players[0].connected, false);
  assert.match(g.rejoinPlayer(r, "new1", "Ann").error, /no saved seat/i); // name is not a credential
  assert.match(g.rejoinPlayer(r, "new1", null).error, /no saved seat/i);
  const back = g.rejoinPlayer(r, "new1", "tok1");
  assert.equal(back.player.name, "Ann");
  assert.equal(back.player.id, "new1");
  assert.equal(back.player.connected, true);
  assert.equal(back.player.choiceIndex, 1); // pending answer survives the drop
});

test("lobby leave frees the name; mid-game leave keeps the seat", () => {
  const r = g.createRoom("ABCD");
  g.addPlayer(r, "a", "Ann");
  g.removePlayer(r, "a");
  assert.equal(r.players.length, 0);
  assert.ok(g.addPlayer(r, "b", "Ann").player);
});

// ---------- Secrecy: nothing secret leaves the host before the reveal ----------

test("question-phase snapshots never carry the answer, points table or others' picks", () => {
  const r = room({ timerSeconds: 20 });
  begin(r, [B], T0, noFlip);
  g.submitAnswer(r, "p1", 1, T0 + 100);
  for (const viewer of ["p1", "p2", null]) {
    const s = g.toPublicState(r, viewer, T0 + 200);
    const wire = JSON.stringify(s);
    assert.equal(s.question.correctIndex, undefined);
    assert.equal(s.question.base, undefined);
    assert.equal(s.result, null);
    assert.equal(s.standings, null);
    assert.ok(!wire.includes("tok1") && !wire.includes("resumeToken"), "resume tokens must never be sent");
    assert.ok(!/choiceIndex/.test(wire), "no raw picks on the wire");
  }
  assert.equal(g.toPublicState(r, "p1", T0).myChoice, 1);
  assert.equal(g.toPublicState(r, "p2", T0).myChoice, null);
  assert.equal(g.toPublicState(r, null, T0).myChoice, null);
  assert.equal(g.toPublicState(r, "p2", T0).players.find((p) => p.id === "p1").answered, true);
  assert.equal(g.toPublicState(r, "p1", T0).deadline, T0 + 20000);
});

test("reveal snapshots include the answer, every pick and standings", () => {
  const r = room();
  begin(r, [B], T0, noFlip);
  g.submitAnswer(r, "p1", 1, T0);
  g.resolveQuestion(r, T0 + 1);
  const s = g.toPublicState(r, "p2", T0 + 2);
  assert.equal(s.question.correctIndex, 0);
  assert.deepEqual(s.question.base, [0, 200]);
  assert.equal(s.result.results.find((x) => x.name === "Ann").choiceIndex, 1);
  assert.equal(s.standings[0].name, "Ann");
  assert.equal(s.deadline, null);
});

test("lobby snapshot has no question and exposes only roster and settings", () => {
  const r = room();
  const s = g.toPublicState(r, "p1", T0);
  assert.equal(s.phase, "lobby");
  assert.equal(s.question, null);
  assert.equal(s.players.length, 3);
  assert.equal(s.players.find((p) => p.you).id, "p1");
});

test("a seeded full game with the real deck builder stays consistent", () => {
  const r = room({ questionCount: 6, timerSeconds: 10 });
  begin(r, [B, N, { ...B, q: "b2" }, { ...N, q: "n2" }, { ...B, q: "b3" }], T0, seeded(7));
  let t = T0;
  while (r.phase !== "over") {
    for (const p of r.players) g.submitAnswer(r, p.id, 0, t + 100);
    g.tickRoom(r, t + 200);
    t += 1000;
    g.advanceQuestion(r, t);
  }
  assert.equal(r.mainCount, 4); // 5 in the pool, trimmed to an even deck; the spare one becomes the rapid round
  assert.ok(r.players.every((p) => p.score >= 0));
  assert.ok(r.winnerIds.length >= 1);
});

// ---------- the halfway flip ----------

test("question count is always even and within bounds", () => {
  for (const n of [4, 5, 7, 10, 29, 30, 31, 9999, -3]) {
    const c = g.sanitizeSettings({ questionCount: n }).questionCount;
    assert.equal(c % 2, 0, `count ${n} -> ${c}`);
    assert.ok(c >= g.MIN_QUESTIONS && c <= g.MAX_QUESTIONS);
  }
  assert.equal(g.sanitizeSettings({ questionCount: 7 }).questionCount, 8);
  assert.equal(g.sanitizeSettings({ questionCount: 29 }).questionCount, 30);
});

test("the first half rewards wrong answers and the second half rewards right ones", () => {
  const r = room({ questionCount: 4, timerSeconds: 10 });
  begin(r, [B, { ...B, q: "b2" }, { ...B, q: "b3" }, { ...B, q: "b4" }], T0, noFlip);
  assert.equal(g.flipIndex(4), 2);
  assert.deepEqual([0, 1, 2, 3].map((i) => g.modeOf(r, i)), ["wrong", "wrong", "right", "right"]);
});

test("second half: only a right answer scores, with a first-right bonus", () => {
  const r = room({ questionCount: 4, timerSeconds: 10 });
  begin(r, [B, { ...B, q: "b2" }, { ...B, q: "b3" }, { ...B, q: "b4" }], T0, noFlip);
  let t = T0;
  // first half: nothing special, everybody answers wrong instantly
  for (let i = 0; i < 2; i++) {
    for (const p of r.players) g.submitAnswer(r, p.id, 1, t);
    g.tickRoom(r, t);
    assert.equal(r.lastResult.mode, "wrong");
    t += 100;
    g.advanceQuestion(r, t);
  }
  assert.equal(r.phase, "flip");
  const before = r.players.map((p) => p.score);
  g.advanceQuestion(r, t + 10);
  assert.equal(r.phase, "question");
  g.submitAnswer(r, "p1", 0, t + 10);        // right, instant -> 200 + 100 bonus
  g.submitAnswer(r, "p2", 0, t + 10 + 5000); // right, halfway -> 200 x .75 = 150
  g.submitAnswer(r, "p3", 1, t + 10 + 10);   // wrong -> 0
  g.tickRoom(r, t + 6000);
  const by = Object.fromEntries(r.lastResult.results.map((x) => [x.name, x]));
  assert.equal(r.lastResult.mode, "right");
  assert.equal(by.Ann.points, 200 + g.SCORING.firstRightBonus);
  assert.equal(by.Ben.points, 150);
  assert.equal(by.Cy.points, 0);
  assert.equal(by.Cy.status, "wrong");
  assert.equal(by.Ann.first, true);
  assert.equal(by.Ann.firstWrong, false);
  assert.equal(r.players[0].score, before[0] + 300);
});

test("second half number questions pay the number base for the right choice", () => {
  const r = room({ questionCount: 4, timerSeconds: 10 });
  begin(r, [B, { ...B, q: "b2" }, N, { ...N, q: "n2" }], T0, noFlip);
  r.deck = [g.makeQuestion(B, noFlip), g.makeQuestion({ ...B, q: "b2" }, noFlip), g.makeQuestion(N, noFlip), g.makeQuestion({ ...N, q: "n2" }, noFlip)];
  r.qIndex = 2;
  const q = g.currentQuestion(r);
  g.submitAnswer(r, "p1", q.correctIndex, T0);
  g.tickRoom(r, T0 + 20000);
  assert.equal(r.lastResult.results.find((x) => x.name === "Ann").points, g.SCORING.rightNumber + g.SCORING.firstRightBonus);
});

test("the rules-flip card shows once, with scores, and hides the next question", () => {
  const r = room({ questionCount: 4, timerSeconds: 10, revealAdvanceSeconds: 5 });
  begin(r, [B, { ...B, q: "b2" }, { ...B, q: "b3" }, { ...B, q: "b4" }], T0, noFlip);
  let t = T0;
  for (let i = 0; i < 2; i++) {
    for (const p of r.players) g.submitAnswer(r, p.id, 1, t);
    g.tickRoom(r, t);
    if (i === 0) {
      g.advanceQuestion(r, t + 1);
      assert.equal(r.phase, "question");
      assert.equal(r.qIndex, 1);
    }
    t += 10;
  }
  g.advanceQuestion(r, t);
  assert.equal(r.phase, "flip");
  const s = g.toPublicState(r, "p1", t);
  assert.equal(s.phase, "flip");
  assert.equal(s.question, null, "next question must stay hidden until the card is gone");
  assert.equal(s.mode, "right");
  assert.equal(s.flipAt, 2);
  assert.ok(Array.isArray(s.standings));
  g.advanceQuestion(r, t + 1); // host can skip the card
  assert.equal(r.phase, "question");
  assert.equal(g.toPublicState(r, "p1", t + 2).question.q.length > 0, true);
});

test("a one-question deck never flips", () => {
  const r = room({ questionCount: 4 });
  begin(r, [B], T0, noFlip);
  assert.equal(g.flipIndex(1), null);
  assert.equal(g.modeOf(r), "wrong");
});

test("start opens the how-to-play intro; nothing is asked or hidden-leaked until the host continues", () => {
  const manual = room({ revealAdvanceSeconds: 0 });
  assert.deepEqual(g.startGame(manual, [B, N], T0, noFlip), {});
  assert.equal(manual.phase, "intro");
  const st = g.toPublicState(manual, null, T0);
  assert.equal(st.question, null);
  assert.equal(g.tickRoom(manual, T0 + 10 * 60 * 1000), false, "manual pacing waits for the host");
  assert.deepEqual(g.submitAnswer(manual, "p1", 0, T0 + 1), { error: "No question is open" });
  assert.deepEqual(g.advanceQuestion(manual, T0 + 5000), {});
  assert.equal(manual.phase, "question");
  assert.equal(manual.questionStartedAt, T0 + 5000, "the timer starts when the host continues");

  const auto = room({ revealAdvanceSeconds: 5 });
  g.startGame(auto, [B, N], T0, noFlip);
  assert.equal(g.tickRoom(auto, T0 + g.INTRO_AUTO_MS - 1), false);
  assert.equal(g.tickRoom(auto, T0 + g.INTRO_AUTO_MS), true);
  assert.equal(auto.phase, "question");
});

test("replaying the rules video restarts the auto-pace timer", () => {
  const auto = room({ revealAdvanceSeconds: 5 });
  g.startGame(auto, [B, N], T0, noFlip);
  assert.deepEqual(g.holdVideoPhase(auto, T0 + 40000), {});
  assert.equal(g.tickRoom(auto, T0 + g.INTRO_AUTO_MS), false, "the original deadline no longer applies");
  assert.equal(g.tickRoom(auto, T0 + 40000 + g.INTRO_AUTO_MS), true);
  assert.equal(auto.phase, "question");
  assert.match(g.holdVideoPhase(auto, T0 + 1).error, /No rules video/);
});

// ---------- vote + rapid-fire final round ----------

const BIG = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => ({ ...B, q: `b${i}` }));
function atVote(opts = {}) {
  const r = room({ questionCount: 4, timerSeconds: 10, ...opts });
  begin(r, BIG, T0, noFlip);
  let t = T0;
  while (r.phase !== "vote") {
    if (r.phase === "question") {
      g.submitAnswer(r, "p1", r.qIndex < 2 ? 1 : 0, t + 100); // p1 scores in both halves
      g.tickRoom(r, t + 11_000);
    } else g.advanceQuestion(r, t);
    t += 12_000;
  }
  return { r, t };
}

test("after the last question the players vote on a final round", () => {
  const { r } = atVote();
  assert.equal(r.phase, "vote");
  assert.equal(r.mainCount, 4);
  assert.equal(r.rapidDeck.length, g.RAPID_COUNT);
  assert.equal(g.toPublicState(r, "p1", 0).standings, null);
  assert.ok(g.toPublicState(r, "p1", 0).vote.deadline);
});

test("a strict majority of No skips the final round; a tie plays", () => {
  let { r, t } = atVote();
  g.castVote(r, "p1", false); g.castVote(r, "p2", false);
  g.tickRoom(r, t); // p3 has not voted yet and time is not up
  assert.equal(r.phase, "over", "2 of 3 said no");
  ({ r, t } = atVote());
  g.castVote(r, "p1", false); g.castVote(r, "p2", true); g.castVote(r, "p3", true);
  g.tickRoom(r, t);
  assert.equal(r.phase, "final");
  ({ r, t } = atVote({}));
  g.castVote(r, "p1", false); g.castVote(r, "p2", false);
  g.tickRoom(r, t);
  const done = r.phase === "over";
  assert.ok(done);
});

test("not voting counts as yes once the vote timer ends", () => {
  const { r } = atVote();
  g.castVote(r, "p1", false);
  const v = r.voteStartedAt;
  g.tickRoom(r, v + g.VOTE_MS - 1);
  assert.equal(r.phase, "vote");
  g.tickRoom(r, v + g.VOTE_MS);
  assert.equal(r.phase, "final");
  assert.equal(r.voteResult.play, true);
  assert.equal(g.castVote(r, "p1", false).error, "No vote is open");
});

test("rapid questions are short, never repeat, and pay for right answers plus speed", () => {
  const { r, t } = atVote();
  const asked = r.deck.slice(0, 4).map((q) => q.q);
  g.resolveVote(r, t);
  g.tickRoom(r, t + g.FINAL_CARD_MS);
  assert.equal(r.phase, "question");
  assert.equal(r.rapid, true);
  assert.equal(g.timerOf(r), g.RAPID_SECONDS);
  assert.equal(g.toPublicState(r, "p1", 0).mode, "rapid");
  assert.ok(r.deck.slice(4).every((q) => !asked.includes(q.q)));
  const before = r.players.map((p) => p.score);
  g.submitAnswer(r, "p1", r.deck[r.qIndex].correctIndex, r.questionStartedAt); // instant and right
  g.submitAnswer(r, "p2", 1 - r.deck[r.qIndex].correctIndex, r.questionStartedAt); // wrong
  g.tickRoom(r, r.questionStartedAt + g.RAPID_SECONDS * 1000);
  assert.equal(r.phase, "reveal");
  assert.equal(r.players[0].score - before[0], g.RAPID_BASE + g.RAPID_SPEED);
  assert.equal(r.players[1].score, before[1]);
  const t2 = r.revealStartedAt;
  g.tickRoom(r, t2 + g.RAPID_REVEAL_MS); // the rapid reveal moves on by itself
  assert.equal(r.phase, "question");
});

test("rapid round ends in the podium, and a new winner is flagged as dethroning the old leader", () => {
  const { r, t } = atVote();
  const leader = [...r.leadersBefore];
  assert.deepEqual(leader, ["p1"]);
  r.players[0].score = 300; // the old leader is only narrowly ahead
  g.resolveVote(r, t);
  let now = t;
  while (r.phase !== "over") {
    if (r.phase === "final") g.advanceQuestion(r, now);
    else if (r.phase === "question") {
      g.submitAnswer(r, "p2", r.deck[r.qIndex].correctIndex, r.questionStartedAt); // p2 wins every rapid question
      g.tickRoom(r, now + 9000);
    } else g.advanceQuestion(r, now);
    now += 10_000;
  }
  assert.deepEqual(r.winnerIds, ["p2"]);
  assert.equal(r.dethroned, true);
  const st = g.toPublicState(r, null, now);
  assert.deepEqual(st.leadersBefore, ["p1"]);
  assert.equal(st.rapidPlayed, true);
});

test("a leader who stays on top is not dethroned, and play again clears the final round", () => {
  const { r, t } = atVote();
  g.resolveVote(r, t);
  let now = t;
  while (r.phase !== "over") {
    if (r.phase === "question") {
      g.submitAnswer(r, "p1", r.deck[r.qIndex].correctIndex, now);
      g.tickRoom(r, now + 9000);
    } else g.advanceQuestion(r, now);
    now += 10_000;
  }
  assert.equal(r.dethroned, false);
  assert.equal(g.toPublicState(r, null, now).leadersBefore, null);
  g.playAgain(r);
  assert.equal(r.rapid, false);
  assert.equal(r.mainCount, 0);
});

// ---------- categories and no-repeat ----------
const mkq = (t, c, i) => (t === "b" ? { t, c, q: `${c} ${i}?`, r: "yes", w: "no" } : { t, c, q: `${c} num ${i}?`, a: 10, w: [5, 20, 40] });
const CATPOOL = [...Array(12)].map((_, i) => mkq("b", "A", i)).concat([...Array(12)].map((_, i) => mkq("b", "B", i)), [...Array(4)].map((_, i) => mkq("n", "C", i)));

test("settings: categories and noRepeat are sanitised, noRepeat defaults on", () => {
  const s = g.sanitizeSettings({ categories: ["A", "A", 7, "B"] });
  assert.deepEqual(s.categories, ["A", "B"]);
  assert.equal(s.noRepeat, true);
  assert.equal(g.sanitizeSettings({ noRepeat: false }).noRepeat, false);
  assert.deepEqual(g.sanitizeSettings({ categories: "A" }).categories, []);
});

test("buildDeck only uses the chosen categories", () => {
  const deck = g.buildDeck(CATPOOL, { count: 10, categories: ["B"] }, seeded(1));
  assert.equal(deck.length, 10);
  assert.ok(deck.every((q) => q.c === "B"));
  assert.equal(g.buildDeck(CATPOOL, { count: 10, categories: ["C"], mix: "binary" }, seeded(1)).length, 0);
});

test("buildDeck avoids used questions while fresh ones remain", () => {
  const used = new Set(CATPOOL.slice(0, 12).map(g.entryKey)); // all of A
  const deck = g.buildDeck(CATPOOL, { count: 10, categories: ["A", "B"], used }, seeded(2));
  assert.ok(deck.every((q) => q.c === "B"));
});

test("buildDeck tops up with used questions when fresh ones run out", () => {
  const used = new Set(CATPOOL.filter((e) => e.c === "A").slice(0, 9).map(g.entryKey)); // 3 fresh left in A
  const deck = g.buildDeck(CATPOOL, { count: 8, categories: ["A"], used }, seeded(3));
  assert.equal(deck.length, 8);
  assert.equal(deck.filter((q) => !used.has(q.key)).length, 3);
});

test("startGame honours categories, reports repeats, and remembers nothing itself", () => {
  const r = room({ categories: ["A"], noRepeat: true });
  const used = new Set(CATPOOL.filter((e) => e.c === "A").slice(0, 9).map(g.entryKey));
  assert.deepEqual(g.startGame(r, CATPOOL, T0, noFlip, used), {});
  assert.ok(r.deck.every((q) => q.c === "A"));
  assert.equal(r.repeatedCount, 7); // 10 asked, only 3 fresh
  assert.ok(r.rapidDeck.every((q) => q.c === "A"));
  const off = room({ categories: ["A"], noRepeat: false });
  g.startGame(off, CATPOOL, T0, noFlip, used);
  assert.equal(off.repeatedCount, 0);
  const none = room({ categories: ["C"], mix: "binary" });
  assert.ok(g.startGame(none, CATPOOL, T0, noFlip).error);
});

test("availableCount and categoriesOf", () => {
  assert.deepEqual(g.categoriesOf(CATPOOL), [{ name: "A", count: 12 }, { name: "B", count: 12 }, { name: "C", count: 4 }]);
  const used = new Set(CATPOOL.slice(0, 5).map(g.entryKey));
  assert.deepEqual(g.availableCount(CATPOOL, { categories: ["A"] }, used), { total: 12, fresh: 7 });
  assert.deepEqual(g.availableCount(CATPOOL, { mix: "number" }, null), { total: 4, fresh: 4 });
});
