/**
 * One fragment shader draws every kind of dust. Each pixel is a grain with its
 * own fixed threshold; a slow, warped noise field decides how much dust is
 * around, and the grain shows if there is more dust than its threshold. The
 * field moves, the grains do not — which is why it reads as dust drifting
 * through light and not as television static.
 */
export const VERTEX = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`

export const FRAGMENT = `
precision highp float;

uniform int uMode;
uniform vec2 uSize;
uniform float uTime;
uniform vec3 uBlue, uRed, uOrange, uSpeck, uPage;
uniform float uHeat, uSpread, uDensity;

uniform vec4 uBlob;      // aura: centre, radii (fractions of the canvas)
uniform vec3 uPointer;   // aura: position in cells, strength

uniform sampler2D uRiver;
uniform float uVertical;
uniform float uMiddle;   // river: where its spine runs, 0 = along the edge

uniform vec4 uBeatAt;    // beat: where the last four landed, 0-1
uniform vec4 uBeatForce; // beat: how much of each is left
uniform float uProgress; // beat: how far through the song
uniform float uMono;     // beat: 1 while counting in

uniform vec3 uVeil;      // veil: origin in cells, radius

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
    f.y);
}

float fbm(vec2 p) {
  float v = 0.0, a = 0.57;
  for (int i = 0; i < 3; i++) {
    v += a * noise(p);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.1;
    a *= 0.5;
  }
  return v;
}

// Grains only ever take one of the three inks. Neighbours mix in the eye, so
// blue into orange never turns to mud on the way.
vec4 grain(vec2 cell, float density, float heat) {
  float seed = hash(cell);
  float other = hash(cell + 71.3);
  float threshold = abs(fract(seed + uTime * 0.03 * other) * 2.0 - 1.0);
  float a = smoothstep(threshold, threshold + 0.14, density) * step(0.01, density);
  float k = clamp(heat, 0.0, 1.0) * 2.0 + (hash(cell + 13.7) - 0.5) * 1.1;
  vec3 ink = k < 0.5 ? uBlue : (k < 1.5 ? uRed : uOrange);
  if (other > 0.94) ink = uSpeck;
  ink = mix(ink, uSpeck, uMono);
  return vec4(ink * a, a);
}

vec4 aura(vec2 cell, vec2 uv) {
  vec2 p = cell / 190.0;
  vec2 away = (cell - uPointer.xy) / 70.0;
  float near = exp(-dot(away, away)) * uPointer.z;
  p += away * near * 0.55;

  float t = uTime * 0.09;
  vec2 q = vec2(fbm(p + t), fbm(p + vec2(5.2, 1.3) - t * 0.8));
  float n = fbm(p + 1.7 * q + vec2(t * 0.6, -t * 0.3));

  float reach = length((uv - uBlob.xy) / uBlob.zw) + (n - 0.5) * 0.9;
  float body = 1.0 - smoothstep(0.1, 1.0, reach);
  float d = body * smoothstep(0.26, 0.62, n) * uDensity;
  d *= smoothstep(0.0, 0.18, 1.0 - uv.y);
  d *= 1.0 - near * 0.8;
  return grain(cell, d, uHeat + (q.x - 0.5) * uSpread * 2.4);
}

vec4 river(vec2 cell, vec2 uv) {
  float along = mix(uv.x, uv.y, uVertical);
  float across = mix(1.0 - uv.y, uv.x, uVertical);
  float run = mix(cell.x, uSize.y - cell.y, uVertical);
  float span = mix(uSize.x, uSize.y, uVertical);
  across = abs(across - uMiddle) / (1.0 - uMiddle);
  vec4 set = texture2D(uRiver, vec2(along, 0.5));
  float n = fbm(vec2(run / 42.0, across * 1.6) + vec2(-uTime * 0.12, uTime * 0.05));
  float width = set.g * (0.35 + 1.1 * n);
  float d = 1.0 - smoothstep(0.0, max(width, 0.001), across);
  d *= set.b * uDensity * smoothstep(0.0, 26.0, run) * smoothstep(0.0, 26.0, span - run);
  return grain(cell, d, set.r + (n - 0.5) * 0.5);
}

vec4 beat(vec2 cell, vec2 uv) {
  float up = 1.0 - uv.y;
  float n = fbm(vec2(cell.x / 60.0, up * 2.2 - uTime * 0.5));
  vec4 off = (vec4(uv.x) - uBeatAt) / 0.13;
  float swell = dot(exp(-off * off), uBeatForce);
  float done = 1.0 - smoothstep(uProgress - 0.03, uProgress + 0.03, uv.x);
  float height = (0.1 + 0.14 * done + 0.78 * swell) * (0.55 + 0.9 * n);
  float d = (1.0 - smoothstep(height * 0.1, height, up)) * uDensity;
  return grain(cell, d, uHeat + (n - 0.5) * uSpread * 2.0);
}

vec4 veil(vec2 cell) {
  vec2 at = vec2(cell.x, uSize.y - cell.y);
  float reach = distance(at, uVeil.xy) + (fbm(cell / 55.0) - 0.5) * 150.0;
  float d = smoothstep(uVeil.z - 60.0, uVeil.z + 60.0, reach);
  float a = step(hash(cell), d * 1.02 - 0.01);
  float rim = d * (1.0 - d) * 4.0;
  vec4 ink = grain(cell, rim * 0.5, uHeat + (fbm(cell / 90.0) - 0.5) * 1.6);
  return mix(vec4(uPage * a, a), vec4(ink.rgb / max(ink.a, 0.001), 1.0) * a, step(0.5, ink.a));
}

void main() {
  vec2 cell = floor(gl_FragCoord.xy);
  vec2 uv = vec2(cell.x / uSize.x, 1.0 - cell.y / uSize.y);
  if (uMode == 0) gl_FragColor = aura(vec2(cell.x, uSize.y - cell.y), uv);
  else if (uMode == 1) gl_FragColor = river(cell, uv);
  else if (uMode == 2) gl_FragColor = beat(cell, uv);
  else gl_FragColor = veil(cell);
}
`
