"""Build three local HyperFrames timelines using raster captures from ArchDraw."""
from pathlib import Path
from html import escape
import json
import os

ROOT = Path(__file__).resolve().parent
ASSETS = ROOT / 'assets'

def available(name):
    return (ASSETS / f'{name}.png').is_file()

def sequence(prefix):
    return [p.stem for p in sorted(ASSETS.glob(f'{prefix}-[0-9].png'))]

def scene(title, subtitle, images, crop=None):
    return dict(title=title, subtitle=subtitle, images=images, crop=crop)

prompt = sequence('prompt')
repo = sequence('repo')
generated = available('prompt-result')
imported = available('repo-result')
hook = scene('Architecture diagrams shouldn’t take hours.',
             'AI architecture diagrams you can edit.', ['messy' if available('messy') else 'editor'])
input_scene = scene('Describe what you’re building.',
                    'Design a microservices backend with API gateway, auth, queue and Postgres.',
                    prompt or ['blank' if available('blank') else 'editor'], 'input')
result = scene('Get an editable diagram.',
               'Intent → Mermaid → validation → auto-layout. ArchDraw retries invalid Mermaid.',
               (['prompt-result'] + (['prompt-detailed'] if available('prompt-detailed') else [])) if generated else ['template' if available('template') else 'editor'])
repo_scene = scene('Point it at a repo.',
                   'Get a map of the codebase.' if imported else 'Paste a public GitHub URL into the editor.',
                   repo + ['repo-result'] if imported else repo or ['code'], 'input' if repo else None)
looks = scene('Give the diagram a style.',
              'Sketch, cloud icons, and obstacle-aware edges.',
              [name for name in ('template', 'sketch', 'icons', 'aws', 'azure', 'zones') if available(name)])
edit = scene('AI draws it. You refine it.',
             'Edit labels and mark up the canvas.',
             [name for name in ('edit-start', 'edit-done', 'pen') if available(name)] or ['editor', 'zones'])
mcp = scene('Bring ArchDraw into Claude.',
            'Generate and edit diagrams through ArchDraw’s MCP server.',
            ['claude'] if available('claude') else ['live'])
cta = scene('See your system clearly.',
            'Free during beta', [])
# Scenes without a verified depiction use a claim grounded by the replacement product footage.
if not generated:
    result['title'] = 'Start with an editable canvas.'
    result['subtitle'] = 'Example canvas. The AI pipeline validates and can repair Mermaid.'
if not imported and repo:
    repo_scene = scene('Start from a GitHub URL.', 'Paste a public repository link into the editor.', repo, 'input')
if not imported and not repo:
    repo_scene = scene('Open the Mermaid source.', 'Inspect the diagram as code.', ['code'])
if not any(available(name) for name in ('aws', 'azure')):
    looks['subtitle'] = 'Switch to Sketch. Turn node icons on.'
if not available('sketch'):
    looks = scene('Change the layout.', 'Explore the same system in another arrangement.', ['editor', 'zones'])
if not available('edit-done'):
    edit = scene('Refine it on the canvas.', 'Rearrange the diagram and inspect its Mermaid.', ['zones', 'code'])
if not available('claude'):
    mcp = scene('Bring ArchDraw into Claude.', 'Use the ArchDraw MCP connector to generate diagrams.', ['mcp-result' if available('mcp-result') else 'live'])
    if not available('mcp-result'):
        mcp = scene('See which agent needs you.', 'Built-in live-map demo with scripted coding sessions.', ['live'])

