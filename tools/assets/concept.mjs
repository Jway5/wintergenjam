// Text -> concept image with MOSS-Image through a local ComfyUI.
//   node tools/assets/concept.mjs <set> [name ...] [--seeds 1,2,3] [--size 1216x1216] [--steps 30]
// <set> is the name of an export in prompts.mjs (heroes, props, ...). Results land in .assets/concept/<set>/.
import path from 'node:path';
import { run, files, fetchOutput } from './comfy.mjs';
import * as PROMPTS from './prompts.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v; };
const seeds = opt('seeds', '1').split(',').map(Number);
const [W, H] = opt('size', '1216x1216').split('x').map(Number);
const steps = Number(opt('steps', 30));
const cfg = Number(opt('cfg', 3));
const setName = args.shift();
const set = PROMPTS[setName];
if (!set) { console.error('unknown set; have: ' + Object.keys(PROMPTS).join(', ')); process.exit(1); }
const names = args.length ? args : Object.keys(set);

export function t2i(text, seed, w, h, prefix) {
  return {
    1: { class_type: 'UNETLoader', inputs: { unet_name: 'MOSS-Image-SFT_clear_BF16.safetensors', weight_dtype: 'default' } },
    2: { class_type: 'CLIPLoader', inputs: { clip_name: 'qwen3.5_9b_int8_convrot.safetensors', type: 'moss_image', device: 'default' } },
    3: { class_type: 'VAELoader', inputs: { vae_name: 'flux2-vae_small.safetensors' } },
    4: { class_type: 'CLIPTextEncode', inputs: { clip: ['2', 0], text } },
    5: { class_type: 'CLIPTextEncode', inputs: { clip: ['2', 0], text: PROMPTS.NEGATIVE || '' } },
    6: { class_type: 'EmptyFlux2LatentImage', inputs: { width: w, height: h, batch_size: 1 } },
    7: { class_type: 'KSampler', inputs: { model: ['1', 0], positive: ['4', 0], negative: ['5', 0], latent_image: ['6', 0], seed, steps, cfg, sampler_name: 'er_sde', scheduler: 'simple', denoise: 1 } },
    8: { class_type: 'VAEDecode', inputs: { samples: ['7', 0], vae: ['3', 0] } },
    9: { class_type: 'SaveImage', inputs: { images: ['8', 0], filename_prefix: prefix } },
  };
}

for (const name of names) {
  const text = typeof set[name] === 'string' ? set[name] : set[name].prompt;
  if (!text) { console.error('no prompt for ' + name); continue; }
  for (const seed of seeds) {
    const t0 = Date.now();
    const out = await run(t2i(text, seed, W, H, `packroll/${setName}_${name}_${seed}`), { label: name });
    for (const f of files(out)) {
      const dest = path.join('.assets', 'concept', setName, `${name}_${seed}.png`);
      await fetchOutput(f, dest);
      console.log(`${name} seed ${seed}: ${dest}  (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
    }
  }
}
