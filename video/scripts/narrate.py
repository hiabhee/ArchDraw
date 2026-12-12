"""Run from video/ with kokoro-onnx and soundfile. Pass the directory containing Kokoro v1.0 int8 model.onnx and voices.bin."""
from pathlib import Path
import sys
import subprocess
import soundfile as sf
from kokoro_onnx import Kokoro

directory = Path(sys.argv[1])
voice = Kokoro(str(directory/'model.onnx'), str(directory/'voices.bin'))
style = .8*voice.get_voice_style('af_heart') + .2*voice.get_voice_style('af_bella')
lines = {
    0: "I've got five terminals open. Which one of these agents is changing checkout?",
    7: "With ArchDraw, I can see exactly where each agent is working.",
    13: "I run this in my project folder, then pick Claude Code or Codex to draw the map. For Codex, I review and trust the hooks.",
    24: "Claude's fixing a refund bug. Codex is adding guest checkout.",
    29: "Watch Fox move from the web app over to Orders.",
    34: "Otter needs permission. And Fox is waiting for my reply.",
    39: "See that new worker? That's where refunds get processed.",
    44: "If I click Payments, I can see who worked on it, what they changed, and why.",
    51: "Claude Code and Codex, together on one live map. Try ArchDraw in your own project.",
}
def stamp(seconds):
    return f"00:00:{seconds:06.3f}".replace('.', ',')
captions=[]
for index,(start,line) in enumerate(lines.items()):
    limit = [*lines,60][index+1]-start-.32
    samples,rate = voice.create(line.replace('ArchDraw','Arch Draw'),voice=style,speed=1.0,lang='en-us')
    duration = len(samples)/rate
    tempo = max(1,duration/limit)
    print(start,duration,tempo,flush=True)
    path=directory/f'{start}.wav'
    sf.write(path,samples,rate)
    subprocess.run(['ffmpeg','-v','error','-y','-i',str(path),'-af',f'atempo={tempo},loudnorm=I=-16:TP=-2:LRA=8','-ar','48000','-b:a','192k',f'public/line-{start}.mp3'],check=True)
    offset=start
    for phrase in line.replace('. ','.|').split('|'):
        end=offset+(duration/tempo)*(len(phrase)+1)/(len(line)+1)
        captions.append(f"{len(captions)+1}\n{stamp(offset)} --> {stamp(end)}\n{phrase}\n")
        offset=end
Path('out/archdraw-live.srt').write_text('\n'.join(captions))
