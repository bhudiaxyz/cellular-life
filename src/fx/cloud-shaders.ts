/**
 * Cloud vertex and fragment shaders.
 *
 * Purpose
 *   Define the visual and shadow-coverage passes used by the cloud feature.
 *
 * Usage
 *   Imported by clouds.ts when creating the cloud materials.
 *
 * Highlights
 *   - Surface noise is sampled on the micro-voxel grid rather than as smooth noise.
 *
 * See also: clouds.ts.
 */
export const CLOUD_VERTEX_SHADER = /* glsl */ `
  #include <common>
  #include <fog_pars_vertex>
  attribute vec3 aCloud;
  attribute vec2 aShape;
  uniform vec3 uCentre, uE1, uE2, uUp;
  uniform vec2 uDrift;
  uniform float uRadius;
  varying float vShade;
  varying float vEdge;
  varying vec3 vLocal;
  varying vec3 vSeed;
  varying vec3 vNormalL;
  void main() {
    vec2 xy = aCloud.xy + uDrift;
    xy = mod(xy + uRadius, 2.0 * uRadius) - uRadius;
    float rim = length(xy) / uRadius;
    vEdge = 1.0 - smoothstep(0.78, 1.0, rim);
    float c = cos(aShape.y), s = sin(aShape.y);
    vec3 p = position * aShape.x;
    vLocal = position;
    vSeed = vec3(aShape.y * 37.0, aShape.x * 11.0, aShape.y * 19.0);
    vNormalL = normal;
    p = vec3(c * p.x - s * p.z, p.y, s * p.x + c * p.z);
    vec3 world = uCentre + uE1 * (xy.x + p.x) + uE2 * (xy.y + p.z) + uUp * (aCloud.z + p.y);
    vShade = normal.y > 0.5 ? 1.0 : normal.y < -0.5 ? 0.74 : 0.88;
    vec4 mv = viewMatrix * vec4(world, 1.0);
    gl_Position = projectionMatrix * mv;
    #ifdef USE_FOG
      vFogDepth = -mv.z;
    #endif
  }
`;

export const CLOUD_FRAGMENT_SHADER = /* glsl */ `
  #include <common>
  #include <fog_pars_fragment>
  uniform vec3 uColor, uShadow;
  uniform float uOpacity;
  varying float vShade;
  varying float vEdge;
  uniform float uMicro, uScale;
  varying vec3 vLocal;
  varying vec3 vSeed;
  varying vec3 vNormalL;

  float h3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float n3(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z);
  }

  void main() {
    vec3 cell = floor(vLocal / uMicro - vNormalL * 0.5);
    vec3 q = (cell + 0.5) * uMicro / uScale + vSeed;
    float b = n3(q * 0.18) * 0.65 + n3(q * 0.47 + 7.3) * 0.35;
    b *= 0.94 + 0.1 * h3(cell);
    float billow = smoothstep(0.25, 0.8, b);
    float shade = vShade * mix(0.86, 1.08, billow);
    shade += (vNormalL.y > 0.5 ? 0.06 : 0.0) * billow;
    vec3 col = mix(uShadow, uColor, clamp(shade, 0.0, 1.15));
    float wisp = mix(0.72, 1.0, smoothstep(0.18, 0.55, b));
    gl_FragColor = vec4(col, uOpacity * vEdge * wisp);
    #include <fog_fragment>
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export const CLOUD_SHADOW_FRAGMENT_SHADER = /* glsl */ `
  uniform float uOpacity;
  varying float vEdge;
  void main() { gl_FragColor = vec4(uOpacity * vEdge, 0.0, 0.0, 1.0); }
`;
