#!/bin/bash
set -euo pipefail
for variant in launch-16x9 launch-9x16 teaser-15s; do
  name=archdraw-$variant
  source="$name.mp4"
  poster="$name.jpg"
  staging="$name.poster.mp4"
  timestamp=17.0
  target=1740
  if [[ "$variant" == teaser-15s ]]; then
    timestamp=10.2
    target=450
  fi
  ffmpeg -nostdin -hide_banner -loglevel error -y -ss "$timestamp" -i "$source" \
    -frames:v 1 -q:v 2 -update 1 "$poster"
  ffmpeg -nostdin -hide_banner -loglevel error -y -i "$source" -i "$poster" \
    -filter_complex "[0:v][1:v]overlay=x=0:y=0:enable='lt(t,0.017)'[v]" \
    -map '[v]' -map 0:a -c:v libx264 -crf 17 -preset fast -pix_fmt yuv420p \
    -c:a copy -movflags +faststart "$staging"
  frames=$(ffprobe -v error -select_streams v:0 -show_entries stream=nb_frames -of csv=p=0 "$staging")
  [[ "$frames" == "$target" ]]
  mv "$staging" "$source"
  printf '\n%s\n' "$source"
  ffprobe -v error -show_entries stream=codec_name,width,height,r_frame_rate,nb_frames:format=duration -of compact "$source"
done
