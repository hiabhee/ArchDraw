#!/bin/bash
set -euo pipefail
base=../.agents/skills/brag/assets/music
music="$base/happy-beats-business-moves-vol-12-by-ende-dot-app.mp3"
for duration in 58 15; do
  ffmpeg -nostdin -hide_banner -loglevel error -y -i "$music" \
    -t "$duration" -af "volume=0.23,afade=t=in:d=0.18,afade=t=out:st=$((duration-2)):d=2" \
    -c:a pcm_s16le "assets/music-${duration}.wav"
done
for path in assets/*.png; do
  suffix=${path%.png}
  case "$suffix" in
    *-mono|*-detail) continue ;;
    assets/prompt-[0-9]|assets/repo-[0-9])
      ffmpeg -nostdin -hide_banner -loglevel error -y -i "$path" -vf 'crop=1600:540:640:1080,format=gray' -frames:v 1 "${suffix}-detail-mono.png"
      ;;
  esac
  ffmpeg -nostdin -hide_banner -loglevel error -y -i "$path" -vf format=gray -frames:v 1 "${suffix}-mono.png"
done
python3 build.py
for dir in landscape vertical teaser; do
  mkdir -p "$dir/assets"
  python3 - "$dir" <<'PY'
from pathlib import Path
from shutil import copy2
import re
import sys
project=Path(sys.argv[1])
for asset in set(re.findall(r'assets/[\w.-]+', (project/'index.html').read_text())):
    copy2(asset, project/asset)
PY
done
