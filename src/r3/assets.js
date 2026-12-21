// Loads the generated models (assets/heroes/*.glb, assets/props/*.glb) listed in assets/manifest.json.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const BASE = new URL('../../assets/', import.meta.url);

export class Assets {
  constructor() { this.heroes = {}; this.props = {}; this.manifest = { heroes: [], props: [] }; }

  // onProgress(done, total)
  async load(onProgress, maxAniso = 4) {
    this.manifest = await (await fetch(new URL('manifest.json', BASE))).json();
    const loader = new GLTFLoader();
    const jobs = [];
    for (const id of this.manifest.heroes) jobs.push(['heroes', id]);
    for (const id of this.manifest.props) jobs.push(['props', id]);
    let done = 0;
    await Promise.all(jobs.map(async ([kind, id]) => {
      try {
        const gltf = await loader.loadAsync(new URL(`${kind}/${id}.glb`, BASE).href);
        gltf.scene.traverse((o) => {
          if (!o.isMesh) return;
          const m = o.material;
          if (m.map) { m.map.anisotropy = maxAniso; }
          o.geometry.computeBoundingBox();
        });
        this[kind][id] = gltf;
      } catch (e) { console.warn('asset failed: ' + kind + '/' + id, e); }
      if (onProgress) onProgress(++done, jobs.length);
    }));
    return this;
  }

  hero(id) { return this.heroes[id] || this.heroes[this.manifest.heroes[0]] || null; }

  // The single mesh of a prop (geometry + material) and its bounding box.
  prop(id) {
    const g = this.props[id];
    if (!g) return null;
    let mesh = null;
    g.scene.traverse((o) => { if (o.isMesh && !mesh) mesh = o; });
    return mesh;
  }
}

export { THREE };
