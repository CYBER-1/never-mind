// src/cloth/shaders.js
var LAMP_HIGH = 62;
var LAMP_FAR = 55;
var LIGHT = `
float pool(vec2 p, vec3 lamp, float reach) {
  float d2 = dot(p - lamp.xy, p - lamp.xy), h2 = ${(LAMP_HIGH * LAMP_HIGH).toFixed(1)};
  float fall = h2 / (h2 + d2);
  return lamp.z * fall * fall * mix(0.05, 1.0, smoothstep(reach * 1.75, reach * 0.5, sqrt(d2)));
}`;
var FULL = `#version 300 es
in vec2 at; out vec2 uv;
void main() { uv = at; gl_Position = vec4(at * 2.0 - 1.0, 0.0, 1.0); }`;
var CLOTH = `#version 300 es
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
var THING = `#version 300 es
in vec2 at; out vec2 cell, where;
uniform vec2 uView, uMiddle, uSize, uPlace; uniform float uScale; uniform vec2 uTurn; uniform vec3 uCamera;
void main() {
  vec2 q = (at - 0.5) * uSize; q = vec2(q.x * uTurn.x - q.y * uTurn.y, q.x * uTurn.y + q.y * uTurn.x);
  where = uPlace + q; cell = at;
  vec2 px = ((where * uScale + uMiddle) * uCamera.z + uCamera.xy) / uView; gl_Position = vec4(px.x * 2.0 - 1.0, 1.0 - px.y * 2.0, 0.0, 1.0);
}`;
var LIT = `#version 300 es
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
var INK = `#version 300 es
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
var RING = `#version 300 es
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
var BLOCK = `#version 300 es
in vec2 at; out vec2 cell; uniform vec2 uView; uniform vec4 uBox; uniform vec2 uTurn; uniform vec3 uCamera;
void main() {
  vec2 q = (at - 0.5) * uBox.zw; q = vec2(q.x * uTurn.x - q.y * uTurn.y, q.x * uTurn.y + q.y * uTurn.x);
  vec2 px = ((uBox.xy + q) * uCamera.z + uCamera.xy) / uView; cell = at; gl_Position = vec4(px.x * 2.0 - 1.0, 1.0 - px.y * 2.0, 0.0, 1.0);
}`;
var WOVEN = `#version 300 es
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
var STITCH = `#version 300 es
in vec2 at; in vec4 ends; in vec4 tint; out vec2 q; out vec4 colour; flat out float along; uniform vec2 uView; uniform vec3 uCamera; uniform float uThick;
void main() {
  vec2 a = ends.xy, b = ends.zw, d = b - a; float l = length(d); d /= max(l, 1e-4); vec2 s = vec2(-d.y, d.x); float r = uThick + 2.0;
  q = vec2(mix(-r, l + r, at.x), mix(-r, r, at.y)); along = l; colour = tint;
  vec2 px = ((a + d * q.x + s * q.y) * uCamera.z + uCamera.xy) / uView; gl_Position = vec4(px.x * 2.0 - 1.0, 1.0 - px.y * 2.0, 0.0, 1.0);
}`;
var STITCHED = `#version 300 es
precision highp float;
in vec2 q; in vec4 colour; flat in float along; out vec4 o; uniform highp float uThick;
void main() { float d = length(vec2(q.x - clamp(q.x, 0.0, along), q.y)), a = smoothstep(uThick, uThick - 0.9, d) * colour.a; o = vec4(colour.rgb * a, a); }`;
var EYE = `#version 300 es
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

// src/cloth/stage.js
var picture = async (url, kind = "none") => createImageBitmap(await (await fetch(url)).blob(), { premultiplyAlpha: "none", colorSpaceConversion: kind });
async function loadTable(folder, seen = () => {
}, sharper = {}) {
  const index = await (await fetch(`${folder}/table.json`)).json(), names = Object.keys(index.things);
  let done = 0;
  const tick = (x) => {
    seen(++done / (names.length * 2 + 1));
    return x;
  };
  const linen = await picture(`${folder}/linen.webp`).then(tick);
  await Promise.all(names.map(async (name) => {
    const t = index.things[name], from = sharper[name] ?? folder;
    [t.own, t.light] = await Promise.all([picture(`${from}/${name}.webp`).then(tick), picture(`${from}/${name}-light.webp`).then(tick)]);
  }));
  return { ...index, linen };
}
var Stage = class {
  constructor(canvas, table) {
    const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, preserveDrawingBuffer: true, powerPreference: "high-performance" });
    if (!gl || !(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"))) throw new Error("no table without WebGL 2");
    gl.getExtension("OES_texture_float_linear");
    this.gl = gl;
    this.canvas = canvas;
    this.table = table;
    this.programs = {
      cloth: this.program(FULL, CLOTH),
      thing: this.program(THING, LIT),
      ink: this.program(THING, INK),
      ring: this.program(THING, RING),
      woven: this.program(BLOCK, WOVEN),
      stitch: this.program(STITCH, STITCHED),
      eye: this.program(FULL, EYE)
    };
    this.square = gl.createVertexArray();
    gl.bindVertexArray(this.square);
    this.corners = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.corners);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.linen = this.texture(table.linen, { repeat: true, mip: true });
    for (const t of Object.values(table.things)) {
      t.ownTexture = this.texture(t.own);
      t.lightTexture = this.texture(t.light);
      t.own.close?.();
      t.light.close?.();
    }
    this.blocks = /* @__PURE__ */ new Map();
    this.sews = gl.createVertexArray();
    this.sewing = gl.createBuffer();
    gl.bindVertexArray(this.sews);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.corners);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.sewing);
    for (const [i, off] of [[1, 0], [2, 16]]) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, off);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.bindVertexArray(null);
  }
  program(vertex, fragment) {
    const { gl } = this, p = gl.createProgram();
    for (const [kind, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const s = gl.createShader(kind);
      gl.shaderSource(s, text);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) + text.slice(0, 200));
      gl.attachShader(p, s);
    }
    ["at", "ends", "tint"].forEach((name, i) => gl.bindAttribLocation(p, i, name));
    gl.linkProgram(p);
    const at = {};
    for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) {
      const u = gl.getActiveUniform(p, i), name = u.name.replace("[0]", "");
      at[name] = { where: gl.getUniformLocation(p, u.name), type: u.type };
    }
    return { p, at };
  }
  use(name, values) {
    const { gl } = this, { p, at } = this.programs[name];
    gl.useProgram(p);
    let unit = 0;
    for (const [k, v] of Object.entries(values)) {
      const u = at[k];
      if (!u) continue;
      if (u.type === gl.SAMPLER_2D) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, v);
        gl.uniform1i(u.where, unit++);
      } else if (u.type === gl.FLOAT) Array.isArray(v) ? gl.uniform1fv(u.where, v) : gl.uniform1f(u.where, v);
      else gl[`uniform${v.length}fv`](u.where, v);
    }
  }
  texture(image, { repeat = false, mip = false } = {}) {
    const { gl } = this, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, image);
    const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    if (mip) gl.generateMipmap(gl.TEXTURE_2D);
    return t;
  }
  // The words are drawn into small canvases (see words.js). A canvas goes to the chip again only when it changed.
  block(source) {
    const { gl } = this;
    let b = this.blocks.get(source.canvas);
    if (!b) this.blocks.set(source.canvas, b = { texture: gl.createTexture(), version: -1 });
    b.used = this.frame;
    if (b.version !== source.version) {
      gl.bindTexture(gl.TEXTURE_2D, b.texture);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source.canvas);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.generateMipmap(gl.TEXTURE_2D);
      b.version = source.version;
    }
    return b.texture;
  }
  resize(width, height, dot) {
    const { gl, canvas } = this, w = Math.max(1, Math.round(width * dot)), h = Math.max(1, Math.round(height * dot));
    if (canvas.width === w && canvas.height === h && this.targets) return;
    canvas.width = w;
    canvas.height = h;
    this.view = [width, height];
    for (const t of Object.values(this.targets ?? {})) {
      gl.deleteFramebuffer(t.frame);
      t.textures.forEach((x) => gl.deleteTexture(x));
    }
    const target = (count, format, type) => {
      const frame2 = gl.createFramebuffer(), textures = [];
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame2);
      for (let i = 0; i < count; i++) {
        const t = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texImage2D(gl.TEXTURE_2D, 0, format, w, h, 0, gl.RGBA, type, null);
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0);
        textures.push(t);
      }
      gl.drawBuffers(textures.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
      return { frame: frame2, textures };
    };
    this.targets = { words: target(1, gl.RGBA8, gl.UNSIGNED_BYTE), light: target(2, gl.RGBA16F, gl.HALF_FLOAT) };
    gl.viewport(0, 0, w, h);
  }
  // How much each of the five photographs counts for a thing, from where the lamp hangs, seen from the thing.
  mix(place, turn, lamp) {
    const x = lamp[0] - place[0], y = lamp[1] - place[1], c = Math.cos(-turn), s = Math.sin(-turn);
    const lx = x * c - y * s, ly = x * s + y * c, d = Math.hypot(lx, ly) || 1e-6, far = Math.min(1, d / LAMP_FAR);
    const side = (v) => Math.max(0, v / d) ** 2 * far;
    return [1 - far, side(-ly), side(lx), side(ly), side(-lx)];
  }
  // scene: { middle [px], scale [px/cm], lamp [cm x, y, strength], reach, dusk, warm, dye, thread, wave,
  //          words: [{ block, x, y, w, h, turn, colour, there }], stitches: Float32Array of [x0 y0 x1 y1 r g b a],
  //          things: [{ name, x, y, turn, there, size }], ink: [{ block, x, y, wide, high, there }], rings: [...] }
  draw(scene) {
    const { gl, view } = this, { middle, scale, lamp, reach } = scene;
    this.frame = (this.frame ?? 0) + 1;
    const camera = scene.camera ?? [0, 0, 1];
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(this.square);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.targets.words.frame);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (scene.stitches?.length) {
      gl.bindVertexArray(this.sews);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.sewing);
      gl.bufferData(gl.ARRAY_BUFFER, scene.stitches, gl.DYNAMIC_DRAW);
      this.use("stitch", { uView: view, uCamera: camera, uThick: scene.thick || 1.55 });
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, scene.stitches.length / 8);
      gl.bindVertexArray(this.square);
    }
    for (const w of scene.words) {
      if (w.there <= 4e-3) continue;
      this.use("woven", { uBlock: this.block(w.block), uView: view, uCamera: camera, uBox: [w.x, w.y, w.w, w.h], uTurn: [Math.cos(w.turn ?? 0), Math.sin(w.turn ?? 0)], uColour: w.colour, uThere: w.there, uThread: scene.thread });
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.targets.light.frame);
    gl.disable(gl.BLEND);
    const second = scene.second ?? [0, 0, 0], all = { uView: view, uCamera: camera, uMiddle: middle, uScale: scale, uLamp: lamp, uSecond: second, uReach: reach };
    this.use("cloth", { ...all, uDot: [camera[2] / this.canvas.width, camera[2] / this.canvas.height], uThread: scene.thread, uDye: scene.dye, uWave: scene.wave ?? [0, 0, 0, 0], uShiver: scene.shiver ?? [0, 0], uLinen: this.linen, uWords: this.targets.words.textures[0] });
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.enable(gl.BLEND);
    const lay = (list) => {
      gl.blendFunc(gl.ONE, gl.SRC_ALPHA);
      for (const t of list) {
        const kind = this.table.things[t.name];
        if (!kind || t.there <= 4e-3) continue;
        const k = t.size ?? 1, turn = t.turn ?? 0;
        this.use("thing", {
          ...all,
          uOwn: kind.ownTexture,
          uLight: kind.lightTexture,
          uSize: [kind.wide * k, kind.high * k],
          uPlace: [t.x, t.y],
          uTurn: [Math.cos(turn), Math.sin(turn)],
          uMix: this.mix([t.x, t.y], turn, lamp),
          uMixSecond: this.mix([t.x, t.y], turn, second),
          uCrop: t.crop ?? [-1, 2],
          uThere: t.there ?? 1,
          uMost: this.table.most,
          uMostLight: this.table.mostLight
        });
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    };
    lay(scene.things.filter((t) => !t.above));
    gl.blendFunc(gl.ZERO, gl.SRC_COLOR);
    for (const i of scene.ink ?? []) {
      if (i.there <= 4e-3) continue;
      this.use("ink", { ...all, uInk: this.block(i.block), uSize: [i.wide, i.high], uPlace: [i.x, i.y], uTurn: [Math.cos(i.turn ?? 0), Math.sin(i.turn ?? 0)], uThere: i.there });
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.blendFunc(gl.ONE, gl.SRC_ALPHA);
    for (const r of scene.rings ?? []) {
      if (r.strength <= 4e-3) continue;
      const size = (r.radius + r.width * 6) * 2;
      this.use("ring", { ...all, uLamp: [r.x, r.y, 0], uSize: [size, size], uPlace: [r.x, r.y], uTurn: [1, 0], uRing: [r.radius, r.width, r.part ?? 1.01, r.strength], uColour: r.colour });
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    lay(scene.things.filter((t) => t.above));
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.disable(gl.BLEND);
    this.use("eye", { uByLamp: this.targets.light.textures[0], uByDusk: this.targets.light.textures[1], uWarm: scene.warm, uCool: scene.dusk, uView: view, uSeed: 0.5 });
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    for (const [c, b] of this.blocks) if (this.frame - b.used > 240) {
      gl.deleteTexture(b.texture);
      this.blocks.delete(c);
    }
  }
};

// src/cloth/words.js
var FACES = {
  cloth: { family: "'Atkinson Hyperlegible Next Variable', 'Atkinson Hyperlegible Next', system-ui, sans-serif", weight: 640, lead: 1.2 },
  name: { family: "Yellowtail, cursive", weight: 400, lead: 1.2, over: 0.42 },
  plate: { family: "'Libre Caslon Text', Georgia, serif", weight: 500, lead: 1.28 }
};
var sheet = (w, h) => {
  const c = document.createElement("canvas");
  c.width = Math.max(2, Math.ceil(w));
  c.height = Math.max(2, Math.ceil(h));
  return c;
};
var ruler;
var measure = (font, text) => {
  ruler ??= sheet(2, 2).getContext("2d");
  ruler.font = font;
  return ruler.measureText(text).width;
};
var fontOf = (face, size) => `${face.weight} ${size}px ${face.family}`;
function breakLines(words, font, space, most) {
  const lines = [];
  let x = 0, line = [];
  for (const w of words) {
    const wide = measure(font, w.text);
    if (line.length && x + wide > most) {
      lines.push(line);
      line = [];
      x = 0;
    }
    line.push({ ...w, x, wide });
    x += wide + space;
  }
  if (line.length) lines.push(line);
  return lines;
}
var Saying = class {
  constructor(size, most, dot, face = FACES.cloth) {
    Object.assign(this, { size, most, dot, face, version: 0, words: [], canvas: sheet(2, 2), wide: 0, high: 0, moving: true });
    this.pad = Math.ceil(size * (face.over ?? 0.3));
  }
  // words: [{ text, at }] with the moment (ms) at which each one came
  set(words) {
    const key = words.map((w) => w.text).join(" ");
    if (key === this.key) return;
    this.key = key;
    const font = fontOf(this.face, this.size), space = measure(font, " ");
    this.lines = breakLines(words, font, space, this.most);
    this.wide = Math.max(1, ...this.lines.map((l) => l.at(-1).x + l.at(-1).wide));
    this.high = this.lines.length * this.size * this.face.lead;
    this.words = words;
    this.moving = true;
  }
  draw(now) {
    if (!this.moving) return false;
    const { dot, pad, size } = this, w = Math.ceil((this.wide + pad * 2) * dot), h = Math.ceil((this.high + pad * 2) * dot);
    if (this.canvas.width < w || this.canvas.height < h) this.canvas = sheet(Math.max(w, this.canvas.width), Math.max(h, this.canvas.height));
    this.outer = [this.canvas.width / dot, this.canvas.height / dot];
    const g = this.canvas.getContext("2d");
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = "source-over";
    g.fillStyle = "#000";
    g.fillRect(0, 0, this.canvas.width, this.canvas.height);
    g.setTransform(dot, 0, 0, dot, pad * dot, pad * dot);
    g.globalCompositeOperation = "lighter";
    g.font = fontOf(this.face, size);
    g.textBaseline = "alphabetic";
    const edge = this.face.over ?? 0.13;
    let moving = false;
    this.lines.forEach((line, i) => {
      const y = i * size * this.face.lead;
      for (const word of line) {
        const come = Math.min(1, Math.max(0, (now - word.at) / 260));
        if (come < 1) moving = true;
        g.fillStyle = "#f00";
        if (this.blank) {
          g.beginPath();
          g.roundRect(word.x, y + size * 0.52, word.wide, size * 0.2, size * 0.1);
          g.fill();
        } else g.fillText(word.text, word.x, y + size * 0.94);
        g.fillStyle = `rgb(0,${Math.round(255 * come)},0)`;
        g.fillRect(word.x - size * edge, y - 0.5, word.wide + size * edge * 2, size * this.face.lead + 1);
      }
    });
    this.moving = moving;
    this.version++;
    return true;
  }
};
function nameTag(text, size, dot) {
  const s = new Saying(size, 1e6, dot, FACES.name);
  s.set([{ text, at: -1e6 }]);
  s.draw(0);
  return s;
}
var COBALT = "#17349a";
var PALE = "#7f93cc";
var Print = class {
  constructor(dot) {
    Object.assign(this, { dot, version: 0, canvas: sheet(2, 2), key: "" });
  }
  // across: the plate's middle in css pixels, whole: the whole picture, unit: css pixels for one unit of the border's drawing
  set({ rows, label, across, whole, unit, least, large }) {
    const key = JSON.stringify([rows, label, across, whole, least]);
    if (key === this.key) return false;
    this.key = key;
    const { dot } = this, px2 = Math.ceil(whole * dot);
    if (this.canvas.width !== px2) this.canvas = sheet(px2, px2);
    const g = this.canvas.getContext("2d");
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, px2, px2);
    g.setTransform(dot, 0, 0, dot, px2 / 2, px2 / 2);
    g.textBaseline = "alphabetic";
    if (label) {
      const r = 415 * unit, size = 34 * unit, text = label.toUpperCase();
      g.font = `600 ${size}px ${FACES.plate.family}`;
      g.fillStyle = COBALT;
      g.textAlign = "center";
      const gap = size * 0.12, wide = [...text].map((c) => measure(g.font, c) + gap), all = wide.reduce((a2, b) => a2 + b, 0), fit = Math.min(1, 0.96 * r / all);
      let a = -all * fit / 2 / r;
      [...text].forEach((c, i) => {
        const w = wide[i] * fit / r;
        g.save();
        g.rotate(a + w / 2);
        g.translate(0, -r);
        g.scale(fit, 1);
        g.fillText(c, 0, 0);
        g.restore();
        a += w;
      });
    }
    if (rows?.length) this.round(g, rows, across, least, large);
    this.version++;
    return true;
  }
  round(g, rows, across, least, large) {
    for (let size = large; ; size *= 0.94) {
      const lines = this.fill(rows, across, size);
      if (!lines && size > least) continue;
      const { list, lead } = lines ?? this.fill(rows.slice(-3), across, size, true) ?? { list: [], lead: 0 };
      let y = -list.length * lead / 2 + lead * 0.72;
      g.textAlign = "left";
      for (const line of list) {
        let x = -line.wide / 2;
        for (const w of line.words) {
          g.font = w.font;
          g.fillStyle = w.pale ? PALE : COBALT;
          g.fillText(w.text, x, y);
          x += w.wide + w.space;
        }
        y += lead;
      }
      return;
    }
  }
  // Lines in a circle: the ones in the middle may be longer. Tries more lines until everything fits.
  fill(rows, across, size, force = false) {
    const lead = size * (rows.length > 1 ? 1.34 : FACES.plate.lead), plain = fontOf(FACES.plate, size), slant = `italic 400 ${size * 0.92}px ${FACES.plate.family}`, r = across / 2;
    const all = rows.map((row) => {
      const words = row.name ? [{ text: row.name, font: slant }] : [];
      for (const t of row.text.split(/\s+/)) words.push({ text: t, font: plain, pale: row.pale });
      return words.map((w) => ({ ...w, wide: measure(w.font, w.text), space: measure(w.font, " ") * (w.font === slant ? 1.7 : 1) }));
    });
    for (let count = rows.length; count * lead < across * 0.94 || force; count++) {
      const list = [], room = (i) => {
        const y = Math.max(Math.abs(-count * lead / 2 + i * lead), Math.abs(-count * lead / 2 + (i + 1) * lead)) * 0.94;
        return y < r ? 2 * Math.sqrt(r * r - y * y) * 0.97 : 0;
      };
      let ok = true;
      for (const words of all) {
        let line = { words: [], wide: 0 };
        for (const w of words) {
          const more = line.words.length ? line.words.at(-1).space + w.wide : w.wide;
          if (line.words.length && line.wide + more > room(list.length)) {
            list.push(line);
            line = { words: [], wide: 0 };
          }
          line.wide += line.words.length ? line.words.at(-1).space + w.wide : w.wide;
          if (line.wide > room(list.length) + 0.5) ok = false;
          line.words.push(w);
        }
        list.push(line);
      }
      if (ok && list.length <= count || force && count > 30) return { list, lead };
      if (count > 40) break;
    }
    return null;
  }
};

