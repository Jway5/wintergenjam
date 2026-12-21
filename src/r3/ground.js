// The arena floor: snow with drifts and sparkle, the frozen pond, painted lines, and the
// tracks that feet and the big snowball press into it. Everything is computed in the shader
// from the world position, so it is sharp at any zoom and costs no texture memory.

import * as THREE from 'three';
import { MAP, HALF_W, HALF_H, GOAL_HALF, GOAL_DEPTH } from '../sim/map.js';

// Outline of the playable floor (clockwise from top-left), goal pockets included.
export const FLOOR = [
  [-22.4, -HALF_H], [22.4, -HALF_H], [HALF_W, -5.5], [HALF_W, -GOAL_HALF], [HALF_W + GOAL_DEPTH, -GOAL_HALF],
  [HALF_W + GOAL_DEPTH, GOAL_HALF], [HALF_W, GOAL_HALF], [HALF_W, 5.5], [22.4, HALF_H], [-22.4, HALF_H],
  [-HALF_W, 5.5], [-HALF_W, GOAL_HALF], [-HALF_W - GOAL_DEPTH, GOAL_HALF], [-HALF_W - GOAL_DEPTH, -GOAL_HALF],
  [-HALF_W, -GOAL_HALF], [-HALF_W, -5.5],
];

export const TRAIL = { x0: -36, z0: -18, w: 72, h: 36, px: 2048, py: 1024 };
const Z_AXIS = new THREE.Vector3(0, 0, 1);

const PARS = /* glsl */`
uniform sampler2D uTrail; uniform vec4 uTrailRect; uniform vec2 uPond; uniform float uTime;
uniform vec3 uTeamA; uniform vec3 uTeamB; uniform vec3 uSparkle; uniform vec3 uSnow; uniform vec3 uShade; uniform vec3 uLine;
uniform vec2 uGoalGlow; uniform float uAurora; uniform float uPaint;
uniform sampler2D uRefl; uniform mat4 uReflMatrix; uniform float uReflOn;
varying vec3 vWp;
float h21( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
float vn( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( h21( i ), h21( i + vec2( 1, 0 ) ), f.x ), mix( h21( i + vec2( 0, 1 ) ), h21( i + vec2( 1, 1 ) ), f.x ), f.y ); }
float fbm( vec2 p ) { float a = 0.5, s = 0.0; for ( int i = 0; i < 5; i ++ ) { s += a * vn( p ); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
float fbm3( vec2 p ) { float a = 0.5, s = 0.0; for ( int i = 0; i < 3; i ++ ) { s += a * vn( p ); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
#ifdef LOWQ
float snowH( vec2 p ) { return fbm3( p * 0.42 ); }
#else
float snowH( vec2 p ) { return fbm( p * 0.42 ); }
#endif
// distance to the nearest cell border of a Voronoi pattern (cracks in the ice)
float cracks( vec2 p ) {
  vec2 n = floor( p ), f = fract( p ), mg, mr; float md = 8.0;
  for ( int j = -1; j <= 1; j ++ ) for ( int i = -1; i <= 1; i ++ ) {
    vec2 g = vec2( float( i ), float( j ) ); vec2 o = vec2( h21( n + g ), h21( n + g + 7.7 ) ); vec2 r = g + o - f; float d = dot( r, r );
    if ( d < md ) { md = d; mr = r; mg = g; } }
  md = 8.0;
  for ( int j = -2; j <= 2; j ++ ) for ( int i = -2; i <= 2; i ++ ) {
    vec2 g = mg + vec2( float( i ), float( j ) ); vec2 o = vec2( h21( n + g ), h21( n + g + 7.7 ) ); vec2 r = g + o - f;
    if ( dot( mr - r, mr - r ) > 0.00001 ) md = min( md, dot( 0.5 * ( mr + r ), normalize( r - mr ) ) ); }
  return md;
}
vec3 auroraSky( vec3 r, float t ) {
  float band = sin( r.x * 5.0 + t * 0.25 + sin( r.z * 3.0 + t * 0.17 ) * 1.5 ) * 0.5 + 0.5;
  float curtain = pow( band, 3.0 ) * smoothstep( 0.05, 0.5, r.y ) * smoothstep( 1.0, 0.55, r.y );
  return mix( vec3( 0.1, 1.0, 0.55 ), vec3( 0.6, 0.3, 1.0 ), smoothstep( 0.3, 0.9, r.y + sin( r.x * 2.0 + t * 0.1 ) * 0.15 ) ) * curtain;
}
`;

