// The programs that run on the graphics chip. All lengths on the table are centimetres.
//
// Light is kept in two pictures until the very end: what the lamp gives and what is left of the
// evening light from the window. Each thing on the table was photographed under a lamp in five
// places and at dusk (table/lay.py), and here the five are mixed for the place where the lamp
// hangs now. So the shadows turn when the lamp swings over to somebody.

export const LAMP_HIGH = 62, LAMP_FAR = 55;

const LIGHT = `
float pool(vec2 p, vec3 lamp, float reach) {
  float d2 = dot(p - lamp.xy, p - lamp.xy), h2 = ${(LAMP_HIGH * LAMP_HIGH).toFixed(1)};
  float fall = h2 / (h2 + d2);
  return lamp.z * fall * fall * mix(0.05, 1.0, smoothstep(reach * 1.75, reach * 0.5, sqrt(d2)));
}`;

export const FULL = `#version 300 es
in vec2 at; out vec2 uv;
void main() { uv = at; gl_Position = vec4(at * 2.0 - 1.0, 0.0, 1.0); }`;

// ---------------------------------------------------------------- the cloth and the words in it
export const CLOTH = `#version 300 es
precision highp float;
in vec2 uv;
layout(location = 0) out vec4 byLamp;
layout(location = 1) out vec4 byDusk;
uniform vec2 uView, uMiddle, uDot;      // the window in css pixels, where the table's middle is, one device pixel
uniform vec3 uCamera;                   // the film moves over the table: by how much, and how close
uniform float uScale, uReach, uThread;  // css pixels per cm, how far the lamp reaches, a thread's width in css pixels
uniform vec3 uLamp, uSecond, uDye;       // the lamp over whoever speaks, and a small light at the guest's plate
uniform vec4 uWave;                     // shaking the cloth out: x, y, how far the wave has come, how high it is
uniform vec2 uShiver;                   // everybody laughs: how much, and the time
uniform sampler2D uLinen, uWords;
${LIGHT}
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
}
// Where the cloth was folded in the drawer, a soft ridge stays.
float crease(float x, float wander) {
  float period = 31.0, k = x / period + 0.37, near = (fract(k) - 0.5) * period + wander, side = mod(floor(k), 2.0) * 2.0 - 1.0;
  return side * -near * exp(-near * near * 0.75) * 0.62;
}
void main() {
  vec2 px = (vec2(uv.x, 1.0 - uv.y) * uView - uCamera.xy) / uCamera.z, p = (px - uMiddle) / uScale;
  vec2 bend = vec2(0.0);
  if (uWave.w > 0.0) {
    float d = distance(p, uWave.xy) - uWave.z;
    bend = normalize(p - uWave.xy + 1e-4) * cos(d * 0.16) * exp(-d * d * 0.0011) * uWave.w;
  }
  if (uShiver.x > 0.0) bend += (vec2(noise(p * 0.24 + uShiver.y * 8.0), noise(p * 0.24 - uShiver.y * 7.0 + 31.0)) - 0.5) * uShiver.x;
  vec3 linen = texture(uLinen, p / 64.0).rgb;
  vec2 n = (linen.rg - 0.5) * vec2(2.5, -2.5);
  n += vec2(crease(p.x, noise(p.yx * 0.05) * 1.4), crease(p.y + 6.0, noise(p * 0.05 + 7.0) * 1.4));
  n += (vec2(noise(p * 0.11), noise(p * 0.11 + 31.0)) - 0.5) * 0.34 + bend;

  // A letter is woven in: its threads lie over the cloth, side by side, and stand up a little.
  vec4 w = texture(uWords, uv);
  float l = texture(uWords, uv - vec2(uDot.x, 0.0)).a, r = texture(uWords, uv + vec2(uDot.x, 0.0)).a;
  float o = texture(uWords, uv + vec2(0.0, uDot.y)).a, u = texture(uWords, uv - vec2(0.0, uDot.y)).a;
  vec2 rise = vec2(l - r, o - u);
  float row = px.y / uThread, across = fract(row) * 2.0 - 1.0, silk = sqrt(max(0.0, 1.0 - across * across * 0.86));
  float tuck = smoothstep(0.0, 0.16, abs(fract(px.x / (uThread * 5.0) + mod(floor(row), 2.0) * 0.5) - 0.5));
  vec2 away = normalize(uLamp.xy - p + 1e-4);
  float hidden = texture(uWords, uv + vec2(away.x, -away.y) * uDot * 2.2).a * (1.0 - w.a);

  vec3 dye = uDye * (0.45 + 1.1 * linen.b) * (0.93 + 0.14 * noise(p * 0.21 + 3.0));
  vec3 thread = w.a > 0.0 ? w.rgb / max(w.a, 1e-3) : vec3(0.0);
  thread *= thread;                                                            // colours come as they look, light needs them linear
  thread *= (0.72 + 0.28 * silk) * (0.86 + 0.14 * tuck);
  vec3 own = mix(dye * (1.0 - 0.55 * hidden), thread, w.a);
  vec2 tilt = mix(n, vec2(rise.x, rise.y) * 0.9 + vec2(0.0, across * 0.10), min(1.0, w.a * 1.2)) + rise * 0.5 * (1.0 - w.a);

  vec3 to = vec3(uLamp.xy - p, ${LAMP_HIGH.toFixed(1)}), two = vec3(uSecond.xy - p, ${LAMP_HIGH.toFixed(1)});
  float relief = max(0.0, 1.0 + dot(tilt, to.xy) / to.z + 0.10 * dot(tilt, away)), other = max(0.0, 1.0 + dot(tilt, two.xy) / two.z);
  float window = max(0.0, 1.0 + dot(tilt, vec2(-0.55, -0.75)));
  byLamp = vec4(own * (relief * pool(p, uLamp, uReach) + other * pool(p, uSecond, 26.0)), 1.0);
  byDusk = vec4(own * window * (1.0 + 0.9 * w.a), 1.0);                        // silk keeps a little more of the evening
}`;

