"""Assemble beat-aligned HyperFrames compositions from authentic ArchDraw captures."""
from html import escape
from pathlib import Path
import json
import shutil
import subprocess

ROOT = Path(__file__).resolve().parent
REPO = ROOT.parent
CAPTURES = REPO / "brag-output-2026-12-03-232010" / "assets"
MUSIC = REPO / ".agents" / "skills" / "brag" / "assets" / "music"
TRACK = next(MUSIC.glob("*vol-12-*.mp3"))
CUES = json.loads(next((MUSIC / "cues").glob("*vol-12*.json")).read_text())
FPS = 30
BEAT = {i: round(cue["time"] * FPS) for i, cue in enumerate(CUES["beats"], 1)}
BEAT[0] = 0

def shot(beat, image, crop="wide", click=None):
    return dict(beat=beat, image=image, crop=crop, click=click)

def scene(beat, headline, caption, voice, *shots):
    return dict(beat=beat, headline=headline, caption=caption, voice=voice, shots=shots)

OPEN = scene(0, "From prompt to diagram.",
    "Describe your system. Get a diagram you can edit.",
    "Describe your system and see how it fits together.",
    shot(0, "messy", "mess"),
    shot(2, "prompt-1", "input"), shot(3, "prompt-3", "input", 4),
    shot(5, "prompt-detailed", "graph"))
PLAN = scene(9, "See how it fits together.",
    "API gateway, auth, queue, and Postgres.",
    "The layout groups related components so you can follow the flow.",
    shot(9, "prompt-result", "overview"), shot(12, "prompt-detailed", "graph"))
VALIDATE = scene(16, "Start with a checked draft.",
    "Intent → Mermaid → validation → auto-layout. Invalid Mermaid can be retried.",
    "ArchDraw checks the Mermaid and can retry when it finds a syntax error.",
    shot(16, "prompt-pending", "process"), shot(19, "prompt-detailed", "services"))
REPO_SCENE = scene(23, "Point it at a repo.",
    "Paste a GitHub URL. Get a map of the codebase.",
    "Start from a repository when the code already exists.",
    shot(23, "repo-1", "input", 25), shot(26, "repo-result", "repo"),
    shot(30, "repo-result", "repo-focus"))
EDIT = scene(35, "AI draws it. You refine it.",
    "Rename a node, then mark it with the pen.",
    "Make the diagram your own, right on the canvas.",
    shot(35, "edit-start", "edit"), shot(38, "edit-done", "edit"), shot(42, "pen", "edit"))
STYLE = scene(46, "Choose how it looks.",
    "Sketch the system or show node icons.",
    "Switch styles while keeping the same architecture.",
    shot(46, "template", "palette"), shot(49, "sketch", "palette"), shot(54, "icons", "palette"))
LAYOUT = scene(58, "Change the arrangement.",
    "Switch layouts to see the same system from another angle.",
    "Let ArchDraw rearrange the system as you explore a different view.",
    shot(58, "editor", "wide"), shot(62, "zones", "wide"))
MERMAID = scene(66, "Open the Mermaid.",
    "Inspect the diagram as source.",
    "The Mermaid source is right there when you need it.",
    shot(66, "code", "code"), shot(69, "code", "code-focus"))
LIVE = scene(74, "See which agent needs you.",
    "ArchDraw’s live-map demo shows scripted agent activity.",
    "See where coding agents are working and which ones are waiting.",
    shot(74, "live", "live"), shot(77, "live", "live-focus"))
CTA = scene(79, "See your system clearly.", "Free during beta",
    "Try ArchDraw, free during beta.")
MAIN = [OPEN, PLAN, VALIDATE, REPO_SCENE, EDIT, STYLE, LAYOUT, MERMAID, LIVE, CTA]
# Short form repeats the payoff, then uses the repo as a second proof point.
TEASER = [OPEN,
    scene(9, "Map a GitHub repository.", "Paste a public GitHub URL.",
        "Map the code you already have.",
        shot(9, "repo-1", "input", 10), shot(11, "repo-result", "repo-focus")),
    scene(15, "Refine it on the canvas.", "Switch styles or change a label.",
        "Refine the result on the canvas.",
        shot(15, "sketch", "palette"), shot(18, "edit-done", "edit")),
    dict(CTA, beat=22)]