// src/cloth/layout.js
var PLATE = 17;
var SEAT = 13.2;
function layTable(width, height, count, { big = 1 } = {}) {
  const small = Math.min(width, height), phone = width < 600;
  const plate = Math.min(400, Math.max(phone ? 218 : 200, small * (width > height * 1.15 ? 0.42 : 0.4))) * (height < 480 ? 0.98 : 1);
  const scale = plate / (PLATE * 2), W = width / scale, H = height / scale;
  const middle = [width / 2, height / 2], left = -W / 2, right = W / 2, top = -H / 2, bottom = H / 2;
  const guest = { x: 0, y: bottom - PLATE * (phone ? 0.98 : height < 480 ? 0.62 : 0.86), turn: 0 };
  const corner = phone ? 9 : 15.5, inset = phone ? -5.2 : W > 150 ? 3 : W > 110 ? 0.5 : -1.5;
  const wide = W - 2 * corner, most = Math.max(1, Math.floor(wide / 27.4));
  let across = count <= 2 && W > H ? 0 : Math.min(most, W > H * 1.1 ? Math.max(1, count - 2) : count - 2 * Math.floor(count / 2.5));
  if (count === 1) across = 1;
  if ((count - across) % 2) across += across < most ? 1 : -1;
  across = Math.max(0, across);
  const beside = Math.max(0, Math.ceil((count - across) / 2)), seats = [];
  const sideFrom = top + (phone ? 27 : 22), sideTo = guest.y - (phone ? PLATE + 10 : beside > 1 ? 4 : 12), lane = beside ? (sideTo - sideFrom) / beside : 0;
  const pitch = across ? wide / across : 0, full = pitch > 47, sideFull = lane > 47;
  for (let i = 0; i < beside; i++) seats.push({ edge: "left", x: left + inset, y: sideTo - lane * (i + 0.5), turn: Math.PI / 2, cutlery: sideFull });
  for (let i = 0; i < across; i++) seats.push({ edge: "top", x: -wide / 2 + pitch * (i + 0.5), y: top + inset + (phone ? 1 : 0), turn: Math.PI, cutlery: full });
  for (let i = 0; i < count - beside - across; i++) seats.push({ edge: "right", x: right - inset, y: sideFrom + lane * (i + 0.5), turn: -Math.PI / 2, cutlery: sideFull });
  const things = [], low = bottom - 12;
  if (!phone && height >= 480) {
    things.push({ name: "bread", x: left + 11, y: top + 9, turn: -0.5 }, { name: "gravy", x: left + 34 * Math.min(1, W / 140), y: top + 3.5, turn: 0.5, under: true });
    things.push({ name: "pie", x: right - 10, y: top + 9, turn: 0.2 });
    if (W > 96) things.push({ name: "potatoes", x: guest.x - PLATE - Math.min(27, (W / 2 - PLATE) * 0.62), y: low + 2, turn: -0.22 });
    if (W > 104) things.push({ name: "beans", x: guest.x + PLATE + Math.min(33, (W / 2 - PLATE) * 0.74), y: low + 3, turn: 0.4 });
  } else if (phone) {
    things.push({ name: "bread", x: left + 4, y: top + 5, turn: -0.6 }, { name: "pie", x: right - 4, y: top + 4, turn: 0.2 });
  }
  const glass = phone ? { x: PLATE + 5, y: guest.y - PLATE - 1 } : { x: guest.x + PLATE + 6.5, y: guest.y - PLATE * 0.72 };
  if (height < 480) Object.assign(glass, { x: PLATE + 8, y: guest.y - 8 });
  for (const s of seats) if (!s.cutlery) s.crop = [0.5 - 13.75 / 58, 0.5 + 15.2 / 58];
  things.push({ name: "glass", ...glass, turn: 0, above: true });
  const spoon = { x: glass.x + (phone ? 6 : 8.5), y: glass.y + (phone ? 7 : 9.5), turn: -0.12 };
  const size = Math.round(Math.min(46, Math.max(24, phone ? width * 0.066 : Math.min(width * 0.03, height * 0.049))) * big);
  return { width, height, scale, middle, plate, W, H, guest, seats, things, glass, spoon, size, phone, column: Math.min(width - (phone ? 96 : 60), size * (phone ? 10.4 : 10.8)) };
}
var px = (l, x, y) => [l.middle[0] + x * l.scale, l.middle[1] + y * l.scale];
function taken(l) {
  const out = [{ at: px(l, l.guest.x, l.guest.y), r: PLATE * l.scale + 8 }];
  for (const s of l.seats) out.push({ at: px(l, s.x, s.y), r: SEAT * l.scale + 8 });
  const round = { bread: 17, gravy: 11, pie: 14, potatoes: 15, beans: 11.8, glass: 4.6 };
  for (const t of l.things) out.push({ at: px(l, t.x, t.y), r: (round[t.name] ?? 10) * l.scale + 6 });
  for (const along of [-6, -1, 4, 8]) out.push({ at: px(l, l.spoon.x - along * Math.sin(l.spoon.turn), l.spoon.y + along * Math.cos(l.spoon.turn)), r: (along < 0 ? 2.6 : 1.4) * l.scale + 4 });
  return out;
}
function nameAt(l, seat) {
  const [x, y] = px(l, seat.x, seat.y), r = SEAT * l.scale;
  if (seat.edge === "top") return { x, y: y + r + l.size * 0.62, side: "middle" };
  if (!l.phone) return { x: seat.edge === "left" ? x + r + l.size * 0.55 : x - r - l.size * 0.55, y: y - l.size * 1.1, side: seat.edge };
  return { x: seat.edge === "left" ? Math.max(10, x - r * 0.2) : Math.min(l.width - 10, x + r * 0.2), y: y + r + l.size * 0.55, side: seat.edge };
}
function wish(l, seat, w, h) {
  const [x, y] = px(l, seat.x, seat.y), r = SEAT * l.scale, gap = l.size * 0.55;
  if (seat.edge === "top") return [Math.min(l.width - w - 14, Math.max(14, x - w / 2)), y + r + l.size * 1.35];
  const from = l.phone ? y - h / 2 : y - l.size * 0.42;
  return [seat.edge === "left" ? x + r + gap : x - r - gap - w, from];
}
var meets = (x, y, w, h, c) => {
  const dx = c.at[0] - Math.max(x, Math.min(c.at[0], x + w)), dy = c.at[1] - Math.max(y, Math.min(c.at[1], y + h));
  return dx * dx + dy * dy < c.r * c.r;
};
var over = (x, y, w, h, b) => x < b.x + b.w + 10 && x + w + 10 > b.x && y < b.y + b.h + 6 && y + h + 6 > b.y;
function findPlace(l, want, w, h, circles, blocks, { limit = Infinity } = {}) {
  let best = null, cost = limit;
  const step = Math.max(6, l.size * 0.3), x1 = l.width - w - 12, y1 = l.height - h - 10;
  for (let y = 10; y <= y1; y += step) for (let x = 12; x <= Math.max(12, x1); x += step) {
    const dx = x - want[0], dy = y - want[1], c = dx * dx + dy * dy * 1.3;
    if (c >= cost * cost) continue;
    if (circles.some((k) => meets(x, y, w, h, k)) || blocks.some((b) => over(x, y, w, h, b))) continue;
    cost = Math.sqrt(c);
    best = [x, y];
  }
  return best && { x: best[0], y: best[1], cost };
}

