// Builds site/data/portland.bin: the Willamette through Portland, from OpenStreetMap (river,
// buildings, streets, woods) and public elevation tiles. Only needed to change the map itself.
// Run: node tools/build-map.mjs <folder for downloads>   (downloads are kept and reused)
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync, inflateSync } from 'node:zlib';

const cache = process.argv[2];
if (!cache) throw new Error('Say which folder to keep the downloads in');
mkdirSync(cache, { recursive: true });
const agent = { 'user-agent': 'static-site-map-builder/1.0' };

const LAT = 45.5231;
const LON = -122.6675; // the middle of the Burnside Bridge
const EAST = 111320 * Math.cos((LAT * Math.PI) / 180);
const NORTH = 111132;
// Metres: x east, z south.
const flat = p => [(p.lon - LON) * EAST, -(p.lat - LAT) * NORTH];

// --- Downloads -----------------------------------------------------------------------------------
const box = '45.450,-122.790,45.605,-122.635';
const near = '(way[waterway=river][name="Willamette River"](45.445,-122.80,45.605,-122.63);)->.r;';
const queries = {
  river: `[bbox:${box}];(way[waterway=river][name="Willamette River"];relation[natural=water][water=river];);out geom;`,
  near: `;${near}(way[building](around.r:620););out geom tags;`,
  city: `;(way[building](45.488,-122.703,45.552,-122.645);relation[building](45.488,-122.703,45.552,-122.645););out geom tags;`,
  docks: `;${near}(way[man_made=pier](around.r:420);way[floating=yes](around.r:420););out geom tags;`,
  green: `[bbox:${box}];(way[landuse=forest];way[natural=wood];way[leisure=park];way[leisure=golf_course];way[leisure=nature_reserve];relation[natural=wood];relation[leisure=park];relation[leisure=nature_reserve];relation[landuse=forest];);out geom;`,
  roads: `;${near}(way[highway~"^(motorway|trunk|primary|secondary|tertiary|motorway_link|residential|unclassified)$"](around.r:1100););out geom tags;`,
  hills: `;way[highway~"^(motorway|trunk|primary|secondary|tertiary|motorway_link|residential|unclassified)$"](45.470,-122.735,45.560,-122.640);out geom tags;`,
};
async function map(name) {
  const file = join(cache, `${name}.json`);
  if (!existsSync(file) || statSync(file).size < 2000) {
    const reply = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: agent,
      body: new URLSearchParams({ data: `[out:json][timeout:200]${queries[name]}` }),
    });
    if (!reply.ok) throw new Error(`${name}: Overpass said ${reply.status}. Try again in a minute.`);
    writeFileSync(file, await reply.text());
  }
  return JSON.parse(readFileSync(file, 'utf8')).elements;
}