const COLOR = /* glsl */`
vec2 gp = vWp.xz;
float flat_ = 1.0 - step( 0.06, vWp.y );
float aa = max( fwidth( gp.x ), fwidth( gp.y ) ) * 1.2 + 0.004;
float hC = snowH( gp ), hX = snowH( gp + vec2( 0.09, 0.0 ) ), hZ = snowH( gp + vec2( 0.0, 0.09 ) );
vec2 groundGrad = vec2( hX - hC, hZ - hC ) / 0.09 * 0.42;
#ifdef LOWQ
float fine = 0.5;
#else
float fine = fbm3( gp * 5.0 );
#endif
vec3 snow = mix( uShade, uSnow, 0.55 + 0.45 * hC + ( fine - 0.5 ) * 0.25 );
float groundRough = 0.94;

// northern lights wander over the snow
if ( uAurora > 0.0 ) {
  float a1 = sin( gp.x * 0.11 + uTime * 0.21 + sin( gp.y * 0.13 + uTime * 0.1 ) * 2.0 ) * 0.5 + 0.5;
  float a2 = sin( gp.x * 0.07 - uTime * 0.17 + gp.y * 0.09 + 1.7 ) * 0.5 + 0.5;
  snow += ( vec3( 0.1, 1.0, 0.55 ) * a1 * a1 * a1 + vec3( 0.55, 0.3, 1.0 ) * a2 * a2 * a2 ) * 0.2 * uAurora;
}

// pressed-down tracks
vec2 tuv = ( gp - uTrailRect.xy ) * uTrailRect.zw;
if ( flat_ > 0.5 && tuv.x > 0.0 && tuv.x < 1.0 && tuv.y > 0.0 && tuv.y < 1.0 ) {
  vec2 px = uTrailRect.zw * 0.045;
  float tr = texture2D( uTrail, tuv ).r, tx = texture2D( uTrail, tuv + vec2( px.x, 0.0 ) ).r, tz = texture2D( uTrail, tuv + vec2( 0.0, px.y ) ).r;
  groundGrad += vec2( tr - tx, tr - tz ) * 6.0;
  snow = mix( snow, uShade * 0.92, tr * 0.6 );
  groundRough -= tr * 0.25;
}

// each half belongs to a team
float gxi = HALFW - abs( gp.x );                 // distance in front of the goal line
vec3 teamC = gp.x < 0.0 ? uTeamA : uTeamB;
float glow = gp.x < 0.0 ? uGoalGlow.x : uGoalGlow.y;
snow = mix( snow, teamC, smoothstep( 24.0, -3.0, gxi ) * 0.13 * flat_ );

// painted lines
float paint = 0.0; vec3 paintC = uLine;
if ( flat_ > 0.5 ) {
  float centre = ( 1.0 - smoothstep( 0.07, 0.07 + aa, abs( gp.x ) ) ) * step( 0.45, fract( gp.y * 0.52 + 0.25 ) );
  float pr = length( gp / ( uPond + 1.3 ) );
  float ring = 1.0 - smoothstep( 0.06, 0.06 + aa, abs( pr - 1.0 ) * ( uPond.y + 1.3 ) );
  paint = max( centre * step( 1.0, pr ), ring ) * 0.5;
  float crease = ( 1.0 - smoothstep( 0.09, 0.09 + aa, abs( length( vec2( gxi, gp.y ) ) - 8.2 ) ) ) * step( 0.0, gxi );
  float goalLine = ( 1.0 - smoothstep( 0.1, 0.1 + aa, abs( gxi ) ) ) * step( abs( gp.y ), GOALHALF );
  float cv = gxi - 0.5 * abs( gp.y ) - 2.2;
  float chev = ( 1.0 - smoothstep( 0.07, 0.07 + aa, abs( fract( cv / 1.6 + 0.5 ) - 0.5 ) * 1.6 * 0.894 ) ) * step( -0.8, cv ) * step( cv, 4.0 ) * step( abs( gp.y ), 1.4 );
  float pocket = step( gxi, 0.0 ) * step( abs( gp.y ), GOALHALF );
  float tp = max( max( crease * 0.6, goalLine * 0.85 ), max( chev * ( 0.4 + 0.3 * glow ), pocket * ( 0.34 + 0.5 * glow ) ) );
  if ( tp > paint ) { paint = tp; paintC = teamC * ( 1.0 + glow * 0.8 ); }
}
snow = mix( snow, paintC, paint * uPaint );

// the frozen pond
float pe = length( gp / uPond );
float ice = ( 1.0 - smoothstep( 0.985, 1.0, pe ) ) * flat_;
float dust = 0.0;
vec3 iceGlow = vec3( 0.0 );
if ( flat_ > 0.5 && pe < 1.25 ) {
  float lip = smoothstep( 0.99, 1.06, pe ) * ( 1.0 - smoothstep( 1.06, 1.22, pe ) );
  float lip2 = smoothstep( 0.99, 1.06, pe + 0.02 ) * ( 1.0 - smoothstep( 1.06, 1.22, pe + 0.02 ) );
  groundGrad += normalize( gp / ( uPond * uPond ) + 0.0001 ) * ( lip2 - lip ) * 9.0;
  snow = mix( snow, uSnow * 1.04, lip * 0.6 );
}
if ( ice > 0.0 ) {
  vec3 vw = normalize( cameraPosition - vWp );
  vec2 par = vw.xz / max( 0.3, vw.y );
  float c1 = cracks( gp * 0.5 + 4.0 );
#ifdef LOWQ
  float c2 = 1.0; float deep = 0.5;
#else
  float c2 = cracks( ( gp - par * 0.3 ) * 1.25 + 9.1 );
  float deep = fbm( ( gp - par * 0.7 ) * 0.45 + 2.0 );
#endif
  vec3 iceC = mix( vec3( 0.10, 0.34, 0.56 ), vec3( 0.36, 0.68, 0.84 ), deep );
  iceC = mix( iceC, vec3( 0.55, 0.82, 0.93 ), ( 1.0 - smoothstep( 0.0, 0.06, c2 ) ) * 0.5 );
  iceC = mix( iceC, vec3( 0.9, 0.97, 1.0 ), ( 1.0 - smoothstep( 0.0, 0.028, c1 ) ) * 0.9 );
  dust = smoothstep( 0.5, 0.68, fbm( gp * 0.8 + 3.3 ) ) * 0.9 + smoothstep( 0.86, 1.0, pe ) * 0.6;
  float scratch = smoothstep( 0.7, 1.0, vn( vec2( dot( gp, vec2( 0.96, 0.28 ) ) * 16.0, dot( gp, vec2( -0.28, 0.96 ) ) * 0.5 ) ) ) * 0.4;
  dust = clamp( max( dust, scratch ), 0.0, 1.0 );
  iceC = mix( iceC, uSnow, dust * 0.85 );
  snow = mix( snow, mix( iceC, paintC, paint * 0.7 ), ice );
  groundRough = mix( groundRough, mix( 0.06, 0.9, dust ), ice );
  groundGrad *= 1.0 - ice * ( 1.0 - dust * 0.6 );
  if ( uReflOn > 0.5 ) {   // mirror image of heroes and snowballs
    vec4 rc = uReflMatrix * vec4( vWp.x, 0.0, vWp.z, 1.0 );
    vec2 ruv = rc.xy / rc.w + vec2( fbm3( gp * 1.7 ) - 0.5, fbm3( gp * 1.7 + 5.0 ) - 0.5 ) * 0.012;
    vec2 o = vec2( 0.0022, 0.0038 );
    vec4 r = texture2D( uRefl, ruv ) * 0.4 + ( texture2D( uRefl, ruv + vec2( o.x, 0.0 ) ) + texture2D( uRefl, ruv - vec2( o.x, 0.0 ) ) + texture2D( uRefl, ruv + vec2( 0.0, o.y ) ) + texture2D( uRefl, ruv - vec2( 0.0, o.y ) ) ) * 0.15;
    float k = r.a * ice * ( 1.0 - dust ) * 0.7;
    snow *= 1.0 - k * 0.7;
    iceGlow += r.rgb * k;
  }
  if ( uAurora > 0.0 ) iceGlow = auroraSky( reflect( - vw, vec3( 0.0, 1.0, 0.0 ) ), uTime ) * uAurora * ice * ( 1.0 - dust );
}
diffuseColor.rgb = snow;

// glints
vec2 sc = gp * 24.0; vec2 ci = floor( sc ); float rnd = h21( ci );
vec2 cf = fract( sc ) - 0.5 - ( vec2( h21( ci + 3.1 ), h21( ci + 5.7 ) ) - 0.5 ) * 0.6;
float tw = 0.5 + 0.5 * sin( rnd * 80.0 + dot( cameraPosition.xz, vec2( 1.3, 1.7 ) ) * 1.6 + uTime * 1.1 );
float glint = step( 0.94, rnd ) * smoothstep( 0.18, 0.0, length( cf ) ) * pow( tw, 6.0 ) * ( 1.0 - ice * ( 1.0 - dust ) ) * ( 1.0 - paint );
`;