# Normalized focal regions derived from the source screenshots.
# The portrait cut frames a smaller area of the actual canvas per shot.
CROP = {
    "wide": ((.015,.02,.97,.96), (.18,.15,.66,.72)),
    "mess": ((.25,.21,.69,.71), (.41,.26,.53,.63)),
    "input": ((.226,.828,.547,.169), (.226,.828,.547,.169)),
    "graph": ((.11,.075,.78,.895), (.112,.08,.776,.86)),
    "overview": ((.045,.27,.91,.45), (.23,.25,.66,.49)),
    "process": ((.27,.22,.46,.57), (.27,.22,.46,.57)),
    "services": ((.10,.49,.80,.46), (.43,.43,.50,.51)),
    "repo": ((.21,.07,.58,.84), (.24,.05,.52,.87)),
    "repo-focus": ((.40,.08,.43,.80), (.40,.08,.37,.80)),
    "edit": ((.45,.49,.42,.42), (.52,.51,.36,.42)),
    "palette": ((.005,.14,.99,.68), (.23,.13,.70,.69)),
    "code": ((.26,.06,.73,.86), (.57,.08,.42,.82)),
    "code-focus": ((.60,.11,.39,.72), (.62,.12,.37,.70)),
    "live": ((.03,.01,.93,.87), (.32,.01,.58,.85)),
    "live-focus": ((.25,.005,.54,.68), (.31,.005,.47,.67)),
}

CSS = """
@font-face{font-family:Geist;src:url(assets/geist.woff2);font-weight:100 900}
*{box-sizing:border-box}
body{margin:0;background:#0a0a0c}
#film{position:relative;overflow:hidden;background:#0a0a0c;color:#f5f5f5;font-family:Geist,sans-serif}
.scene{position:absolute;inset:0;background:#0a0a0c}
h1{position:absolute;left:100px;right:100px;top:62px;margin:0;font-weight:730;letter-spacing:-.062em;line-height:1.02;font-size:98px}
.caption{position:absolute;left:103px;right:100px;top:180px;margin:0;font-size:36px;line-height:1.16;letter-spacing:-.025em;color:#dfdfe2;font-weight:475}
.stage{position:absolute;inset:276px 101px 85px;border-radius:22px;overflow:hidden;background:#101012;border:1px solid #343437}
.plate{position:absolute;inset:0;display:grid;place-items:center;background:#101012;overflow:hidden}
.plate+.plate{opacity:0}
.content{position:absolute;top:50%;left:50%;width:100%;height:100%;transform:translate(-50%,-50%)}
.plate img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block}
.plate.input .content{width:calc(100% - 100px);height:auto;aspect-ratio:5.75}
.plate.input img{object-fit:contain}
.plate.graph img,.plate.overview img,.plate.repo img,.plate.repo-focus img,.plate.process img,.plate.code-focus img,.plate.live img,.plate.live-focus img{object-fit:contain}
.plate.repo .content,.plate.repo-focus .content,.plate.code-focus .content{width:72%}
.plate.process .content{width:76%}
.ripple{position:absolute;left:92.4%;top:66.3%;width:49px;height:49px;border-radius:50%;border:4px solid #1e90ff;box-shadow:0 0 0 1px #0a0a0c;opacity:0}
.tag{position:absolute;bottom:36px;left:102px;display:flex;align-items:center;gap:11px;font-size:30px;font-weight:640;line-height:1}
.tag img{width:29px;height:29px}
.rule{position:absolute;left:0;top:0;width:100%;height:5px;background:#1e90ff}
.outro{display:grid;place-items:center;text-align:center}
.end{width:100%;margin-top:-18px}
.outro h1{position:static;font-size:59px;letter-spacing:-.05em;margin:30px 0 0}
.wordmark{display:flex;align-items:center;justify-content:center;gap:29px;font-size:146px;line-height:1;font-weight:730;letter-spacing:-.07em}
.wordmark img{width:110px;height:110px}
.url{display:inline-block;margin:53px 0 0;padding:20px 31px;border:1px solid #1e90ff;border-radius:12px;color:#f5f5f5;font-size:43px;font-weight:650;letter-spacing:-.025em}
.url span{color:#1e90ff;margin-left:13px}
.offer{margin-top:23px;font-size:34px;color:#dfdfe2}
.vertical h1{left:122px;right:194px;top:359px;font-size:90px}
.vertical .caption{left:124px;right:200px;top:565px;font-size:43px;line-height:1.13}
.vertical .stage{inset:742px 72px 418px;border-radius:20px}
.vertical .tag{left:124px;top:310px;bottom:auto;font-size:34px}
.vertical .tag img{width:34px;height:34px}
.vertical .plate.input .content{width:calc(100% - 34px)}
.vertical .plate.repo .content,.vertical .plate.repo-focus .content,.vertical .plate.code-focus .content{width:100%}
.vertical .plate.process .content{width:100%}
.vertical .plate.overview img,.vertical .plate.live-focus img{object-fit:contain}
.vertical .end{width:648px;transform:translateX(-90px);margin-top:-170px}
.vertical .outro h1{font-size:56px}
.vertical .wordmark img{width:88px;height:88px}
.vertical .wordmark{font-size:123px}
.vertical .url{font-size:44px;padding-inline:23px;white-space:nowrap}
.vertical .offer{font-size:42px}
"""