// Reads an 8-bit RGB PNG, which is all the elevation tiles are.
function readPng(data) {
  let at = 8;
  let width, height;
  const parts = [];
  while (at < data.length) {
    const size = data.readUInt32BE(at);
    const type = data.toString('latin1', at + 4, at + 8);
    const body = data.subarray(at + 8, at + 8 + size);
    if (type === 'IHDR') [width, height] = [body.readUInt32BE(0), body.readUInt32BE(4)];
    if (type === 'IDAT') parts.push(body);
    at += size + 12;
  }
  const raw = inflateSync(Buffer.concat(parts));
  const row = width * 3;
  const out = new Uint8Array(row * height);
  for (let y = 0; y < height; y++) {
    const kind = raw[y * (row + 1)];
    for (let x = 0; x < row; x++) {
      const left = x > 2 ? out[y * row + x - 3] : 0;
      const up = y ? out[(y - 1) * row + x] : 0;
      const corner = x > 2 && y ? out[(y - 1) * row + x - 3] : 0;
      const p = left + up - corner;
      const [a, b, c] = [Math.abs(p - left), Math.abs(p - up), Math.abs(p - corner)];
      const guess = [0, left, up, (left + up) >> 1, a <= b && a <= c ? left : b <= c ? up : corner][kind];
      out[y * row + x] = raw[y * (row + 1) + 1 + x] + guess;
    }
  }
  return { width, out };
}
const ZOOM = 13;
const tiles = new Map();
async function tile(x, y) {
  const file = join(cache, `dem-${ZOOM}-${x}-${y}.png`);
  if (!existsSync(file)) {
    const reply = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${ZOOM}/${x}/${y}.png`, { headers: agent });
    if (!reply.ok) throw new Error(`elevation tile ${x},${y}: ${reply.status}`);
    writeFileSync(file, Buffer.from(await reply.arrayBuffer()));
  }
  tiles.set(`${x},${y}`, readPng(readFileSync(file)));
}
const pixel = (lon, lat) => {
  const n = 2 ** ZOOM * 256;
  const r = (lat * Math.PI) / 180;
  return [((lon + 180) / 360) * n, ((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2) * n];
};
function heightAt(x, z) {
  const [px, py] = pixel(x / EAST + LON, -z / NORTH + LAT).map(Math.floor);
  const t = tiles.get(`${px >> 8},${py >> 8}`);
  const k = ((py & 255) * 256 + (px & 255)) * 3;
  return t.out[k] * 256 + t.out[k + 1] + t.out[k + 2] / 256 - 32768;
}

// --- Shapes ----------------------------------------------------------------------------------------
const area = ring => ring.reduce((s, [x, z], i) => {
  const [a, b] = ring[(i + 1) % ring.length];
  return s + x * b - a * z;
}, 0) / 2;
function thin(line, slack) {
  if (line.length < 3) return line;
  const [a, b] = [line[0], line.at(-1)];
  const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
  const long = Math.hypot(dx, dz);
  let [far, at] = [0, 0];
  for (let i = 1; i < line.length - 1; i++) {
    const [px, pz] = [line[i][0] - a[0], line[i][1] - a[1]];
    const d = long ? Math.abs(px * dz - pz * dx) / long : Math.hypot(px, pz);
    if (d > far) [far, at] = [d, i];
  }
  if (far < slack) return [a, b];
  return [...thin(line.slice(0, at + 1), slack).slice(0, -1), ...thin(line.slice(at), slack)];
}
const thinRing = (ring, slack) => {
  const half = ring.length >> 1;
  return [...thin(ring.slice(0, half + 1), slack).slice(0, -1), ...thin([...ring.slice(half), ring[0]], slack).slice(0, -1)];
};
// Joins a relation's pieces into closed rings.
function rings(element) {
  if (element.geometry) {
    const g = element.geometry.map(flat);
    return [{ ring: g.slice(0, -1), hole: false }];
  }
  const done = [];
  for (const role of ['outer', 'inner']) {
    const loose = (element.members || []).filter(m => m.role === role && m.geometry).map(m => m.geometry.map(flat));
    while (loose.length) {
      let line = loose.pop();
      for (let more = true; more; ) {
        more = false;
        const end = line.at(-1);
        for (let i = 0; i < loose.length; i++) {
          const meets = p => Math.hypot(p[0] - end[0], p[1] - end[1]) < 0.5;
          if (meets(loose[i][0]) || meets(loose[i].at(-1))) {
            const [next] = loose.splice(i, 1);
            if (!meets(next[0])) next.reverse();
            line = [...line, ...next.slice(1)];
            more = true;
            break;
          }
        }
      }
      if (line.length > 3) done.push({ ring: line, hole: role === 'inner' });
    }
  }
  return done;
}
const BOX = [-9200, -8900, 2600, 8100]; // x0, z0, x1, z1
function clip(ring, [x0, z0, x1, z1] = BOX) {
  const sides = [[0, x0, 1], [0, x1, -1], [1, z0, 1], [1, z1, -1]];
  return sides.reduce((points, [axis, edge, way]) => {
    const inside = p => (p[axis] - edge) * way >= 0;
    return points.flatMap((p, i) => {
      const q = points[(i + 1) % points.length];
      const t = (edge - p[axis]) / (q[axis] - p[axis]);
      const cut = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
      if (inside(p)) return inside(q) ? [p] : [p, cut];
      return inside(q) ? [cut] : [];
    });
  }, ring);
}
function covers(ring, [x, z]) {
  let odd = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = [ring[i], ring[j]];
    if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) odd = !odd;
  }
  return odd;
}

// --- The river and the way up it -----------------------------------------------------------------------
const [river, nearby, city, green, roads, hills] = [await map('river'), await map('near'), await map('city'), await map('green'), await map('roads'), await map('hills')];
const piers = await map('docks');
// The boat's course, mid channel, from below the St. Johns Bridge to above the Sellwood Bridge.
const COURSE = [
  [-8880, -8890], [-8470, -8080], [-7973, -7400], [-7530, -6880], [-6228, -5971], [-5473, -5400], [-4655, -4555],
  [-3564, -3791], [-2291, -2945], [-1473, -1991], [-1170, -1625], [-507, -970], [-131, -491], [-10, -200], [-3, 5],
  [-60, 300], [-147, 593], [-240, 900], [-262, 1088], [-190, 1400], [-110, 1680], [40, 2018], [205, 2431], [92, 2800],
  [64, 3080], [30, 3210], [-12, 3350], [-62, 3500], [-130, 3800], [-130, 4500], [27, 5009], [70, 5645], [147, 6537], [436, 7100], [880, 8060],
];
const course = COURSE.slice(1, -2).flatMap((p, i) => {
  const [a, q, b] = [COURSE[i], COURSE[i + 2], COURSE[i + 3]];
  return Array.from({ length: 20 }, (_, n) => {
    const s = n / 20;
    return [0, 1].map(k => 0.5 * (2 * p[k] + (q[k] - a[k]) * s + (2 * a[k] - 5 * p[k] + 4 * q[k] - b[k]) * s * s + (3 * p[k] - a[k] - 3 * q[k] + b[k]) * s ** 3));
  });
});
const water = river.filter(e => e.type === 'relation' && !e.tags?.name).flatMap(rings)
  .map(r => ({ hole: r.hole, ring: thinRing(clip(r.ring), 3) })).filter(r => r.ring.length > 2 && Math.abs(area(r.ring)) > 1500);
const wet = p => water.filter(r => covers(r.ring, p)).length % 2 === 1;

// Even steps along the course, smoothed, 25 m apart.
function steps(line, step) {
  const out = [line[0]];
  let left = step;
  for (let i = 1; i < line.length; i++) {
    let [a, b] = [line[i - 1], line[i]];
    let long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    while (long >= left) {
      a = [a[0] + ((b[0] - a[0]) * left) / long, a[1] + ((b[1] - a[1]) * left) / long];
      out.push(a);
      long -= left;
      left = step;
    }
    left -= long;
  }
  return out;
}
let way = steps(course, 25);
for (let n = 0; n < 24; n++) {
  way = way.map((p, i) => (i && i < way.length - 1 ? [0, 1].map(k => (way[i - 1][k] + 2 * p[k] + way[i + 1][k]) / 4) : p));
}

// Keep the boat off the land.
way.slice(1, -1).forEach(([x, z], i) => {
  const [a, b] = [way[i], way[i + 2]];
  const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
  for (const side of [-35, 35]) {
    if (!wet([x - ((b[1] - a[1]) / long) * side, z + ((b[0] - a[0]) / long) * side])) throw new Error(`The course runs too close to land at ${x | 0}, ${z | 0}`);
  }
});

// --- Everything else ------------------------------------------------------------------------------------
const farFromWay = p => Math.min(...way.map(w => Math.hypot(w[0] - p[0], w[1] - p[1])));
const seen = new Set();
const buildings = [];
const heightOf = t => parseFloat(t?.height) || parseFloat(t?.['building:levels']) * 3.6 || 0;
const centerOf = ring => [0, 1].map(k => ring.reduce((s, p) => s + p[k], 0) / ring.length);
// Where the map doesn't say how tall a building is, it takes the middle height of its neighbors.
const told = [...city, ...nearby].flatMap(e => {
  const { ring } = heightOf(e.tags) ? rings(e)[0] || {} : {};
  return ring && Math.abs(area(ring)) > 250 ? [[...centerOf(ring), heightOf(e.tags)]] : [];
});
function guess([x, z]) {
  const near = told.filter(t => Math.hypot(t[0] - x, t[1] - z) < 140).map(t => t[2]).sort((a, b) => a - b);
  return near.length > 3 ? near[near.length >> 1] : 0;
}
for (const e of [...city, ...nearby]) {
  if (seen.has(e.id)) continue;
  seen.add(e.id);
  const { ring } = rings(e)[0] || {};
  if (!ring) continue;
  const size = Math.abs(area(ring));
  const t = e.tags || {};
  let height = heightOf(t) || (size > 400 && guess(centerOf(ring))) || (size > 2500 ? 10 : size > 400 ? 8 : 6);
  height = Math.min(height, 170);
  if (/Oregon Museum of Science/.test(t.name || '')) height = 14; // the map gives the tip of its tallest part
  const away = farFromWay(ring[0]);
  if (size < 45 || (size < 260 && height < 12 && away > 520) || /^(roof|bridge|ship|submarine)$/.test(t.building)) continue;
  if (wet(ring[0]) && away < 45) continue; // floating homes are welcome, but not in the channel
  const shape = thinRing(ring, size > 600 ? 1.6 : 1);
  if (shape.length < 3) continue;
  if (area(shape) > 0) shape.reverse();
  buildings.push({ shape, height });
}
buildings.sort((a, b) => a.shape[0][1] - b.shape[0][1]);

// Docks and piers: floating ones sit low, big fixed ones stand up on posts.
const docks = piers.filter(e => e.tags?.man_made === 'pier' && e.geometry).flatMap(e => {
  const line = e.geometry.map(flat);
  const closed = Math.hypot(line[0][0] - line.at(-1)[0], line[0][1] - line.at(-1)[1]) < 0.3;
  const size = closed ? Math.abs(area(line)) : 0;
  if (line.some(p => farFromWay(p) < 22 || p[1] < BOX[1] || p[1] > BOX[3] || p[0] < BOX[0])) return [];
  const y = e.tags.floating === 'yes' || (closed && size < 900) ? 0.65 : e.tags.bridge ? 2.5 : 4.5;
  return [{ y, wide: closed ? 0 : parseFloat(e.tags.width) || 2.6, line: closed ? thinRing(line.slice(0, -1), 0.25) : thin(line, 0.25) }];
}).filter(d => d.line.length > (d.wide ? 1 : 2));

const woods = [];
const parks = [];
for (const e of green) {
  const t = e.tags || {};
  const list = t.landuse === 'forest' || t.natural === 'wood' || /Forest Park|Oaks Bottom/.test(t.name || '') ? woods : parks;
  for (const { ring, hole } of rings(e)) {
    if (hole) continue;
    const r = clip(ring);
    if (r.length > 2 && Math.abs(area(r)) > 2500) list.push(thinRing(r, 9));
  }
}
const [tx0, ty0] = pixel(BOX[0] / EAST + LON, -BOX[1] / NORTH + LAT).map(v => v >> 8);
const [tx1, ty1] = pixel(BOX[2] / EAST + LON, -BOX[3] / NORTH + LAT).map(v => v >> 8);
const jobs = [];
for (let x = tx0; x <= tx1; x++) for (let y = ty0; y <= ty1; y++) jobs.push(tile(x, y));
await Promise.all(jobs);
const RANK = { motorway: 0, trunk: 0, motorway_link: 1, primary: 1, secondary: 1, tertiary: 2, residential: 3, unclassified: 3 };
const streets = [...new Map([...roads, ...hills].map(e => [e.id, e])).values()].filter(e => e.tags.bridge === undefined).map(e => ({ rank: RANK[e.tags.highway], line: thin(e.geometry.map(flat), 6) }))
  .filter(r => r.line.length > 1 && r.line.every(([x, z]) => x > BOX[0] && x < BOX[2] && z > BOX[1] && z < BOX[3]) && (r.rank < 3 || farFromWay(r.line[0]) < 800 || heightAt(...r.line[0]) > 45));

// --- Land heights, every 40 m, with the river filled in from its banks so the shore has a height --------------
const CELL = 40;
const [cols, rows] = [Math.floor((BOX[2] - BOX[0]) / CELL) + 1, Math.floor((BOX[3] - BOX[1]) / CELL) + 1];
const land = new Float32Array(cols * rows);
const known = new Uint8Array(cols * rows);
for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
  const [x, z] = [BOX[0] + c * CELL, BOX[1] + r * CELL];
  if (wet([x, z])) continue;
  land[r * cols + c] = Math.max(3, heightAt(x, z) - 2); // the river sits about 2 m above sea level
  known[r * cols + c] = 1;
}
for (let pass = 0; pass < 9; pass++) {
  const [old, had] = [land.slice(), known.slice()];
  for (let r = 1; r < rows - 1; r++) for (let c = 1; c < cols - 1; c++) {
    const k = r * cols + c;
    if (had[k]) continue;
    let [sum, n] = [0, 0];
    for (const d of [-1, 1, -cols, cols, -cols - 1, -cols + 1, cols - 1, cols + 1]) if (had[k + d]) (sum += old[k + d]), n++;
    if (n) (land[k] = Math.min(sum / n, 12)), (known[k] = 1);
  }
}

// --- Pack: a list of whole numbers in half metres, each line stored as steps from the last point ------------------
const numbers = [];
const put = n => numbers.push(Math.round(n));
function putLine(line) {
  put(line.length);
  let [px, pz] = [0, 0];
  for (const [x, z] of line) {
    const [qx, qz] = [Math.round(x * 2), Math.round(z * 2)];
    put(qx - px);
    put(qz - pz);
    [px, pz] = [qx, qz];
  }
}
const list = (items, each) => (put(items.length), items.forEach(each));
putLine(way);
list(water, r => (put(r.hole ? 1 : 0), putLine(r.ring)));
list(woods, putLine);
list(parks, putLine);
list(streets, s => (put(s.rank), putLine(s.line)));
list(buildings, b => (put(b.height * 4), putLine(b.shape)));
list(docks, d => (put(d.y * 4), put(d.wide * 2), putLine(d.line)));
[BOX[0], BOX[1], CELL, cols, rows].forEach(put);
for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
  put(Math.round(land[r * cols + c] * 4) - (c ? Math.round(land[r * cols + c - 1] * 4) : 0));
}
if (numbers.some(n => Math.abs(n) > 32767)) throw new Error('a number is too big to pack');
const packed = gzipSync(Buffer.from(Int16Array.from(numbers).buffer), { level: 9 });
const out = new URL('../site/data/portland.bin', import.meta.url);
mkdirSync(new URL('.', out), { recursive: true });
writeFileSync(out, packed);
console.log(`${buildings.length} buildings, ${streets.length} streets, ${woods.length} woods, ${parks.length} parks, ${water.length} shores, ${docks.length} docks, ${way.length * 25} m of river, ${(packed.length / 1024) | 0} KB`);
