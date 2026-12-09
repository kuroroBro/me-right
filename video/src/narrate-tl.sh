cd ~/me-right-video && rm -rf vo-tl && mkdir vo-tl
ET=~/Development/stickman-shorts/tools/.venv/bin/edge-tts
V="${VOICE:-fil-PH-BlessicaNeural}"; RATE="${RATE:-+12%}"
line() { # id text start window_end
  $ET --voice "$V" --rate="$RATE" --text "$2" --write-media vo-tl/$1.mp3 2>/dev/null
  ffmpeg -loglevel error -y -i vo-tl/$1.mp3 -af "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.04,areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.08,areverse,loudnorm=I=-16:TP=-1.5:LRA=11" -ar 44100 -ac 1 vo-tl/$1.wav
  d=$(ffprobe -v error -show_entries format=duration -of csv=p=0 vo-tl/$1.wav)
  python3 - "$1" "$3" "$4" "$d" <<'P'
import sys
i,s,e,d=sys.argv[1],float(sys.argv[2]),float(sys.argv[3]),float(sys.argv[4])
print(f"{i} start={s} dur={d:.2f}s end={s+d:.2f} (scene ends {e}) {'OK' if s+d<=e-0.15 else 'TOO LONG'}")
P
}
line a "Me Right. Panalo ang mali!" 0.5 4
line b "Lalabas ang tanong sa screen at sa mga phone. Piliin ang maling sagot!" 4.4 10.5
line c "Dalawang choices sa word questions, apat sa numbers. Mas malayo ang mali, mas mataas ang score!" 10.9 17
line d "Bilis! Mas mabilis ang mali, mas malaki ang points. May bonus sa unang magkamali!" 17.3 23
line e "Sabay-sabay ang reveal. Pinakamataas na score, panalo!" 23.5 29
line f "Me Right, be wrong, be fast, be far!" 29.5 33
