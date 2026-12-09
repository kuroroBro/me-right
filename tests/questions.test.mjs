import test from "node:test";
import assert from "node:assert";
import { BINARY, NUMBER, POOL } from "../js/questions.js";
import { makeQuestion } from "../js/game.js";

test("pools are large enough for a full game of each type", () => {
  assert.ok(BINARY.length >= 30, `binary: ${BINARY.length}`);
  assert.ok(NUMBER.length >= 30, `number: ${NUMBER.length}`);
});

test("questions are unique", () => {
  const seen = new Set();
  for (const e of POOL) {
    assert.ok(!seen.has(e.q), `duplicate question: ${e.q}`);
    seen.add(e.q);
  }
});

test("2-choice entries have distinct, non-empty answers", () => {
  for (const e of BINARY) {
    assert.ok(e.q && e.r && e.w && e.c, `missing field in ${e.q}`);
    assert.notEqual(e.r.toLowerCase(), e.w.toLowerCase(), `same answers: ${e.q}`);
  }
});

test("4-choice entries have 3 distinct wrong numbers and no distance ties", () => {
  for (const e of NUMBER) {
    assert.equal(e.w.length, 3, e.q);
    assert.ok(Number.isFinite(e.a) && e.w.every(Number.isFinite), e.q);
    assert.equal(new Set([e.a, ...e.w]).size, 4, `duplicate options: ${e.q}`);
    const d = e.w.map((x) => Math.abs(x - e.a));
    assert.equal(new Set(d).size, 3, `tied distances (ranks would tie): ${e.q}`);
  }
});

test("every number question builds with ranks 1..3 and one zero", () => {
  for (const e of NUMBER) {
    const q = makeQuestion(e);
    assert.deepEqual([...q.base].sort((x, y) => x - y), [0, 100, 200, 300], e.q);
    assert.equal(q.base[q.correctIndex], 0);
  }
});

test("no question text leaks its own answer", () => {
  // Comparison questions ("Which came first, X or Y?") name both options, which is fine.
  for (const e of BINARY) {
    const q = e.q.toLowerCase();
    const namesRight = q.includes(e.r.toLowerCase());
    const namesWrong = q.includes(e.w.toLowerCase());
    assert.ok(!namesRight || namesWrong, `question gives away the answer: ${e.q}`);
  }
});
