#!/bin/bash
set -e
line(){
  say -v Samantha -r 170 -o "/tmp/archdraw-line-$1.aiff" "$2"
  ffmpeg -loglevel error -y -i "/tmp/archdraw-line-$1.aiff" -af "silenceremove=start_periods=1:start_threshold=-48dB,volume=2dB" "public/line-$1.mp3"
  ffprobe -v quiet -show_entries format=duration -of csv=p=0 "public/line-$1.mp3"
}
line 0 "Five terminals. Five agents. Can you tell who's changing which part of your codebase?"
line 7 "Meet Arch Draw. See where Claude Code and Codex are working on one live map."
line 13 "Run one command in your project folder. Choose Codex or Claude Code to draw your map. For Codex, review and trust the hooks. No Arch Draw account required."
line 24 "Claude fixes refund rounding. Codex adds guest checkout."
line 29 "Follow each session as it moves between components."
line 34 "When agents need you, see who's waiting, and why."
line 39 "When the map updates, see what's new. Like this refund worker."
line 44 "Open Payments to see who worked on it, which files they touched, and why."
line 51 "Works with Claude Code and Codex. One codebase. Multiple agents. One live map. Get started with Arch Draw."
