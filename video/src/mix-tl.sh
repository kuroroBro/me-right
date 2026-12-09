cd ~/me-right-video
ffmpeg -loglevel error -y -i rules.mp4 -i music.wav -i vo-tl/a.wav -i vo-tl/b.wav -i vo-tl/c.wav -i vo-tl/d.wav -i vo-tl/e.wav -i vo-tl/f.wav -filter_complex "
[2:a]adelay=500|500[a];[3:a]adelay=4400|4400[b];[4:a]adelay=10900|10900[c];[5:a]adelay=17300|17300[d];[6:a]adelay=23500|23500[e];[7:a]adelay=29500|29500[f];
[a][b][c][d][e][f]amix=inputs=6:normalize=0,volume=1.6,asplit=2[vo][vsc];
[1:a]volume=0.55[m];
[m][vsc]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=400[md];
[md][vo]amix=inputs=2:normalize=0,alimiter=limit=0.8:level=0,atrim=0:33[aout]" -map 0:v -map "[aout]" -c:v copy -c:a aac -b:a 192k -movflags +faststart rules-narrated-tl.mp4 && ffprobe -v error -show_entries format=duration,size -of compact rules-narrated-tl.mp4 && ffmpeg -hide_banner -i rules-narrated-tl.mp4 -af volumedetect -vn -f null - 2>&1 | grep -E "mean_volume|max_volume"