// src/cloth/field.js
var THREADS = ["#f4a487", "#f7e9cb", "#a0dfc2", "#f4c65c", "#abd2f8", "#f4abc9", "#cdd971", "#d9b8f2"];
var LINEN = "#f4f1ea";
var GREY = "#c3cbe0";
var GOLD = [0.96, 0.78, 0.36];
var STAY = 30;
var SMALL = 0.68;
var RANK = [1, 0.8, 0.64, 0.52, 0.42, 0.34];
var HALF = [0.7, 0.72, 0.78];
var rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
var meet = (a, b) => a.x < b.x + b.w + 8 && a.x + a.w + 8 > b.x && a.y < b.y + b.h + 5 && a.y + a.h + 5 > b.y;
var wideOf = (text, s) => {
  const key = `${text}|${s.size}`;
  if (wideOf.key !== key) {
    const f = fontOf(s.face, s.size);
    wideOf.key = key;
    wideOf.wide = Math.max(...breakLines(text.split(" ").map((t) => ({ text: t })), f, measure(f, " "), s.most).map((x) => x.at(-1).x + x.at(-1).wide));
  }
  return wideOf.wide;
};
var Field = class {
  constructor() {
    this.blocks = /* @__PURE__ */ new Map();
    this.tags = [];
    this.keep = [];
  }
  // people: [{ id, name, colour }] clockwise from the guest's left
  lay(l, dot, people) {
    Object.assign(this, { l, dot });
    this.circles = taken(l);
    this.people = new Map(people.map((p, i) => [p.id, { ...p, seat: l.seats[i], colour: rgb(p.colour) }]));
    this.tags = people.map((p, i) => {
      const at = nameAt(l, l.seats[i]), tag = nameTag(p.name, l.size * (l.phone ? 1 : 1.12), dot), x = at.side === "left" ? at.x : at.side === "right" ? at.x - tag.wide : at.x - tag.wide / 2;
      return { id: p.id, tag, x, y: at.y - tag.high / 2, w: tag.wide, h: tag.high, lit: 0 };
    });
    this.blocks.clear();
  }
  place(who) {
    const p = this.people.get(who), { l } = this;
    if (p) return p.seat;
    if (who === "me") return { edge: "guest", x: l.guest.x, y: l.guest.y };
    return { edge: "nobody", x: 0, y: -l.H / 2 };
  }
  colour(who) {
    return this.people.get(who)?.colour ?? rgb(who === "me" ? LINEN : GREY);
  }
  wish(b) {
    const { l } = this, seat = this.place(b.who);
    if (seat.edge === "guest") return [l.width / 2 - b.w / 2, l.middle[1] + (l.guest.y - PLATE) * l.scale - b.h - l.size * 0.7];
    if (seat.edge === "nobody") return [l.width / 2 - b.w / 2, l.height * 0.4];
    return wish(l, seat, b.w, Math.max(b.h, l.size * 2.4));
  }
  // Something new lies on the cloth: words under it move over.
  clear() {
    for (const b of this.blocks.values()) if (!b.gone && this.keep.some((k) => meet(this.box(b), k))) {
      const k = this.box(b), at = findPlace(this.l, [b.tx, b.ty], k.w, k.h, this.circles, [...this.tags, ...this.keep], { limit: this.l.size * 9 });
      if (at) {
        b.tx = at.x;
        b.ty = at.y;
        this.push(b);
      } else b.gone = true;
    }
  }
  box(b) {
    return { x: b.tx, y: b.ty, w: b.w * b.tk, h: b.h * b.tk };
  }
  // The newest words take the best place. Older ones move over, or go.
  settle(b) {
    const { l, circles } = this, rest = [...this.blocks.values()].filter((o) => o !== b && !o.gone), want = this.wish(b);
    const at = findPlace(l, want, b.w, b.h, circles, [...this.tags, ...this.keep, ...rest.map((o) => this.box(o))], { limit: l.size * 4 }) ?? findPlace(l, want, b.w, b.h, circles, [...this.tags, ...this.keep]) ?? { x: Math.max(10, Math.min(l.width - b.w - 10, want[0])), y: Math.max(10, want[1]) };
    b.tx = at.x;
    b.ty = at.y;
    if (b.x === void 0) {
      b.x = b.tx;
      b.y = b.ty;
    }
    this.push(b);
  }
  push(b) {
    const mine = this.box(b);
    for (const o of this.blocks.values()) {
      if (o === b || o.gone || !meet(mine, this.box(o))) continue;
      const others = [...this.blocks.values()].filter((x) => x !== o && !x.gone).map((x) => this.box(x)), k = this.box(o);
      const at = findPlace(this.l, [o.tx, o.ty], k.w, k.h, this.circles, [...this.tags, ...this.keep, ...others], { limit: this.l.size * 7 });
      if (at) {
        o.tx = at.x;
        o.ty = at.y;
      } else o.gone = true;
    }
  }
  sync(table, now, dt) {
    const { l, dot } = this;
    const said = table.lines.filter((x) => (x.who !== null || now - x.from > 0.9) && x.words.length && now - Math.max(x.to, x.words.at(-1).at) < STAY).slice(-6);
    const talk = said.filter((x) => x.who !== "sound"), newest = talk.at(-1), before = talk.at(-2);
    const large = /* @__PURE__ */ new Set([newest?.id]);
    if (before && !before.final && newest && newest.from < before.to + 0.3) large.add(before.id);
    let moving = false;
    for (const line of said) {
      let b = this.blocks.get(line.id);
      if (!b) {
        b = { id: line.id, saying: new Saying(l.size, Math.max(l.column, 0), dot), born: now, tk: 1, k: 1, a: 0, who: void 0, w: 0, h: 0, rows: 0 };
        if (line.who === "sound") b.tk = b.k = SMALL;
        b.saying.blank = line.blank;
        this.blocks.set(line.id, b);
      }
      b.line = line;
      b.saying.set(line.words.map((w) => ({ text: w.text, at: w.at * 1e3 })));
      if (b.saying.draw(now * 1e3)) moving = true;
      const rows = b.saying.lines.length, room = Math.max(b.w, b.saying.wide, line.final ? 0 : line.whole ? b.saying.most > 1 ? wideOf(line.whole, b.saying) : 0 : l.column);
      const other = b.who !== line.who, taller = rows > b.rows;
      b.w = line.final && other ? b.saying.wide : room;
      b.h = b.saying.high;
      b.rows = rows;
      if (other) {
        b.who = line.who;
        b.tint = this.colour(line.who);
        b.tk = large.has(line.id) ? 1 : SMALL;
        this.settle(b);
        if (b.shown) b.born = now;
      } else if (taller) {
        if (this.free(b)) this.push(b);
        else this.settle(b);
      }
      b.shown = true;
      const big = large.has(line.id), tk = big && line.who !== "sound" ? 1 : SMALL;
      if (tk !== b.tk) {
        const seat = this.place(b.who), old = this.box(b);
        b.w = b.saying.wide;
        b.tk = tk;
        if (seat.edge === "right") b.tx = old.x + old.w - b.w * tk;
        else if (seat.edge !== "left") b.tx = old.x + (old.w - b.w * tk) / 2;
      }
    }
    const rank = talk.length;
    for (const [id, b] of this.blocks) {
      const i = talk.findIndex((x) => x.id === id), alive = i >= 0 || said.some((x) => x.id === id);
      const age = now - Math.max(b.line.to, b.line.words.at(-1)?.at ?? 0);
      let ta = !alive || b.gone ? 0 : i < 0 ? 0.7 : RANK[rank - 1 - i] ?? 0.3;
      if (age > 12) ta *= Math.max(0, 1 - (age - 12) / (STAY - 12) * 0.75);
      if (b.line.laugh && ta) ta = Math.max(ta, 0.7);
      const f = 1 - Math.exp(-dt * 7);
      b.x += (b.tx - b.x) * f;
      b.y += (b.ty - b.y) * f;
      b.k += (b.tk - b.k) * f;
      b.a += (ta - b.a) * (1 - Math.exp(-dt * (ta > b.a ? 14 : 4)));
      if (Math.abs(b.tx - b.x) + Math.abs(b.ty - b.y) > 0.2 || Math.abs(ta - b.a) > 0.01 || now - b.born < 0.6) moving = true;
      if (b.a < 0.01 && (!alive || b.gone) && now - b.born > 1) {
        if (!alive) this.blocks.delete(id);
      }
    }
    for (const t of this.tags) {
      const to = table.lamp === t.id || this.asks === t.id ? 1 : 0;
      if (Math.abs(to - t.lit) > 0.01) moving = true;
      t.lit += (to - t.lit) * (1 - Math.exp(-dt * 8));
    }
    return moving;
  }
  free(b) {
    const k = this.box(b);
    return k.y + k.h < this.l.height - 8 && ![...this.keep, ...this.tags].some((o) => meet(k, o)) && !this.circles.some((c) => {
      const dx = c.at[0] - Math.max(k.x, Math.min(c.at[0], k.x + k.w)), dy = c.at[1] - Math.max(k.y, Math.min(c.at[1], k.y + k.h));
      return dx * dx + dy * dy < c.r * c.r;
    });
  }
  // The middle of what somebody is saying now, for the lamp. In cm.
  focus(who) {
    const b = [...this.blocks.values()].findLast((x) => x.who === who && x.tk === 1 && !x.gone);
    if (!b) return null;
    const { l } = this;
    return [(b.tx + Math.min(b.w, b.saying.wide) / 2 - l.middle[0]) / l.scale, (b.ty + b.h / 2 - l.middle[1]) / l.scale];
  }
  // What the stage draws: words, and stitches from a name to its words
  scene(now) {
    const { l } = this, words = [], sewn = [];
    for (const t of this.tags) words.push({ block: t.tag, x: t.x + t.tag.outer[0] / 2 - t.tag.pad, y: t.y + t.tag.outer[1] / 2 - t.tag.pad, w: t.tag.outer[0], h: t.tag.outer[1], colour: this.colour(t.id), there: (0.66 + 0.34 * t.lit) * (this.named ?? 1) });
    for (const b of this.blocks.values()) {
      if (b.a < 0.01) continue;
      const { saying: s, k } = b, tint = b.line.sure === false ? b.tint.map((c, i) => c * 0.42 + HALF[i] * 0.58) : b.tint;
      words.push({ block: s, x: b.x + (s.outer[0] / 2 - s.pad) * k, y: b.y + (s.outer[1] / 2 - s.pad) * k, w: s.outer[0] * k, h: s.outer[1] * k, colour: tint, there: b.a });
      if (b.line.laugh) this.sew(sewn, [[b.x, b.y + b.h * k + 3], [b.x + s.wide * k, b.y + b.h * k + 3]], GOLD, b.a, 1);
      const seat = b.tk === 1 && this.people.get(b.who)?.seat;
      if (!seat) continue;
      const tag = this.tags.find((t) => t.id === b.who), r = (SEAT + 0.9) * l.scale, [sx, sy] = [l.middle[0] + seat.x * l.scale, l.middle[1] + seat.y * l.scale];
      const from = seat.edge === "top" ? [tag.x + tag.w / 2, tag.y + tag.h * 0.98] : [sx + (seat.edge === "left" ? r : -r), sy];
      const wide = Math.max(1, Math.min(b.w, s.wide)), to = [Math.max(b.x - 8, Math.min(from[0], b.x + wide + 8)), Math.max(b.y - 4, Math.min(from[1], b.y + b.h + 2))];
      if (Math.hypot(to[0] - from[0], to[1] - from[1]) < 26) continue;
      const low = Math.min(from[1], to[1]), high = Math.max(from[1], to[1]), near = Math.min(from[0], to[0]), far = Math.max(from[0], to[0]);
      if ([...this.blocks.values()].some((o) => o !== b && o.a > 0.05 && meet({ x: near, y: low, w: far - near, h: high - low }, this.box(o)))) continue;
      const mid = seat.edge === "top" ? [from[0], (from[1] + to[1]) / 2 + 6] : [(from[0] + to[0]) / 2, from[1]], path = [];
      for (let i = 0; i <= 24; i++) {
        const t = i / 24, u = 1 - t;
        path.push([u * u * from[0] + 2 * u * t * mid[0] + t * t * to[0], u * u * from[1] + 2 * u * t * mid[1] + t * t * to[1]]);
      }
      this.sew(sewn, path, b.tint, b.a * 0.85, Math.min(1, (now - b.born) / 0.4));
    }
    return { words, stitches: new Float32Array(sewn) };
  }
  // A running stitch along a path: 9 px of thread, 6 px under the cloth
  sew(out, path, colour, strength, part) {
    const long = path.slice(1).map((p, i) => Math.hypot(p[0] - path[i][0], p[1] - path[i][1])), all = long.reduce((a, b) => a + b, 0) * part;
    const at = (d) => {
      for (let i = 0; i < long.length; i++) {
        if (d <= long[i] || i === long.length - 1) {
          const t = Math.min(1, d / (long[i] || 1));
          return [path[i][0] + (path[i + 1][0] - path[i][0]) * t, path[i][1] + (path[i + 1][1] - path[i][1]) * t];
        }
        d -= long[i];
      }
      return path[0];
    };
    for (let d = 2; d + 4 < all; d += 15) out.push(...at(d), ...at(Math.min(all, d + 9)), ...colour, strength);
  }
};
function sampler(lines, field, l, wide, high, unit = 8.4) {
  const stitches = [], list = lines.filter((x) => x.who !== "sound").flatMap((x) => [...x.words.map((w) => ({ n: w.text.length, c: field.colour(x.who) })), { gap: true, laugh: x.laugh }]);
  const lay = (go) => {
    let x = 0, y = 0;
    for (const w of list) {
      const long = w.gap ? unit * (w.laugh ? 1.1 : 0.6) : w.n * unit * 0.55 + 3;
      if (x + long > wide) {
        x = 0;
        y += unit * 1.7;
      }
      if (go) go(w, x, y, long);
      x += long + unit * 0.75;
    }
    return y;
  };
  while (lay() > high && unit > 2.5) unit *= 0.95;
  const r = unit * 0.36, tall = lay(), x0 = l.width / 2 - wide / 2, y0 = -tall / 2;
  lay((w, x, y, long) => {
    if (w.gap && !w.laugh) return;
    if (w.laugh) for (const a of [-r, r]) stitches.push(x0 + x + r + 1 - a, y0 + y - r, x0 + x + r + 1 + a, y0 + y + r, ...GOLD, 1);
    else stitches.push(x0 + x, y0 + y, x0 + x + long, y0 + y, ...w.c, 0.95);
  });
  return { stitches, tall };
}

