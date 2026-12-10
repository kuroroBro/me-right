import test from "node:test";
import assert from "node:assert/strict";
import { castLook, person, portrait, CAST_SIZE } from "../js/cartoon.js";
import * as g from "../js/game.js";

test("the cast has one different character per seat in a full room", () => {
  assert.equal(CAST_SIZE, g.MAX_PLAYERS);
  assert.equal(g.CHARACTER_COUNT, CAST_SIZE);
  const looks = new Set(Array.from({ length: CAST_SIZE }, (_, i) => JSON.stringify(castLook(i))));
  assert.equal(looks.size, CAST_SIZE);
});

test("characters draw", () => {
  assert.match(person({ look: castLook(3) }), /^<g transform=/);
  assert.match(portrait(5, 40), /<svg/);
});

function lobby() {
  const r = g.createRoom("ABCD");
  g.addPlayer(r, "p1", "Ann", "t1");
  g.addPlayer(r, "p2", "Ben", "t2");
  return r;
}

test("joining players are given different characters", () => {
  const r = lobby();
  assert.deepEqual(r.players.map((p) => p.character), [0, 1]);
});

test("a player can pick a free character but not one that is taken", () => {
  const r = lobby();
  assert.deepEqual(g.chooseCharacter(r, "p1", 7), {});
  assert.equal(r.players[0].character, 7);
  assert.match(g.chooseCharacter(r, "p2", 7).error, /already picked/);
  assert.match(g.chooseCharacter(r, "p2", 99).error, /valid/);
  assert.match(g.chooseCharacter(r, "p2", 1.5).error, /valid/);
  assert.match(g.chooseCharacter(r, "nobody", 3).error, /not in this room/);
  assert.deepEqual(g.chooseCharacter(r, "p1", 7), {}, "picking your own again is fine");
  assert.equal(g.toPublicState(r, "p1", 0).players[0].character, 7);
});

test("a newcomer gets the lowest free character, and characters lock once the game starts", () => {
  const r = lobby();
  g.chooseCharacter(r, "p1", 2); // frees 0
  g.addPlayer(r, "p3", "Cy", "t3");
  assert.equal(r.players[2].character, 0);
  g.startGame(r, [{ t: "b", c: "x", q: "Q?", r: "a", w: "b" }, { t: "b", c: "x", q: "Q2?", r: "a", w: "b" }], 0);
  assert.match(g.chooseCharacter(r, "p1", 5).error, /lobby/);
});

test("a full room uses every character exactly once", () => {
  const r = g.createRoom("ABCD");
  for (let i = 0; i < g.MAX_PLAYERS; i++) g.addPlayer(r, `p${i}`, `P${i}`, `t${i}`);
  assert.deepEqual(r.players.map((p) => p.character).sort((a, b) => a - b), Array.from({ length: 12 }, (_, i) => i));
});
