// Development helper: screenshot of a page in headless Chrome, plus its console output.
//   node tools/shot.mjs <name> "<url query>" [virtual ms=4000] [width=1600] [height=900]
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [name = 'shot', query = '', ms = '4000', w = '1600', h = '900'] = process.argv.slice(2);
const outDir = path.join(root, '.shots');
fs.mkdirSync(outDir, { recursive: true });
const out = path.join(outDir, name + '.png');
const chrome = ['C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p));
const url = `http://localhost:8080/${query.startsWith('?') || query === '' ? 'index.html' + query : query}`;
const r = spawnSync(chrome, [
  '--headless=new', '--hide-scrollbars', '--mute-audio', '--no-first-run', '--disable-extensions',
  `--user-data-dir=${path.join(outDir, 'profile')}`, `--window-size=${w},${h}`, `--virtual-time-budget=${ms}`,
  '--enable-logging=stderr', '--v=0', `--screenshot=${out}`, url,
], { encoding: 'utf8', timeout: 90000 });
const lines = (r.stderr || '').split(/\r?\n/).filter((l) => /CONSOLE|Uncaught|ERROR:.*(js|module)/i.test(l)).map((l) => l.replace(/^\[[^\]]*\]\s*/, ''));
console.log(lines.slice(0, 25).join('\n') || '(no console output)');
console.log(fs.existsSync(out) ? `saved ${out} (${fs.statSync(out).size} bytes)` : 'NO SCREENSHOT');
