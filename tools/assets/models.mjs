// Concept images -> 3D models for a whole list. Skips what already exists.
//   node tools/assets/models.mjs heroes|props [name ...] [--force]
// Sources are .assets/concept/<set>/<name>_<seed>.png (the seed picked below), results go to .assets/model/.
import fs from 'node:fs';
import path from 'node:path';
import { run, files, fetchOutput, upload } from './comfy.mjs';
import { imageTo3D } from './model.mjs';

// which concept image was chosen, and how many triangles the game model gets
export const PICK = {
  heroes: { pip: [1, 16000], bruno: [1, 16000], fenna: [1, 16000], knut: [1, 14000], greta: [1, 16000], hoot: [3, 14000], bertha: [1, 16000], hazel: [1, 16000], mika: [1, 16000], bucky: [1, 16000], lumi: [1, 16000], sunny: [1, 14000] },
  props: {
    tree_a: [12, 2600], tree_b: [12, 2600], tree_c: [11, 2400], rock_a: [1, 3000], rock_b: [1, 3000], tower: [1, 7000], fortwall: [1, 6000], barricade: [21, 3000], logs: [1, 3000], snowwall: [1, 3000],
    igloo: [1, 4500], lantern: [1, 2200], flag: [1, 2200], cocoa: [1, 1600], gift: [1, 900], snowman: [1, 2600], cannon: [1, 3500], campfire: [1, 3000],
    fan_bunny: [1, 1300], fan_penguin: [1, 1300], fan_bear: [1, 1300], xmastree: [1, 9000], cliff_a: [1, 4500], cliff_b: [1, 4500], crates: [1, 3000], sled: [1, 3000], crystals: [1, 2200], stand: [1, 3500],
  },
};

if (process.argv[1] && process.argv[1].endsWith('models.mjs')) {
  const args = process.argv.slice(2);
  const force = args.includes('--force');
  const set = args[0];
  const names = args.slice(1).filter((a) => !a.startsWith('--'));
  for (const [name, [seed, faces]] of Object.entries(PICK[set] || {})) {
    if (names.length && !names.includes(name)) continue;
    const src = path.join('.assets', 'concept', set, `${name}_${seed}.png`), out = path.join('.assets', 'model', name + '.glb');
    if (!fs.existsSync(src)) { console.log(`${name}: no concept image ${src}`); continue; }
    if (fs.existsSync(out) && !force) continue;
    const t0 = Date.now();
    try {
      const image = await upload(src, `packroll_${set}_${name}.png`);
      const outputs = await run(imageTo3D({ image, prefix: 'packroll/' + name, faces, tex: set === 'heroes' ? 2048 : 1024, seed: 1 }), { label: name });
      for (const f of files(outputs)) await fetchOutput(f, path.extname(f.filename).toLowerCase() === '.png' ? out.replace(/\.glb$/, '.png') : out);
      console.log(`${name}: done in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    } catch (e) { console.log(`${name}: FAILED ${e.message}`); }
  }
}