// src/table.js
var BRUSHED_OFF = /\b(never ?mind|(i'?ll|i will|we'?ll|we will) (tell|explain (it )?to) you (later|afterwards|after dinner)|tell you later|it'?s nothing|it was nothing|(it'?s )?not important|no big deal|(it )?does(n'?t| not) matter|don'?t worry about it|you had to be there|long story)\b/i;
var PATIENCE = {
  sentence: 1.2,
  // a shorter pause than this, and the same person is still in the same sentence
  topic: 3.6,
  // a longer silence than this ends what a talk was about
  back: 45,
  // how far back "before that" looks, in seconds
  tap: 2.6,
  // how long the others may go on before the spoon taps a second time
  settle: 0.9,
  // the hands are still for this long: the sentence is finished
  ring: 3,
  // time to stop the plate before it speaks
  laugh: 16,
  later: 40,
  meanwhile: 24
  // how long each kind of plate stays
};
var clean = (text) => text.replace(/\s+/g, " ").trim();
var ends = (text) => /[.?!…]["')\]]?$/.test(text);
var Table = class {
  constructor({ me = "You", names = [], patience = {} } = {}) {
    this.me = me;
    this.calledBy = [.../* @__PURE__ */ new Set([me, ...names])].filter((n) => n && n !== "You");
    this.patience = { ...PATIENCE, ...patience };
    this.guests = /* @__PURE__ */ new Map();
    this.lines = [];
    this.lamp = null;
    this.together = false;
    this.plate = null;
    this.floor = { state: "open", text: "", since: 0, taps: 0 };
    this.called = -99;
    this.events = [];
    this.count = 0;
  }
  seat(id, name) {
    this.guests.set(id, { id, name });
    return this;
  }
  take() {
    const out = this.events;
    this.events = [];
    return out;
  }
  emit(kind, more = {}) {
    this.events.push({ kind, ...more });
  }
  // ---------------------------------------------------------------- what the others say
  // A piece of what was said, as the call reports it. The same piece comes many times while it
  // grows. who: a guest, '?' for a voice nobody knows, null while the page is not sure yet.
  heard({ id, from, to, text, final = false, who = null }, now) {
    text = clean(text);
    if (!text) return null;
    let line = this.lines.find((l) => l.parts.some((p) => p.id === id));
    if (!line) {
      const last = this.lines.findLast((l) => l.who !== "me" && l.who !== "sound"), open = last?.parts.at(-1);
      const same = last && who && last.who === who && from - last.to < this.patience.sentence && !ends(open.text) && last === this.lines.at(-1);
      line = same ? last : { id: `l${++this.count}`, who, parts: [], from, to, words: [], final: false, laugh: false };
      if (!same) this.lines.push(line);
      line.parts.push({ id, who, from, to, text: "", final: false });
      if (this.floor.state !== "open") line.meanwhile = true;
    }
    const part = line.parts.find((p) => p.id === id);
    const news = part.text !== text || part.final !== final;
    Object.assign(part, { from, to, text, final });
    if (who !== null) this.belongs(id, who, now);
    line.from = Math.min(...line.parts.map((p) => p.from));
    line.to = Math.max(...line.parts.map((p) => p.to));
    line.final = line.parts.every((p) => p.final);
    if (news) this.spell(line, now);
    if (news && final) this.listen(line, part, now);
    if (this.plate?.lines?.includes(line)) this.plate.version = (this.plate.version ?? 0) + 1;
    return line;
  }
  // The words of a line, each with the moment it appeared. Words that stay the same keep theirs.
  spell(line, now) {
    const fresh = line.parts.map((p) => p.text).join(" ").split(" ").filter(Boolean);
    line.words = fresh.map((text, i) => line.words[i]?.text === text ? line.words[i] : { text, at: line.words[i]?.at ?? now });
    line.text = fresh.join(" ");
  }
  // The voice of a piece is known now, or known better than before.
  belongs(id, who, now, sure = true) {
    const line = this.lines.find((l) => l.parts.some((p) => p.id === id));
    if (!line) return;
    const part = line.parts.find((p) => p.id === id);
    part.sure = sure;
    line.sure = line.parts.every((p) => p.sure !== false);
    if (part.who === who) {
      line.who ??= who;
      return;
    }
    part.who = who;
    if (line.parts.length === 1) {
      line.who = who;
      return;
    }
    line.parts = line.parts.filter((p) => p !== part);
    line.from = Math.min(...line.parts.map((p) => p.from));
    line.to = Math.max(...line.parts.map((p) => p.to));
    this.spell(line, now);
    const own = { id: `l${++this.count}`, who, sure, parts: [part], from: part.from, to: part.to, words: [], final: part.final, laugh: false };
    this.spell(own, now);
    this.lines.splice(this.lines.indexOf(line) + 1, 0, own);
  }
  // Somebody at the table puts a line where it belongs. Gives back what the listener should learn.
  correct(lineId, who, now) {
    const line = this.lines.find((l) => l.id === lineId);
    if (!line || line.who === who) return null;
    const wrong = line.who;
    line.who = who;
    line.parts.forEach((p) => {
      p.who = who;
      p.sure = true;
    });
    line.sure = true;
    line.corrected = now;
    return { who, from: line.from, to: line.to, wrong: wrong === "?" ? null : wrong };
  }
  // Two things are listened for in a finished piece: the guest's name, and the words this page is named after.
  listen(line, part, now) {
    if (this.calledBy.some((n) => new RegExp(`\\b${n.replace(/[^\p{L}\p{N} ]/gu, "")}\\b`, "iu").test(part.text))) {
      this.called = now;
      this.emit("called", { by: line.who });
    }
    if (!BRUSHED_OFF.test(part.text)) return;
    line.brushedOff = true;
    const before = this.before(line);
    if (before.length) this.serve("later", before, now);
  }
  // What the talk was about before a line: back to the last laugh or the last long silence.
  before(line, most = 5) {
    const out = [];
    let start = line.from;
    for (let i = this.lines.indexOf(line) - 1; i >= 0 && out.length < most; i--) {
      const l = this.lines[i];
      if (l.who === "sound") continue;
      if (l.brushedOff || l.laugh || start - l.to > this.patience.topic || line.from - l.from > this.patience.back) break;
      out.unshift(l);
      start = l.from;
    }
    return out;
  }
  // Everybody laughs. The line that did it is the last one that had begun before the laugh, unless
  // it began only just before and goes on: then it is already an answer to the joke.
  laughed(from, now) {
    const line = this.lines.findLast((l) => l.who !== "sound" && l.from < from - 0.25 && (l.to < from + 1.1 || l.from < from - 0.9));
    if (!line || from - line.to > this.patience.topic) return null;
    if (!line.laugh) {
      line.laugh = true;
      this.joke = { line, at: now };
      this.tick(now);
    }
    return line;
  }
  noise(name, now) {
    const text = { dog: "The dog is barking.", doorbell: "Somebody is at the door.", phone: "A phone is ringing.", timer: "A timer is going off.", baby: "The baby is crying.", "smoke alarm": "The smoke alarm!", "broken glass": "Something broke.", music: "There is music." }[name];
    if (!text) return;
    this.lines.push({ id: `l${++this.count}`, who: "sound", kind: name, parts: [], from: now, to: now, words: text.split(" ").map((t) => ({ text: t, at: now })), text, final: true });
  }
  // The light says who is speaking. turn: when they began.
  light(who, together, turn = null, sure = true) {
    this.lamp = who;
    this.together = together;
    this.turn = turn;
    this.sure = sure;
  }
  // Whose words are these, that began at `from`? In the first moments the light may still be on
  // the one who spoke before. Then it is better to wait. had: where the words stand already. They
  // move once more if the light has found out that somebody else began to speak at that moment.
  voice(from, now, had = null) {
    if (this.lamp === null || this.lamp === "?") return null;
    const mine = this.turn === null || Math.abs(this.turn - from) < 0.35;
    if (had) return this.sure && mine && this.lamp !== had ? this.lamp : null;
    return mine || now - from > (this.sure ? 0.8 : 1.5) ? this.lamp : null;
  }
  serve(kind, lines, now) {
    if (this.floor.state !== "open") {
      this.floor.waiting = { kind, lines };
      return;
    }
    this.plate = { kind, lines, since: now, version: 0 };
    this.emit("served", { what: kind });
  }
  // ---------------------------------------------------------------- the guest's turn
  // Hands up: the guest has started or stopped to sign.
  signing(on, now) {
    const f = this.floor;
    if (on && (f.state === "open" || f.state === "said")) {
      this.floor = { state: "mine", text: "", since: now, taps: 0, still: null, how: "signed", waiting: this.floor.waiting };
      this.plate = null;
      if (this.busy(now)) this.tap(now);
    } else if (on) {
      f.still = null;
      if (f.state === "closing") {
        f.state = "mine";
        f.closes = null;
        this.emit("stopped");
      }
    } else if (f.state === "mine") f.still = now;
  }
  signed(text, final, now) {
    const f = this.floor;
    if (f.state === "open" || f.state === "said") {
      if (!clean(text)) return;
      this.signing(true, now);
      return this.signed(text, final, now);
    }
    if (f.state === "speaking" || f.how === "typed") return;
    f.text = clean(text);
    f.final = final;
    if (final && f.still === null && f.state === "mine") f.still = now;
  }
  // Typed words were already read by the one who wrote them. They need no ring.
  typed(text, now) {
    text = clean(text);
    if (!text) return;
    this.floor = { state: "mine", text, final: true, since: now, taps: 0, still: now, how: "typed", waiting: this.floor.waiting };
    this.plate = null;
    if (this.busy(now)) this.tap(now);
    this.say(now + (this.floor.taps ? 0.9 : 0));
  }
  busy(now) {
    return this.lamp !== null && this.lamp !== "me" || this.lines.some((l) => l.who !== "me" && l.who !== "sound" && now - l.to < 1);
  }
  tap(now) {
    this.floor.taps++;
    this.floor.tapped = now;
    this.emit("tap", { loud: this.floor.taps > 1 });
  }
  // The talk has stopped for a moment. Whoever speaks now has noticed the guest.
  paused(from) {
    const f = this.floor;
    if (f.taps && from > f.tapped) f.paused = true;
  }
  hold(now) {
    const f = this.floor;
    if (f.state === "closing") {
      f.state = "held";
      f.closes = null;
      f.since = now;
      this.emit("stopped");
    }
  }
  say(when) {
    const f = this.floor;
    if (!f.text) return;
    f.state = "closing";
    f.closes = when;
    f.opened = f.how === "typed" ? null : f.opened ?? when;
    if (f.how !== "typed") this.emit("closing");
  }
  drop() {
    this.floor = { state: "open", text: "", since: 0, taps: 0 };
  }
  // How far the ring round the plate has closed, 0 to 1. null when there is none.
  ring(now) {
    const f = this.floor;
    return f.state === "closing" && f.how === "signed" ? Math.min(1, Math.max(0, 1 - (f.closes - now) / this.patience.ring)) : null;
  }
  tick(now) {
    const f = this.floor, p = this.patience;
    if (f.state === "mine" && f.how === "signed") {
      if (f.taps === 1 && !f.paused && now - f.tapped > p.tap && this.busy(now)) this.tap(now);
      if (!f.taps && now - f.since < 6 && this.busy(now)) this.tap(now);
      if (f.still !== null && now - f.still > p.settle) {
        if (f.text && f.final !== false) this.say(now + p.ring);
        else if (!f.text && now - f.still > 4) this.release(now);
      }
    }
    if (f.state === "closing" && now >= f.closes) {
      f.state = "speaking";
      f.since = now;
      const line = { id: `l${++this.count}`, who: "me", parts: [], from: now, to: now, words: [], final: true, laugh: false, how: f.how };
      line.words = f.text.split(" ").map((text, i) => ({ text, at: now + i * 0.09 }));
      line.text = f.text;
      this.lines.push(line);
      f.line = line;
      this.emit("speak", { text: f.text, line });
    }
    if (this.joke && (this.joke.line.final || now - this.joke.at > 1.6)) {
      const { line } = this.joke;
      this.joke = null;
      this.serve("laugh", [line], now);
    }
    const stay = this.plate && p[this.plate.kind];
    if (stay && now - this.plate.since > stay) this.plate = null;
  }
  // The voice has finished speaking for the guest.
  spoken(now) {
    if (this.floor.state !== "speaking") return;
    this.floor.line.to = now;
    this.release(now);
  }
  release(now) {
    const { line, waiting, since } = this.floor;
    this.floor = { state: "open", text: "", since: now, taps: 0 };
    const missed = this.lines.filter((l) => l.meanwhile && !l.shown && l.who !== "me");
    missed.forEach((l) => {
      l.shown = true;
    });
    if (missed.length > 1) {
      this.floor.missed = { lines: missed.slice(-5), after: now + 1.2 };
    } else if (waiting && !line) this.serve(waiting.kind, waiting.lines, now);
    void since;
  }
  // What the plate shows: { label, rows: [{ who, text }], kind } or null
  show(now) {
    const f = this.floor;
    if (f.state !== "open") return { kind: "mine", label: { mine: "Your words", held: "Not said yet", closing: "Your words", speaking: "Speaking" }[f.state], rows: f.text ? [{ text: f.text, pale: f.final === false }] : [] };
    if (f.missed && now > f.missed.after) {
      const { lines } = f.missed;
      delete f.missed;
      if (!this.plate) this.serve("meanwhile", lines, now);
    }
    const p = this.plate;
    if (!p) return null;
    if (p.kind === "laugh") return { kind: "laugh", label: p.lines[0].who === "me" ? "You did that" : "That was it", rows: p.lines.map((l) => ({ text: l.text })) };
    return { kind: p.kind, label: p.kind === "later" ? "Before that" : "Meanwhile", rows: p.lines.map((l) => ({ who: l.who, text: l.text })) };
  }
  // Nothing of the evening is kept.
  clear() {
    this.lines = [];
    this.plate = this.joke = null;
    this.drop();
    this.lamp = null;
    this.together = false;
  }
};

// src/listen.js
var Listener = class {
  constructor(folder, { onLook = () => {
  }, onLoaded = () => {
  }, onFail = () => {
  } } = {}) {
    this.worker = new Worker(`${folder}ears.js`, { type: "module" });
    this.asked = /* @__PURE__ */ new Map();
    this.count = 0;
    this.sent = 0;
    this.heard = 0;
    this.slow = 0;
    this.ready = new Promise((yes, no) => {
      this.worker.onmessage = ({ data }) => {
        if (data.loaded) onLoaded(data.loaded);
        else if (data.open) yes();
        else if (data.key !== void 0 && this.asked.has(data.key)) {
          this.asked.get(data.key)(data.failed ? null : data.answer);
          this.asked.delete(data.key);
        } else if (data.failed) {
          if (data.of === "open") no(new Error(data.failed));
          else onFail(data.failed);
        } else if (data.look) {
          this.heard += data.of * 16e3;
          this.slow = this.slow * 0.8 + 0.2 * (data.took / 1e3 / data.of);
          onLook(data);
        }
      };
      this.worker.onerror = (e) => no(new Error(e.message || "the listener did not start"));
    });
    this.worker.postMessage({ do: "open", folder: new URL(folder, location.href).href });
  }
  // samples: 16,000 a second, a whole number of hundredths of a second at a time
  hear(samples) {
    this.sent += samples.length;
    this.worker.postMessage({ do: "hear", hop: samples });
  }
  // How far it is behind, in seconds
  get late() {
    return (this.sent - this.heard) / 16e3;
  }
  ask(what, more) {
    const key = ++this.count;
    return new Promise((done) => {
      this.asked.set(key, done);
      this.worker.postMessage({ do: what, key, ...more });
    });
  }
  said(from, to) {
    return this.ask("said", { from, to });
  }
  teach(id, from, to, wrong = null) {
    return this.ask("teach", { id, from, to, wrong });
  }
  forget() {
    this.worker.postMessage({ do: "forget" });
    this.sent = this.heard = 0;
  }
  close() {
    this.worker.terminate();
  }
};

// src/ears/features.js
var RATE = 16e3;
var WINDOW = 400;
var SIZE = 512;
var COS = new Float32Array(SIZE / 2);
var SIN = new Float32Array(SIZE / 2);
var FLIP = new Uint16Array(SIZE);
for (let i = 0; i < SIZE / 2; i++) {
  COS[i] = Math.cos(-2 * Math.PI * i / SIZE);
  SIN[i] = Math.sin(-2 * Math.PI * i / SIZE);
}
for (let i = 0; i < SIZE; i++) {
  let r = 0;
  for (let b = 0; b < 9; b++) r |= (i >> b & 1) << 8 - b;
  FLIP[i] = r;
}
var re = new Float32Array(SIZE);
var im = new Float32Array(SIZE);
function triangles(bands, low, high) {
  const lo = mel(low), hi = mel(high), step = (hi - lo) / (bands + 1), list = [];
  for (let b = 0; b < bands; b++) {
    const left = lo + b * step, mid = left + step, right = mid + step, w = [];
    let from = -1;
    for (let i = 0; i <= SIZE / 2; i++) {
      const m = mel(i * RATE / SIZE);
      if (m > left && m < right) {
        if (from < 0) from = i;
        w.push(m <= mid ? (m - left) / (mid - left) : (right - m) / (right - mid));
      } else if (from >= 0) break;
    }
    list.push({ from: Math.max(from, 0), w: Float32Array.from(w) });
  }
  return list;
}
var mel = (f) => 1127 * Math.log(1 + f / 700);
var VOICE_BANDS = triangles(80, 20, 8e3);
var HAMMING = Float32Array.from({ length: WINDOW }, (_, i) => 0.54 - 0.46 * Math.cos(2 * Math.PI * i / (WINDOW - 1)));
var frame = new Float32Array(SIZE);
var power = new Float32Array(SIZE / 2 + 1);
function hertzTriangles(bands, low, high) {
  const back = (m) => 700 * (Math.exp(m / 1127) - 1), lo = mel(low), hi = mel(high), list = [];
  const edge = Array.from({ length: bands + 2 }, (_, i) => back(lo + (hi - lo) * i / (bands + 1)));
  for (let b = 0; b < bands; b++) {
    const w = [];
    let from = -1;
    for (let i = 0; i <= SIZE / 2; i++) {
      const f = i * RATE / SIZE, v = Math.min((f - edge[b]) / (edge[b + 1] - edge[b]), (edge[b + 2] - f) / (edge[b + 2] - edge[b + 1]));
      if (v > 0) {
        if (from < 0) from = i;
        w.push(v);
      } else if (from >= 0) break;
    }
    list.push({ from: Math.max(from, 0), w: Float32Array.from(w) });
  }
  return list;
}
var SOUND_BANDS = hertzTriangles(64, 0, 8e3);
var HANN = Float32Array.from({ length: SIZE }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / SIZE));

// src/ears/who.js
var RATE2 = 16e3;

// src/practice.js
var HOP = RATE2 * 0.3;
var LATE = 0.45;
var Practice = class {
  constructor(folder, listener) {
    this.folder = folder;
    this.listener = listener;
    this.takes = [];
    this.fed = 0;
    this.waits = [];
    this.events = [];
    this.lastLook = null;
  }
  async load(context) {
    this.context = context;
    this.script = await (await fetch(`${this.folder}dinner/truth.json`)).json();
    const names = Object.keys(this.script), get = async (f) => (await fetch(`${this.folder}dinner/${f}`)).arrayBuffer();
    const small = new OfflineAudioContext(1, 1, RATE2);
    this.tracks = Object.fromEntries(await Promise.all(names.map(async (n) => {
      const [room, mic] = await Promise.all([get(`${n}.mp3`).then((b) => context.decodeAudioData(b)), get(`${n}-mic.flac`).then((b) => small.decodeAudioData(b))]);
      return [n, { room, mic: mic.getChannelData(0) }];
    })));
    this.extra = Object.fromEntries(await Promise.all(["piano-1", "piano-2", "glass", "glass-loud", "hum"].map(async (n) => [n, await get(`${n}.mp3`).then((b) => context.decodeAudioData(b))])));
  }
  // Plays a piece of a track, starting now. The clock is the dinner's own.
  play(name, now, from = 0, to = this.script[name].seconds) {
    const take = { name, at: now, from, to, told: /* @__PURE__ */ new Set() };
    this.takes.push(take);
    if (this.context && this.out) {
      const s = this.context.createBufferSource(), g = this.context.createGain();
      s.buffer = this.tracks[name].room;
      s.connect(g).connect(this.out);
      s.start(this.context.currentTime + 0.02, from, to - from);
      take.source = s;
      take.gain = g;
    }
    take.done = now + to - from;
    this.score?.push([this.clock?.() ?? now, name, from, to]);
    return take;
  }
  stop(take, now) {
    if (take.done <= now) return;
    take.done = now;
    take.cut = true;
    if (take.gain) {
      const t = this.context.currentTime;
      take.gain.gain.setTargetAtTime(0, t, 0.05);
      take.source.stop(t + 0.4);
    }
  }
  sample(i) {
    const t = i / RATE2, take = this.takes.findLast((x) => t >= x.at && t < x.done);
    return take ? this.tracks[take.name].mic[i + (take.shift ??= Math.round((take.from - take.at) * RATE2))] ?? 0 : 0;
  }
  until(now) {
    return new Promise((go) => this.waits.push({ now, go }));
  }
  tick(now, table) {
    if (this.listener?.late > 2.5) {
      this.behind = true;
      this.listener = null;
      this.onBehind?.();
    }
    while (this.listener && (this.fed + HOP) / RATE2 <= now) {
      const hop = new Float32Array(HOP);
      for (let i = 0; i < HOP; i++) hop[i] = this.sample(this.fed + i) + (Math.random() - 0.5) * 2e-4;
      this.fed += HOP;
      this.listener.hear(hop);
    }
    for (const take of this.takes) {
      for (const e of this.script[take.name].events) {
        if (e.from < take.from || e.from >= take.to || take.told.has(e.id)) continue;
        if (e.laugh) {
          const at = take.at + e.from - take.from;
          if (this.behind && now > at + 0.5 && at < take.done) {
            take.told.add(e.id);
            table.laughed(at, now);
          }
          continue;
        }
        const from = take.at + e.from - take.from, to = take.at + e.to - take.from, late = LATE;
        if (now < from + late || from > take.done) continue;
        const words = e.text.split(" "), chars = e.text.length, part = Math.min(1, (now - from - late + 0.12) / (to - from));
        let n = 0, k = 0;
        while (k < words.length && n / chars < part) n += words[k++].length + 1;
        const all = now >= to + late, cut = take.cut && to > take.done, id = `${take.name}-${take.at.toFixed(2)}-${e.id}`;
        if (cut && now > take.done + 0.1) {
          take.told.add(e.id);
          const line2 = table.heard({ id, from, to: take.done, text: words.slice(0, Math.max(1, k - 1)).join(" ") + " \u2026", final: true }, now);
          if (line2) line2.cut = true;
          continue;
        }
        const line = table.heard({ id, from, to: all ? to : now, text: words.slice(0, all ? words.length : k).join(" "), final: all, who: this.guess(e, id, from, now, table) }, now);
        if (line && !line.whole) line.whole = e.text;
        if (all) {
          take.told.add(e.id);
          this.finished(e, id, from, to, table);
        }
      }
    }
    if (this.behind) {
      const on = this.takes.flatMap((x) => now < x.done ? this.script[x.name].events.filter((e) => now >= x.at + e.from - x.from && now < x.at + e.to - x.from) : []);
      table.light(on.findLast((e) => e.text)?.who ?? null, false);
      this.onLaugh?.(on.some((e) => e.laugh));
    }
    const go = this.waits.filter((w) => now >= w.now);
    this.waits = this.waits.filter((w) => now < w.now);
    go.forEach((w) => w.go());
  }
  // While somebody is still speaking, the light says who it is.
  guess(e, id, from, now, table) {
    const line = table.lines.find((l) => l.parts.some((p) => p.id === id));
    if (this.behind || e.teach) return line?.who ? null : e.who;
    return table.voice(from, now, line?.who);
  }
  // The whole sentence is a better sample of a voice than its first second.
  async finished(e, id, from, to, table) {
    if (this.behind || !this.listener) {
      table.belongs(id, e.who, to);
      return;
    }
    if (e.teach) return;
    const answer = await this.listener.said(from, to);
    const who = answer?.id ?? e.who;
    if (who) table.belongs(id, who, this.now?.() ?? to, answer?.sure !== false);
    this.judged?.(e, who, answer);
  }
};