def ffmpeg(*args):
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", *map(str,args)], check=True)

def make_capture(image, mode, portrait, dest):
    source = CAPTURES / f"{image}.png"
    x,y,w,h = CROP[mode][portrait]
    vf = f"crop=trunc(iw*{w}/2)*2:trunc(ih*{h}/2)*2:trunc(iw*{x}/2)*2:trunc(ih*{y}/2)*2,format=gray"
    ffmpeg("-i",source,"-vf",vf,"-frames:v",1,"-q:v",2,"-update",1,dest)

def build(name, width, height, scenes, length, poster):
    project = ROOT / "composition" / name
    assets = project / "assets"
    assets.mkdir(parents=True, exist_ok=True)
    portrait = int(height > width)
    for file in ["geist.woff2","gsap.min.js","brand.svg","switch.wav"]:
        shutil.copy2(CAPTURES / file, assets / file)
    ffmpeg("-i", TRACK, "-t", length, "-af",
        f"volume=0.27,afade=t=in:d=0.12,afade=t=out:st={length-1.8}:d=1.8",
        "-c:a", "aac", "-b:a", "192k", assets / "bed.m4a")
    markup, motions, audio = [], [], []
    duration_frames = round(length * FPS)
    for i, spec in enumerate(scenes):
        sid = f"s{i}"
        start = BEAT[spec["beat"]]
        end = BEAT[scenes[i+1]["beat"]] if i+1 < len(scenes) else duration_frames
        attrs = f'id="{sid}" data-start="{start/FPS:.9f}" data-duration="{(end-start)/FPS:.9f}" data-track-index="0"'
        h,c = escape(spec["headline"]),escape(spec["caption"])
        if not spec["shots"]:
            markup.append(f'<section class="scene clip outro" {attrs}><div class="rule"></div><div class="end" data-hold>'
                f'<div class="wordmark"><img src="assets/brand.svg" alt="">ArchDraw</div><h1>{h}</h1>'
                f'<p class="url">archdraw.hiabhee.online <span>↗</span></p><p class="offer">{c}</p></div></section>')
            motions.append(f'tl.from("#{sid} .end",{{opacity:0,y:19,duration:.43,ease:"power3.out"}},{start/FPS:.9f});')
        else:
            plates = []
            for j, take in enumerate(spec["shots"]):
                pid = f"{sid}-p{j}"
                image, mode = take["image"], take["crop"]
                asset = f"{image}-{mode}.jpg"
                if not (assets / asset).exists():
                    make_capture(image,mode,portrait,assets / asset)
                plates.append(f'<div id="{pid}" class="plate {mode}"><div class="content">'
                    f'<img src="assets/{asset}" alt="ArchDraw {image.replace("-", " ")} capture">'
                    + ('<span class="ripple" aria-hidden="true"></span>' if take['click'] is not None else '')
                    + '</div></div>')
                t = BEAT[take["beat"]] / FPS
                if j:
                    motions.append(f'tl.set("#{pid}",{{opacity:1}},{t:.9f});') # beat-locked
                # Only reposition the actual capture. Short, small moves preserve the UI geometry.
                motions.append(f'tl.fromTo("#{pid} img",{{scale:1.024}},{{scale:1,duration:.38,ease:"power2.out"}},{t:.9f});')
                if take["click"] is not None:
                    click = BEAT[take["click"]] / FPS
                    motions.append(f'tl.fromTo("#{pid} .ripple",{{scale:.28,opacity:.95,xPercent:-50,yPercent:-50}},'
                        f'{{scale:1.55,opacity:0,immediateRender:false,duration:.39,ease:"power2.out"}},{click:.9f});')
                    audio.append((click, .16, .25))
            markup.append(f'<section class="scene clip" {attrs}><h1>{h}</h1><p class="caption">{c}</p>'
                f'<div class="stage" data-hold>{"".join(plates)}</div><div class="tag"><img src="assets/brand.svg" alt="">ArchDraw</div></section>')
        if i:
            audio.append((start/FPS, .27, .14))
    sound = (f'<audio class="clip" id="music" data-start="0" data-duration="{length}" data-track-index="1" src="assets/bed.m4a"></audio>'
        + "".join(f'<audio class="clip" id="cue-{k}" data-start="{t:.9f}" data-duration="{d}" data-track-index="2" data-volume="{v}" src="assets/switch.wav"></audio>'
                   for k,(t,d,v) in enumerate(sorted(audio))))
    (project / "index.html").write_text(f'''<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>ArchDraw launch</title><link rel="icon" href="assets/brand.svg"><script src="assets/gsap.min.js"></script><style>{CSS}</style></head>
<body><main id="film" class="{'vertical' if portrait else ''}" data-composition-id="archdraw" data-start="0" data-duration="{length}" data-width="{width}" data-height="{height}" data-poster-time="{poster}" style="width:{width}px;height:{height}px">
{"".join(markup)}{sound}</main><script>
const tl=gsap.timeline({{paused:true}});
{chr(10).join(motions)}
window.__timelines={{archdraw:tl}};
</script></body></html>''')

DURATION = BEAT[86] / FPS
build("landscape",1920,1080,MAIN,DURATION,3.35)
build("vertical",1080,1920,MAIN,DURATION,3.35)
build("teaser",1920,1080,TEASER,15,3.2)

lines = ["# ArchDraw launch script", "",
    "The landscape and portrait cuts share the main edit. Captions are burned in. The score carries the edit, with optional voiceover lines below.", ""]
for title,scenes,length in [("Launch film", MAIN, DURATION), ("Teaser",TEASER,15)]:
    lines.extend([f"## {title}","", "| Time | Headline | Caption | Optional voiceover |","| --- | --- | --- | --- |"])
    for i,s in enumerate(scenes):
        a=BEAT[s["beat"]]/FPS
        b=BEAT[scenes[i+1]["beat"]]/FPS if i+1<len(scenes) else length
        lines.append(f'| {a:.2f}–{b:.2f}s | {s["headline"]} | {s["caption"]} | {s["voice"]} |')
    lines.append("")
(ROOT / "script.md").write_text("\n".join(lines))
