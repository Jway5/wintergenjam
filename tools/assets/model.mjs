// Concept image -> textured low-poly GLB with Pixal3D (or TRELLIS.2) through a local ComfyUI.
//   node tools/assets/model.mjs <image.png> <out.glb> [--faces 16000] [--tex 2048] [--seed 1] [--trellis] [--res 1536]
// Writes <out>.glb and <out>.png (a front render for a quick look).
import path from 'node:path';
import { run, files, fetchOutput, upload } from './comfy.mjs';

export function imageTo3D({ image, prefix, faces = 16000, tex = 2048, seed = 1, trellis = false, res = 1536, normal = true, fill = 20, qem = faces < 8000 }) {
  const g = {};
  let n = 0;
  const add = (class_type, inputs) => { const id = String(++n); g[id] = { class_type, inputs }; return id; };
  const img = add('LoadImage', { image });
  const bgm = add('LoadBackgroundRemovalModel', { bg_removal_name: 'birefnet.safetensors' });
  const mask = add('RemoveBackground', { bg_removal_model: [bgm, 0], image: [img, 0] });
  const crop = add('ImageCropToMask', { images: [img, 0], masks: [mask, 0], width: 1024, height: 1024, pad_factor: trellis ? 1.0 : 1.1, grow_mask: 0, background: '#000000' });
  const dino = add('CLIPVisionLoader', { clip_name: 'dino_v3_L_naf_fp32.safetensors' });
  let cond;
  if (trellis) cond = add('Trellis2Conditioning', { clip_vision_model: [dino, 0], image: [crop, 0] });
  else {
    const moge = add('LoadMoGeModel', { model_name: 'moge_2_vitl_normal_fp16.safetensors' });
    const geo = add('MoGeInference', { moge_model: [moge, 0], image: [crop, 0], resolution_level: 9, fov_x_degrees: 0, batch_size: 4, force_projection: true, apply_mask: true, refine_steps: 3 });
    const fov = add('MoGeGeometryToFOV', { moge_geometry: [geo, 0], axis: 'horizontal', unit: 'degrees' });
    cond = add('Pixal3DConditioning', { clip_vision_model: [dino, 0], image: [crop, 0], camera_angle_x: [fov, 0] });
  }
  const unet = add('UNETLoader', { unet_name: trellis ? 'trellis_2_int8_convrot.safetensors' : 'pixal3d_int8_convrot.safetensors', weight_dtype: 'default' });
  const shapeVae = add('VAELoader', { vae_name: 'trellis_2_shape_vae_bf16.safetensors' });
  const texVae = add('VAELoader', { vae_name: 'trellis_2_texture_vae_bf16.safetensors' });

  // 1. coarse structure
  const m1 = add('ModelSamplingSD3', { shift: 5, model: [add('RescaleCFG', { multiplier: 0.7, model: [add('CFGOverride', { model: [unet, 0], cfg: 1, start_percent: 0.667, end_percent: 1 }), 0] }), 0] });
  const ks1 = add('KSampler', { model: [m1, 0], positive: [cond, 0], negative: [cond, 1], latent_image: [add('EmptyTrellis2LatentStructure', { batch_size: 1 }), 0], seed: seed + 55, steps: 12, cfg: 7.5, sampler_name: 'euler', scheduler: 'normal', denoise: 1 });
  const vox = add('VaeDecodeStructureTrellis2', { samples: [ks1, 0], vae: [shapeVae, 0], resolution: '32' });
  // 2. shape, then upsampled shape
  const m2 = add('RescaleCFG', { multiplier: 0.5, model: [add('CFGOverride', { model: [unet, 0], cfg: 1, start_percent: 0.769, end_percent: 1 }), 0] });
  const st2 = add('Trellis2ShapeStage', { positive: [cond, 0], negative: [cond, 1], voxel: [vox, 0] });
  const ks2 = add('KSampler', { model: [m2, 0], positive: [st2, 0], negative: [st2, 1], latent_image: [st2, 2], seed: seed + 41, steps: 20, cfg: 7.5, sampler_name: 'euler', scheduler: 'normal', denoise: 1 });
  const st3 = add('Trellis2UpsampleStage', { positive: [st2, 0], negative: [st2, 1], shape_latent: [ks2, 0], vae: [shapeVae, 0], target_resolution: res });
  const ks3 = add('KSampler', { model: [m2, 0], positive: [st3, 0], negative: [st3, 1], latent_image: [st3, 2], seed: seed + 41, steps: 12, cfg: 7.5, sampler_name: 'euler', scheduler: 'simple', denoise: 1 });
  const shape = add('VaeDecodeShapeTrellis', { samples: [ks3, 0], vae: [shapeVae, 0] });
  // 3. texture
  const st4 = add('Trellis2TextureStage', { positive: [st3, 0], negative: [st3, 1], shape_latent: [ks3, 0] });
  const ks4 = add('KSampler', { model: [unet, 0], positive: [st4, 0], negative: [st4, 1], latent_image: [st4, 2], seed: seed + 42, steps: 12, cfg: 1, sampler_name: 'euler', scheduler: 'normal', denoise: 1 });
  const colors = add('VaeDecodeTextureTrellis', { samples: [ks4, 0], vae: [texVae, 0], shape_subdivides: [shape, 1] });
  // 4. game mesh: one watertight solid, decimated, unwrapped, textures baked from the dense model
  const solid = add('RemeshMesh', { mesh: [shape, 0], resolution: 768, sign_mode: 'solid', 'sign_mode.fill': fill, 'sign_mode.qef': false, band: 1, project_back: 0, fix_poles: false, smooth_iters: 20, drop_small_components: 0.01, precluster_max_verts: 20000000 });
  // few triangles: place the remaining vertices where they keep the shape best (QEM)
  const dec = qem
    ? { mesh: [solid, 0], target_face_count: faces, placement_mode: 'qem', 'placement_mode.line_quadric_weight': 0, 'placement_mode.feature_edge_quadric_weight': 0, 'placement_mode.feature_edge_min_dihedral_deg': 30, 'placement_mode.clamp_v_to_edge': true }
    : { mesh: [solid, 0], target_face_count: faces, placement_mode: 'midpoint' };
  const low = add('MeshSmoothNormals', { crease_angle: 180, mesh: [add('DecimateMesh', dec), 0] });
  const uv = add('UnwrapMesh', { mesh: [low, 0], segmenter: 'pec', resolution: tex, padding: 2, weld_distance: 0.0002 });
  const bake = add('BakeTextureFromVoxel', { mesh: [uv, 0], voxel_colors: [colors, 0], reference_mesh: [shape, 0], texture_size: tex });
  const ao = add('BakeAmbientOcclusion', { low_poly: [uv, 0], high_poly: [solid, 0], resolution: 1024, samples: 64, max_distance: 0.71, strength: 1, bias: 0.01 });
  const apply = { mesh: [uv, 0], base_color: [bake, 0], metallic: [bake, 1], roughness: [bake, 2], occlusion: [ao, 0] };
  if (normal) apply.normal_map = [add('BakeNormalMapFromMesh', { low_poly: [uv, 0], high_poly: [solid, 0], resolution: tex, cage_distance: 0.05, ignore_backfaces: true }), 0];
  const done = add('MeshSmoothNormals', { crease_angle: 180, mesh: [add('ApplyTextureToMesh', apply), 0] });
  add('SaveGLB', { mesh: [done, 0], filename_prefix: prefix });
  const shot = add('RenderMesh', { mesh: [done, 0], mode: 'auto', width: 768, height: 768, background: '#3a4250' });
  add('SaveImage', { images: [shot, 0], filename_prefix: prefix + '_view' });
  return g;
}

