import test from "node:test";
import assert from "node:assert";
import * as s from "../js/storage.js";
import { DEFAULT_SETTINGS } from "../js/game.js";

const fake = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};

test("settings round-trip and are sanitised on load", () => {
  const st = fake();
  assert.deepEqual(s.loadSettings(st), DEFAULT_SETTINGS);
  s.saveSettings({ questionCount: 16, timerSeconds: 20, revealAdvanceSeconds: 5, mix: "number" }, st);
  assert.equal(s.loadSettings(st).questionCount, 16);
  st.setItem("meright.settings", JSON.stringify({ timerSeconds: 9999, mix: "x" }));
  assert.equal(s.loadSettings(st).timerSeconds, 60);
  assert.equal(s.loadSettings(st).mix, "mixed");
  st.setItem("meright.settings", "not json");
  assert.deepEqual(s.loadSettings(st), DEFAULT_SETTINGS);
});

test("name round-trips and is capped", () => {
  const st = fake();
  s.saveName("  Ann  ", st);
  assert.equal(s.loadName(st), "Ann");
  s.saveName("x".repeat(50), st);
  assert.equal(s.loadName(st).length, 20);
});

test("session expires after 3 hours and can be cleared", () => {
  const st = fake();
  s.saveSession({ code: "ABCD", token: "t", name: "Ann" }, 1000, st);
  assert.deepEqual(s.loadSession(1000 + 60_000, st), { code: "ABCD", token: "t", name: "Ann" });
  assert.equal(s.loadSession(1000 + 4 * 3600_000, st), null);
  s.clearSession(st);
  assert.equal(s.loadSession(1000, st), null);
});

test("works with no storage at all", () => {
  assert.deepEqual(s.loadSettings(null), DEFAULT_SETTINGS);
  assert.doesNotThrow(() => s.saveName("a", null));
  assert.equal(s.loadSession(0, null), null);
});

test("resume tokens are long and unique", () => {
  const a = s.newResumeToken();
  assert.match(a, /^[0-9a-f]{32}$/);
  assert.notEqual(a, s.newResumeToken());
});

test("used questions round-trip and clear", () => {
  const m = new Map(); const st = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
  assert.equal(s.loadUsed(st).size, 0);
  s.saveUsed(new Set(["b:one", "n:two"]), st);
  assert.deepEqual([...s.loadUsed(st)], ["b:one", "n:two"]);
  s.clearUsed(st);
  assert.equal(s.loadUsed(st).size, 0);
});