// src/app.js
var $ = (s) => document.querySelector(s);
var FAMILY = [["dana", "Mom"], ["jo", "Grandma"], ["theo", "Theo"], ["nia", "Nia"], ["ray", "Ray"]];
var calm = matchMedia("(prefers-reduced-motion: reduce)");
var ease = (t) => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
var App = class {
  constructor({ folder = "./", film: film2 = false, sharper } = {}) {
    this.folder = folder;
    this.film = film2;
    this.sharper = sharper;
    this.canvas = $("#cloth");
    this.table = new Table();
    this.field = new Field();
    this.people = FAMILY.map(([id, name], i) => ({ id, name, colour: THREADS[i] }));
    this.lamp = { x: 0, y: -6, s: 0, vx: 0, vy: 0, vs: 0 };
    this.plate = { light: 0.3, prints: [], shown: null };
    this.laid = {};
    this.big = +(store("size") ?? 1);
    this.zero = performance.now() / 1e3;
    this.mood = "door";
    this.dirty = 1;
  }
  // For the film the page is moved on by hand, picture by picture.
  get time() {
    return this.film ? this.filmed ?? 0 : performance.now() / 1e3 - this.zero;
  }
  // The dinner's clock. It stands still when the sound stands still.
  get now() {
    return this.began === void 0 ? this.time : (this.film ? this.time : this.context.currentTime) - this.began;
  }
  begin() {
    this.began = this.film ? this.time : this.context.currentTime;
  }
  // Waits on the page's clock
  after(seconds) {
    return new Promise((go) => {
      (this.waits ??= []).push({ at: this.time + seconds, go });
    });
  }
  async open() {
    const faces = [`640 30px "Atkinson Hyperlegible Next"`, `500 20px "Libre Caslon Text"`, `italic 400 20px "Libre Caslon Text"`, `30px Yellowtail`].map((f) => document.fonts.load(f));
    const [pictures] = await Promise.all([loadTable(`${this.folder}table`, void 0, this.sharper), ...faces]);
    try {
      this.stage = new Stage(this.canvas, pictures);
    } catch (e) {
      console.warn(e);
      document.body.toggleAttribute("data-plain", true);
    }
    this.dot = this.film ? devicePixelRatio : Math.min(2, devicePixelRatio || 1);
    this.fine ??= this.dot;
    this.prints = [new Print(this.fine), new Print(this.fine)];
    this.resize();
    addEventListener("resize", () => this.resize());
    this.canvas.addEventListener("webglcontextlost", () => location.reload());
    this.table_ready = true;
    if (!this.film) requestAnimationFrame(() => this.loop());
  }
  resize() {
    const w = innerWidth, h = innerHeight;
    this.l = layTable(w, h, this.people.length, { big: this.big });
    this.stage?.resize(w, h, this.dot);
    this.field.lay(this.l, this.fine, this.people);
    this.title = null;
    this.pattern = null;
    const p = $("#plate"), r = this.l.plate / 2, x = this.l.middle[0] + this.l.guest.x * this.l.scale, y = this.l.middle[1] + this.l.guest.y * this.l.scale;
    Object.assign(p.style, { left: `${x - r}px`, top: `${y - r}px`, width: `${2 * r}px`, height: `${2 * r}px` });
    document.documentElement.style.setProperty("--plate", `${2 * r}px`);
    document.documentElement.style.setProperty("--above", `${h - (y - r)}px`);
    this.avoid();
  }
  // Words keep clear of the notes and buttons that lie on the cloth.
  avoid() {
    this.field.keep = ["#note", "#bar"].map((q) => $(q)).filter((e) => e && !e.hidden && e.offsetWidth).map((e) => {
      const r = e.getBoundingClientRect();
      return { x: r.left - 4, y: r.top - 4, w: r.width + 8, h: r.height + 8 };
    });
    this.field.clear();
    this.dirty = 1;
  }
  loop() {
    const t = performance.now();
    this.frame(Math.min(0.05, (t - (this.last ?? t)) / 1e3));
    this.last = t;
    requestAnimationFrame(() => this.loop());
  }
  // ---------------------------------------------------------------- one picture
  frame(dt) {
    const { l, table, field } = this, now = this.now, time = this.time, due = (this.waits ?? []).filter((w) => w.at <= time);
    if (due.length) {
      this.waits = this.waits.filter((w) => w.at > time);
      due.forEach((w) => w.go());
    }
    this.practice?.tick(now, table);
    this.call?.tick?.(now);
    table.tick(now);
    for (const e of table.take()) this.on(e, now);
    const words = this.mood === "dinner" ? field.sync(table, now, dt) : false, lamp = this.swing(dt, now), plate = this.serve(dt, now), laying = this.lay(dt);
    const named = this.titled || this.mood === "door" && this.laid.talking ? 1 : 0;
    this.titleFade = (this.titleFade ?? 0) + (named - (this.titleFade ?? 0)) * (1 - Math.exp(-dt * (named ? 2 : 6)));
    const mirth = this.laughing && this.mood !== "pattern" ? 1 : 0;
    this.mirth = (this.mirth ?? 0) + (mirth - (this.mirth ?? 0)) * (1 - Math.exp(-dt * (mirth ? 9 : 3.5)));
    field.asks = this.asks;
    field.named = ease(this.laid.seat0 ?? 0);
    this.near = (this.near ?? 0) + ((this.mood === "door" ? 0 : 1) - (this.near ?? 0)) * (1 - Math.exp(-dt * 3.2));
    const wave = this.shaken !== void 0 ? now - this.shaken : null;
    if (words || lamp || plate || laying || wave !== null || this.spooned || this.mirth > 0.01 || this.mood === "door" || this.mood === "pattern") this.dirty = 0.4;
    if ((this.dirty -= dt) < 0 && !this.film) return;
    this.report(now);
    if (this.blind || !this.stage) return;
    const scene = this.mood === "dinner" ? field.scene(now) : { words: [], stitches: new Float32Array(0) };
    if (this.mood === "door" || this.titleFade > 0.01) this.entitle(scene);
    if (this.mood === "pattern") this.embroider(scene, now);
    const things = [];
    const fun = calm.matches ? 0 : this.mirth, put = (key, t) => {
      const there = ease(this.laid[key] ?? 0), i = things.length * 2.4;
      if (there > 4e-3) things.push(fun < 0.01 ? { ...t, there } : { ...t, there, x: t.x + fun * 0.16 * Math.sin(time * 63 + i), y: t.y + fun * 0.16 * Math.sin(time * 71 + i * 1.7), turn: (t.turn ?? 0) + fun * 7e-3 * Math.sin(time * 57 + i * 2.3) });
    };
    l.things.filter((t) => t.under).forEach((t) => put(t.name, t));
    l.things.filter((t) => !t.under).forEach((t) => put(t.name, t));
    l.seats.forEach((s, i) => put(`seat${i}`, { name: "setting", ...s }));
    const guest = { ...l.guest, y: l.guest.y + this.away(l) * (1 - this.near) };
    put("talking", { name: "talking", ...guest });
    put("glass", { name: "tap", ...this.spoon(now) });
    const u = 2 * PLATE / 0.98, cool = this.laid.talking === void 0 ? 0 : 1;
    const picture2 = {
      middle: l.middle,
      scale: l.scale,
      thread: 3,
      dye: [0.026, 0.045, 0.135],
      warm: [1, 0.82, 0.58],
      dusk: [0.115 * cool, 0.155 * cool, 0.26 * cool],
      lamp: [this.lamp.x, this.lamp.y, this.lamp.s],
      reach: this.lamp.reach ?? 36,
      second: [guest.x, guest.y - 6, this.plate.light],
      wave: wave !== null && wave < 2.6 ? [0, l.guest.y, wave * 95 - 10, 0.85 * Math.min(1, (2.6 - wave) * 1.5)] : null,
      words: scene.words,
      stitches: scene.stitches,
      thick: scene.thick,
      things,
      ink: this.plate.prints.map((p) => ({ block: p.print, x: guest.x, y: guest.y, wide: u, high: u, there: ease(p.there) * ease(this.laid.talking ?? 0) })),
      rings: this.rings(now),
      shiver: [fun * 0.5, time]
    };
    this.direct?.(picture2);
    this.stage.draw(picture2);
  }
  // How far the plate must move down so that the start page has room for its words. In cm.
  away(l) {
    const end = $("#how").getBoundingClientRect().bottom || 0;
    if (this.mood === "door") this.end = end;
    return Math.max(0, ((this.end ?? 0) + 26 - l.middle[1]) / l.scale + PLATE - l.guest.y);
  }
  // The lamp hangs on a cord. It swings over to whoever speaks and comes to rest there.
  swing(dt, now) {
    const { lamp, l, table } = this, state = table.floor.state;
    let to = [0, -5], s = 1.75, reach = 48;
    if (this.asks) {
      const seat = this.field.place(this.asks);
      to = [seat.x * 0.72, seat.y * 0.72];
      s = 2.5;
      reach = 36;
    } else if (this.mood === "door") {
      to = [Math.sin(this.time * 0.23) * l.W * 0.2, -l.H * 0.08 + Math.sin(this.time * 0.31 + 1) * l.H * 0.08];
      s = this.laid.talking ? 2.7 : 0;
      reach = 58;
    } else if (this.mood === "pattern") {
      to = [0, -l.H * 0.12];
      s = 1.9;
      reach = 60;
    } else if (state === "mine" || state === "held" || state === "closing" || state === "speaking") {
      to = [l.guest.x, l.guest.y - PLATE * 0.9];
      s = 2.3;
      reach = 34;
    } else if (table.lamp && table.lamp !== "?") {
      const seat = this.field.place(table.lamp), at = this.field.focus(table.lamp), p = [seat.x * 0.86, seat.y * 0.86];
      to = at ? [p[0] * 0.5 + at[0] * 0.5, p[1] * 0.5 + at[1] * 0.5] : [p[0] * 0.8, p[1] * 0.8];
      s = 2.5;
      reach = 35;
      this.rest = now;
    } else if (now - (this.rest ?? -9) < 2.2) return this.drift(dt, lamp, [lamp.tx, lamp.ty], 2.2, 38);
    return this.drift(dt, lamp, to, s, reach);
  }
  drift(dt, lamp, to, s, reach) {
    lamp.tx = to[0];
    lamp.ty = to[1];
    const stiff = calm.matches ? 0 : 26, slow = 2 * 0.62 * Math.sqrt(26);
    if (!stiff) {
      const f = 1 - Math.exp(-dt * 6);
      lamp.x += (to[0] - lamp.x) * f;
      lamp.y += (to[1] - lamp.y) * f;
    }
    for (let n = 0; stiff && n < 4; n++) {
      const h = dt / 4;
      lamp.vx += (stiff * (to[0] - lamp.x) - slow * lamp.vx) * h;
      lamp.vy += (stiff * (to[1] - lamp.y) - slow * lamp.vy) * h;
      lamp.x += lamp.vx * h;
      lamp.y += lamp.vy * h;
    }
    lamp.s += (s - lamp.s) * (1 - Math.exp(-dt * 3.5));
    lamp.reach = (lamp.reach ?? reach) + (reach - (lamp.reach ?? reach)) * (1 - Math.exp(-dt * 4));
    return Math.hypot(to[0] - lamp.x, to[1] - lamp.y) > 0.15 || Math.abs(lamp.vx) + Math.abs(lamp.vy) > 0.2 || Math.abs(s - lamp.s) > 0.01;
  }
  // Things come onto the table one after the other.
  lay(dt) {
    let moving = false;
    for (const [k, to] of Object.entries(this.toLay ?? {})) {
      const v = this.laid[k] ?? 0;
      if (v < to) {
        this.laid[k] = Math.min(to, v + dt * 1.6);
        moving = true;
      } else if (v > to) {
        this.laid[k] = Math.max(to, v - dt * 1.6);
        moving = true;
      }
    }
    return moving;
  }
  // What is printed on the guest's plate. The old print fades while the new one sinks in.
  serve(dt, now) {
    const { plate, l } = this, show = this.mood === "dinner" ? this.table.show(now) : null, name = (id) => id === "me" ? "You" : this.people.find((p) => p.id === id)?.name ?? "Somebody";
    const key = show && `${show.kind}|${show.label}|${this.table.plate?.since ?? this.table.floor.since}`, unit = 2 * PLATE / 0.98 / 1e3 * l.scale;
    if (key !== plate.key) {
      plate.prints.forEach((p) => {
        p.to = 0;
      });
      if (show) {
        const print = this.prints.find((p) => !plate.prints.some((q) => q.print === p)) ?? plate.prints.shift().print;
        plate.prints.push({ print, there: 0, to: 1 });
      }
      plate.key = key;
    }
    if (show) {
      const rows = show.rows.map((r) => ({ name: r.who && show.kind !== "laugh" ? name(r.who) : null, text: r.text, pale: r.pale }));
      const large = rows.length > 1 ? l.plate * 0.062 : l.plate * (show.kind === "mine" ? 0.082 : 0.088);
      if (plate.prints.at(-1).print.set({ rows, label: show.label, across: 694 * unit, whole: 1e3 * unit, unit, least: Math.max(12.5, l.plate * 0.044), large: large * Math.min(1.25, Math.max(1, this.big)) })) this.dirty = 0.4;
    }
    plate.shown = show;
    let moving = false;
    for (const p of plate.prints) {
      const was = p.there;
      p.there = Math.max(0, Math.min(1, p.there + (p.to ? dt / 0.55 : -dt / 0.3)));
      if (p.there !== was) moving = true;
    }
    plate.prints = plate.prints.filter((p) => p.to || p.there > 0);
    const want = show ? 1.2 : this.mood === "door" ? 0.8 : 0.35;
    if (Math.abs(want - plate.light) > 5e-3) moving = true;
    plate.light += (want - plate.light) * (1 - Math.exp(-dt * 5));
    return moving;
  }
  // Rings: the one that closes round the plate, the ones of the glass, and a glow when somebody says the guest's name.
  rings(now) {
    const out = [], { l, table } = this, part = table.ring(now), gold = [1, 0.72, 0.25];
    if (part !== null) out.push({ x: l.guest.x, y: l.guest.y, radius: PLATE + 1.15, width: 0.42, part, strength: 1, colour: [4.5, 2.7, 0.7] });
    const called = now - table.called;
    if (called < 2.4) out.push({ x: l.guest.x, y: l.guest.y, radius: PLATE + 1.15, width: 0.42, strength: Math.abs(Math.sin(called * 4)) * (1 - called / 2.4), colour: gold.map((c) => c * 4) });
    if (this.tapped !== void 0) for (let i = 0; i < 3; i++) {
      const t = now - this.tapped - i * 0.23;
      if (t > 0 && t < 1.1) out.push({ x: l.glass.x, y: l.glass.y, radius: 4 + t * 46, width: 0.35 + t * 0.5, strength: (1 - t / 1.1) ** 1.5 * 0.55, colour: [1.6, 1.5, 1.25] });
    }
    return out;
  }
  // The spoon lies beside the glass until it is needed. Then it strikes three times.
  spoon(now) {
    const { l } = this, t = this.tapped === void 0 ? 9 : now - this.tapped + 0.16, home = l.spoon;
    this.spooned = t < 2;
    if (t > 1.6) return { ...home };
    const lift = ease(t / 0.14) * (1 - ease((t - 1) / 0.5)), beat = Math.max(0, Math.sin((t - 0.09) / 0.23 * Math.PI * 2)) * (t < 0.85 ? 1 : 0);
    const near = { x: l.glass.x + 5.2, y: l.glass.y + 8.2, turn: -0.62 };
    return { ...home, x: home.x + (near.x - home.x) * lift, y: home.y + (near.y - home.y) * lift, turn: home.turn + (near.turn - home.turn) * lift - beat * 0.13 * lift };
  }
  // ---------------------------------------------------------------- the name on the cloth, and the pattern after dinner
  entitle(scene) {
    const { l } = this;
    if (!this.title) {
      const size = Math.min(l.width * (l.phone ? 0.2 : 0.125), l.height * 0.2, 190), t2 = new Saying(size, 1e6, this.fine, { ...FACES.name, lead: 1.25 });
      t2.set([{ text: "Never Mind", at: (this.titledAt ?? this.time) * 1e3 }]);
      this.title = t2;
    }
    this.title.draw(this.time * 1e3);
    const t = this.title, y = this.titleY ?? (parseFloat(getComputedStyle($("#door")).paddingTop) || l.height * 0.33) - t.high * 0.62;
    scene.words.push({ block: t, x: l.width / 2 + t.outer[0] / 2 - t.pad - t.wide / 2, y, w: t.outer[0], h: t.outer[1], colour: [0.99, 0.95, 0.86], there: this.titleFade });
  }
  embroider(scene, now) {
    const { l } = this, room = (l.guest.y - PLATE) * l.scale + l.middle[1] - 30, high = room * 0.72;
    this.pattern ??= sampler(this.table.lines, this.field, l, Math.min(l.width - 48, 820), high);
    const y = this.patternY ?? room * 0.5 + 6, come = Math.min(1, (now - this.patternAt) / (this.patternTime ?? 2.2)), s = this.pattern.stitches, n = Math.floor(s.length / 8 * come) * 8, gone = this.shaken !== void 0 ? ease((now - this.shaken) / 0.9) : 0;
    const out = new Float32Array(n);
    for (let i = 0; i < n; i += 8) {
      out.set(s.slice(i, i + 8), i);
      out[i + 1] += y + gone * 60 * Math.sin(i * 0.7);
      out[i + 3] += y + gone * 60 * Math.sin(i * 0.7 + 0.5);
      out[i] += gone * 40 * Math.sin(i * 1.3);
      out[i + 2] += gone * 40 * Math.sin(i * 1.3);
      out[i + 7] *= 1 - gone;
    }
    scene.stitches = out;
    scene.thick = 2.5;
  }
  // ---------------------------------------------------------------- what happens at the table
  on(e, now) {
    if (e.kind === "tap") {
      this.tapped = now + 0.12;
      this.play(e.loud ? "glass-loud" : "glass");
      this.onTap?.(now);
    }
    if (e.kind === "served") {
      navigator.vibrate?.(e.what === "laugh" ? [30, 60, 30] : [60]);
      this.onServed?.(e.what, now);
    }
    if (e.kind === "called") navigator.vibrate?.([80, 60, 80]);
    if (e.kind === "closing") this.play("hum");
    if (e.kind === "stopped") this.hush();
    if (e.kind === "speak") this.speak(e, now);
  }
  play(name) {
    const b = this.practice?.extra?.[name] ?? this.sounds?.[name];
    this.score?.push([this.time, name]);
    if (!b || !this.context || !this.out) return b?.duration ?? 1;
    const s = this.context.createBufferSource(), g = this.context.createGain();
    s.buffer = b;
    s.connect(g).connect(this.out);
    s.start();
    if (name === "hum") this.hum = { s, g };
    return b.duration;
  }
  hush() {
    const { hum, context } = this;
    if (hum) {
      hum.g.gain.setTargetAtTime(0, context.currentTime, 0.06);
      hum.s.stop(context.currentTime + 0.5);
      this.hum = null;
    }
  }
  // Plays a sound that came over the network, to its end.
  async sound(data) {
    const b = await this.context.decodeAudioData(data), s = this.context.createBufferSource();
    s.buffer = b;
    s.connect(this.out);
    s.start();
    await new Promise((done) => {
      s.onended = done;
      setTimeout(done, b.duration * 1e3 + 500);
    });
  }
  async speak({ text }, now) {
    const ready = this.practice && this.spoken?.[text];
    let long = Math.max(1.2, text.length * 0.065);
    if (ready) long = this.play(ready) ?? long;
    else if (this.real) {
      await this.speakReal(text).catch((e) => {
        console.warn(e);
        return this.say(text);
      });
      this.table.spoken(this.now);
      return;
    } else if (!this.film) await this.say(text).then(() => {
      long = 0;
    });
    if (this.practice) await this.practice.until(now + long);
    this.table.spoken(this.now);
    this.onSpoken?.(text);
  }
  // The browser's own voice, for typed words in the practice dinner.
  say(text) {
    return new Promise((done) => {
      if (!("speechSynthesis" in window)) {
        setTimeout(done, 1200);
        return;
      }
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "en-US";
      u.onend = u.onerror = done;
      setTimeout(done, 1500 + text.length * 110);
      speechSynthesis.cancel();
      speechSynthesis.speak(u);
    });
  }
  // The same for ears that listen to a screen reader, and for the list.
  report(now) {
    const log = $("#log"), name = (id) => id === "me" ? "You" : id === "sound" ? "" : this.people.find((p2) => p2.id === id)?.name ?? "Somebody";
    this.listed ??= /* @__PURE__ */ new Map();
    for (const line of this.table.lines) {
      const key = `${line.who}|${line.sure}|${line.text}|${line.laugh}|${line.final}`, old = this.listed.get(line.id);
      if (old?.key === key || !line.text || line.who === null) continue;
      if (!line.final && !this.listOpen) continue;
      const li = old?.li ?? document.createElement("li");
      li.textContent = "";
      const who = document.createElement(line.who === "me" || line.who === "sound" ? "span" : "button"), say = document.createElement("span");
      who.className = "who";
      who.textContent = name(line.who) + (line.sure === false ? "?" : "");
      who.style.setProperty("--c", line.who === "me" ? "#f4f1ea" : this.people.find((p2) => p2.id === line.who)?.colour ?? "#c3cbe0");
      if (who.type) {
        who.type = "button";
        who.title = "Not them? Tap to change who said it";
        who.onclick = () => this.pass(line, li);
      }
      say.textContent = line.text;
      say.className = "said";
      li.append(who, say);
      if (line.laugh) {
        const s = document.createElement("span");
        s.className = "laugh";
        s.textContent = "everybody laughed";
        li.append(s);
      }
      if (!old) log.append(li);
      this.listed.set(line.id, { key, li });
      if (this.listOpen) log.parentElement.scrollTop = 1e6;
    }
    const p = this.plate.shown, said = p?.rows.length ? `${p.label}: ${p.rows.map((r) => (r.who && p.kind !== "laugh" ? `${name(r.who)}: ` : "") + r.text).join(" ")}` : "";
    const live = $("#served");
    if (live.textContent !== said && (p?.kind !== "mine" || this.table.floor.state !== "mine")) live.textContent = said;
    const state = this.table.floor.state, b = $("#plate");
    b.hidden = !(state === "closing" || state === "held" || state === "mine");
    b.setAttribute("aria-label", state === "closing" ? "Stop, do not say it" : state === "held" ? "Say it" : "Your words");
    document.body.dataset.floor = state;
    void now;
  }
  // Somebody else said it: a second tap on another name moves the line there, and the listener learns from it.
  pass(line, li) {
    if (li.querySelector(".pick")) {
      li.querySelector(".pick").remove();
      return;
    }
    const box = document.createElement("span");
    box.className = "pick";
    for (const p of this.people.filter((x) => x.id !== line.who)) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = p.name;
      b.style.setProperty("--c", p.colour);
      b.onclick = () => {
        const learn = this.table.correct(line.id, p.id, this.now);
        if (learn) this.listener?.teach(learn.who, learn.from, learn.to, learn.wrong);
        this.dirty = 1;
      };
      box.append(b);
    }
    li.append(box);
  }
};
function store(key, value) {
  try {
    if (value === void 0) return localStorage.getItem(`nevermind-${key}`);
    localStorage.setItem(`nevermind-${key}`, value);
  } catch {
    return null;
  }
  return value;
}

