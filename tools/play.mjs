// Development helper: drives the real game in headless Chrome with real key and mouse events
// (Chrome DevTools protocol, no dependencies) and takes screenshots along the way.
//   node tools/play.mjs <script.mjs>
// The script exports default async ({ page }) => {...}; see Page below for what it can do.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shots = path.join(root, '.shots');
fs.mkdirSync(shots, { recursive: true });
const chromePath = ['C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => fs.existsSync(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Page {
  constructor(ws, send, id) { this.ws = ws; this.send = send; this.id = id; this.errors = []; }
  async goto(query) {
    await this.send('Page.navigate', { url: `http://localhost:8080/index.html${query}` });
    for (let i = 0; i < 200; i++) { await sleep(50); if (await this.eval('!!window.__app').catch(() => false)) return; }
    throw new Error('page did not start: ' + this.errors.join('\n'));
  }
  // any other page of the dev server; waits until `ready` is true in it
  async load(pathAndQuery, ready = 'window.__ready === true', ms = 30000) {
    await this.send('Page.navigate', { url: `http://localhost:8080/${pathAndQuery}` });
    const end = Date.now() + ms;
    while (Date.now() < end) { await sleep(60); if (await this.eval(ready).catch(() => false)) return; }
    throw new Error('page did not get ready: ' + this.errors.join('\n'));
  }
  async eval(expression) {
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  }
  // wait until a page expression is true; returns false on timeout
  async until(expression, ms = 15000) { const end = Date.now() + ms; while (Date.now() < end) { if (await this.eval(expression)) return true; await sleep(40); } return false; }
  async shot(name) {
    const r = await this.send('Page.captureScreenshot', { format: 'png' });
    const f = path.join(shots, name + '.png');
    fs.writeFileSync(f, Buffer.from(r.data, 'base64'));
    console.log('shot', f);
  }
  async size(width, height) { await this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }); }
  key(type, code) {
    const names = { Space: ' ', Tab: 'Tab', Escape: 'Escape' };
    return this.send('Input.dispatchKeyEvent', { type: type === 'down' ? 'keyDown' : 'keyUp', code, key: names[code] || code.replace(/^Key/, '').toLowerCase() });
  }
  async press(code, ms = 60) { await this.key('down', code); await sleep(ms); await this.key('up', code); }
  mouse(type, x, y, button = 'none') { const buttons = type === 'mousePressed' ? (button === 'left' ? 1 : 2) : 0; return this.send('Input.dispatchMouseEvent', { type, x, y, button, buttons, clickCount: button === 'none' ? 0 : 1 }); }
  move(x, y) { return this.mouse('mouseMoved', x, y); }
  async click(x, y, button = 'left', ms = 50) { await this.move(x, y); await this.mouse('mousePressed', x, y, button); await sleep(ms); await this.mouse('mouseReleased', x, y, button); }
  async clickText(text) {
    const p = await this.eval(`(() => { const b = [...document.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(${JSON.stringify(text)}) && b.offsetParent); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
    if (!p) throw new Error('no button: ' + text);
    await this.click(p[0], p[1]);
  }
  sleep(ms) { return sleep(ms); }
}

export async function launch({ width = 1600, height = 900 } = {}) {
  const port = 9300 + ((Math.random() * 600) | 0);
  const profile = fs.mkdtempSync(path.join(shots, 'p-'));
  const chrome = spawn(chromePath, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--mute-audio', '--no-first-run', '--hide-scrollbars', '--autoplay-policy=no-user-gesture-required', `--window-size=${width},${height}`, 'about:blank'], { stdio: 'ignore' });
  let version;
  for (let i = 0; i < 100 && !version; i++) { await sleep(100); version = await fetch(`http://127.0.0.1:${port}/json/version`).then((r) => r.json()).catch(() => null); }
  if (!version) { chrome.kill(); throw new Error('Chrome did not start'); }
  const pages = [];
  const open = async () => {
    const t = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' }).then((r) => r.json());
    const ws = new WebSocket(t.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let n = 0; const wait = new Map();
    const send = (method, params = {}) => new Promise((res, rej) => { const id = ++n; wait.set(id, [res, rej]); ws.send(JSON.stringify({ id, method, params })); });
    const page = new Page(ws, send, t.id); pages.push(page);
    ws.onmessage = (m) => {
      const d = JSON.parse(m.data);
      if (d.id) { const w = wait.get(d.id); wait.delete(d.id); if (w) (d.error ? w[1](new Error(d.error.message)) : w[0](d.result)); }
      else if (d.method === 'Runtime.exceptionThrown') page.errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
      else if (d.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(d.params.type)) page.errors.push(d.params.args.map((a) => a.value ?? a.description).join(' '));
    };
    await send('Page.enable'); await send('Runtime.enable');
    await page.size(width, height);
    return page;
  };
  const close = async () => { chrome.kill(); await sleep(400); try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* still locked, harmless */ } };
  return { open, close, pages };
}

if (process.argv[2]) {
  const b = await launch();
  let code = 0;
  try {
    const page = await b.open();
    const mod = await import(pathToFileURL(path.resolve(process.argv[2])));
    await mod.default({ page, open: b.open, sleep });
    code = process.exitCode || 0;
  } catch (e) { console.log('FAILED', e.message); code = 1; }
  const errors = [...new Set(b.pages.flatMap((p) => p.errors))];
  if (errors.length) { console.log('PAGE ERRORS:\n' + errors.slice(0, 10).join('\n')); code = 1; } else console.log('no page errors');
  await b.close();
  process.exit(code);
}
void os;