export function groundMaterial(trailTexture) {
  const U = {
    uTrail: { value: trailTexture }, uTrailRect: { value: new THREE.Vector4(TRAIL.x0, TRAIL.z0, 1 / TRAIL.w, 1 / TRAIL.h) },
    uPond: { value: new THREE.Vector2(MAP.pond.rx, MAP.pond.ry) }, uTime: { value: 0 },
    uTeamA: { value: new THREE.Color('#3db8ff') }, uTeamB: { value: new THREE.Color('#ff7a3d') },
    uSparkle: { value: new THREE.Color(1, 1, 1) }, uSnow: { value: new THREE.Color('#f4f8ff') }, uShade: { value: new THREE.Color('#c9dcf2') }, uLine: { value: new THREE.Color('#6e96cd') },
    uGoalGlow: { value: new THREE.Vector2(0, 0) }, uAurora: { value: 0 }, uPaint: { value: 1 },
    uRefl: { value: null }, uReflMatrix: { value: new THREE.Matrix4() }, uReflOn: { value: 0 },
  };
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94, metalness: 0 });
  mat.userData.u = U;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n#define HALFW ${HALF_W.toFixed(1)}\n#define GOALHALF ${GOAL_HALF.toFixed(1)}\n${PARS}`)
      .replace('#include <map_fragment>', COLOR)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = groundRough;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 gN = inverseTransformDirection( normal, viewMatrix );
          vec3 pN = normalize( gN + vec3( - groundGrad.x, 0.0, - groundGrad.y ) * max( gN.y, 0.25 ) );
          normal = normalize( ( viewMatrix * vec4( pN, 0.0 ) ).xyz ); }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uSparkle * glint + iceGlow;');
  };
  mat.customProgramCacheKey = () => 'ground';
  return mat;
}

