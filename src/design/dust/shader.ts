/**
 * One pair of shaders draws every kind of dust. Each pixel is a grain with its
 * own fixed threshold; a slow, warped noise field decides how much dust is
 * around, and the grain shows if there is more dust than its threshold. The
 * field moves, the grains do not — which is why it reads as dust drifting
 * through light and not as television static.
 */
/** What is drawn. Each is a program of its own, because some machines work out every branch of a shader, used or not. */
export type Mode = 'aura' | 'river' | 'beat' | 'edge' | 'tap'

/** Used by both: the corners decide where a cloud is, the pixels what a grain looks like. */
const COMMON = `
precision highp float;
precision highp int;

uniform vec2 uSize;
uniform float uTime;
uniform float uHeat, uSpread, uDensity;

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
`

/** What is worked out at the corners of the net, by kind. */
const CORNER: Record<Mode, string> = {
  aura: 'cloud(uv * uSize, uv)',
  river: 'vec2(0.0)',
  beat: 'vec2(fbm(vec2(uv.x * uSize.x / 90.0, (1.0 - uv.y) * 2.2 - uTime * 0.5)))',
  edge: 'vec2(0.0)',
  tap: 'vec2(0.0)',
}

/** What is worked out for every pixel, by kind. */
const COLOUR: Record<Mode, string> = {
  aura: `
vec4 colour(vec2 cell, vec2 uv) {
  return grain(vec2(cell.x, uSize.y - cell.y), vCloud.x, vCloud.y);
}`,
  river: `
vec4 colour(vec2 cell, vec2 uv) {
  float along = mix(uv.x, uv.y, uVertical);
  float across = mix(1.0 - uv.y, uv.x, uVertical);
  float run = mix(cell.x, uSize.y - cell.y, uVertical);
  float span = mix(uSize.x, uSize.y, uVertical);
  across = abs(across - uMiddle) / (1.0 - uMiddle);
  vec4 set = texture2D(uRiver, vec2(along, 0.5));
  float n = fbm(vec2(run / 63.0, across * 1.6) + vec2(-uTime * 0.12, uTime * 0.05));
  float width = set.g * (0.35 + 1.1 * n);
  float d = 1.0 - smoothstep(0.0, max(width, 0.001), across);
  d *= set.b * uDensity * smoothstep(0.0, 39.0, run) * smoothstep(0.0, 39.0, span - run);
  return grain(cell, d, set.r + (n - 0.5) * 0.5);
}`,
  beat: `
vec4 colour(vec2 cell, vec2 uv) {
  float up = 1.0 - uv.y;
  float n = vCloud.x;
  vec4 off = (vec4(uv.x) - uBeatAt) / 0.13;
  float swell = dot(exp(-off * off), uBeatForce);
  float done = 1.0 - smoothstep(uProgress - 0.03, uProgress + 0.03, uv.x);
  float height = (0.1 + 0.14 * done + 0.78 * swell) * (0.55 + 0.9 * n);
  float d = (1.0 - smoothstep(height * 0.1, height, up)) * uDensity;
  return grain(cell, d, uHeat + (n - 0.5) * uSpread * 2.0);
}`,
  // Where a finger lands: a spark, and a ring that runs out into nothing.
  tap: `
vec4 colour(vec2 cell, vec2 uv) {
  vec2 p = vec2(cell.x, uSize.y - cell.y);
  float n = fbm(p / 26.0 + uTime * 0.2);
  float density = 0.0;
  for (int i = 0; i < 4; i++) {
    float age = uTaps[i].z;
    float away = length(p - uTaps[i].xy);
    if (away > 120.0 || uTaps[i].w <= 0.0) continue;
    float ring = (away - 9.0 - 66.0 * (1.0 - exp(-3.4 * age)) * (0.86 + 0.28 * n)) / (3.5 + 15.0 * age);
    float spark = away / (13.0 + 34.0 * age);
    density += uTaps[i].w * (0.9 * exp(-ring * ring) * exp(-age / 0.36) + 1.1 * exp(-spark * spark) * exp(-age / 0.24));
  }
  // It twinkles: some of the grains are only there for a moment.
  density *= 0.62 + 0.38 * hash(cell + floor(uTime * 14.0));
  return grain(cell, density * uDensity, uHeat + (n - 0.5) * uSpread * 2.0);
}`,
  // Around a box with round corners. Two places where it is brighter go around, one behind the other.
  edge: `
vec4 colour(vec2 cell, vec2 uv) {
  float px = uEdge.z;
  vec2 p = (cell + 0.5 - uSize * 0.5) * px;
  vec2 box = uSize * 0.5 * px - uEdge.x;
  float r = min(uEdge.y, min(box.x, box.y));
  vec2 q = abs(p) - box + r;
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
  // Most of it is the inside, where there is nothing.
  if (d < -8.0) return vec4(0.0);
  vec2 side = box - abs(p);
  float s = side.y < side.x
    ? (p.y > 0.0 ? box.x + p.x : 3.0 * box.x + 2.0 * box.y - p.x)
    : (p.x > 0.0 ? 2.0 * box.x + box.y - p.y : 4.0 * box.x + 3.0 * box.y + p.y);
  float at = s / (4.0 * (box.x + box.y));
  float n = fbm(p / 34.0 + vec2(uTime * 0.16, -uTime * 0.11));
  float bright = pow(0.5 + 0.5 * cos(6.2831853 * (2.0 * at - uEdge.w)), 3.0);
  float here = smoothstep(0.0, 0.16, uDrawn.x * 1.16 - min(at, 1.0 - at) * 2.0);
  float wide = d < 0.0 ? 1.0 : 0.9 + (0.9 + 2.8 * bright) * n + 9.0 * uDrawn.y;
  float density = exp(-d * d / (wide * wide)) * (0.15 + 0.23 * n + 0.44 * bright);
  return grain(cell, density * here * (1.0 - uDrawn.y) * uDensity, uHeat + (n - 0.5) * uSpread * 2.0);
}`,
}

