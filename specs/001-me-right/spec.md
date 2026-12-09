# Me Right — Spec

## Overview

Me Right is a free, ad-free party quiz played from everyone's own phone, with a shared screen (TV or laptop) showing the question. It is **trivia upside down**: you score by being **wrong**, and by being wrong **fast** and **far**. Right answers score nothing.

- **Non-number questions** have **2** choices (one right, one wrong).
- **Number questions** have **4** choices (one right, three wrong at different distances from the truth). The **farthest** wrong answer pays the most.
- The faster you lock in a wrong answer, the more it pays. The first wrong answer of a round gets a bonus.

Vanilla JS, no build step, GitHub Pages, WebRTC through PeerJS. Same family as `one-percent` and `icon-guess-the-word`.

## User stories

- **US-1 Host a room.** On the shared screen I tap "Host a game" and see a 4-letter room code and a join link. Players appear as they join. I pick question count, timer, mix and reveal pacing, then start.
  - AC: code uses the unambiguous alphabet; the host screen never plays; at least 1 player is needed to start.
- **US-2 Join from a phone.** I enter the code and a name and land in the lobby. Names are unique (case-insensitive), max 20 characters.
  - AC: joining after start is refused; a wrong code gives a clear error.
- **US-3 Answer in secret.** Each question shows the same text and choices on the shared screen and on every phone. I tap one choice and it locks. Nobody (phones or screen) sees anyone's pick until the reveal; the screen shows only who has locked in.
  - AC: the correct answer is **never sent** to any device before the reveal (network-level redaction, not CSS).
- **US-4 Scoring.** At the reveal everyone sees the right answer, every pick, and each player's points.
  - Wrong answer points = `base × speedFactor`, plus `firstWrongBonus` for the earliest wrong answer.
  - `base` = 200 for a 2-choice question; for a 4-choice question 100 × the wrong choice's distance rank (nearest wrong = 1, farthest = 3).
  - `speedFactor` falls linearly from 1.0 (instant) to 0.5 (at the buzzer).
  - Right answer = 0. No answer = 0.
- **US-5 Timer.** Each question has a timer (default 15 s). The round ends when everyone connected has locked in or the timer runs out.
- **US-6 Finish.** After the last question the screen shows final standings; the highest score wins (ties share). The host can play again with the same players.
- **US-7 Reconnect.** If a phone sleeps or drops, it can rejoin the same seat with its private resume token; score is kept.

## Functional requirements

- FR-1 Host-authoritative: only the host mutates game state; phones send `join`, `answer`, `rename`.
- FR-2 The host screen renders from the same redacted snapshot a phone gets (viewer = nobody), so a leak cannot hide in the host UI.
- FR-3 Timer uses absolute deadlines and a clock offset (`hostNow`), never per-second ticks over the network.
- FR-4 Speed is measured by the host when the answer arrives.
- FR-5 Content lives in `js/questions.js` as data; engine and UI never contain question text.
- FR-7 (v2) The rules flip at the halfway point: the first half rewards wrong answers, the second half rewards right answers. The question count is even. A flip card is shown between the halves; the next question is not sent to any device until it is gone.
- FR-6 Settings (count, timer, mix, pacing) and the player's name persist in `localStorage`.

## Non-goals

No accounts, ads, analytics, sound, leaderboard or QR code in v1. No host-as-player mode in v1 (the host screen is the shared display). No custom art.

## Key entities

Room, Player, Question (type `binary` | `number`), Choice, RoundResult.