// src/pages.js
var STUDIES = [
  ["Meek 2020, The Qualitative Report", "https://nsuworks.nova.edu/tqr/vol25/iss6/16"],
  ["Hall and others 2018, PLoS ONE", "https://pmc.ncbi.nlm.nih.gov/articles/PMC6124705/"],
  ["McDonnell and others 2021, CSCW", "https://arxiv.org/abs/2109.10412"]
];
var ABOUT = `
<div class="page">
<header><h2>How it works, and what it can\u2019t do</h2><button type="button" data-close>Close</button></header>
<p class="big">Of 175 deaf adults who grew up with hearing parents, 141 said they understood their own family\u2019s talk \u201Csometimes to never\u201D.</p>
<p>That is from a <a href="${STUDIES[1][1]}">study of 2018</a>. In <a href="${STUDIES[0][1]}">another one</a>, six Deaf adults told what happens when they ask what was just said at dinner. They hear \u201Cnever mind\u201D, \u201Cit\u2019s no big deal\u201D or \u201CI will tell you later\u201D. Later never comes, or the joke has lost its point.</p>
<p>This tablecloth is made for that dinner. A tablet stands in front of the Deaf guest, with its camera on them and its microphone open to the table.</p>
<h3>What it does</h3>
<dl>
<dt>Who is speaking</dt><dd>Everybody says one sentence when they sit down. After that the light moves to whoever speaks, and their words stand in front of their place, in their own color. If it isn\u2019t sure who spoke, the line is woven in a paler thread, and the list has a question mark behind the name. Tap a wrong name to correct it. The page learns from that.</dd>
<dt>What the laugh was about</dt><dd>When everybody laughs, the line just before it is printed on the guest\u2019s plate.</dd>
<dt>\u201CNever mind\u201D</dt><dd>When somebody says it, the plate shows what the talk was about.</dd>
<dt>The guest\u2019s turn</dt><dd>In a signed conversation one person has the floor, and anybody can see who. At a hearing table nobody sees a hand go up. So when the guest starts to sign, a spoon taps a glass, and once more if the others go on. The words appear on the plate. A ring closes around it for three seconds, and a tap stops it. Meanwhile the glass hums, so that the table knows words are coming. Only then does the page speak them.</dd>
<dt>Afterwards</dt><dd>What the others said in the meantime is on the plate. And after dinner the cloth is shaken out: every word of the evening is gone.</dd>
</dl>
<h3>Who does what</h3>
<p><b>Sign-Speak</b> reads the guest\u2019s signing (IRIS 5), notices when the hands go up and come down, writes down what the hearing people say, and speaks for the guest. <b>This device</b> finds out whose voice it is, who talks over whom, and when everybody laughs. Three small models do that right here in the page.</p>
<h3>How well</h3>
<table>
<tr><th>Whose voice is it?</th><td>In recordings of five real meetings it learned each voice from one sentence. After that it named the right person for 64 of 73 sentences spoken by one person at a time. It was sure about 58 of them, and right about 55 of those.</td></tr>
<tr><th>The practice dinner</th><td>In our last run 32 of 33 sentences went to the right person. The light needs about half a second to find a new voice.</td></tr>
<tr><th>Was that a laugh?</th><td>In 1,600 test recordings it caught 7 of 10 laughs. In 3 of 100 without one it heard a laugh that wasn\u2019t there.</td></tr>
</table>
<h3>What it can\u2019t do</h3>
<ul>
<li>Sign-Speak reads American Sign Language and English. It makes mistakes in both, more when several people talk at once.</li>
<li>A person who sounds much like another one at the table will be mixed up at times.</li>
<li>It hears laughs, not smiles, and it can\u2019t know that the joke began an hour ago.</li>
<li>No Deaf family has eaten at this table yet. What it does follows what Deaf adults said in the three studies below. The next step is to ask some of them to dinner.</li>
<li>It doesn\u2019t replace a family that learns to sign.</li>
</ul>
<h3>What happens to the words</h3>
<p>In a real dinner, camera and microphone go to Sign-Speak for as long as the call lasts. The voices are learned and compared on this device only. This page has no server, and nothing is written down when you close it. In the practice dinner nothing leaves the device at all. Its five voices are made by a computer, and its words come from a script. The light and the laughs are found live.</p>
<h3>Where it comes from</h3>
<p>The studies: ${STUDIES.map(([n, u]) => `<a href="${u}">${n}</a>`).join("; ")}. The plate with words on it is an old idea: in the 1800s French potteries printed proverbs, riddles and jokes on dessert plates, and people called them <i>assiettes parlantes</i>, talking plates.</p>
<p class="small">Voices: pyannote segmentation 3.0 (MIT) and WeSpeaker ResNet34-LM (CC BY 4.0). Laughs: CED-tiny (Apache 2.0) with a layer of its own, taught with clips from FSD50K (CC0 and CC BY). Test meetings: AMI corpus (CC BY 4.0). Practice voices: Kokoro (Apache 2.0). Laughs, dishes and glass in the practice: Freesound, all CC0. Linen and basket: Poly Haven (CC0). Type: Atkinson Hyperlegible Next, Libre Caslon Text, Yellowtail. The tableware was drawn and photographed in Blender. Designed and written with Claude Code.</p>
</div>`;
var SETUP = `
<div class="page">
<header><h2>Set your own table</h2><button type="button" data-close>Close</button></header>
<p>Stand a tablet or a laptop in front of the Deaf guest, so that its camera sees them from the waist up and its microphone can hear everybody.</p>
<form id="setForm">
<fieldset><legend>Who is at the table?</legend><p class="hint">Start at the guest\u2019s left and go round. Between one and seven people.</p><ol id="names"></ol><button type="button" id="oneMore" class="line">One more</button></fieldset>
<fieldset><legend>The guest</legend><label>Your name <input name="me" autocomplete="off" maxlength="24" placeholder="so that the plate can tell you when somebody calls you"></label>
<div class="pair"><span>Your voice</span><label><input type="radio" name="voice" value="default-female" checked> higher</label><label><input type="radio" name="voice" value="default-male"> lower</label></div></fieldset>
<fieldset id="keyBox"><legend>Sign-Speak</legend><label>Key <input name="key" type="password" autocomplete="off" spellcheck="false" placeholder="s8k_pk_\u2026"></label>
<p class="hint">Reading signs costs Sign-Speak money, so a real dinner needs a key. You get one at <a href="https://client.sign-speak.com" target="_blank" rel="noopener">client.sign-speak.com</a>. Use a publishable key with a limit. It goes to Sign-Speak and nowhere else.</p>
<label class="tick"><input type="checkbox" name="keep"> Remember it on this device</label></fieldset>
<label class="tick"><input type="checkbox" name="learn"> When I correct my own words, tell Sign-Speak, so that it learns</label>
<p id="setTrouble" class="trouble" role="alert" hidden></p>
<button type="submit" class="card first"><b>Sit down</b><span>The page asks for camera and microphone.</span></button>
<p id="afterCall" class="hint" hidden>Did something go wrong at the last dinner? <button type="button" id="lastCall" class="line">Copy what happened on the line</button> It holds no words and no key.</p>
</form>
</div>`;