// ---------------------------------------------------------------- a thing on the table
export const THING = `#version 300 es
in vec2 at; out vec2 cell, where;
uniform vec2 uView, uMiddle, uSize, uPlace; uniform float uScale; uniform vec2 uTurn; uniform vec3 uCamera;
void main() {
  vec2 q = (at - 0.5) * uSize; q = vec2(q.x * uTurn.x - q.y * uTurn.y, q.x * uTurn.y + q.y * uTurn.x);
  where = uPlace + q; cell = at;
  vec2 px = ((where * uScale + uMiddle) * uCamera.z + uCamera.xy) / uView; gl_Position = vec4(px.x * 2.0 - 1.0, 1.0 - px.y * 2.0, 0.0, 1.0);
}`;
export const LIT = `#version 300 es
precision highp float;
in vec2 cell, where;
layout(location = 0) out vec4 byLamp;
layout(location = 1) out vec4 byDusk;
uniform sampler2D uOwn, uLight;
uniform float uMix[5], uMixSecond[5]; uniform float uReach, uThere, uMost, uMostLight; uniform vec3 uLamp, uSecond; uniform vec2 uCrop;
${LIGHT}
vec2 part(int k) { vec2 inside = clamp(cell, 0.002, 0.998); return (inside + vec2(float(k % 3), float(k / 3))) / vec2(3.0, 2.0); }
void main() {
  float e = pool(where, uLamp, uReach), f = pool(where, uSecond, 26.0) + 1e-5, there = uThere * smoothstep(uCrop.x - 0.008, uCrop.x + 0.008, cell.x) * smoothstep(uCrop.y + 0.008, uCrop.y - 0.008, cell.x);
  vec3 own = vec3(0.0); float cloth = 0.0;
  for (int k = 0; k < 5; k++) {
    float m = uMix[k] * e + uMixSecond[k] * f;
    if (m < 0.001 * (e + f)) continue;
    vec2 q = part(k); own += m * pow(textureLod(uOwn, q, 0.0).rgb, vec3(2.2)); cloth += m * textureLod(uLight, q, 0.0).r;
  }
  vec2 q = part(5); cloth /= e + f;
  byLamp = vec4(own * uMost * there, mix(1.0, cloth * uMostLight, there));
  byDusk = vec4(pow(textureLod(uOwn, q, 0.0).rgb, vec3(2.2)) * uMost * there, mix(1.0, textureLod(uLight, q, 0.0).r * uMostLight, there));
}`;

// ---------------------------------------------------------------- ink on the plate: it only takes light away
export const INK = `#version 300 es
precision highp float;
in vec2 cell, where;
layout(location = 0) out vec4 byLamp;
layout(location = 1) out vec4 byDusk;
uniform sampler2D uInk; uniform float uThere; uniform vec3 uLamp; uniform float uReach;
void main() {
  vec4 t = texture(uInk, vec2(cell.x, cell.y));
  vec3 left = mix(vec3(1.0), t.rgb * t.rgb / max(t.a * t.a, 1e-4), t.a * uThere);
  byLamp = vec4(left, 1.0); byDusk = vec4(left, 1.0);
}`;