/**
 * A cloud is smooth, so it is worked out at the corners of a coarse net and
 * filled in between. Only the grains need every pixel. That is a fraction of
 * the work, and so of the battery.
 */
export const vertexOf = (mode: Mode) => `
${COMMON}
attribute vec2 aPos;
varying vec2 vCloud;     // aura: how much dust, and how warm. beat: the noise

uniform vec4 uBlob;      // centre, radii (fractions of the canvas)
uniform vec3 uPointer;   // position in cells, strength
uniform float uAhead;    // time that went by faster than on the clock
uniform vec2 uHush;      // how near to words it has gone, and how far from them all of it is there. 0: there are none
uniform vec4 uQuiet[28]; // where those are: left, top, right, bottom, in cells

vec2 cloud(vec2 cell, vec2 uv) {
  vec2 p = cell / 285.0;
  vec2 away = (cell - uPointer.xy) / 105.0;
  float near = exp(-dot(away, away)) * uPointer.z;
  p += away * near * 0.55;

  float t = (uTime + uAhead) * 0.09;
  vec2 q = vec2(fbm(p + t), fbm(p + vec2(5.2, 1.3) - t * 0.8));
  float n = fbm(p + 1.7 * q + vec2(t * 0.6, -t * 0.3));

  float reach = length((uv - uBlob.xy) / uBlob.zw) + (n - 0.5) * 0.9;
  float body = 1.0 - smoothstep(0.1, 1.0, reach);
  // Squared, so that it has no edge: it only gets thinner and thinner.
  float d = body * body * smoothstep(0.2, 0.66, n) * uDensity;
  d *= smoothstep(0.0, 0.18, 1.0 - uv.y);
  d *= 1.0 - near * 0.8;
  if (uHush.y > 0.0) {
    // Words are boxes, and nobody should see that: here it comes nearer, and there it stays further away.
    float shy = (fbm(cell / 46.0 + vec2(t, -t) * 1.4) - 0.5) * uHush.y * 1.1;
    for (int i = 0; i < 28; i++) {
      vec2 off = max(max(uQuiet[i].xy - cell, cell - uQuiet[i].zw), 0.0);
      float far = length(off);
      d *= smoothstep(uHush.x, uHush.y, far + shy * smoothstep(0.0, uHush.y, far));
    }
  }
  return vec2(d, uHeat + (q.x - 0.5) * uSpread * 2.4);
}

void main() {
  vec2 uv = vec2(aPos.x + 1.0, 1.0 - aPos.y) * 0.5;
  vCloud = ${CORNER[mode]};
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`

export const fragmentOf = (mode: Mode) => `
${COMMON}
varying vec2 vCloud;
uniform vec3 uBlue, uRed, uOrange, uSpeck;

uniform sampler2D uRiver;
uniform float uVertical;
uniform float uMiddle;   // river: where its spine runs, 0 = along the edge

uniform vec4 uBeatAt;    // beat: where the last four landed, 0-1
uniform vec4 uBeatForce; // beat: how much of each is left
uniform float uProgress; // beat: how far through the song
uniform float uMono;     // beat: 1 while counting in
uniform vec4 uEdge;      // edge: room around the box, its corners, a cell in pixels, where it is brighter
uniform vec4 uTaps[4];   // tap: where, how long ago in seconds, and how hard
uniform vec2 uDrawn;     // edge: how much of it is there, and how much of it has blown away

// Grains only ever take one of the three inks. Neighbours mix in the eye, so
// blue into orange never turns to mud on the way.
vec4 grain(vec2 cell, float density, float heat) {
  // Most of a canvas has no dust on it, and that part should cost nothing.
  if (density < 0.01) return vec4(0.0);
  float seed = hash(cell);
  float other = hash(cell + 71.3);
  float threshold = abs(fract(seed + uTime * 0.03 * other) * 2.0 - 1.0);
  if (density <= threshold) return vec4(0.0);
  float a = smoothstep(threshold, threshold + 0.14, density);
  float k = clamp(heat, 0.0, 1.0) * 2.0 + (hash(cell + 13.7) - 0.5) * 1.1;
  vec3 ink = k < 0.5 ? uBlue : (k < 1.5 ? uRed : uOrange);
  if (other > 0.94) ink = uSpeck;
  ink = mix(ink, uSpeck, uMono);
  return vec4(ink * a, a);
}

${COLOUR[mode]}

void main() {
  vec2 cell = floor(gl_FragCoord.xy);
  gl_FragColor = colour(cell, vec2(cell.x / uSize.x, 1.0 - cell.y / uSize.y));
}
`