// src/clock.js
var STEP = 0.05;
var REACH = 4;
var Clock = class {
  constructor() {
    this.talk = /* @__PURE__ */ new Map();
    this.said = [];
    this.shift = null;
  }
  // What the page heard: a voice (1) or none (0) for every tenth of a second, the last one ending at `time`.
  heard(time, list) {
    const end = Math.round(time * 10);
    list.forEach((v, i) => this.talk.set(end - list.length + i, v));
    if (this.talk.size > 1800) for (const k of this.talk.keys()) {
      if (this.talk.size <= 1200) break;
      this.talk.delete(k);
    }
  }
  // The tenths of a second with a voice in them
  voiced(from, to) {
    const out = [];
    for (let k = Math.ceil(from * 10); k < to * 10; k++) if (this.talk.get(k)) out.push(k);
    return out;
  }
  // A sentence came back at the moment `now` with times of its own.
  add(from, to, now) {
    if (!(to > from)) return;
    this.guess = Math.min(this.guess ?? Infinity, now - to);
    this.said.push([from, to]);
    if (this.said.length > 14) this.said.shift();
    this.shift = this.match();
  }
  mean(from, to) {
    let sum = 0, n = 0;
    for (let k = Math.floor(from * 10); k < Math.max(Math.floor(from * 10) + 1, Math.round(to * 10)); k++) {
      const v = this.talk.get(k);
      if (v !== void 0) {
        sum += v;
        n++;
      }
    }
    return n ? sum / n : 0.5;
  }
  match() {
    let best = this.guess - 0.4, most = -Infinity;
    for (let o = this.guess - REACH; o <= this.guess + 0.3; o += STEP) {
      let score = -0.03 * Math.abs(o - (this.shift ?? this.guess - 0.6));
      for (const [from, to] of this.said) score += Math.min(2, to - from) * (this.mean(from + o, to + o) - 0.5 * this.mean(from + o - 0.45, from + o) - 0.5 * this.mean(to + o, to + o + 0.45)) / this.said.length;
      if (score > most) {
        most = score;
        best = o;
      }
    }
    return best;
  }
  // Their seconds in ours
  ours(t) {
    return t + (this.shift ?? 0);
  }
};

// src/call.js
var HOME = "https://api.sign-speak.com/v1";
var BETA = "slr-continuous, sign-activity-detection";
var QUICK = "iris.5.glimpse";
var SURE = "iris.5.glance";
var TROUBLE = {
  401: "Sign-Speak does not know this key. Check it in the settings.",
  402: "The credit of this Sign-Speak account is used up.",
  403: "This key may not open a call.",
  429: "Sign-Speak is busy. The page will try again in a moment."
};
var Call = class {
  // table: the model that gets the words. now: the page's clock in seconds.
  constructor({ key, home = HOME, table, now, clock = new Clock(), names = [], onState = () => {
  }, onTrouble = () => {
  } }) {
    Object.assign(this, { key, home, table, now, clock, names, onState, onTrouble });
    this.said = /* @__PURE__ */ new Map();
    this.count = 0;
    this.tries = 0;
    this.story = [];
    this.many = {};
  }
  // What happened on the line, for finding out why a call failed. No key gets in, and no word of what was said.
  tell(what) {
    this.since ??= performance.now();
    this.story.push(`${((performance.now() - this.since) / 1e3).toFixed(2).padStart(8)} s  ${what}`);
    if (this.story.length > 500) this.story.splice(60, 1);
  }
  get log() {
    return ["Never Mind, the line to Sign-Speak (no words, no key)", navigator.userAgent, "", ...this.story, "", "Events:", ...Object.entries(this.many).map(([type, n]) => `${String(n).padStart(6)} \xD7 ${type}`)].join("\n");
  }
  async ask(path, { method = "POST", body, type = "application/json", key = this.key, more = {} } = {}) {
    const url = path.startsWith("http") ? path : this.home + path, what = `${method} ${new URL(url).pathname.replace(/(calls\/).+/, "$1\u2026")}`;
    const r = await fetch(url, { method, body: type === "application/json" && body ? JSON.stringify(body) : body, headers: { Authorization: `Bearer ${key}`, ...body ? { "Content-Type": type } : {}, ...more } }).catch((e) => {
      this.tell(`${what}: no answer (${e.message})`);
      throw new Error("Sign-Speak could not be reached. Is this device online?");
    });
    this.tell(`${what}: ${r.status}`);
    if (!r.ok) {
      const says = await r.text().catch(() => "");
      this.tell(`  ${says.slice(0, 400)}`);
      throw Object.assign(new Error(TROUBLE[r.status] ?? `Sign-Speak answered with an error (${r.status}).`), { status: r.status, says });
    }
    return r;
  }
  session() {
    return {
      modalities: ["slr", "asr"],
      slr: { model: SURE, fps: 30, interim: { model: QUICK, rate_hz: 3 }, continuous: true, eagerness: "balanced", sign_activity_detection: { enabled: true, autotrigger: true } },
      asr: this.names.length ? { hint: `A family at dinner. Names: ${this.names.join(", ")}.` } : {}
    };
  }
  // stream: one camera, one microphone
  async open(stream) {
    this.stream = stream;
    this.onState("calling");
    const pass = await (await this.ask("/realtime/client_secrets", { body: { session: this.session(), expires_after_seconds: 60 }, more: { "Sign-Speak-Beta": BETA } })).json();
    const secret = pass.client_secret.value, pc = this.pc = new RTCPeerConnection({ iceServers: pass.ice_servers ?? [] });
    this.secret = secret;
    this.line = pc.createDataChannel("sign-speak-events");
    this.line.onopen = () => this.tell("the channel for events is open");
    this.line.onmessage = ({ data }) => {
      try {
        this.hear(JSON.parse(data));
      } catch (e) {
        console.warn("not understood:", e);
      }
    };
    const [sound] = stream.getAudioTracks(), [picture2] = stream.getVideoTracks();
    if (sound) pc.addTransceiver(sound, { direction: "sendonly", streams: [stream] });
    else pc.addTransceiver("audio", { direction: "recvonly" });
    if (picture2) pc.addTransceiver(picture2, { direction: "sendonly", streams: [stream] });
    const found = [];
    let address = null;
    const tell = async (c) => {
      const kind = c?.sdpMid === "1" || c?.sdpMLineIndex === 1 ? "video" : "audio", ice = pc.localDescription.sdp.match(/a=ice-ufrag:\S+\r?\na=ice-pwd:\S+/)?.[0] ?? "";
      const lines = [ice, `m=${kind} 9 UDP/TLS/RTP/SAVPF 0`, `a=mid:${c?.sdpMid ?? "0"}`, c?.candidate ? `a=${c.candidate}` : "a=end-of-candidates"].filter(Boolean);
      await this.ask(address, { method: "PATCH", body: `${lines.join("\r\n")}\r
`, type: "application/trickle-ice-sdpfrag", key: secret }).catch((e) => console.warn("candidate:", e.message));
    };
    pc.onicecandidate = ({ candidate }) => {
      if (address) tell(candidate);
      else found.push(candidate);
    };
    pc.onconnectionstatechange = () => {
      if (pc !== this.pc) return;
      this.tell(`connection ${pc.connectionState}`);
      if (pc.connectionState === "connected") {
        this.tries = 0;
        this.onState("open");
      }
      if (pc.connectionState === "failed") this.again("The line to Sign-Speak broke.");
    };
    await pc.setLocalDescription(await pc.createOffer());
    const r = await this.ask("/realtime/calls", { body: pc.localDescription.sdp, type: "application/sdp", key: secret });
    address = this.address = new URL(r.headers.get("Location") ?? "", `${this.home}/realtime/calls`).href;
    await pc.setRemoteDescription({ type: "answer", sdp: await r.text() });
    found.splice(0).forEach(tell);
  }
  async again(why) {
    this.close(false);
    if (++this.tries > 4) {
      this.onState("closed");
      this.onTrouble(why);
      return;
    }
    this.onState("calling");
    await new Promise((go) => {
      setTimeout(go, 700 * 2 ** this.tries);
    });
    if (this.over) return;
    this.clock.said = [];
    this.clock.guess = void 0;
    this.clock.shift = null;
    this.round = (this.round ?? 0) + 1;
    await this.open(this.stream).catch((e) => e.status && e.status !== 429 && e.status < 500 ? (this.onState("closed"), this.onTrouble(e.message)) : this.again(e.message));
  }
  send(type, more = {}) {
    if (this.line?.readyState === "open") this.line.send(JSON.stringify({ type, event_id: `e${++this.count}`, ...more }));
  }
  // ---------------------------------------------------------------- what comes back
  hear(e) {
    const { table } = this, now = this.now(), [what, , stage] = e.type.split(".");
    this.jot(e, stage);
    if (what === "asr" && e.type.startsWith("asr.transcript")) return this.speech(e, stage === "done", now);
    if (what === "slr" && e.type.startsWith("slr.transcript")) return this.signs(e, stage === "done", now);
    if (e.type === "sign_activity_detection.activity") return table.signing(e.state === "signing", now);
    if (e.type === "session.waiting") return this.onState("waiting", e.queue_position);
    if (e.type === "session.admitted") return this.onState("open");
    if (e.type === "session.ended") {
      if (e.reason === "hung_up") return this.onState("closed");
      if (e.reason === "quota_exceeded") {
        this.close(false);
        this.onState("closed");
        return this.onTrouble("The credit of this Sign-Speak key is used up.");
      }
      return this.again(e.reason === "expired" ? "The call had reached its longest time." : "Sign-Speak ended the call.");
    }
    if (e.type === "error") {
      console.warn("Sign-Speak:", e);
      if (e.fatal ?? e.error?.fatal) this.again(e.message ?? e.error?.message ?? "Sign-Speak ended the call.");
    }
    return void 0;
  }
  // Every kind of event once, every end of a sentence, and everything that isn't speech or signs
  jot(e, stage) {
    const n = this.many[e.type] = (this.many[e.type] ?? 0) + 1;
    if (n > 1 && stage === "delta") return;
    if (!e.type.includes(".transcript.")) return this.tell(`${e.type} ${JSON.stringify({ ...e, type: void 0, text: void 0 }).slice(0, 300)}`);
    const pieces = (e.segments ?? []).map((s) => `${s.start ?? "?"}\u2013${s.end ?? "?"} ${s.status ?? ""}`.trim()).join(", ");
    return this.tell(`${e.type} ${e.model ?? ""} ${e.text?.length ?? 0} letters [${pieces}]`);
  }
  // Speech comes in pieces with times of their own. Each piece goes to the one whose voice it is.
  speech(e, done, now) {
    if (this.muted) return;
    const pieces = e.segments?.length ? e.segments : [{ id: "all", text: e.text, status: done ? "final" : "tentative" }];
    for (const s of pieces) {
      if (!s.text?.trim()) continue;
      const id = `${this.round ?? 0}-${e.item_id}-${s.id}`, final = done || s.status === "final", old = this.said.get(id) ?? { came: now };
      if (final && !old.final && s.end > s.start) this.clock.add(s.start, s.end, now);
      const from = s.end > s.start ? this.clock.ours(s.start) : old.came - 0.8, to = s.end > s.start ? this.clock.ours(s.end) : now - 0.3;
      const live = final ? null : this.table.voice(from, now);
      this.table.heard({ id, from: Math.min(from, now), to: Math.min(to, now), text: s.text, final, who: old.who ?? live }, now);
      if (final && !old.final) this.whose?.(id, from, to);
      this.said.set(id, { ...old, final: old.final || final, from, to });
    }
  }
  // Signs come twice: a quick reading first, then the careful one that replaces it.
  signs(e, done, now) {
    const text = e.text ?? e.segments?.map((s2) => s2.text).join(" ") ?? "", careful = e.model !== QUICK, s = this.signed ??= {};
    if (s.item !== e.item_id) Object.assign(s, { item: e.item_id, text: "", careful: false });
    if (!careful && s.careful && text.length < s.text.length + 4) return;
    Object.assign(s, { text, careful: s.careful || careful, segments: careful ? e.segments : s.segments });
    this.table.signed(text, done && careful, now);
  }
  // ---------------------------------------------------------------- what goes out
  // Says the guest's words. The microphone must not take them for one more person at the table.
  async speak(text, play, voice = "default-female") {
    const r = await this.ask("/audio/speech", { body: { model: "tts.1", input: text.slice(0, 4096), voice } });
    const sound = await r.arrayBuffer();
    this.send("asr.mute");
    this.muted = true;
    try {
      await play(sound);
    } finally {
      setTimeout(() => {
        this.send("asr.unmute");
        this.muted = false;
      }, 350);
    }
  }
  // The guest corrected their own line. Sign-Speak learns from it, if the guest allows that.
  correct(correction) {
    for (const s of this.signed?.segments ?? []) this.ask("/feedback", { body: { segment_id: s.id, rating: "bad", ...this.signed.segments.length === 1 ? { correction } : {} } }).catch(() => {
    });
  }
  close(forGood = true) {
    if (forGood) this.over = true;
    const { pc, address, secret } = this;
    this.pc = null;
    pc?.close();
    if (address) this.ask(address, { method: "DELETE", key: secret }).catch(() => {
    });
    this.address = null;
  }
};