if (process.argv[1] && process.argv[1].endsWith('model.mjs')) {
  const args = process.argv.slice(2);
  const flag = (k) => { const i = args.indexOf('--' + k); if (i < 0) return false; args.splice(i, 1); return true; };
  const opt = (k, d) => { const i = args.indexOf('--' + k); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v; };
  const o = { faces: Number(opt('faces', 16000)), tex: Number(opt('tex', 2048)), seed: Number(opt('seed', 1)), res: Number(opt('res', 1536)), fill: Number(opt('fill', 20)), trellis: flag('trellis'), normal: !flag('nonormal') };
  const [src, out] = args;
  if (!src || !out) { console.error('usage: model.mjs <image.png> <out.glb> [--faces n] [--tex n] [--seed n] [--trellis] [--res n]'); process.exit(1); }
  const base = path.basename(out, '.glb');
  const image = await upload(src, 'packroll_' + path.basename(src));
  const t0 = Date.now();
  const outputs = await run(imageTo3D({ image, prefix: 'packroll/' + base, ...o }), { label: base });
  for (const f of files(outputs)) {
    const ext = path.extname(f.filename).toLowerCase();
    const dest = ext === '.png' ? out.replace(/\.glb$/, '.png') : out;
    await fetchOutput(f, dest);
    console.log(`${dest}  (${f.filename})`);
  }
  console.log(`done in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
