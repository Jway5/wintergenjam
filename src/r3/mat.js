// Material helpers shared by heroes and scenery.
//
// Generated models carry a "team mask" in the alpha channel of their colour texture
// (alpha 0 = the magenta cloth of the concept art). The shader repaints those texels in the
// team colour, so one model serves both teams.

import * as THREE from 'three';

export const TEAM_COLORS = [new THREE.Color('#2f9cff'), new THREE.Color('#ff6a2b')];
export const TEAM_CSS = [
  { name: 'Aurora', main: '#3db8ff', dark: '#1b6fb3', light: '#b9e6ff', glow: 'rgba(61,184,255,' },
  { name: 'Ember', main: '#ff7a3d', dark: '#b3431b', light: '#ffd2b9', glow: 'rgba(255,122,61,' },
];

const DITHER = 'float ign = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );';

// opts.instanced: team colour and fade come from the instance attributes aTeam / aFade.
// opts.hero: adds hit flash, tint (frozen) and rim light uniforms.
export function teamMaterial(src, uniforms = {}, opts = {}) {
  const mat = src.clone();
  mat.metalness = 0;
  if (opts.roughness !== undefined) mat.roughness = opts.roughness;
  const U = uniforms;
  if (!opts.instanced) { U.uTeam = U.uTeam || { value: new THREE.Color('#ffffff') }; U.uFade = U.uFade || { value: 1 }; }
  if (opts.hero) {
    U.uFlash = U.uFlash || { value: 0 }; U.uTint = U.uTint || { value: new THREE.Color('#9fd8ff') }; U.uTintAmt = U.uTintAmt || { value: 0 };
    U.uRim = U.uRim || { value: new THREE.Color('#ffffff') }; U.uRimAmt = U.uRimAmt || { value: 0 };
  }
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    if (opts.instanced) {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 aTeam; attribute float aFade; varying vec3 vTeam; varying float vFade;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTeam = aTeam; vFade = aFade;');
    }
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        ${opts.instanced ? 'varying vec3 vTeam; varying float vFade;' : 'uniform vec3 uTeam; uniform float uFade;'}
        ${opts.hero ? 'uniform float uFlash; uniform vec3 uTint; uniform float uTintAmt; uniform vec3 uRim; uniform float uRimAmt;' : ''}`)
      .replace('#include <map_fragment>', `
        { float fadeAmt = ${opts.instanced ? 'vFade' : 'uFade'};
          if ( fadeAmt < 0.999 ) { ${DITHER} if ( ign > fadeAmt ) discard; } }
        #ifdef USE_MAP
          vec4 texel = texture2D( map, vMapUv );
          float teamMask = 1.0 - texel.a;
          float lum = max( max( texel.r, texel.g ), texel.b );
          texel.rgb = mix( texel.rgb, ${opts.instanced ? 'vTeam' : 'uTeam'} * ( 0.2 + lum * 1.1 ), teamMask );
          diffuseColor.rgb *= texel.rgb;
        #endif`)
      .replace('#include <opaque_fragment>', `${opts.hero ? `
        float rim = pow( 1.0 - clamp( dot( normalize( vViewPosition ), normal ), 0.0, 1.0 ), 2.4 );
        outgoingLight += uRim * rim * uRimAmt;
        outgoingLight = mix( outgoingLight, uTint * ( 0.5 + 0.7 * dot( outgoingLight, vec3( 0.33 ) ) ), uTintAmt );
        outgoingLight = mix( outgoingLight, vec3( 1.6 ), uFlash );` : ''}
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'team' + (opts.instanced ? 'I' : 'U') + (opts.hero ? 'H' : '');
  return mat;
}

// A canvas as a texture (soft dots, rings, glows): draw(ctx, size).
export function canvasTexture(size, draw, opts = {}) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = opts.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  if (opts.repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