// src/real.js
var $2 = (s) => document.querySelector(s);
var FIRST = ["Mom", "Dad", "Grandma", ""];
var PROMPTS = ["what you had for breakfast", "how you got here today", "what you hope is for dessert", "who cooked", "what the weather is like", "which seat is the best one", "what you did this morning"];
function form(app2, sitDown) {
  const list = $2("#names"), f = $2("#setForm");
  const known = JSON.parse(store("names") ?? "null") ?? FIRST;
  const row = (name = "") => {
    if (list.children.length >= 7) return;
    const li = document.createElement("li"), dot = document.createElement("i"), input = document.createElement("input"), out = document.createElement("button");
    input.maxLength = 18;
    input.autocomplete = "off";
    input.value = name;
    input.setAttribute("aria-label", "Name");
    out.type = "button";
    out.textContent = "\xD7";
    out.setAttribute("aria-label", "Remove this place");
    out.onclick = () => {
      if (list.children.length > 1) li.remove();
      show();
    };
    input.oninput = show;
    li.append(dot, input, out);
    list.append(li);
    show();
    if (!name) input.focus();
  };
  const names = () => [...list.children].map((li) => li.querySelector("input").value.trim()).filter(Boolean);
  function show() {
    [...list.children].forEach((li, i) => {
      li.querySelector("i").style.setProperty("--c", THREADS[i]);
      li.querySelector("input").placeholder = `Person ${i + 1}`;
    });
    $2("#oneMore").hidden = list.children.length >= 7;
  }
  known.forEach(row);
  $2("#oneMore").onclick = () => row();
  f.me.value = store("me") ?? "";
  f.key.value = store("key") ?? "";
  f.keep.checked = !!store("key");
  f.learn.checked = store("learn") === "1";
  if (store("voice")) f.querySelector(`[value="${store("voice")}"]`).checked = true;
  if (app2.config?.key) $2("#keyBox").hidden = true;
  if (app2.config?.look) f.before(Object.assign(document.createElement("p"), { className: "trouble", textContent: app2.config.look }));
  $2("#lastCall").onclick = async (e) => {
    const b = e.currentTarget;
    b.textContent = await navigator.clipboard.writeText(app2.lastCall.log).then(() => "Copied", () => "The browser didn\u2019t allow it");
  };
  f.onsubmit = async (e) => {
    e.preventDefault();
    const trouble = (text) => {
      $2("#setTrouble").textContent = text;
      $2("#setTrouble").hidden = !text;
    };
    trouble(app2.config?.look ?? "");
    if (app2.config?.look) return void 0;
    const key = app2.config?.key || f.key.value.trim(), who = names();
    if (!who.length) return trouble("Write down at least one name.");
    if (!key) return trouble("Sign-Speak needs a key. You can also try the practice dinner, which needs none.");
    if (key.startsWith("s8k_sk_") || key.startsWith("s8k_admin_")) return trouble("This is a secret key. It belongs on a server. Please make a publishable one, it begins with s8k_pk_.");
    let stream;
    if (!navigator.mediaDevices) return trouble("The browser gives camera and microphone only to pages with an https address. Open the page there.");
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 }, facingMode: "user" }, audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: true } });
    } catch (err) {
      return trouble(err.name === "NotAllowedError" ? "The browser may not use the camera and the microphone. Allow both for this page, then try again." : "No camera or no microphone was found.");
    }
    store("names", JSON.stringify(who));
    store("me", f.me.value.trim());
    store("voice", f.voice.value);
    store("learn", f.learn.checked ? "1" : "0");
    if (f.keep.checked) store("key", key);
    else store("key", "");
    $2("#setup").close();
    return sitDown({ names: who, me: f.me.value.trim(), voice: f.voice.value, key, learn: f.learn.checked, stream });
  };
}
async function microphone(app2, stream, onHop) {
  const context = app2.context;
  await context.audioWorklet.addModule(`${app2.folder}mic.js`);
  const from = context.createMediaStreamSource(new MediaStream(stream.getAudioTracks())), node = new AudioWorkletNode(context, "table-mic", { outputChannelCount: [1] });
  let n = 0;
  node.port.onmessage = ({ data }) => {
    n += data.length;
    onHop(data, n / 16e3);
  };
  from.connect(node).connect(context.destination);
  return () => {
    from.disconnect();
    node.disconnect();
    node.port.onmessage = null;
    stream.getTracks().forEach((t) => t.stop());
  };
}
async function dinner(app2, set, { mood: mood2, note: note2, look: look2, evening: evening2 }) {
  const t = app2.table, now = () => app2.now;
  app2.context ??= new AudioContext({ latencyHint: "interactive" });
  await app2.context.resume();
  if (!app2.out) {
    app2.out = app2.context.createGain();
    app2.out.connect(app2.context.destination);
  }
  app2.people = set.names.map((name, i) => ({ id: `p${i}`, name, colour: THREADS[i] }));
  t.clear();
  t.calledBy = [set.me].filter(Boolean);
  app2.set = set;
  app2.real = true;
  app2.laid = { talking: app2.laid.talking };
  app2.resize();
  mood2("dinner");
  note2("The table is being laid.", [], false, true);
  const lay = (k) => {
    app2.toLay = { ...app2.toLay, [k]: 1 };
  };
  lay("glass");
  for (const i of app2.people.keys()) {
    lay(`seat${i}`);
    await app2.after(0.16);
  }
  const get = async (n) => app2.context.decodeAudioData(await (await fetch(`${app2.folder}dinner/${n}.mp3`)).arrayBuffer());
  app2.listener ??= new Listener(app2.folder, { onLook: look2, onFail: (e) => console.warn("listener:", e) });
  const [soft, loud, hum] = await Promise.all([get("glass"), get("glass-loud"), get("hum"), app2.listener.ready]);
  app2.sounds = { glass: soft, "glass-loud": loud, hum };
  app2.listener.forget();
  app2.ear = new Clock();
  app2.lately = null;
  const quiet = new Float32Array(4800);
  let heard = 0;
  const stop = await microphone(app2, set.stream, (hop, time) => {
    const late = app2.context.currentTime - time;
    app2.began = app2.began === void 0 ? late : Math.min(app2.began + 2e-4, late);
    heard = time;
    app2.listener.hear(app2.call?.muted ? quiet.slice() : hop);
  });
  while (!heard) await app2.after(0.1);
  for (const [i, p] of app2.people.entries()) {
    app2.asks = p.id;
    for (let learned = false, n = 0; !learned; n++) {
      const from = now(), skip = note2(`${p.name}, ${n ? "a little longer, please. Say" : "say"} ${PROMPTS[(i + n * 3) % PROMPTS.length]}.`, ["Skip"]);
      const spoke = await Promise.race([skip.then(() => null), sentence(app2, from)]);
      if (!spoke) break;
      learned = await app2.listener.teach(p.id, spoke.from, spoke.to);
      if (learned) {
        t.light(p.id, false);
        await app2.after(0.7);
      }
    }
  }
  app2.asks = null;
  note2("Calling Sign-Speak.", [], false, true);
  const call = app2.call = new Call({
    key: set.key,
    table: t,
    now,
    clock: app2.ear,
    names: [...set.names, set.me].filter(Boolean),
    ...app2.config?.home ? { home: app2.config.home } : {},
    onState: (s, place) => {
      app2.line = s;
      if (s === "open") note2(set.greeted ? null : "The table is ready. Talk, sign and eat.");
      if (s === "waiting") note2(`Sign-Speak is full. Your place in line: ${place}.`, [], false, true);
      if (s === "calling" && set.greeted) note2("The line broke. Calling again.", [], false, true);
      if (s === "open" && !set.greeted) {
        set.greeted = true;
        app2.after(6).then(() => note2(null));
      }
    },
    onTrouble: async (text) => {
      const r = await note2(text, ["Try again", "Copy what happened", "End the dinner"]);
      if (r?.chose === "Copy what happened") {
        await navigator.clipboard.writeText(call.log).catch(() => {
        });
        call.onTrouble("Copied. It holds no words and no key.");
      } else if (r?.chose === "Try again") {
        call.over = false;
        call.tries = 0;
        call.open(set.stream).catch((e) => call.onTrouble(e.message));
      } else if (r) $2("#leave").click();
    }
  });
  app2.lastCall = call;
  call.whose = async (id, from, to) => {
    const a = await app2.listener.said(from, to);
    if (a) t.belongs(id, a.id ?? "?", now(), a.sure !== false);
  };
  app2.speakReal = (text) => call.speak(text, (sound) => app2.sound(sound), set.voice);
  await call.open(set.stream).catch((e) => call.onTrouble(e.message));
  await new Promise((done) => {
    app2.onLeave = done;
  });
  app2.onLeave = null;
  call.close();
  stop();
  await evening2(t);
  app2.call = null;
  app2.began = void 0;
  app2.real = false;
  mood2("door");
}
async function sentence(app2, from) {
  for (; ; ) {
    await app2.after(0.15);
    const now = Math.floor((app2.lately?.time ?? 0) * 10), on = app2.ear.voiced(from, now / 10);
    if (!on.length) continue;
    let start = 0;
    on.forEach((k, i) => {
      if (i && k - on[i - 1] > 25) start = i;
    });
    const said = on.slice(start), last = said.at(-1);
    if (said.length >= 15 && now - last > 8 || said.length > 60) return { from: said[0] / 10, to: (last + 1) / 10 };
  }
}

// src/main.js
var $3 = (s) => document.querySelector(s);
var film = new URLSearchParams(location.search).has("film");
var app = new App({ film });
window.nevermind = app;
var TAKE = "I\u2019ll take the piano.";
var NOTE = "I\u2019ve never heard a wrong note on it.";
app.spoken = { [TAKE]: "piano-1", [NOTE]: "piano-2" };
function mood(m) {
  app.mood = m;
  document.body.dataset.mood = m;
  $3("#dinner").hidden = m === "door";
  document.body.toggleAttribute("data-real", !!app.real && m === "dinner");
  app.dirty = 1;
}
function note(text, choices = [], type = false, stays = false) {
  const n = $3("#note");
  n.hidden = !text;
  if (!text) {
    app.avoid();
    return Promise.resolve(null);
  }
  n.style.animation = "none";
  void n.offsetWidth;
  n.style.animation = "";
  $3("#noteText").textContent = text;
  $3("#sayForm").hidden = !type;
  const out = new Promise((done) => {
    $3("#choices").replaceChildren(...choices.map((c) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = c;
      b.onclick = () => done({ chose: c });
      return b;
    }));
    $3("#sayForm").onsubmit = (e) => {
      e.preventDefault();
      const t = $3("#sayText").value.trim();
      if (t) {
        $3("#sayText").value = "";
        done({ typed: t });
      }
    };
  });
  app.avoid();
  const mine = note.count = (note.count ?? 0) + 1;
  if (!choices.length && !type) app.after(4 + text.length * 0.07).then(() => {
    if (note.count === mine && !stays) note(null);
  });
  return out;
}
async function pretend(text, now) {
  const t = app.table, words = text.split(" ");
  t.signing(true, now());
  await app.practice.until(now() + 0.9);
  for (let i = 1; i <= words.length; i++) {
    t.signed(words.slice(0, i).join(" "), false, now());
    await app.practice.until(now() + 0.42);
  }
  t.signed(text, true, now());
  t.signing(false, now());
}
async function practice() {
  const t = app.table;
  $3("#practice").disabled = true;
  if (!app.film) {
    app.context ??= new AudioContext({ latencyHint: "interactive" });
    await app.context.resume();
    if (!app.out) {
      app.out = app.context.createGain();
      app.out.connect(app.context.destination);
    }
  }
  mood("dinner");
  note("The table is being laid. That takes a moment the first time.", [], false, true);
  const parts = ["bread", "gravy", "pie", "potatoes", "beans", "glass"], more = (k) => {
    app.toLay = { ...app.toLay, [k]: 1 };
  };
  let laid = 0;
  const next = () => {
    if (laid < parts.length) more(parts[laid++]);
  };
  app.listener ??= new Listener(app.folder, { onLook: look, onLoaded: () => {
    next();
    next();
  }, onFail: (e) => console.warn("listener:", e) });
  const p = app.practice = new Practice(app.folder, app.listener);
  p.score = app.score;
  p.clock = () => app.time;
  p.onLaugh = (on) => {
    app.laughing = on;
  };
  await Promise.all([p.load(app.context ?? new OfflineAudioContext(2, 1, 48e3)), app.listener.ready.catch((e) => {
    console.warn(e);
    p.behind = true;
    p.listener = null;
  })]);
  while (laid < parts.length) {
    next();
    await app.after(0.12);
  }
  for (const i of app.people.keys()) {
    more(`seat${i}`);
    await app.after(0.16);
  }
  await app.after(0.9);
  const now = () => app.now;
  app.listener?.forget();
  p.out = app.out;
  p.now = now;
  p.fed = 0;
  app.begin();
  t.clear();
  app.listed?.clear();
  $3("#log").textContent = "";
  let laughs = 0;
  app.onServed = (what) => {
    if (what === "laugh" && ++laughs === 1) note("Everybody laughed. The line that did it is on your plate.");
    if (what === "later") note("They said \u201Cnever mind\u201D. Your plate tells you what it was about.");
  };
  note("Everybody says their name. That is how the page learns the five voices.");
  const hello = p.play("hello", 0);
  for (const e of p.script.hello.events) e.teach = true;
  for (const e of p.script.hello.events) {
    app.asks = e.who;
    await p.until(hello.at + e.to + 0.5);
    if (p.listener) await Promise.race([p.listener.teach(e.who, hello.at + e.from, hello.at + e.to), p.until(hello.at + e.to + 2)]);
    t.belongs(`hello-${hello.at.toFixed(2)}-${e.id}`, e.who, now());
  }
  await p.until(hello.done - 0.3);
  app.asks = null;
  await p.until(hello.done + 0.2);
  note(p.behind ? "The light moves to whoever is speaking. This device is too slow to find that out by itself, so here the light follows the script." : "The light moves to whoever is speaking, and their words are woven into the cloth in front of them.");
  const dinner2 = p.play("dinner", now());
  await p.until(dinner2.done + 2.2);
  const gravy = p.play("gravy", now());
  await p.until(now() + 3.2);
  app.onTap = async () => {
    app.onTap = null;
    p.stop(gravy, now());
    t.floor.paused = true;
    await p.until(now() + 0.35);
    p.play("hold", now());
  };
  const once = async (r) => {
    const over2 = new Promise((done) => {
      app.onSpoken = () => done(true);
      app.onDropped = () => done(false);
    });
    note(null);
    if (r.typed) t.typed(r.typed, now());
    else {
      await pretend(r.chose, now);
      if (t.floor.state === "closing") note("The ring is closing. Tap your plate if you don\u2019t want it said.");
    }
    const said = await over2;
    note(null);
    return said;
  };
  const say = async (r, choices) => {
    while (!await once(r)) r = await note("It wasn\u2019t said. Pick a sentence, or type one.", choices, true);
    return r;
  };
  const yours = await say(await note("Your turn. The practice has no camera, so pick a sentence to sign, or type your own.", [TAKE], true), [TAKE]);
  app.onTap = null;
  p.stop(gravy, now());
  if (yours.chose) {
    const ask = p.play("piano", now() + 0.25, 0, 2.62);
    await p.until(ask.done + 0.3);
    await say(await note("They want to know why. Answer them.", [NOTE], true), [NOTE]);
    const last = p.play("piano", now() + 0.35, 2.62);
    await p.until(last.done + 2.5);
  } else {
    const last = p.play("anything", now() + 0.25);
    await p.until(last.done + 2.5);
  }
  await evening(t);
  app.practice = null;
  app.began = void 0;
  mood("door");
  $3("#practice").disabled = false;
}
async function evening(t) {
  const said = t.lines.filter((l) => l.who !== "sound").length, laughed = t.lines.filter((l) => l.laugh).length, many = (n, one, more) => `${n} ${n === 1 ? one : more}`;
  t.light(null, false);
  t.plate = null;
  app.patternAt = app.now;
  app.pattern = null;
  mood("pattern");
  app.toLay = Object.fromEntries(Object.keys(app.toLay).filter((k) => k !== "talking").map((k) => [k, 0]));
  await note(`That was the evening: ${many(said, "line", "lines")} and ${many(laughed, "laugh", "laughs")}, one stitch for every word. It exists only on this screen.`, ["Shake out the cloth"]);
  note(null);
  app.shaken = app.now;
  await app.after(2.4);
  t.clear();
  app.shaken = void 0;
}
function look(d) {
  const t = app.table;
  if (!app.practice && !app.real || app.practice?.behind) return;
  app.lately = d.look;
  app.ear?.heard(d.look.time, d.look.talk);
  if (app.asks) return;
  t.light(d.look.speaking, d.look.together, d.look.since, d.look.sure);
  const still = d.look.talk.join("").lastIndexOf("0000");
  if (still >= 0) t.paused(d.look.time - (d.look.talk.length - still) / 10);
  const laugh = d.laugh ?? d.ended;
  app.laughing = !!d.laugh && d.laugh.to > d.look.time - 0.7;
  if (laugh) t.laughed(laugh.flare ?? laugh.from, app.now);
  if (app.real) for (const n of d.named) t.noise(n, app.now);
}
async function held() {
  const t = app.table, was = t.floor.text;
  $3("#sayText").value = was;
  const r = await note("Not said yet. You can change it.", ["Let it go"], true);
  note(null);
  if (r.typed) {
    if (r.typed !== was && app.set?.learn) app.call?.correct(r.typed);
    t.floor.text = r.typed;
    t.say(app.now);
  } else {
    t.drop();
    app.onDropped?.();
  }
}
var sheet2 = (id) => {
  const d = $3(id);
  d.querySelector("[data-close]").onclick = () => d.close();
  d.onclick = (e) => {
    if (e.target === d) d.close();
  };
  d.showModal();
  d.scrollTop = 0;
};
$3("#practice").onclick = () => practice().catch((e) => {
  console.error(e);
  note(`Something broke: ${e.message}`);
});
$3("#how").onclick = () => {
  $3("#about").innerHTML ||= ABOUT;
  sheet2("#about");
};
$3("#real").onclick = () => {
  if (!$3("#setup").innerHTML) {
    $3("#setup").innerHTML = SETUP;
    form(app, (set) => dinner(app, set, { mood, note, look, evening }).catch((e) => {
      console.error(e);
      note(`Something broke: ${e.message}`, ["Start again"]).then(() => location.reload());
    }));
  }
  $3("#afterCall").hidden = !app.lastCall;
  sheet2("#setup");
};
if (!window.WebGL2RenderingContext) document.body.toggleAttribute("data-plain", true);
$3("#open").onclick = () => {
  app.listOpen = true;
  app.listed?.clear();
  $3("#log").textContent = "";
  $3("#list").hidden = false;
  $3("#shut").focus();
  app.dirty = 1;
};
$3("#shut").onclick = () => {
  app.listOpen = false;
  $3("#list").hidden = true;
  $3("#open").focus();
};
$3("#sound").onclick = (e) => {
  const on = e.currentTarget.getAttribute("aria-pressed") !== "true";
  e.currentTarget.setAttribute("aria-pressed", on);
  if (app.out) app.out.gain.value = on ? 1 : 0;
};
$3("#leave").onclick = () => app.onLeave ? app.onLeave() : location.reload();
$3("#type").onclick = async () => {
  const r = await note("Type what you want said.", ["Never mind"], true);
  note(null);
  if (r?.typed) app.table.typed(r.typed, app.now);
};
$3("#plate").onclick = () => {
  if (app.table.floor.state === "closing") {
    app.table.hold(app.now);
    held();
  }
};
for (const b of document.querySelectorAll("[data-size]")) b.onclick = () => {
  app.big = Math.min(1.6, Math.max(0.8, app.big + +b.dataset.size));
  store("size", app.big);
  app.resize();
};
addEventListener("keydown", (e) => {
  if (e.key === "Escape" && app.listOpen) $3("#shut").click();
});
document.addEventListener("visibilitychange", () => {
  if (app.practice && app.context) document.hidden ? app.context.suspend() : app.context.resume();
});
Object.assign(app, { look, sit: practice });
app.config = await fetch(`${app.folder}config.json`).then((r) => r.ok ? r.json() : {}).catch(() => ({}));
await app.open();
if (document.body.hasAttribute("data-plain")) app.listOpen = true;
app.toLay = { talking: 1 };
document.body.dataset.ready = "1";
