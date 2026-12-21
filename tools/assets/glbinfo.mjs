// Print what is inside a GLB: node tools/assets/glbinfo.mjs file.glb
import fs from 'node:fs';
const buf = fs.readFileSync(process.argv[2]);
const jsonLen = buf.readUInt32LE(12);
const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
const acc = json.accessors || [];
console.log('size', (buf.length / 1024).toFixed(0), 'KB; generator', json.asset && json.asset.generator);
console.log('nodes', (json.nodes || []).map((n) => `${n.name || '?'}${n.mesh !== undefined ? ' mesh' + n.mesh : ''}${n.skin !== undefined ? ' skin' + n.skin : ''}`).join(', ').slice(0, 600));
for (const m of json.meshes || []) for (const p of m.primitives) {
  const a = Object.entries(p.attributes).map(([k, i]) => `${k}:${acc[i].type}/${acc[i].componentType}x${acc[i].count}`).join(' ');
  console.log('prim', a, 'indices', p.indices !== undefined ? acc[p.indices].count / 3 + ' tris' : '-', 'material', p.material);
  const pos = acc[p.attributes.POSITION];
  if (pos) console.log('  bounds', pos.min.map((v) => v.toFixed(3)).join(' '), '..', pos.max.map((v) => v.toFixed(3)).join(' '));
}
for (const m of json.materials || []) console.log('material', JSON.stringify(m).slice(0, 500));
(json.images || []).forEach((im, i) => { const bv = json.bufferViews[im.bufferView]; console.log('image', i, im.mimeType, bv ? (bv.byteLength / 1024).toFixed(0) + ' KB' : im.uri); });
if (json.skins) console.log('skins', json.skins.map((s) => s.joints.length + ' joints').join(', '));
if (json.animations) console.log('animations', json.animations.map((a) => a.name).join(', '));
console.log('extensions', json.extensionsUsed || []);
