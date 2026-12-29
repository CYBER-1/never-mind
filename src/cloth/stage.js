// Draws the table. The app says what lies on it and where the lamp should hang, this file does
// the rest. It draws only when something moves.

import { FULL, CLOTH, THING, LIT, INK, RING, BLOCK, WOVEN, STITCH, STITCHED, EYE, LAMP_FAR } from './shaders.js';

const picture = async (url, kind = 'none') => createImageBitmap(await (await fetch(url)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: kind });

// sharper: { name: folder } for things that are to be seen from very near
export async function loadTable(folder, seen = () => {}, sharper = {}) {
  const index = await (await fetch(`${folder}/table.json`)).json(), names = Object.keys(index.things);
  let done = 0;
  const tick = (x) => { seen(++done / (names.length * 2 + 1)); return x; };
  const linen = await picture(`${folder}/linen.webp`).then(tick);
  await Promise.all(names.map(async (name) => {
    const t = index.things[name], from = sharper[name] ?? folder;
    [t.own, t.light] = await Promise.all([picture(`${from}/${name}.webp`).then(tick), picture(`${from}/${name}-light.webp`).then(tick)]);
  }));
  return { ...index, linen };
}

export class Stage {
  constructor(canvas, table) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    if (!gl || !(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))) throw new Error('no table without WebGL 2');
    gl.getExtension('OES_texture_float_linear');
    this.gl = gl; this.canvas = canvas; this.table = table;
    this.programs = {
      cloth: this.program(FULL, CLOTH), thing: this.program(THING, LIT), ink: this.program(THING, INK), ring: this.program(THING, RING),
      woven: this.program(BLOCK, WOVEN), stitch: this.program(STITCH, STITCHED), eye: this.program(FULL, EYE),
    };
    this.square = gl.createVertexArray();
    gl.bindVertexArray(this.square);
    this.corners = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.corners);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.linen = this.texture(table.linen, { repeat: true, mip: true });
    for (const t of Object.values(table.things)) { t.ownTexture = this.texture(t.own); t.lightTexture = this.texture(t.light); t.own.close?.(); t.light.close?.(); }
    this.blocks = new Map();               // canvas → texture, for words and ink
    this.sews = gl.createVertexArray();
    this.sewing = gl.createBuffer();
    gl.bindVertexArray(this.sews);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.corners);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.sewing);
    for (const [i, off] of [[1, 0], [2, 16]]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, off); gl.vertexAttribDivisor(i, 1); }
    gl.bindVertexArray(null);
  }

  program(vertex, fragment) {
    const { gl } = this, p = gl.createProgram();
    for (const [kind, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const s = gl.createShader(kind);
      gl.shaderSource(s, text); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) + text.slice(0, 200));
      gl.attachShader(p, s);
    }
    ['at', 'ends', 'tint'].forEach((name, i) => gl.bindAttribLocation(p, i, name));
    gl.linkProgram(p);
    const at = {};
    for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const u = gl.getActiveUniform(p, i), name = u.name.replace('[0]', ''); at[name] = { where: gl.getUniformLocation(p, u.name), type: u.type }; }
    return { p, at };
  }

  use(name, values) {
    const { gl } = this, { p, at } = this.programs[name];
    gl.useProgram(p);
    let unit = 0;
    for (const [k, v] of Object.entries(values)) {
      const u = at[k];
      if (!u) continue;
      if (u.type === gl.SAMPLER_2D) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, v); gl.uniform1i(u.where, unit++); }
      else if (u.type === gl.FLOAT) (Array.isArray(v) ? gl.uniform1fv(u.where, v) : gl.uniform1f(u.where, v));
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
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    if (mip) gl.generateMipmap(gl.TEXTURE_2D);
    return t;
  }

  // The words are drawn into small canvases (see words.js). A canvas goes to the chip again only when it changed.
  block(source) {
    const { gl } = this;
    let b = this.blocks.get(source.canvas);
    if (!b) this.blocks.set(source.canvas, (b = { texture: gl.createTexture(), version: -1 }));
    b.used = this.frame;
    if (b.version !== source.version) {
      gl.bindTexture(gl.TEXTURE_2D, b.texture);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source.canvas);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.generateMipmap(gl.TEXTURE_2D);
      b.version = source.version;
    }
    return b.texture;
  }

  resize(width, height, dot) {
    const { gl, canvas } = this, w = Math.max(1, Math.round(width * dot)), h = Math.max(1, Math.round(height * dot));
    if (canvas.width === w && canvas.height === h && this.targets) return;
    canvas.width = w; canvas.height = h;
    this.view = [width, height];
    for (const t of Object.values(this.targets ?? {})) { gl.deleteFramebuffer(t.frame); t.textures.forEach((x) => gl.deleteTexture(x)); }
    const target = (count, format, type) => {
      const frame = gl.createFramebuffer(), textures = [];
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
      for (let i = 0; i < count; i++) {
        const t = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texImage2D(gl.TEXTURE_2D, 0, format, w, h, 0, gl.RGBA, type, null);
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0);
        textures.push(t);
      }
      gl.drawBuffers(textures.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
      return { frame, textures };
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
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (scene.stitches?.length) {
      gl.bindVertexArray(this.sews);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.sewing);
      gl.bufferData(gl.ARRAY_BUFFER, scene.stitches, gl.DYNAMIC_DRAW);
      this.use('stitch', { uView: view, uCamera: camera, uThick: scene.thick || 1.55 });
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, scene.stitches.length / 8);
      gl.bindVertexArray(this.square);
    }
    for (const w of scene.words) {
      if (w.there <= 0.004) continue;
      this.use('woven', { uBlock: this.block(w.block), uView: view, uCamera: camera, uBox: [w.x, w.y, w.w, w.h], uTurn: [Math.cos(w.turn ?? 0), Math.sin(w.turn ?? 0)], uColour: w.colour, uThere: w.there, uThread: scene.thread });
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.targets.light.frame);
    gl.disable(gl.BLEND);
    const second = scene.second ?? [0, 0, 0], all = { uView: view, uCamera: camera, uMiddle: middle, uScale: scale, uLamp: lamp, uSecond: second, uReach: reach };
    this.use('cloth', { ...all, uDot: [camera[2] / this.canvas.width, camera[2] / this.canvas.height], uThread: scene.thread, uDye: scene.dye, uWave: scene.wave ?? [0, 0, 0, 0], uShiver: scene.shiver ?? [0, 0], uLinen: this.linen, uWords: this.targets.words.textures[0] });
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    gl.enable(gl.BLEND);
    const lay = (list) => {
      gl.blendFunc(gl.ONE, gl.SRC_ALPHA);
      for (const t of list) {
        const kind = this.table.things[t.name];
        if (!kind || t.there <= 0.004) continue;
        const k = t.size ?? 1, turn = t.turn ?? 0;
        this.use('thing', { ...all, uOwn: kind.ownTexture, uLight: kind.lightTexture, uSize: [kind.wide * k, kind.high * k], uPlace: [t.x, t.y], uTurn: [Math.cos(turn), Math.sin(turn)],
          uMix: this.mix([t.x, t.y], turn, lamp), uMixSecond: this.mix([t.x, t.y], turn, second), uCrop: t.crop ?? [-1, 2], uThere: t.there ?? 1, uMost: this.table.most, uMostLight: this.table.mostLight });
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    };
    lay(scene.things.filter((t) => !t.above));
    gl.blendFunc(gl.ZERO, gl.SRC_COLOR);
    for (const i of scene.ink ?? []) {
      if (i.there <= 0.004) continue;
      this.use('ink', { ...all, uInk: this.block(i.block), uSize: [i.wide, i.high], uPlace: [i.x, i.y], uTurn: [Math.cos(i.turn ?? 0), Math.sin(i.turn ?? 0)], uThere: i.there });
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.blendFunc(gl.ONE, gl.SRC_ALPHA);
    for (const r of scene.rings ?? []) {
      if (r.strength <= 0.004) continue;
      const size = (r.radius + r.width * 6) * 2;
      this.use('ring', { ...all, uLamp: [r.x, r.y, 0], uSize: [size, size], uPlace: [r.x, r.y], uTurn: [1, 0], uRing: [r.radius, r.width, r.part ?? 1.01, r.strength], uColour: r.colour });
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    lay(scene.things.filter((t) => t.above));

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.disable(gl.BLEND);
    this.use('eye', { uByLamp: this.targets.light.textures[0], uByDusk: this.targets.light.textures[1], uWarm: scene.warm, uCool: scene.dusk, uView: view, uSeed: 0.5 });
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    for (const [c, b] of this.blocks) if (this.frame - b.used > 240) { gl.deleteTexture(b.texture); this.blocks.delete(c); }
  }
}
