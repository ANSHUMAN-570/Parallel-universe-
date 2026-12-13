// Dev tool: turns tools/record.mjs frames into an MP4.
// Usage: node tools/encode.cjs <framesDir> <out.mp4> <ffmpegPath>
const { readFileSync, writeFileSync } = require('fs');
const { join } = require('path');
const { execFileSync } = require('child_process');
const [dir, out, ffmpeg] = process.argv.slice(2);
const frames = JSON.parse(readFileSync(join(dir, 'frames.json'), 'utf8'));
// concat list: each frame shown until the next one arrived (screencast frames come only when something changes)
let list = '';
frames.forEach((f, i) => {
  const dur = i < frames.length - 1 ? frames[i + 1].t - f.t : 0.5;
  list += `file '${f.file.replace(/\\/g, '/')}'\nduration ${Math.max(dur, 0.001).toFixed(4)}\n`;
});
list += `file '${frames.at(-1).file.replace(/\\/g, '/')}'\n`;
writeFileSync(join(dir, 'list.txt'), list);
execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', join(dir, 'list.txt'),
  '-vf', `setpts=PTS*${process.env.SPEED || 1},fps=30,scale=1280:720:flags=lanczos,format=yuv420p`, '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-movflags', '+faststart', out], { stdio: 'inherit' });
console.log('wrote', out);
