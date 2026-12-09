# Me Right

A free, ad-free party quiz where **being wrong wins**. Everyone plays from their own phone; one shared screen (TV or laptop) shows the question. Faster and farther-off wrong answers score more, until halfway, when **the rules flip** and being right wins.

## How it scores

- Questions with a **word answer** have **2 choices**: one right, one wrong.
- Questions with a **number answer** have **4 choices**. The wrong choice **farthest from the truth** pays the most (nearest wrong = 100, middle = 200, farthest = 300).
- A wrong answer pays `base x speed`, where speed falls from 1.0 (instant) to 0.5 (at the buzzer). A 2-choice wrong answer has base 200.
- The first player to lock in a wrong answer each round gets **+100**.
- A right answer, or no answer, scores 0. Highest total wins.
- **A how-to-play video opens the game.** After Start game the host screen plays a 38 s rules video (`video/intro.mp4`) with the same **Skip**, **Replay** and **Sound** buttons; phones show a short card. Question 1 starts when the host continues (auto pacing: by itself after 45 s).
- **The rules flip halfway.** The question count is always even. In the second half only the **right** answer scores: base 200 (2 choices) or 300 (4 choices), times the same speed factor, and the first player to be right gets **+100**. Wrong answers score 0. Between the halves the host screen plays a 21 s explainer video (`video/flip.mp4`) with **Skip**, **Replay** and **Sound** buttons, while phones show a "Rules flip!" card. With manual pacing the game waits for the host; with auto pacing it continues by itself after 30 s.

Nobody sees anyone's pick until the reveal, and the right answer is never sent to any device before then.

## Play

1. Open the page on the big screen and tap **Host a game**.
2. On phones, open the same page, enter the 4-letter code and a name.
3. The host picks question count, timer, question types and pacing, then starts.

Phones that drop (screen lock, bad Wi-Fi) can rejoin the same seat from the home screen.

## Develop

No build step. Serve the folder with any static server:

```
python3 -m http.server 8000
node --test tests/*.test.mjs
```

Rooms use the free public PeerJS broker. To use your own, run `peerjs --port 9000` and open the page with `?broker=localhost:9000`.

- `js/game.js` pure rules (no DOM), `js/questions.js` content, `js/room.js` transport, `js/main.js` UI.
- Design docs: `specs/001-me-right/`.

Pushing to `main` runs the tests, then publishes the repo root to GitHub Pages.

## Licence

MIT. Fan-made, not affiliated with any TV format.
