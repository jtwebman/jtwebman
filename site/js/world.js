// Turns the packed map of Portland into things to draw: land, banks, buildings, lamps, and one
// tree for every GitHub contribution. Metres: x east, y up from the river, z south.
import { firstDay, counts as packed } from './contributions.js';
import { BRIDGES, build, landmarks } from './bridges.js';
import { SHIPS } from './ships.js';

const counts = (typeof packed === 'string' ? packed.split(' ') : packed).map(Number);
const DAY_MS = 864e5;
const start = Date.parse(`${firstDay}T00:00:00Z`);
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = t => t * t * (3 - 2 * t);
// How far before each bridge the boat stops, so the whole bridge fits the view.
const STAND = [330, 250, 330, 175, 165, 150, 160, 175, 210, 270, 215, 200];
// A breath between slow jobs, so the page keeps scrolling while the river gets ready.
export const rest = () => new Promise(done => setTimeout(done));

export function dice(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export async function loadWorld(cell) {
  const reply = await fetch('/data/portland.bin');
  if (!reply.ok) throw new Error('no map');
  const raw = await new Response(reply.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const numbers = new Int16Array(raw);
  let at = 0;
  const get = () => numbers[at++];
  const line = () => {
    let [x, z] = [0, 0];
    return Array.from({ length: get() }, () => [(x += get()) / 2, (z += get()) / 2]);
  };
  const list = each => Array.from({ length: get() }, each);
  const way = line();
  const water = list(() => (get(), line()));
  const woods = list(line);
  const parks = list(line);
  const streets = list(() => ({ rank: get(), line: line() }));
  const buildings = list(() => ({ height: get() / 4, ring: line() }));
  const docks = list(() => ({ y: get() / 4, wide: get() / 2, line: line() }));
  const land = { x: get(), z: get(), step: get(), cols: get(), rows: get() };
  land.heights = new Float32Array(land.cols * land.rows);
  for (let r = 0, k = 0; r < land.rows; r++) {
    for (let c = 0, h = 0; c < land.cols; c++) land.heights[k++] = (h = c ? h + get() : get()) / 4;
  }
  const heightAt = (x, z) => {
    const fx = clamp((x - land.x) / land.step, 0, land.cols - 1.001);
    const fz = clamp((z - land.z) / land.step, 0, land.rows - 1.001);
    const [c, r] = [fx | 0, fz | 0];
    const k = r * land.cols + c;
    const h = land.heights;
    return lerp(lerp(h[k], h[k + 1], fx - c), lerp(h[k + land.cols], h[k + land.cols + 1], fx - c), fz - r);
  };
  await rest();

  // --- A picture of the ground: red is water, green is woods and parks, blue is streets and buildings ---
  const wide = Math.ceil(((land.cols - 1) * land.step) / cell);
  const tall = Math.ceil(((land.rows - 1) * land.step) / cell);
  const canvas = Object.assign(document.createElement('canvas'), { width: wide, height: tall });
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  pen.fillStyle = '#000';
  pen.fillRect(0, 0, wide, tall);
  pen.globalCompositeOperation = 'lighten';
  pen.scale(1 / cell, 1 / cell);
  pen.translate(-land.x, -land.z);
  const trace = points => points.forEach(([x, z], i) => (i ? pen.lineTo(x, z) : pen.moveTo(x, z)));
  const fill = (rings, color) => {
    pen.beginPath();
    rings.forEach(ring => (trace(ring), pen.closePath()));
    pen.fillStyle = color;
    pen.fill('evenodd');
  };
  parks.forEach(ring => fill([ring], '#007000'));
  woods.forEach(ring => fill([ring], '#00ff00'));
  [26, 17, 12, 8].forEach((size, rank) => {
    pen.beginPath();
    streets.forEach(s => s.rank === rank && trace(s.line));
    pen.lineWidth = size;
    pen.strokeStyle = '#000080';
    pen.stroke();
  });
  buildings.forEach(b => fill([b.ring], '#0000ff'));
  fill(water, '#ff0000');
  const pixels = pen.getImageData(0, 0, wide, tall).data;
  const ground = { wide, tall, cell, pixels };
  const look = (x, z) => {
    const [c, r] = [((x - land.x) / cell) | 0, ((z - land.z) / cell) | 0];
    return c < 0 || r < 0 || c >= wide || r >= tall ? -1 : (r * wide + c) * 4;
  };
  const wet = (x, z) => pixels[look(x, z)] > 90;
  await rest();

  // --- The boat's way ----------------------------------------------------------------------------------
  const STEP = 25;
  const end = (way.length - 3) * STEP;
  const wayAt = s => {
    const f = clamp(s / STEP, 1, way.length - 3);
    const i = f | 0;
    const t = f - i;
    const [a, b, c, d] = [way[i - 1], way[i], way[i + 1], way[i + 2]];
    const mix = k => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3);
    return [mix(0), mix(1)];
  };
  const headAt = s => {
    const [a, b] = [wayAt(s - 30), wayAt(s + 30)];
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / long, (b[1] - a[1]) / long];
  };
  const bridges = BRIDGES.map(b => ({ ...build(b, heightAt), name: b[0], year: b[5] }));
  bridges.forEach(b => {
    let near = 1e9;
    way.forEach(([x, z], i) => {
      const d = Math.hypot(x - b.x, z - b.z);
      if (d < near) [near, b.s] = [d, i * STEP];
    });
  });
  const ships = SHIPS.map(ship => ({ ...build(ship, heightAt), name: ship[0] }));
  const stops = bridges.map((b, i) => b.s - STAND[i]);
  // The trees run up the river from today back through the year. Most of them stand in the forests to
  // the north, and few downtown. Each pin is a share of the trees, and how far up the river they reach.
  const pins = [[0, STEP], [0.66, bridges[2].s], [0.78, bridges[4].s], [0.86, bridges[9].s], [1, end]];
  const upTo = share => {
    let i = 1;
    while (i < pins.length - 1 && share > pins[i][0]) i++;
    const [a, b] = [pins[i - 1], pins[i]];
    return lerp(a[1], b[1], clamp((share - a[0]) / (b[0] - a[0])));
  };
  const total = counts.reduce((a, b) => a + b);

  // --- Trees: exactly one per contribution ------------------------------------------------------------------
  const roll = dice(1986);
  const trees = [];
  let left = total;
  for (const [day, count] of counts.entries()) {
    if (day % 12 === 0) await rest();
    const month = new Date(start + day * DAY_MS).getUTCMonth() + new Date(start + day * DAY_MS).getUTCDate() / 31;
    for (let n = 0; n < count; n++) {
      let spot;
      for (let tries = 0; ; tries++) {
        const s = upTo((left - n) / total) + (roll() - 0.5) * (60 + tries * 4);
        const [x, z] = wayAt(s);
        const [hx, hz] = headAt(s);
        const out = (roll() < 0.5 ? -1 : 1) * (90 + roll() ** 1.5 * 1500);
        const [px, pz] = [x - hz * out, z + hx * out];
        const k = look(px, pz);
        if (k < 0 || pixels[k] > 20 || pixels[k + 2] > 30 || wet(px + 7, pz) || wet(px - 7, pz) || wet(px, pz + 7) || wet(px, pz - 7)) continue;
        spot = [px, pz, pixels[k + 1]];
        if (roll() < (spot[2] > 200 ? 1 : spot[2] > 60 ? 0.7 : 0.05) || tries > 60) break;
      }
      const [x, z, green] = spot;
      // Downtown's parks have small leafy trees. The firs are in the woods.
      const downtown = z > -1500 && z < 1500 && x > -1900 && x < 900;
      const fir = roll() < (downtown ? 0.005 : green > 200 ? 0.8 : 0.35);
      const tint = 0.78 + roll() * 0.45;
      let color = [0.05 * tint, 0.095 * tint, 0.055 * tint];
      let art = (roll() * 3) | 0;
      if (!fir) {
        const bare = month > 11.3 || month < 2.5;
        art = bare ? 6 + ((roll() * 2) | 0) : 3 + ((roll() * 3) | 0);
        if (bare) color = [0.11, 0.09, 0.075];
        else if (month < 3.9) color = roll() < 0.6 ? [0.62, 0.33, 0.4] : [0.2, 0.27, 0.08];
        else if (month > 9.2) color = [[0.5, 0.2, 0.035], [0.55, 0.34, 0.05], [0.38, 0.085, 0.03]][(roll() * 3) | 0];
        else color = [0.1 * tint, 0.17 * tint, 0.05 * tint];
      }
      trees.push(x, heightAt(x, z) - 0.6, z, fir ? 20 + roll() * 24 : 9 + roll() * 8, art, ...color);
    }
    left -= count;
  }
  await rest();

  // --- Banks: sloping rock, and the straight harbor wall along downtown --------------------------------------
  const bank = [];
  for (const ring of water) {
    const line = ring.flatMap(([x, z], i) => {
      const [bx, bz] = ring[(i + 1) % ring.length];
      const n = Math.max(1, Math.round(Math.hypot(bx - x, bz - z) / 22));
      return Array.from({ length: n }, (_, k) => [lerp(x, bx, k / n), lerp(z, bz, k / n)]);
    });
    const edge = line.map(([x, z], i) => {
      const [a, b] = [line.at(i - 1), line[(i + 1) % line.length]];
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      let [nx, nz] = [(b[1] - a[1]) / long, (a[0] - b[0]) / long];
      if (!wet(x + nx * 9, z + nz * 9)) [nx, nz] = [-nx, -nz];
      const wall = z > -760 && z < 960 && nx > 0.3 ? 1 : 0;
      const y = heightAt(x, z) + 0.35;
      return { x, z, y, nx, nz, wall, out: wall ? 0.4 : Math.min(9, y * 1.25) };
    });
    edge.forEach((p, i) => {
      const q = edge[(i + 1) % edge.length];
      const border = v => Math.abs(v.x - land.x) < 3 || Math.abs(v.z - land.z) < 3 || Math.abs(v.x - 2600) < 3 || Math.abs(v.z - 8100) < 3;
      if (border(p) && border(q)) return;
      const top = v => [v.x, v.y, v.z, v.nx, v.wall ? 0.05 : 0.7, v.nz, v.wall];
      const low = v => [v.x + v.nx * v.out, -1.2, v.z + v.nz * v.out, v.nx, v.wall ? 0.05 : 0.7, v.nz, v.wall];
      bank.push(...top(p), ...low(p), ...top(q), ...top(q), ...low(p), ...low(q));
    });
  }
  await rest();

  // --- Docks: planks on top, and pilings standing through the floating ones -------------------------------
  const quad = (a, b, c, d, n, kind) => [a, b, c, c, b, d].forEach(p => bank.push(...p, ...n, kind));
  const post = (x, z, y) => {
    for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
      const [ax, az, bx, bz] = [x + (dx - dz) * 0.2, z + (dz + dx) * 0.2, x + (dx + dz) * 0.2, z + (dz - dx) * 0.2];
      quad([ax, y, az], [ax, -1, az], [bx, y, bz], [bx, -1, bz], [dx, 0, dz], 3);
    }
  };
  const planks = (ring, y) => {
    const low = y > 2 ? y - 1 : -0.4;
    roof(ring).forEach(i => bank.push(ring[i][0], y, ring[i][1], 0, 1, 0, 2));
    const way = Math.sign(ring.reduce((s, p, i) => s + p[0] * ring[(i + 1) % ring.length][1] - p[1] * ring[(i + 1) % ring.length][0], 0));
    ring.forEach(([ax, az], i) => {
      const [bx, bz] = ring[(i + 1) % ring.length];
      const long = Math.hypot(bx - ax, bz - az) || 1;
      quad([ax, y, az], [ax, low, az], [bx, y, bz], [bx, low, bz], [((bz - az) / long) * way, 0, ((ax - bx) / long) * way], 2);
      for (let d = 1; d < long; d += y > 2 ? 9 : 17) post(lerp(ax, bx, d / long), lerp(az, bz, d / long), y > 2 ? y - 0.5 : 4.6);
    });
  };
  for (const { y, wide, line } of docks) {
    if (!wide) planks(line, y);
    else line.slice(1).forEach((b, i) => {
      const a = line[i];
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const [nx, nz] = [(((b[1] - a[1]) / long) * wide) / 2, (((a[0] - b[0]) / long) * wide) / 2];
      planks([[a[0] + nx, a[1] + nz], [b[0] + nx, b[1] + nz], [b[0] - nx, b[1] - nz], [a[0] - nx, a[1] - nz]], y);
    });
  }

  // --- Buildings: x y z, normal x z, metres along the wall and up it, a random number, height ----------------------
  const walls = [];
  const faces = [];
  const marks = [];
  const pink = [-676, 74];
  buildings.forEach(({ ring, height }, id) => {
    let base = 1e9;
    let [cx, cz] = [0, 0];
    ring.forEach(([x, z]) => ((base = Math.min(base, wet(x, z) ? 0.6 : heightAt(x, z))), (cx += x / ring.length), (cz += z / ring.length)));
    marks.push([cz, faces.length]);
    let seed = 0.02 + (Math.abs(Math.sin(id * 91.7 + 3.1) * 4375.5) % 0.96);
    if (height > 140 && Math.hypot(cx - pink[0], cz - pink[1]) < 60) seed = 2; // "Big Pink"
    let along = 0;
    ring.forEach(([ax, az], i) => {
      const [bx, bz] = ring[(i + 1) % ring.length];
      const long = Math.hypot(bx - ax, bz - az);
      if (!long) return;
      const [nx, nz] = [(bz - az) / long, (ax - bx) / long];
      const first = walls.length / 9;
      walls.push(ax, base - 4, az, nx, nz, along, -4, seed, height, bx, base - 4, bz, nx, nz, along + long, -4, seed, height);
      walls.push(ax, base + height, az, nx, nz, along, height, seed, height, bx, base + height, bz, nx, nz, along + long, height, seed, height);
      faces.push(first, first + 1, first + 2, first + 2, first + 1, first + 3);
      along += long;
    });
    const first = walls.length / 9;
    ring.forEach(([x, z]) => walls.push(x, base + height, z, 0, 0, x, height, seed, height));
    roof(ring).forEach(i => faces.push(first + i));
  });
  marks.push([1e9, faces.length]);
  await rest();

  // --- Street lamps, where the streets are ---------------------------------------------------------------------
  const lamps = [];
  for (const { rank, line } of streets) {
    const gap = [48, 42, 46, 70][rank];
    let left = gap * roll();
    line.slice(1).forEach((b, i) => {
      const a = line[i];
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (; left < long; left += gap) {
        const [x, z] = [lerp(a[0], b[0], left / long), lerp(a[1], b[1], left / long)];
        if (wet(x, z)) continue;
        const white = roll() < 0.45;
        lamps.push(x, heightAt(x, z) + (rank ? 8 : 12), z, ...(white ? [0.8, 0.85, 1] : [1, 0.6, 0.28]), rank ? 0.75 : 1);
      }
      left -= long;
    });
  }
  [...bridges, ...ships].forEach(b => b.lights.forEach(l => lamps.push(...l)));

  return {
    land, ground, wayAt, headAt, heightAt, bridges, ships, stops, end, wet,
    trees: new Float32Array(trees),
    bank: new Float32Array(bank),
    walls: new Float32Array(walls),
    faces: new Uint32Array(faces),
    marks,
    lamps: new Float32Array(lamps),
    towers: landmarks(heightAt),
  };
}

// Cuts a flat roof into triangles by clipping ears.
function roof(ring) {
  const left = ring.map((_, i) => i);
  const out = [];
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const area = ring.reduce((s, p, i) => s + p[0] * ring[(i + 1) % ring.length][1] - p[1] * ring[(i + 1) % ring.length][0], 0);
  const way = Math.sign(area);
  for (let guard = 0; left.length > 3 && guard < 400; guard++) {
    const n = left.length;
    const i = left.findIndex((_, k) => {
      const [a, b, c] = [ring[left[(k + n - 1) % n]], ring[left[k]], ring[left[(k + 1) % n]]];
      if (cross(a, b, c) * way <= 0) return false;
      return !left.some(m => {
        const p = ring[m];
        return p !== a && p !== b && p !== c && cross(a, b, p) * way >= 0 && cross(b, c, p) * way >= 0 && cross(c, a, p) * way >= 0;
      });
    });
    if (i < 0) break;
    out.push(left[(i + n - 1) % n], left[i], left[(i + 1) % n]);
    left.splice(i, 1);
  }
  if (left.length === 3) out.push(...left);
  return out;
}
