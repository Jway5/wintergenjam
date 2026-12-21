// Pack the generated models (.assets/model/*.glb) into game assets (assets/heroes, assets/props)
// and write assets/manifest.json.
//   node tools/assets/build.mjs [name ...]      (no names: everything that has a source model)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PY = process.env.PYTHON || 'F:/Programme/ComfyUI_windows_portable/python_embeded/python.exe';
const src = (n) => path.join(root, '.assets', 'model', n + '.glb');

const HEROES = ['pip', 'bruno', 'fenna', 'knut', 'greta', 'hoot', 'bertha', 'hazel', 'mika', 'bucky', 'lumi', 'sunny'];
// props: texture size and extra pack.py flags
const PROPS = {
  tree_a: [512, 'axis'], tree_b: [512, 'axis'], tree_c: [512, 'axis'], rock_a: [512], rock_b: [512], tower: [1024], barricade: [512, '--align'], logs: [512, '--align'],
  snowwall: [512, '--align'], igloo: [512], lantern: [512, '--nomask', '--snowhue', '232,310'], flag: [512], cocoa: [256], gift: [256], snowman: [512], cannon: [512], campfire: [512],
  // 'upright': drawn from the front, so it needs no levelling
  fan_bunny: [256, 'upright'], fan_penguin: [256, 'upright'], fan_bear: [256, 'upright'],
  xmastree: [1024, 'axis'], cliff_a: [1024], cliff_b: [1024], crates: [512], sled: [512], crystals: [512],
};

// models whose team-coloured cloth did not come out magenta: the hue (and half width) to repaint instead
const MASK = { knut: '357,13', bucky: '338,18', tower: '285,32' };

const only = process.argv.slice(2);
const want = (n) => !only.length || only.includes(n);
function pack(name, out, args) {
  const r = spawnSync(PY, ['-I', path.join(root, 'tools/assets/pack.py'), src(name), out, ...args], { encoding: 'utf8' });
  if (r.status !== 0) { console.log(`${name}: FAILED\n${r.stderr.split('\n').slice(-6).join('\n')}`); return; }
  const rep = JSON.parse(r.stdout.trim().split('\n').pop());
  console.log(`${name}: ${(rep.bytes / 1024).toFixed(0)} KB, ${rep.tris} tris, team ${(rep.team_cover * 100).toFixed(1)} %${rep.auto ? `, legless ${rep.auto.legless}, body was off centre by ${rep.sym[0]} and ${rep.sym[1]} deg, loose faces ${rep.loose}` : `, tilt ${rep.level.toFixed(1)} deg`}`);
  if (rep.auto) fs.writeFileSync(path.join(root, '.assets', 'model', name + '.rig.json'), JSON.stringify(rep.auto, null, 1));
}
for (const h of HEROES) if (want(h) && fs.existsSync(src(h))) pack(h, path.join(root, 'assets/heroes', h + '.glb'), ['--rig', h, '--tex', '1024', ...(MASK[h] ? ['--maskhue', MASK[h]] : [])]);
for (const [p, [tex, ...flags]] of Object.entries(PROPS)) if (want(p) && fs.existsSync(src(p))) pack(p, path.join(root, 'assets/props', p + '.glb'), ['--tex', String(tex), '--keepsize', '--ao', '0.45', ...(flags.includes('upright') ? [] : flags.includes('axis') ? ['--level', 'axis'] : ['--level']), ...flags.filter((f) => f !== 'upright' && f !== 'axis'), ...(MASK[p] ? ['--maskhue', MASK[p]] : [])]);

const list = (dir) => (fs.existsSync(path.join(root, 'assets', dir)) ? fs.readdirSync(path.join(root, 'assets', dir)).filter((f) => f.endsWith('.glb')).map((f) => f.slice(0, -4)).sort() : []);
const manifest = { heroes: HEROES.filter((h) => list('heroes').includes(h)), props: list('props') };
fs.writeFileSync(path.join(root, 'assets/manifest.json'), JSON.stringify(manifest));
let total = 0;
for (const d of ['heroes', 'props']) for (const f of list(d)) total += fs.statSync(path.join(root, 'assets', d, f + '.glb')).size;
console.log(`manifest: ${manifest.heroes.length} heroes, ${manifest.props.length} props, ${(total / 1048576).toFixed(1)} MB`);
