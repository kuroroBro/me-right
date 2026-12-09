# Me Right — Plan

## Architecture

```
index.html            screens (home, lobby, question, reveal, over), host and player variants
css/style.css         dark, loud, mobile first
js/game.js            pure rules: rooms, deck, answers, scoring, redaction (no DOM)
js/questions.js       data only: BINARY and NUMBER question pools
js/room.js            PeerJS transport (host / join), game-agnostic
js/storage.js         localStorage: settings, name, resume session
js/main.js            UI + glue: host loop, phone client, rendering
tests/                node --test (engine, questions, storage)
```

Host-authoritative over the public PeerJS broker (`?broker=host:port` for a self-hosted one). PeerJS id prefix `meright-room-` so rooms never collide with the sibling games.

## Decisions

1. **Host = shared display, not a player.** Phones are the controllers. Keeps one rule: the host screen is a render target of the *redacted* state. Deviation from `one-percent`, which lets the host play along.
2. **Redaction at the network level.** `toPublicState(room, viewerId, now)` omits `correctIndex`, the per-choice base points, and every other player's choice until phase `reveal`. The host UI uses `viewerId = null`.
3. **Scoring by distance rank, not raw distance.** Raw distance would make a question like "year" pay differently from "metres". Rank (1..3) is scale-free and easy to explain. 2-choice questions pay a flat 200 (equal to rank 2).
4. **Speed from host receive time.** Latency is a few tens of ms against a 15 s timer; accepted.
5. **Right answers score 0**, and the winner is the highest score. A table that all answers right gets a joke line.
6. **No-timer mode is not offered**: speed is the point. Timer 5 to 60 s.
7. **Question data authored as facts only** (stable, non-disputed answers). Number options are validated by tests to have distinct distances, so ranks never tie.

## Message protocol (phone to host, acked)

| event | payload | effect |
|---|---|---|
| `join` | `{ name, resumeToken }` | add or rebind a seat |
| `answer` | `{ choiceIndex }` | lock in a choice |
| `rename` | `{ name }` | lobby only |

Host to phone push: `state` (a per-viewer snapshot, sent on every change), `roomClosed`.

## Changelog

- v1 — rules engine, 85 questions, host + phone UI, deploy workflow.
- v2.6 — all three host-screen clips (intro, flip, winner) are re-made in 16:9 (1280x720 files) because the host screen is a TV. The player shows the clip in a 16:9 box (about 68% of the screen height) with the title, standings and buttons underneath. Sources: `MeRight-GuideWide`, `MeRight-FlipWide`, `MeRight-WinWide` in stickman-engine.
- v2.5 — host-screen audio (`js/audio.js`): looping quiz-show music during question/reveal phases (fades out for videos, lobby, end), WebAudio countdown ticks for 5..1 s, unlocked by the host's first click, switch persisted in localStorage. Phones are silent by design (a shared screen is the stage).
- v2.4 — the end screen reveals third place, then second (4.2 s each, skippable, on host and phones, client-side), before the winner video. Ties use rank groups ("A & B"); with one or two players the missing places are skipped; nobody-scored skips the reveal.
- v2.3 — the intro video is now the six-numbered-rules guide (43 s, made by the Mac 2 session, `INTRO_AUTO_MS` 50 s). The over screen on the host plays `video/win.mp4` (generic clip, winner name overlaid by the page at 3.2 s). A "Tap for sound" button covers autoplay-with-sound being blocked. A GONAPPS credit footer is on every screen.
- v2.2 — the question pool is now themed on Japan and the Philippines: 114 questions (78 two-choice, 36 number), categories like "Japan · Food" and "Philippines · History". The general-knowledge pool (136) is in git history (`fb42627`). Facts are from memory and still need a fact-check.
- v2.1 — a new `intro` phase between Start game and question 1 plays the how-to-play video (`video/intro.mp4`, 38 s) on the host screen with Skip / Replay / Sound; phones show a text card; the question timer starts when the host continues (auto pace: after `INTRO_AUTO_MS` = 45 s).
- v2 — the rules flip at the halfway point. Decision: the question count must be even, so both halves are the same size; decks are trimmed to an even length when the pool is short. First half = wrong answers score (as v1). Second half = only the right answer scores (base 200 for 2 choices, 300 for 4 choices, same speed factor, +100 for the first right answer). A `flip` phase shows a card for 5 s (host can skip) so nobody answers under the old rules by habit; the next question stays hidden until the card is gone. +50 questions (136 total). The flip card became a short explainer video on the host screen (`video/flip.mp4`) with Skip, Replay and Sound controls; phones keep a text card. Decision: the host, not a timer, ends the flip phase (only auto-pace games continue by themselves, after 30 s), so the operator can repeat the rules as often as the table needs.
