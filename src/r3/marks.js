// Flat markings on the ground, drawn fresh every frame: ability telegraphs, rings under
// heroes, shock waves. One instanced quad with a small shape shader, so it is a single draw call.

import * as THREE from 'three';

const MAX = 320;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler();

export class Marks {
  constructor() {
    const geo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    this.aCol = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
    this.aShape = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
    this.aCol.setUsage(THREE.DynamicDrawUsage); this.aShape.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aCol', this.aCol); geo.setAttribute('aShape', this.aShape);
    const mat = new THREE.ShaderMaterial({
      vertexShader: `attribute vec4 aCol; attribute vec4 aShape; varying vec4 vCol; varying vec4 vShape; varying vec2 vP;
        void main() { vCol = aCol; vShape = aShape; vP = vec2( position.x, position.z ); gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4( position, 1.0 ); }`,
      // shape.x: 0 ring/disc (y inner radius 0..1, z dashes, w dash phase or -arc), 1 bar with round ends (y = width/length), 2 sector (y half angle, z inner fill)
      fragmentShader: `varying vec4 vCol; varying vec4 vShape; varying vec2 vP;
        void main() { float a = 0.0; float r = length( vP ); float aa = fwidth( r ) * 1.5 + 0.0001;
          if ( vShape.x < 0.5 ) {
            a = smoothstep( 1.0, 1.0 - aa, r ) * smoothstep( vShape.y - aa, vShape.y, r );
            float ang = atan( vP.y, vP.x ) / 6.2831853;
            if ( vShape.z > 0.5 ) a *= smoothstep( 0.42, 0.5, abs( fract( ang * vShape.z + vShape.w ) - 0.5 ) + 0.25 );
            else if ( vShape.w < 0.0 ) a *= step( fract( ang + 0.25 ), - vShape.w );
          } else if ( vShape.x < 1.5 ) {
            float k = vShape.y; vec2 d = vec2( max( abs( vP.x ) - ( 1.0 - k ), 0.0 ) / k, vP.y );
            a = smoothstep( 1.0, 1.0 - fwidth( vP.y ) * 2.0, length( d ) );
          } else {
            float ang = abs( atan( vP.y, vP.x ) );
            a = smoothstep( 1.0, 1.0 - aa, r ) * smoothstep( vShape.y, vShape.y - 0.03, ang ) * mix( 1.0, 0.35 + 0.65 * r, vShape.z );
          }
          gl_FragColor = vec4( vCol.rgb, vCol.a * a ); }`,
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    mat.toneMapped = false;
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX);
    this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.renderOrder = 2;
    this.dim = 1; // set per sky so markings do not glare at night
  }

  begin() { this.mesh.count = 0; }
  end() { this.mesh.instanceMatrix.needsUpdate = true; this.aCol.needsUpdate = true; this.aShape.needsUpdate = true; }

  put(x, y, sx, sz, rot, col, alpha, s0, s1, s2, s3, lift = 0.03) {
    const i = this.mesh.count;
    if (i >= MAX || alpha <= 0.003) return;
    _m.compose(_p.set(x, lift, y), _q.setFromEuler(_e.set(0, -rot, 0)), _s.set(sx, 1, sz));
    this.mesh.setMatrixAt(i, _m);
    this.aCol.setXYZW(i, col.r * this.dim, col.g * this.dim, col.b * this.dim, alpha);
    this.aShape.setXYZW(i, s0, s1, s2, s3);
    this.mesh.count = i + 1;
  }

  disc(x, y, r, col, alpha) { this.put(x, y, r, r, 0, col, alpha, 0, 0, 0, 0); }
  // width in world units; dashes = number of dashes around (0 = solid); arc 0..1 draws only part of the ring
  ring(x, y, r, width, col, alpha, dashes = 0, phase = 0, arc = 1) { this.put(x, y, r, r, 0, col, alpha, 0, Math.max(0, 1 - width / Math.max(r, 0.01)), dashes, arc < 1 ? -arc : phase); }
  line(x0, y0, x1, y1, width, col, alpha) {
    const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) / 2 + width / 2;
    this.put((x0 + x1) / 2, (y0 + y1) / 2, len, width / 2, Math.atan2(dy, dx), col, alpha, 1, Math.min(1, width / 2 / len), 0, 0);
  }
  sector(x, y, r, ang, half, col, alpha, grad = 1) { this.put(x, y, r, r, ang, col, alpha, 2, half, grad, 0); }
}
