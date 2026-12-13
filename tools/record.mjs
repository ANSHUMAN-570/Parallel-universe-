// Dev tool: records a ~1 minute demo video of the app.
// Usage: node tools/record.mjs <framesDir>   (server must be running on :3000)
// The /api/generate call is answered with a saved edition, so the recording costs no API credits.
import { spawn } from 'node:child_process';
import { existsSync, writeFileSync, readFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const out = process.argv[2];
mkdirSync(out, { recursive: true });
const W = 1280, H = 720;
const PREMISE = 'What if chai was the national currency?';
const edition = readFileSync('public/data/fallback-3.json', 'utf8');

const exe = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(existsSync);
const port = 9400 + Math.floor(Math.random() * 400);
const proc = spawn(exe, ['--headless=new', '--hide-scrollbars', '--mute-audio', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'gzr-'))}`, `--window-size=${W},${H}`, 'about:blank']);
const sleep = ms => new Promise(r => setTimeout(r, ms));
let target;
for (let i = 0; i < 40 && !target; i++) { await sleep(250); try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page'); } catch {} }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise(r => ws.onopen = r);

let id = 0, frames = [], recording = false;
const waiting = new Map();
const send = (method, params = {}) => new Promise(r => { waiting.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
ws.onmessage = async m => {
  const d = JSON.parse(m.data);
  if (d.id) return waiting.get(d.id)?.(d.result);
  if (d.method === 'Page.screencastFrame') {
    send('Page.screencastFrameAck', { sessionId: d.params.sessionId });
    if (!recording) return;
    const file = join(out, `f${String(frames.length).padStart(5, '0')}.jpg`);
    writeFileSync(file, Buffer.from(d.params.data, 'base64'));
    frames.push({ file, t: d.params.metadata.timestamp });
  }
  if (d.method === 'Fetch.requestPaused') { // fake the generation: answer after a short warp
    await sleep(4200);
    send('Fetch.fulfillRequest', { requestId: d.params.requestId, responseCode: 200,
      responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body: Buffer.from(edition).toString('base64') });
  }
};

const evalJs = async expr => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result?.value;
const mouse = (type, x, y, extra = {}) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1, ...extra });
let mx = W / 2, my = H / 2;
async function glide(x, y, ms = 600) { // smooth mouse move
  const steps = Math.max(1, Math.round(ms / 16)), sx = mx, sy = my;
  for (let i = 1; i <= steps; i++) { mx = sx + (x - sx) * i / steps; my = sy + (y - sy) * i / steps; await mouse('mouseMoved', mx, my, { button: 'none' }); await sleep(16); }
}
async function click(x, y, hold = 60) { await glide(x, y, 350); await mouse('mousePressed', x, y); await sleep(hold); await mouse('mouseReleased', x, y); }
const centre = async sel => evalJs(`(() => { const r = document.querySelector(${JSON.stringify(sel)})?.getBoundingClientRect(); return r && { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
async function scroll(px, ms) { // smooth wheel scroll
  const steps = Math.round(ms / 50);
  for (let i = 0; i < steps; i++) { await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: mx, y: my, deltaX: 0, deltaY: px / steps }); await sleep(50); }
}

await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
await send('Fetch.enable', { patterns: [{ urlPattern: '*/api/generate*', requestStage: 'Request' }] });
await send('Page.navigate', { url: 'http://localhost:3000/' });
await sleep(400);
recording = true;
await send('Page.startScreencast', { format: 'jpeg', quality: 82, maxWidth: W, maxHeight: H, everyNthFrame: 1 });

// 1. Landing: intro, tilt, ripple
await sleep(2600);
await glide(250, 200, 900); await glide(1050, 250, 1300); await glide(900, 560, 900); await glide(640, 330, 700);
await click(640, 320); await sleep(1300);

// 2. Type a premise and enter the universe
const input = await centre('#premise');
await click(input.x, input.y);
for (const ch of PREMISE) { await send('Input.insertText', { text: ch }); await sleep(55); }
await sleep(500);
const btn = await centre('#form button');
await click(btn.x, btn.y, 120);

// 3. Warp, then the paper lands
await sleep(7500);
await glide(300, 260, 900); await glide(1000, 420, 1300); await glide(640, 360, 700);

// 4. Scroll through: photo flip, tabloid headline
await scroll(560, 2200); await sleep(700);
const photo = await centre('.hero-photo');
if (photo) { await click(photo.x, photo.y); await sleep(1800); await click(photo.x, photo.y); await sleep(700); }
await scroll(620, 2400); await sleep(600);
const head = await centre('.story .headline');
if (head) { await click(head.x, head.y, 800); await sleep(1800); }
await scroll(900, 3000); await sleep(1500);
await scroll(1100, 3500); await sleep(1200);
await scroll(1400, 3800); await sleep(1500);
await scroll(3000, 3000); await sleep(2500);

recording = false;
await send('Page.stopScreencast');
writeFileSync(join(out, 'frames.json'), JSON.stringify(frames));
console.log('frames', frames.length, 'seconds', (frames.at(-1).t - frames[0].t).toFixed(1));
ws.close(); proc.kill(); process.exit(0);
