// The Willamette through Portland, drawn with plain WebGL2. The caller says how far up the river
// the boat is and where to look; this draws it.
import { loadWorld, clamp, lerp, rest } from './world.js';
import { boat, buoy, submarine } from './boats.js';
import { treeArt, buoyArt, waveArt, noiseArt } from './art.js';
import * as programs from './shaders.js';

export { clamp, lerp, smooth } from './world.js';

const { sin, cos, tan, PI, min, max, hypot, round } = Math;
const from = (azimuth, up) => {
  const [a, e] = [(azimuth * PI) / 180, (up * PI) / 180];
  return [sin(a) * cos(e), sin(e), -cos(a) * cos(e)];
};

// One night on the river, by bridge: 0 is before the first, 1 to 12 the bridges, 13 past the last.
const LIGHT = [
  { at: 0, zenith: [0.04, 0.1, 0.26], horizon: [0.2, 0.2, 0.33], band: [0.6, 0.25, 0.13], sunDir: from(285, 0.5), sunColor: [1, 0.42, 0.16], keyDir: from(275, 14), keyColor: [0.5, 0.26, 0.17], ambient: [0.34, 0.36, 0.5], night: 0.5, stars: 0.05, haze: 0.00006, exposure: 1.3 },
  { at: 2, zenith: [0.035, 0.075, 0.2], horizon: [0.13, 0.12, 0.23], band: [0.24, 0.085, 0.08], sunDir: from(285, -3), sunColor: [0.7, 0.25, 0.1], keyDir: from(270, 30), keyColor: [0.12, 0.09, 0.12], ambient: [0.2, 0.23, 0.36], night: 0.75, stars: 0.25, haze: 0.00007, exposure: 1.45 },
  { at: 4, zenith: [0.012, 0.028, 0.085], horizon: [0.06, 0.07, 0.14], band: [0.02, 0.01, 0.03], sunDir: from(285, -8), sunColor: [0.12, 0.05, 0.04], keyDir: from(165, 30), keyColor: [0.05, 0.06, 0.09], ambient: [0.075, 0.1, 0.18], night: 1, stars: 0.8, haze: 0.00007, exposure: 1.6 },
  { at: 8, zenith: [0.007, 0.017, 0.052], horizon: [0.032, 0.04, 0.08], band: [0, 0, 0], sunDir: from(128, -10), sunColor: [0.02, 0.012, 0.01], keyDir: from(165, 30), keyColor: [0.07, 0.085, 0.12], ambient: [0.055, 0.075, 0.135], night: 1, stars: 1, haze: 0.00007, exposure: 1.7 },
  { at: 10.6, zenith: [0.022, 0.05, 0.14], horizon: [0.14, 0.12, 0.2], band: [0.05, 0.02, 0.05], sunDir: from(126, -4), sunColor: [0.6, 0.2, 0.09], keyDir: from(140, 25), keyColor: [0.1, 0.08, 0.1], ambient: [0.13, 0.16, 0.27], night: 0.9, stars: 0.35, haze: 0.00008, exposure: 1.5 },
  { at: 12, zenith: [0.1, 0.2, 0.42], horizon: [0.62, 0.4, 0.34], band: [0.1, 0.06, 0.12], sunDir: from(129, 1.6), sunColor: [1.3, 0.56, 0.2], keyDir: from(129, 8), keyColor: [0.9, 0.48, 0.26], ambient: [0.36, 0.42, 0.58], night: 0.35, stars: 0, haze: 0.00013, exposure: 1.15 },
  { at: 13, zenith: [0.25, 0.4, 0.62], horizon: [0.95, 0.78, 0.68], band: [0.05, 0.05, 0.1], sunDir: from(131, 5), sunColor: [1.4, 0.85, 0.5], keyDir: from(131, 12), keyColor: [1.2, 0.8, 0.55], ambient: [0.6, 0.66, 0.78], night: 0.05, stars: 0, haze: 0.0004, exposure: 1.1 },
];
function lightAt(place) {
  let i = 1;
  while (i < LIGHT.length - 1 && LIGHT[i].at < place) i++;
  const [a, b] = [LIGHT[i - 1], LIGHT[i]];
  const t = clamp((place - a.at) / (b.at - a.at));
  return Object.fromEntries(Object.keys(a).map(k => [k, Array.isArray(a[k]) ? a[k].map((v, n) => lerp(v, b[k][n], t)) : lerp(a[k], b[k], t)]));
}