styles = """
@font-face{font-family:Geist;src:url(assets/geist.woff2);font-display:swap;font-weight:100 900}
*{box-sizing:border-box}
body{margin:0;background:#0a0a0c}
#film{position:relative;overflow:hidden;background:#0a0a0c;color:#f5f5f5;font-family:Geist,Arial,sans-serif}
.scene{position:absolute;inset:0;background:#0a0a0c}
.brand{position:absolute;top:54px;left:100px;display:flex;align-items:center;gap:14px;color:#f5f5f5;font-size:27px;font-weight:650}
.brand img{width:36px;height:36px}
h1{position:absolute;left:100px;right:100px;top:102px;margin:0;font-weight:700;letter-spacing:-.054em;line-height:1.05;font-size:79px}
.media{position:absolute;left:100px;right:100px;top:223px;height:705px;overflow:hidden;background:#141416;border:1px solid #343437;border-radius:22px}
.media img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain}
.media img+img{opacity:0}
.pointer{position:absolute;top:calc(50% + var(--offset-y));left:91.6%;width:22px;height:22px;border-radius:50%;background:#1e90ff;box-shadow:0 0 0 5px #f5f5f5;opacity:0;transform:translate(-50%,-50%)}
.ripple{position:absolute;inset:-13px;border:3px solid #1e90ff;border-radius:50%;opacity:0}
.vertical .pointer{left:91.6%;top:calc(50% + 93px)}
.caption{position:absolute;bottom:53px;left:100px;right:100px;margin:0;color:#e5e5e5;font-weight:530;font-size:34px;line-height:1.18;letter-spacing:-.016em}
.dot{width:10px;height:10px;border-radius:50%;background:#1e90ff;display:inline-block;margin-right:13px;vertical-align:5px}
.outro{display:grid;place-items:center;text-align:center}
.outro .wordmark{font-size:126px;font-weight:720;letter-spacing:-.07em;display:flex;justify-content:center;align-items:center;gap:28px;line-height:1}
.outro img{width:105px;height:105px}
.outro h1{position:static;font-size:52px;margin-top:30px}
.url{font-size:43px;font-weight:650;margin:44px 0 12px;color:#1e90ff}
.offer{font-size:34px;margin:0;color:#e5e5e5}
.vertical .brand{left:92px;top:174px;font-size:34px}
.vertical h1{left:92px;right:92px;top:282px;font-size:90px}
.vertical .media{left:92px;right:92px;top:601px;height:708px}
.vertical .caption{left:92px;right:92px;bottom:auto;top:1390px;font-size:48px;line-height:1.15;max-width:880px}
.vertical .outro h1{font-size:62px}
.vertical .outro .wordmark{font-size:126px}
"""
def render_project(name, width, height, shots):
    project = ROOT / name
    timeline = []
    sections = []
    clicks = json.loads((ASSETS/'clicks.json').read_text()) if (ASSETS/'clicks.json').exists() else {}
    starts = []
    for i, (start, end, spec) in enumerate(shots):
        starts.append(start)
        ident = f'shot-{i}'
        host = f'id="{ident}" data-start="{start}" data-duration="{end-start:.4f}" data-track-index="0"'
        title, subtitle = escape(spec['title']), escape(spec['subtitle'])
        if not spec['images']:
            sections.append(f'<section class="scene clip outro" {host}><div class="end"><div class="wordmark"><img src="assets/brand.svg" alt="">ArchDraw</div><h1>{title}</h1><p class="url">archdraw.hiabhee.online</p><p class="offer">{subtitle}</p></div></section>')
            timeline.append(f'tl.from("#{ident} .end",{{y:28,opacity:0,duration:.49,ease:"power3.out"}},{start});')
            continue
        media = []
        for frame, img in enumerate(spec['images']):
            crop = 'input' if spec['crop'] == 'input' else None
            if crop and (ASSETS / f'{img}-detail-mono.png').exists():
                img += '-detail'
            media.append(f'<img id="{ident}-f{frame}" src="assets/{img}-mono.png" alt="ArchDraw application capture">')
            if frame:
                typing = img.startswith(('prompt-', 'repo-')) and img.removesuffix('-detail').split('-')[-1].isdigit()
                offset = (0.28 + frame*.43) if typing else 3.12 if img == 'repo-result' else (end-start)*frame/len(spec['images'])
                timeline.append(f'tl.set("#{ident}-f{frame}",{{opacity:1}},{start+offset:.3f});')
        cursor = ''
        if (spec is input_scene and prompt and 'prompt' in clicks) or (spec is repo_scene and repo and 'repo' in clicks):
            # Real Generate control is 1,466px across and 442px down in the 1,600×540 input crop.
            cursor = '<div class="pointer" style="--offset-y:170px"><span class="ripple"></span></div>'
            click_time = start + min(end-start-.55, 2.46 if spec is input_scene else 2.30)
            timeline.append(f'tl.fromTo("#{ident} .pointer",{{opacity:0,x:-25,y:14}},{{opacity:1,x:0,y:0,duration:.35,ease:"power2.out"}},{click_time-.38:.2f});')
            timeline.append(f'tl.fromTo("#{ident} .ripple",{{scale:.4,opacity:1}},{{scale:1.8,opacity:0,duration:.42,ease:"power2.out"}},{click_time:.2f});')
            timeline.append(f'tl.to("#{ident} .pointer",{{opacity:0,duration:.24}},{click_time+.32:.2f});')
        sections.append(f'<section class="scene clip" {host}><div class="brand"><img src="assets/brand.svg" alt="">ArchDraw</div><h1>{title}</h1><div class="media" data-hold>{"".join(media)}{cursor}</div><p class="caption"><span class="dot"></span>{subtitle}</p></section>')
        if spec is result:
            timeline.append(f'tl.fromTo("#{ident} .media img",{{scale:.977}},{{scale:1,duration:.48,stagger:0,ease:"back.out(1.18)"}},{start});')
        if spec is hook:
            timeline.append(f'tl.to("#{ident} .media img",{{scale:.977,opacity:.2,duration:.42,ease:"power2.in"}},{end-.43:.2f});')
        if i:
            timeline.append(f'tl.from("#{ident} h1",{{y:22,opacity:0,duration:.38,ease:"power3.out"}},{start});')
            timeline.append(f'tl.from("#{ident} .caption",{{y:12,opacity:0,duration:.42,ease:"power2.out"}},{start+.05:.2f});')
    duration = shots[-1][1]
    music = f'<audio id="music" class="clip" src="assets/music-{duration}.wav" data-start="0" data-duration="{duration}" data-track-index="1"></audio>'
    accents = ''.join(f'<audio id="cue-{i}" class="clip" src="assets/switch.wav" data-start="{t}" data-duration=".4" data-track-index="2" data-volume=".28"></audio>' for i,t in enumerate(starts[1:]))
    html = f'''<!doctype html><html lang="en"><head><meta charset="utf-8"><title>ArchDraw launch</title>
<script src="assets/gsap.min.js"></script><style>{styles}</style></head><body>
<main id="film" class="{'vertical' if width < height else ''}" data-composition-id="archdraw" data-start="0" data-duration="{duration}" data-width="{width}" data-height="{height}" style="width:{width}px;height:{height}px">
{''.join(sections)}{music}{accents}</main><script>
const tl=gsap.timeline({{paused:true}});
{os.linesep.join(timeline)}
window.__timelines={{archdraw:tl}};
</script></body></html>'''
    (project / 'index.html').write_text(html)

