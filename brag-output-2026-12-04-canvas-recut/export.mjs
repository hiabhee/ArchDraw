import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { rename, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const puppeteer = require(process.env.ARCHDRAW_PUPPETEER ?? 'puppeteer-core');
const variants = {
  landscape: ['archdraw-launch-16x9', 1920, 1080],
  vertical: ['archdraw-launch-9x16', 1080, 1920],
  teaser: ['archdraw-teaser-15s', 1920, 1080],
};
const fps = 30;
const requested = process.argv.slice(2);
const projects = requested.length ? requested : Object.keys(variants);
const browser = await puppeteer.launch({
  executablePath: process.env.PUPPETEER_EXECUTABLE_PATH,
  headless: true,
  args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
});
try {
  for (const variant of projects) {
    const [name, width, height] = variants[variant];
    const project = resolve('composition', variant);
    const page = await browser.newPage();
    await page.setViewport({width, height, deviceScaleFactor:1});
    await page.goto(pathToFileURL(resolve(project,'index.html')).href, {waitUntil:'load'});
    const info = await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].map(image => image.decode()));
      const root = document.querySelector('#film');
      const clips = [...root.querySelectorAll('.scene')].map(element => {
        const start = Number(element.dataset.start);
        return {element, start, end:start + Number(element.dataset.duration)};
      });
      const timeline = window.__timelines.archdraw;
      window.seekLaunch = time => {
        for (const {element, start, end} of clips) {
          element.style.visibility = time >= start - 1e-7 && time < end - 1e-7 ? 'visible' : 'hidden';
        }
        timeline.seek(time + 1e-7, false);
      };
      return {
        duration:Number(root.dataset.duration), poster:Number(root.dataset.posterTime),
        starts:clips.map(clip => clip.start),
        changes:timeline.getChildren(false,true,false).map(tween => [tween.startTime(),tween.endTime()]),
        sounds:[...root.querySelectorAll('audio')].map(audio => ({
          path:audio.getAttribute('src'), start:Number(audio.dataset.start),
          duration:Number(audio.dataset.duration), volume:Number(audio.dataset.volume ?? 1),
        })),
      };
    });
    const draw = async time => {
      await page.evaluate(time => window.seekLaunch(time),time);
      return Buffer.from(await page.screenshot({type:'jpeg',quality:93,captureBeyondViewport:false}));
    };
    const poster = await draw(info.poster);
    await writeFile(name+'.jpg',poster);
    const filters = info.sounds.map(({start,duration,volume},i) =>
      `[${i+1}:a]atrim=duration=${duration},asetpts=PTS-STARTPTS,volume=${volume},adelay=${Math.round(start*1000)}:all=1[a${i}]`);
    filters.push(info.sounds.map((_,i)=>`[a${i}]`).join('')+
      `amix=inputs=${info.sounds.length}:normalize=0:dropout_transition=0,volume=${variant === 'teaser' ? 10 : 8}dB[audio]`);
    const frames = Math.round(info.duration * fps);
    const encoder = spawn('ffmpeg',[
      '-hide_banner','-loglevel','error','-y',
      '-f','image2pipe','-framerate',String(fps),'-vcodec','mjpeg','-i','pipe:0',
      ...info.sounds.flatMap(sound => ['-i',resolve(project,sound.path)]),
      '-filter_complex',filters.join(';'),'-map','0:v','-map','[audio]',
      '-c:v','libx264','-threads','6','-preset','veryfast','-crf','17','-pix_fmt','yuv420p',
      '-c:a','aac','-b:a','192k','-movflags','+faststart','-t',String(info.duration),name+'.rendering.mp4',
    ],{stdio:['pipe','ignore','inherit']});
    const closed = once(encoder,'close');
    encoder.stdin.on('error', error => console.error(error.message));
    let visual = poster;
    let lastSignature;
    let captures = 1;
    try {
      for (let frame=0; frame<frames; frame++) {
        const t = frame/fps;
        if (frame) {
          const active = info.changes.some(([a,b]) => a<=t+1e-7 && t<b-1e-7);
          const signature = active ? frame : [info.starts.filter(start => start<=t+1e-7).length,
            info.changes.filter(([,end]) => end<=t+1e-7).length].join(':');
          if (signature !== lastSignature) {
            visual = await draw(t);
            lastSignature = signature;
            captures++;
          }
        }
        if (!encoder.stdin.write(visual)) {
          await Promise.race([once(encoder.stdin,'drain'),closed.then(() => {throw new Error('Encoder closed early');})]);
        }
        if (frame % 300 === 0) console.log(`${variant} ${frame}/${frames}`);
      }
      encoder.stdin.end();
      const [code] = await closed;
      if (code !== 0) throw new Error(`FFmpeg exited with ${code}`);
    } catch (error) {
      encoder.stdin.destroy();
      encoder.kill();
      throw error;
    }
    await rename(name+'.rendering.mp4',name+'.mp4');
    console.log(`${name}.mp4 · ${frames} frames · ${captures} Chromium captures`);
    await page.close();
  }
} finally {
  await browser.close();
}