// Returns null where the scene can't run, and the page keeps its plain look.
export async function openRiver(canvas, names, spots) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
  if (!gl || typeof DecompressionStream === 'undefined') return null;
  const float = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
  if (!float) return null;
  gl.getExtension('OES_texture_float_linear');
  const small = min(screen.width, screen.height) < 700;
  const [world, labels, mountain] = await Promise.all([
    loadWorld(small ? 9 : 6),
    buoyArt(names),
    mountHood(),
  ]);

  // --- Programs, textures and meshes ---
  const compile = ([v, f]) => {
    const id = gl.createProgram();
    for (const [type, text] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      gl.attachShader(id, shader);
    }
    gl.linkProgram(id);
    return id;
  };
  const made = Object.fromEntries(Object.entries(programs).map(([name, text]) => [name, { id: compile(text) }]));
  for (const [name, p] of Object.entries(made)) {
    if (!gl.getProgramParameter(p.id, gl.LINK_STATUS)) {
      const logs = gl.getAttachedShaders(p.id).map(s => gl.getShaderInfoLog(s)).join(' ');
      throw new Error(`${name}: ${gl.getProgramInfoLog(p.id)} ${logs}`);
    }
    p.at = {};
    for (let i = gl.getProgramParameter(p.id, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) {
      const u = gl.getActiveUniform(p.id, i);
      p.at[u.name] = [gl.getUniformLocation(p.id, u.name), u.type];
    }
  }
  const setters = {
    [gl.FLOAT]: 'uniform1f', [gl.FLOAT_VEC2]: 'uniform2fv', [gl.FLOAT_VEC3]: 'uniform3fv', [gl.FLOAT_VEC4]: 'uniform4fv',
  };
  let program;
  const set = values => {
    for (const [name, value] of Object.entries(values)) {
      const u = program.at[name];
      if (!u) continue;
      if (u[1] === gl.FLOAT_MAT4) gl.uniformMatrix4fv(u[0], false, value);
      else gl[setters[u[1]]](u[0], value);
    }
  };
  const use = (p, values, textures = {}) => {
    program = p;
    gl.useProgram(p.id);
    set(values);
    let unit = 0;
    for (const [name, texture] of Object.entries(textures)) {
      if (!p.at[name]) continue;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniform1i(p.at[name][0], unit++);
    }
  };

  const sharp = gl.getExtension('EXT_texture_filter_anisotropic');
  const texture = (upload, { wrap = gl.CLAMP_TO_EDGE, mips = true, filter = gl.LINEAR } = {}) => {
    const id = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, id);
    upload();
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : filter);
    if (mips) gl.generateMipmap(gl.TEXTURE_2D);
    if (mips && sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    return id;
  };
  const bytes = (data, w, h = w) => () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  const floats = (data, w, h) => () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, w, h, 0, gl.RED, gl.FLOAT, data);
  const picture = image => () => {
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  };
  await rest();
  const { land, ground } = world;
  const noise = noiseArt();
  await rest();
  const waves = waveArt();
  await rest();
  const trees = await treeArt();
  const plain = { mips: false, filter: gl.NEAREST };
  const pics = {
    heights: texture(floats(land.heights, land.cols, land.rows), plain),
    ground: texture(bytes(new Uint8Array(ground.pixels.buffer), ground.wide, ground.tall)),
    noise: texture(bytes(noise, 256), { wrap: gl.REPEAT }),
    waves: texture(bytes(waves, 256), { wrap: gl.REPEAT }),
    art: texture(picture(trees)),
    labels: texture(picture(labels)),
  };
  await rest();
  const peak = mountain && texture(floats(mountain, 200, 200), plain);

  // Each entry is [buffer data, sizes of its attributes, 1 if it steps per instance].
  const mesh = (parts, index) => {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    let slot = 0;
    for (const [data, sizes, step = 0] of parts) {
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      const stride = sizes.reduce((a, b) => a + b);
      let offset = 0;
      for (const size of sizes) {
        gl.enableVertexAttribArray(slot);
        gl.vertexAttribPointer(slot, size, gl.FLOAT, false, stride * 4, offset * 4);
        gl.vertexAttribDivisor(slot++, step);
        offset += size;
      }
    }
    if (index) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
    }
    gl.bindVertexArray(null);
    return vao;
  };
  const CHUNK = 16;
  const [chunkGrid, chunkFaces] = [[], []];
  for (let r = 0; r <= CHUNK; r++) for (let c = 0; c <= CHUNK; c++) {
    chunkGrid.push(c, r);
    const k = r * (CHUNK + 1) + c;
    if (r < CHUNK && c < CHUNK) chunkFaces.push(k, k + CHUNK + 1, k + 1, k + 1, k + CHUNK + 1, k + CHUNK + 2);
  }
  const tiles = [];
  for (let r = -4; r * CHUNK < land.rows + 4 * CHUNK; r++) for (let c = -2; c * CHUNK < land.cols + 12 * CHUNK; c++) tiles.push([c * CHUNK, r * CHUNK]);
  const cube = [];
  for (const axis of [0, 1, 2]) for (const way of [-1, 1]) for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [-1, 1], [1, -1], [1, 1]]) {
    const p = [];
    p[axis] = way / 2;
    p[(axis + 1) % 3] = a / 2;
    p[(axis + 2) % 3] = b / 2;
    cube.push(...p, ...[0, 1, 2].map(i => (i === axis ? way : 0)));
  }
  const cubeData = new Float32Array(cube);
  const steel = list => ({ count: list.length, vao: mesh([[cubeData, [3, 3]], [new Float32Array(list.flat()), [3, 3, 2, 4], 1]]) });
  const roll = i => (sin(i * 127.1) * 43758.5453) % 1 + (sin(i * 127.1) < 0 ? 1 : 0);
  const spans = [...world.bridges, ...world.ships].map(b => {
    const reach = b.beams.reduce((m, q) => max(m, hypot(q[0] - b.x, q[2] - b.z)), 0);
    return { ...steel(b.beams), x: b.x, z: b.z, reach, axis: b.axis };
  });
  const towers = steel(world.towers);
  const cars = world.bridges.flatMap((b, n) => b.traffic.flatMap(([p, q, ...road], lane) => {
    const count = round(hypot(q[0] - p[0], q[2] - p[2]) / 52);
    return Array.from({ length: count }, (_, i) => [...p, ...q, (i + roll(i + lane * 31 + n * 97) * 0.8) / count, 13 + roll(lane + n * 7) * 8, ...road]).flat();
  }));
  await rest();
  const boatMesh = boat();
  await rest();
  const buoyMesh = buoy();
  const subMesh = submarine();
  await rest();
  const all = {
    land: mesh([[new Float32Array(chunkGrid), [2]]], new Uint16Array(chunkFaces)),
    bank: mesh([[world.bank, [3, 4]]]),
    building: mesh([[world.walls, [3, 2, 4]]], world.faces),
    tree: mesh([[world.trees, [4, 4], 1]]),
    lamp: mesh([[world.lamps, [3, 4]]]),
    car: mesh([[new Float32Array(cars), [3, 3, 2, 3]]]),
    water: mesh([[new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), [2]]]),
    boat: mesh([[boatMesh, [3, 3, 3]]]),
    buoy: mesh([[buoyMesh, [3, 3, 3]]]),
    sub: mesh([[subMesh, [3, 3, 3]]]),
    none: gl.createVertexArray(),
  };
  // The land's tiles change every frame, so they get their own buffer.
  const tileBuffer = gl.createBuffer();
  gl.bindVertexArray(all.land);
  gl.bindBuffer(gl.ARRAY_BUFFER, tileBuffer);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
  gl.vertexAttribDivisor(1, 1);
  gl.bindVertexArray(null);
  const count = { bank: world.bank.length / 7, tree: world.trees.length / 8, lamp: world.lamps.length / 7, car: cars.length / 11, boat: boatMesh.length / 9, buoy: buoyMesh.length / 9, sub: subMesh.length / 9 };

  // --- Buffers to draw into ---
  let scale = min(devicePixelRatio || 1, small ? 1.5 : 1.5);
  let targets = null;
  const samples = min(4, max(0, ...(gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES) || [0])));
  const hdr = (w, h, mips) => {
    const tex = texture(() => gl.texStorage2D(gl.TEXTURE_2D, mips ? 4 : 1, gl.RGBA16F, w, h), { mips: false });
    if (mips) gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const frame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, frame, w, h, extra: [] };
  };
  const buffer = (t, format, point, many) => {
    const id = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, id);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, many, format, t.w, t.h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, point, gl.RENDERBUFFER, id);
    t.extra.push(id);
  };
  function size() {
    const w = max(2, round(canvas.clientWidth * scale));
    const h = max(2, round(canvas.clientHeight * scale));
    if (targets?.w === w && targets.h === h) return;
    if (targets) for (const t of [targets.main, targets.many, targets.mirror, ...targets.glow]) {
      if (t.tex) gl.deleteTexture(t.tex);
      gl.deleteFramebuffer(t.frame);
      t.extra.forEach(r => gl.deleteRenderbuffer(r));
    }
    canvas.width = w;
    canvas.height = h;
    const main = hdr(w, h);
    const many = { frame: gl.createFramebuffer(), w, h, extra: [] };
    gl.bindFramebuffer(gl.FRAMEBUFFER, many.frame);
    buffer(many, gl.RGBA16F, gl.COLOR_ATTACHMENT0, samples);
    buffer(many, gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT, samples);
    const part = small ? 0.5 : 0.6;
    const mirror = hdr(round(w * part), round(h * part), true);
    buffer(mirror, gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT, 0);
    const glow = [];
    for (let i = 1; i <= 6; i++) glow.push(hdr(max(2, w >> i), max(2, h >> i)));
    targets = { w, h, main, many, mirror, glow };
  }

  // --- One picture ---
  const matrix = (eye, right, ahead, lens, near, far, flip) => {
    const up = [right[1] * ahead[2] - right[2] * ahead[1], right[2] * ahead[0] - right[0] * ahead[2], right[0] * ahead[1] - right[1] * ahead[0]];
    const rows = [right.map(v => v / lens[0]), up.map(v => v / lens[1]), ahead];
    const [a, b] = [(far + near) / (far - near), (-2 * far * near) / (far - near)];
    const m = new Float32Array(16);
    for (let c = 0; c < 3; c++) {
      const s = c === 1 ? flip : 1;
      m[c * 4] = rows[0][c] * s;
      m[c * 4 + 1] = rows[1][c] * s;
      m[c * 4 + 2] = rows[2][c] * a * s;
      m[c * 4 + 3] = rows[2][c] * s;
    }
    const dot = r => -(r[0] * eye[0] + r[1] * eye[1] + r[2] * eye[2]);
    m[12] = dot(rows[0]);
    m[13] = dot(rows[1]);
    m[14] = dot(rows[2]) * a + b;
    m[15] = dot(rows[2]);
    return m;
  };

  // s: metres up the river. place: which bridge, for the light. yaw and pitch: where we look, in
  // radians. high: eye height. ride: true to sit in the boat. speed: 0 to 1.
  function draw({ s, place, time, yaw = 0, pitch = 0, high = 1.85, aside = 0, ride = true, speed = 0, view = 48 }) {
    size();
    const { w, h } = targets;
    const wide = w / h;
    const [px, pz] = world.wayAt(s);
    const head = world.headAt(s);
    const bob = ride ? sin(time * 1.1) * 0.035 + sin(time * 1.9 + 1) * 0.02 : 0;
    const eye = [px - head[1] * aside, high + bob, pz + head[0] * aside];
    const tilt = pitch + (ride ? sin(time * 0.9) * 0.004 - speed * 0.012 : 0);
    const roll_ = ride ? sin(time * 0.7) * 0.006 : 0;
    const flat = [head[0] * cos(yaw) - head[1] * sin(yaw), head[1] * cos(yaw) + head[0] * sin(yaw)];
    const ahead = [flat[0] * cos(tilt), sin(tilt), flat[1] * cos(tilt)];
    let right = [-flat[1], 0, flat[0]];
    const up = [right[1] * ahead[2] - right[2] * ahead[1], right[2] * ahead[0] - right[0] * ahead[2], right[0] * ahead[1] - right[1] * ahead[0]];
    right = right.map((v, i) => v * cos(roll_) + up[i] * sin(roll_));
    const tall = tan((view * PI) / 360);
    const lens = [tall * wide, tall];
    const light = lightAt(place);
    const moonDir = from(176, 12.5);
    const base = { ...light, moonDir, right, ahead, lens, time };

    // What is near enough, and in front of us.
    const seen = (x, z, reach, far) => {
      const [dx, dz] = [x - eye[0], z - eye[2]];
      return dx * flat[0] + dz * flat[1] > -reach && hypot(dx, dz) - reach < far;
    };
    const span = CHUNK * land.step;
    const shown = tiles.filter(([c, r]) => seen(land.x + c * land.step + span / 2, land.z + r * land.step + span / 2, span * 0.75, 8200));
    gl.bindBuffer(gl.ARRAY_BUFFER, tileBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(shown.flat()), gl.DYNAMIC_DRAW);
    const near = spans.filter(b => seen(b.x, b.z, b.reach, 5200));
    const first = world.marks.find(m => m[0] > eye[2] - 4200)[1];
    const last = world.marks.find(m => m[0] > eye[2] + 5200)[1];
    const map = [land.x, land.z, land.step, ground.cell];

    const pass = (target, flip) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.frame);
      gl.viewport(0, 0, target.w, target.h);
      gl.depthMask(true);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      const at = [eye[0], eye[1] * flip, eye[2]];
      const common = { ...base, eye: at, mirror: flip, screen: [target.w, target.h], view: matrix(eye, right, ahead, lens, 0.4, 15000, flip) };
      gl.disable(gl.DEPTH_TEST);
      gl.bindVertexArray(all.none);
      use(made.sky, common, pics);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.DEPTH_TEST);
      if (peak) {
        const grid = small ? 66 : 99;
        use(made.hood, { ...common, grid, from: [75770 - eye[0], 0, 16600 - eye[2]], view: matrix([0, 0, 0], right, ahead, lens, 1000, 200000, 1) }, { heights: peak, noise: pics.noise });
        gl.drawArrays(gl.TRIANGLES, 0, grid * grid * 6);
        gl.clear(gl.DEPTH_BUFFER_BIT);
      }
      gl.bindVertexArray(all.building);
      use(made.building, common, pics);
      gl.drawElements(gl.TRIANGLES, last - first, gl.UNSIGNED_INT, first * 4);
      gl.bindVertexArray(all.bank);
      use(made.bank, common, pics);
      gl.drawArrays(gl.TRIANGLES, 0, count.bank);
      gl.bindVertexArray(all.land);
      use(made.land, { ...common, map, size: [land.cols, land.rows], pictured: [ground.wide, ground.tall] }, pics);
      gl.drawElementsInstanced(gl.TRIANGLES, chunkFaces.length, gl.UNSIGNED_SHORT, 0, shown.length);
      if (flip > 0 && samples) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      use(made.beam, common, pics);
      for (const b of near) {
        set({ axis: b.axis });
        gl.bindVertexArray(b.vao);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, b.count);
      }
      set({ axis: [1, 0] });
      gl.bindVertexArray(towers.vao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, towers.count);
      gl.bindVertexArray(all.tree);
      use(made.tree, common, pics);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count.tree);
      gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);

      const lamp = [eye[0], 1.5, eye[2]];
      use(made.solid, { ...common, lamp }, pics);
      gl.bindVertexArray(all.buoy);
      buoys.forEach((b, i) => {
        if (!seen(b.x, b.z, 3, 1500)) return;
        const [a, c] = [sin(time * 1.05 + i * 2) * 0.045, cos(time * 0.83 + i) * 0.04];
        const y = sin(time * 1.2 + i) * 0.05;
        const [f, g] = b.face;
        const flash = (time * 0.4 + i * 0.37) % 1 < 0.14 ? 1 : 0.06;
        set({ label: i, blink: flash, place: new Float32Array([g, c, -f, 0, a, 1, -c, 0, f, -a, g, 0, b.x, y, b.z, 1]) });
        gl.drawArrays(gl.TRIANGLES, 0, count.buoy);
      });
      const sub = world.ships.find(q => q.name === 'USS Blueback');
      if (seen(sub.x, sub.z, 40, 2500)) {
        const [u, w] = sub.axis;
        set({ label: 0, blink: 0, place: new Float32Array([u, 0, w, 0, 0, 1, 0, 0, -w, 0, u, 0, sub.x, 0, sub.z, 1]) });
        gl.bindVertexArray(all.sub);
        gl.drawArrays(gl.TRIANGLES, 0, count.sub);
      }
      if (flip > 0) {
        gl.bindVertexArray(all.water);
        use(made.water, { ...common, boat: [eye[0], eye[2], ...head], speed: ride ? speed : 0, taps: small ? 5 : 9 }, { ...pics, seen: targets.mirror.tex });
        if (!ride) set({ boat: [1e6, 1e6, 1, 0] });
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      // Lights add to what is behind them.
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.depthMask(false);
      gl.bindVertexArray(all.lamp);
      use(made.lamp, common);
      gl.drawArrays(gl.POINTS, 0, count.lamp);
      gl.bindVertexArray(all.car);
      use(made.car, common);
      gl.drawArrays(gl.POINTS, 0, count.car);
      gl.disable(gl.BLEND);
      gl.depthMask(true);
      if (flip > 0 && ride) {
        const nose = speed * 0.05 + sin(time * 1.1 - 0.5) * 0.008;
        const [f, g] = head;
        use(made.solid, { ...common, lamp, label: 0, blink: 0, place: new Float32Array([-g, roll_ * 2, f, 0, 0, 1, 0, 0, f, nose, g, 0, px, bob * 1.5, pz, 1]) }, pics);
        gl.bindVertexArray(all.boat);
        gl.drawArrays(gl.TRIANGLES, 0, count.boat);
      }
    };
    pass(targets.mirror, -1);
    gl.bindTexture(gl.TEXTURE_2D, targets.mirror.tex);
    gl.generateMipmap(gl.TEXTURE_2D);
    pass(targets.many, 1);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, targets.many.frame);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, targets.main.frame);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);

    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(all.none);
    const paint = (target, p, values, textures) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target?.frame || null);
      gl.viewport(0, 0, target?.w || w, target?.h || h);
      use(p, values, textures);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const { glow } = targets;
    glow.forEach((t, i) => {
      const past = i ? glow[i - 1] : targets.main;
      paint(t, made.shrink, { step_: [1 / past.w, 1 / past.h], first: i ? 0 : 1 }, { from: past.tex });
    });
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = glow.length - 1; i > 0; i--) {
      paint(glow[i - 1], made.grow, { step_: [1 / glow[i].w, 1 / glow[i].h], gain: 0.85 }, { from: glow[i].tex });
    }
    gl.disable(gl.BLEND);
    paint(null, made.film, { exposure: light.exposure, time: time % 10 }, { from: targets.main.tex, glow: glow[0].tex });
  }

  // Each buoy floats just ahead of where the boat stops, a little to the right.
  const AHEAD = 11;
  const buoys = spots.map(spot => {
    const stop = world.stops[spot - 1];
    const s = stop + AHEAD;
    const [x, z] = world.wayAt(s);
    const [hx, hz] = world.headAt(s);
    const at = world.wayAt(stop);
    const [bx, bz] = [x - hz * 2.7, z + hx * 2.7];
    const long = hypot(at[0] - bx, at[1] - bz);
    return { x: bx, z: bz, face: [(at[0] - bx) / long, (at[1] - bz) / long] };
  });

  return {
    draw,
    stops: world.stops,
    end: world.end,
    bridges: world.bridges,
    trees: count.tree,
    // One step less detail, for machines that can't keep up.
    // Says whether there was any left to give.
    ease(by) {
      const before = scale;
      scale = max(min(0.6, before), scale * by);
      return scale < before;
    },
  };
}

async function mountHood() {
  try {
    const image = new Image();
    image.src = '/img/mount-hood.png';
    await image.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: 200, height: 200 });
    const pen = canvas.getContext('2d', { willReadFrequently: true });
    pen.drawImage(image, 0, 0);
    const { data } = pen.getImageData(0, 0, 200, 200);
    return Float32Array.from({ length: 40000 }, (_, i) => lerp(633, 3415, (data[i * 4] * 256 + data[i * 4 + 1]) / 65535));
  } catch {
    return null;
  }
}