main = list(zip([0,4.39,10.37,20.19,28.38,38.2,44.2,50.2],
                [4.39,10.37,20.19,28.38,38.2,44.2,50.2,58],
                [hook,input_scene,result,repo_scene,looks,edit,mcp,cta]))
short = [(0,3.27,hook),(3.27,6.56,input_scene),(6.56,12.02,result),(12.02,15,cta)]
for name, width, height, shots in (
    ('landscape',1920,1080,main), ('vertical',1080,1920,main), ('teaser',1920,1080,short)
):
    render_project(name,width,height,shots)
lines=['# ArchDraw scene script','','Burned-in headlines and captions carry the story. Voiceover is omitted; optional read lines are included below.','','| Time | Headline | Burned-in caption | Optional voiceover |','| --- | --- | --- | --- |']
reads=[
    'Start with your system in mind.',
    'Describe the services and how they connect.',
    'ArchDraw checks the Mermaid, retries when needed, and lays out an editable diagram.',
    'Paste a GitHub link and get a map of the codebase.',
    'Choose how the system is drawn.',
    'Move things around as the design changes.',
    'See what needs your attention.',
    'Try ArchDraw, free during beta.',
]
for i,(start,end,spec) in enumerate(main):
    lines.append(f"| {start}–{end}s | {spec['title']} | {spec['subtitle']} | {reads[i]} |")
(ROOT/'script.md').write_text('\n'.join(lines)+'\n')
