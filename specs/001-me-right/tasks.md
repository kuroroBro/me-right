# Me Right — Tasks

## Phase 1 — Rules engine
- [x] `js/game.js`: room, players, settings, deck, answers, scoring, advance, play again (`js/game.js`)
- [x] `tests/game.test.mjs`: scoring, secrecy, timer, reconnect, ties (`tests/`)

## Phase 2 — Content
- [x] `js/questions.js`: 2-choice and 4-choice pools (`js/questions.js`)
- [x] `tests/questions.test.mjs`: shape, no duplicate choices, distinct distance ranks

## Phase 3 — UI (local logic first)
- [x] `index.html`, `css/style.css`, `js/main.js` screens and rendering
- [x] `js/storage.js` + `tests/storage.test.mjs`

## Phase 4 — Networking
- [x] `js/room.js` (adapted from `one-percent`, prefix `meright-room-`)
- [x] Host loop, phone client, reconnect with resume token
- [x] End-to-end smoke test with a host page and a phone page

## Phase 5 — Ship
- [x] `.github/workflows/deploy.yml` (tests gate deploy)
- [x] README
- [ ] GitHub repo and Pages (needs the owner's go-ahead)

## Phase 6 — Rules flip and question round 2 (post-launch addition)
- [x] Even question count (min 4); decks trimmed to an even length (`js/game.js`)
- [x] Second half scores right answers: base 200/300, first-right +100 (`js/game.js`)
- [x] `flip` phase with a 5 s card, standings, host skip; `mode` and `flipAt` in the public state (`js/game.js`)
- [x] Mode badge, flip card, reveal text for both modes, over screen wording (`js/main.js`, `css/style.css`, `index.html`)
- [x] Tests for even counts, both scoring modes, the flip phase, redaction (`tests/game.test.mjs`)
- [x] 50 more questions, 30 word and 20 number (`js/questions.js`), to be playtested and fact-checked
- [x] Rules-flip video `video/flip.mp4` (21 s, made with stickman-engine on Mac 2; source composition `MeRight-Flip`); host screen plays it with Skip / Replay / Sound; manual pacing waits for the host, auto pacing continues after 30 s
- [ ] Owner playtest feedback

## Open backlog (intentionally deferred)
- Sound effects, QR join code, host plays along, leaderboard (`setup-leaderboard`), category filter, portfolio card on gondoit.work.

- [x] Intro phase: `startGame` -> `intro`, `advanceQuestion` opens question 1, `INTRO_AUTO_MS` (js/game.js); `buildIntro` + `video/intro.mp4` (js/main.js); tests for manual/auto pacing
- [x] Winner celebration video (`video/win.mp4`, `MeRight-Win` in stickman-engine), name overlay, Tap-for-sound button, GONAPPS credit footer, six-rules intro video
- [x] Background music loop + countdown ticks + host sound switch (`js/audio.js`, `audio/game-loop.wav`, `video/src/gamemusic.py`)
