# Background loop for the question screens: a light, bouncy quiz-show groove (no samples, no licence).
# Run: python3 video/src/gamemusic.py  ->  audio/game-loop.wav (mono 22.05 kHz, loops seamlessly)
import numpy as np, wave
SR = 22050; BPM = 124; BEAT = 60 / BPM; BARS = 16
DUR = BARS * 4 * BEAT
n = int(SR * DUR); out = np.zeros(n + SR)
def add(t0, sig, gain=1.0):
    i = int(t0 * SR); out[i:i + len(sig)] += sig * gain  # tails past the end wrap to the start below
def tone(f, d, kind="tri", a=.004, decay=.5):
    t = np.arange(int(d * SR)) / SR
    w = {"tri": 2 / np.pi * np.arcsin(np.sin(2 * np.pi * f * t)), "sq": np.sign(np.sin(2 * np.pi * f * t)) * .5, "sin": np.sin(2 * np.pi * f * t)}[kind]
    return w * np.minimum(1, t / a) * np.exp(-t / (d * decay)) * np.minimum(1, (d - t) / .01)
def kick():
    t = np.arange(int(.22 * SR)) / SR; f = 110 * np.exp(-t * 30) + 48
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 15)
rng = np.random.default_rng(7)
def hat(): t = np.arange(int(.05 * SR)) / SR; return rng.standard_normal(len(t)) * np.exp(-t * 90) * .4
def snare(): t = np.arange(int(.14 * SR)) / SR; return (rng.standard_normal(len(t)) * .6 + np.sin(2 * np.pi * 190 * t) * .4) * np.exp(-t * 28)
mid = lambda m: 440 * 2 ** ((m - 69) / 12)
prog = [(57, [57, 60, 64, 67]), (53, [53, 57, 60, 64]), (48, [48, 52, 55, 59]), (55, [55, 59, 62, 65])]  # Am7 Fmaj7 Cmaj7 G6-ish
for b in range(BARS):
    root, ch = prog[(b // 2) % 4]; t0 = b * 4 * BEAT
    for k in range(4):
        add(t0 + k * BEAT, kick(), .8)
        add(t0 + k * BEAT + BEAT / 2, hat(), .5)
        if k in (1, 3): add(t0 + k * BEAT, snare(), .45)
    for k, off in enumerate((0, 0, 7, 0, 0, 10, 7, 5)):  # bouncing bass
        add(t0 + k * BEAT / 2, tone(mid(root - 24 + off), BEAT / 2, "sin", decay=.8), .6)
    pat = (0, 2, 3, 2, 1, 3, 2, 0) if (b // 4) % 2 == 0 else (3, 2, 1, 2, 3, 1, 2, 3)
    for k in range(8):
        add(t0 + k * BEAT / 2, tone(mid(ch[pat[k]] + 12), BEAT / 2.2, "sq" if b % 4 >= 2 else "tri", decay=.35), .13)
    if b % 4 == 3: add(t0 + 3.5 * BEAT, tone(mid(ch[3] + 24), BEAT * .5, "tri"), .12)
out[:SR] += out[n:n + SR]  # wrap tails so the loop is seamless
sig = out[:n]; sig = sig / np.max(np.abs(sig)) * .8
w = wave.open("audio/game-loop.wav", "wb"); w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((sig * 32767).astype(np.int16).tobytes()); w.close()
print("audio/game-loop.wav", round(DUR, 1), "s")