// The ring that closes round the plate before the plate speaks, and the rings of a glass that is struck.
export const RING = `#version 300 es
precision highp float;
in vec2 cell, where;
layout(location = 0) out vec4 byLamp;
layout(location = 1) out vec4 byDusk;
uniform vec4 uRing; uniform vec3 uColour, uLamp; uniform float uReach;     // radius, half its width, how much of it, how strong
void main() {
  vec2 q = where - uLamp.xy; float d = abs(length(q) - uRing.x), a = atan(q.x, -q.y) / 6.2831853; a = a < 0.0 ? a + 1.0 : a;
  float line = smoothstep(uRing.y, uRing.y * 0.55, d), glow = exp(-d * d / (uRing.y * uRing.y * 12.0)) * 0.35;
  float on = smoothstep(uRing.z, uRing.z - 0.006, a) * uRing.w;
  byLamp = vec4(0.0, 0.0, 0.0, 1.0 - line * on); byDusk = vec4(uColour * (line + glow) * on, 1.0 - line * on);
}`;

// ---------------------------------------------------------------- words and stitches, laid into the picture the cloth reads
export const BLOCK = `#version 300 es
in vec2 at; out vec2 cell; uniform vec2 uView; uniform vec4 uBox; uniform vec2 uTurn; uniform vec3 uCamera;
void main() {
  vec2 q = (at - 0.5) * uBox.zw; q = vec2(q.x * uTurn.x - q.y * uTurn.y, q.x * uTurn.y + q.y * uTurn.x);
  vec2 px = ((uBox.xy + q) * uCamera.z + uCamera.xy) / uView; cell = at; gl_Position = vec4(px.x * 2.0 - 1.0, 1.0 - px.y * 2.0, 0.0, 1.0);
}`;
export const WOVEN = `#version 300 es
precision highp float;
in vec2 cell; out vec4 colour; uniform sampler2D uBlock; uniform vec3 uColour; uniform float uThere, uThread; uniform vec4 uBox;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec4 t = texture(uBlock, cell);                          // r: the letters, g: how far this word has come
  vec2 px = cell * uBox.zw; float row = floor(px.y / uThread);
  float mine = hash(vec2(row, floor(px.x / 26.0))) * 0.7, come = smoothstep(mine, mine + 0.3, t.g);
  float a = t.r * come * uThere;
  colour = vec4(uColour * a, a);
}`;
export const STITCH = `#version 300 es
in vec2 at; in vec4 ends; in vec4 tint; out vec2 q; out vec4 colour; flat out float along; uniform vec2 uView; uniform vec3 uCamera; uniform float uThick;
void main() {
  vec2 a = ends.xy, b = ends.zw, d = b - a; float l = length(d); d /= max(l, 1e-4); vec2 s = vec2(-d.y, d.x); float r = uThick + 2.0;
  q = vec2(mix(-r, l + r, at.x), mix(-r, r, at.y)); along = l; colour = tint;
  vec2 px = ((a + d * q.x + s * q.y) * uCamera.z + uCamera.xy) / uView; gl_Position = vec4(px.x * 2.0 - 1.0, 1.0 - px.y * 2.0, 0.0, 1.0);
}`;
export const STITCHED = `#version 300 es
precision highp float;
in vec2 q; in vec4 colour; flat in float along; out vec4 o; uniform highp float uThick;
void main() { float d = length(vec2(q.x - clamp(q.x, 0.0, along), q.y)), a = smoothstep(uThick, uThick - 0.9, d) * colour.a; o = vec4(colour.rgb * a, a); }`;

// ---------------------------------------------------------------- from light to the screen
export const EYE = `#version 300 es
precision highp float;
in vec2 uv; out vec4 colour; uniform sampler2D uByLamp, uByDusk; uniform vec3 uWarm, uCool; uniform vec2 uView; uniform float uSeed;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + uSeed) * 43758.5453); }
void main() {
  vec3 c = texture(uByLamp, uv).rgb * uWarm + texture(uByDusk, uv).rgb * uCool;
  vec2 v = (uv - 0.5) * 2.0; c *= 1.0 - 0.16 * dot(v * v, v * v) * 0.5;
  c = 1.0 - exp(-c * (1.06 + 0.12 * c));                                                      // bright porcelain stays just below white
  c = pow(max(c, 0.0), vec3(1.0 / 2.2));
  colour = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
}`;