// The raised snow all around the floor: a slab with the floor cut out and a rounded rim.
export function plateauGeometry() {
  const shape = new THREE.Shape();
  const W = 120, D = 80;
  shape.moveTo(-W, -D); shape.lineTo(W, -D); shape.lineTo(W, D); shape.lineTo(-W, D); shape.closePath();
  const hole = new THREE.Path();
  FLOOR.forEach(([x, y], i) => (i ? hole.lineTo(x, -y) : hole.moveTo(x, -y)));
  hole.closePath();
  shape.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.34, bevelSize: 0.5, bevelOffset: -0.5, bevelSegments: 5, curveSegments: 1 });
  g.rotateX(-Math.PI / 2);
  return g;
}

// ---- tracks in the snow: stamps rendered into a texture that the floor shader reads

export class TrailMap {
  constructor(renderer) {
    this.renderer = renderer;
    this.rt = new THREE.WebGLRenderTarget(TRAIL.px, TRAIL.py, { format: THREE.RGBAFormat, type: THREE.UnsignedByteType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    this.cam = new THREE.OrthographicCamera(TRAIL.x0, TRAIL.x0 + TRAIL.w, -TRAIL.z0, -(TRAIL.z0 + TRAIL.h), -1, 1);
    this.scene = new THREE.Scene();
    const MAXN = 400;
    const geo = new THREE.PlaneGeometry(2, 2);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: 'attribute vec2 aK; varying vec2 vUv; varying vec2 vK; void main() { vUv = position.xy; vK = aK; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4( position, 1.0 ); }',
      fragmentShader: 'varying vec2 vUv; varying vec2 vK; void main() { float d = length( vUv ); float v = smoothstep( 1.0, vK.y, d ) * vK.x; gl_FragColor = vec4( v, v, v, 1.0 ); }',
      blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, depthWrite: false,
    });
    this.k = new THREE.InstancedBufferAttribute(new Float32Array(MAXN * 2), 2);
    geo.setAttribute('aK', this.k);
    this.mesh = new THREE.InstancedMesh(geo, this.mat, MAXN);
    this.mesh.frustumCulled = false; this.mesh.count = 0;
    this.scene.add(this.mesh);
    // slow refill: subtract a little every now and then
    this.fadeScene = new THREE.Scene();
    this.fadeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1 / 255, 1 / 255, 1 / 255), blending: THREE.CustomBlending, blendEquation: THREE.ReverseSubtractEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, depthWrite: false });
    this.fadeMat.toneMapped = false;
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(TRAIL.w, TRAIL.h), this.fadeMat);
    quad.position.set(TRAIL.x0 + TRAIL.w / 2, -(TRAIL.z0 + TRAIL.h / 2), 0);
    this.fadeScene.add(quad);
    this.max = MAXN; this.fadeT = 0; this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.s = new THREE.Vector3(); this.p = new THREE.Vector3(); this.wantClear = true;
  }
  get texture() { return this.rt.texture; }
  clear() { this.wantClear = true; this.mesh.count = 0; }
  // an ellipse pressed into the snow: rx along `ang`, depth 0..1, soft = where the falloff starts (0..1)
  stamp(x, y, rx, ry, ang, depth, soft = 0.45) {
    const i = this.mesh.count;
    if (i >= this.max) return;
    this.q.setFromAxisAngle(Z_AXIS, -ang);
    this.m.compose(this.p.set(x, -y, 0), this.q, this.s.set(rx, ry, 1));
    this.mesh.setMatrixAt(i, this.m);
    this.k.setXY(i, depth, soft);
    this.mesh.count = i + 1;
  }
  foot(x, y, ang, r) { this.stamp(x, y, r * 0.42, r * 0.27, ang, 0.5, 0.3); }
  track(x0, y0, x1, y1, r) {
    const d = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.ceil(d / (r * 0.5)));
    for (let i = 1; i <= n; i++) this.stamp(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, r * 0.92, r * 0.92, 0, 0.62, 0.72);
  }
  crater(x, y, r, depth = 0.25) { this.stamp(x, y, r, r, 0, Math.min(1, 0.3 + depth * 2), 0.25); }
  update(dt) {
    const R = this.renderer, old = R.getRenderTarget(), oldAuto = R.autoClear;
    this.fadeT += dt;
    const fade = this.fadeT > 0.5;
    if (!this.wantClear && !this.mesh.count && !fade) return;
    R.setRenderTarget(this.rt);
    R.autoClear = false;
    if (this.wantClear) { R.setClearColor(0x000000, 1); R.clear(true, false, false); this.wantClear = false; }
    if (fade) { this.fadeT = 0; R.render(this.fadeScene, this.cam); }
    if (this.mesh.count) {
      this.mesh.instanceMatrix.needsUpdate = true; this.k.needsUpdate = true;
      R.render(this.scene, this.cam);
      this.mesh.count = 0;
    }
    R.setRenderTarget(old); R.autoClear = oldAuto;
  }
}
