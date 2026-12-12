// localStorage wrapper: last-used settings, the player's name, and the private
// resume session (room code + token) used to reclaim a seat after a drop.
// Every function takes an optional `store` so tests can pass a plain object.

import { DEFAULT_SETTINGS, sanitizeSettings } from "./game.js";

const KEYS = { settings: "meright.settings", name: "meright.name", session: "meright.session", used: "meright.used" };
const SESSION_MAX_AGE_MS = 3 * 60 * 60 * 1000;

function defaultStore() {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null; // storage blocked (private mode, etc.)
  }
}

function read(key, store) {
  try {
    const raw = store && store.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function write(key, value, store) {
  try {
    if (!store) return;
    if (value === null) store.removeItem(key);
    else store.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: the game still works without it */
  }
}

export function loadSettings(store = defaultStore()) {
  const saved = read(KEYS.settings, store);
  return sanitizeSettings(saved && typeof saved === "object" ? { ...DEFAULT_SETTINGS, ...saved } : DEFAULT_SETTINGS);
}

export function saveSettings(settings, store = defaultStore()) {
  write(KEYS.settings, sanitizeSettings(settings), store);
}

export function loadName(store = defaultStore()) {
  const v = read(KEYS.name, store);
  return typeof v === "string" ? v.slice(0, 20) : "";
}

export function saveName(name, store = defaultStore()) {
  write(KEYS.name, String(name || "").trim().slice(0, 20), store);
}

export function newResumeToken() {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function loadSession(now = Date.now(), store = defaultStore()) {
  const s = read(KEYS.session, store);
  if (!s || typeof s.code !== "string" || typeof s.token !== "string") return null;
  if (typeof s.savedAt !== "number" || now - s.savedAt > SESSION_MAX_AGE_MS) return null;
  return { code: s.code, token: s.token, name: typeof s.name === "string" ? s.name : "" };
}

export function saveSession({ code, token, name }, now = Date.now(), store = defaultStore()) {
  write(KEYS.session, { code, token, name, savedAt: now }, store);
}

export function clearSession(store = defaultStore()) {
  write(KEYS.session, null, store);
}

// Questions this host has already asked (entryKey()s), so a "don't repeat" game can avoid them.
// Kept per device; capped so it never grows without bound.
const USED_MAX = 4000;

export function loadUsed(store = defaultStore()) {
  const v = read(KEYS.used, store);
  return new Set(Array.isArray(v) ? v.filter((k) => typeof k === "string") : []);
}

export function saveUsed(used, store = defaultStore()) {
  write(KEYS.used, [...used].slice(-USED_MAX), store);
}

export function clearUsed(store = defaultStore()) {
  write(KEYS.used, null, store);
}
