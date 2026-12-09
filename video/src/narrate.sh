cd ~/me-right-video && rm -rf vo && mkdir vo
V="Samantha"; RATE=190
line() { say -v "$V" -r $RATE -o vo/$1.aiff "$2" && ffmpeg -loglevel error -y -i vo/$1.aiff -ar 44100 -ac 1 vo/$1.wav && printf "%s start=%s dur=%.2fs  \"%s\"\n" $1 $3 "$(ffprobe -v error -show_entries format=duration -of csv=p=0 vo/$1.wav)" "$2"; }
line a "Me Right. The quiz where being wrong wins."                                        0.5
line b "Every question shows on the big screen and on every phone. Your goal? Pick the wrong answer."  4.4
line c "Word questions have two choices. Number questions have four, and the farther off you are, the more you score."  10.9
line d "Be quick! A fast wrong answer pays double a slow one, and the first to flop gets a bonus."  17.4
line e "Everyone's picks are revealed together. Highest score wins."  23.5
line f "Me Right. Be wrong. Be fast. Be far."  29.5
