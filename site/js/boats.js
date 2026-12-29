// The runabout we ride in, the project buoys, and the submarine at OMSI.
import { lerp } from './world.js';

const { sin, cos, PI, min, max, hypot, sqrt } = Math;

// Every point is x y z, normal, material, u, v. ---
function surface(out, cols, rows, at, kind) {
  const p = (i, j) => at(i / cols, j / rows);
  const normal = (i, j) => {
    const e = 0.01;
    const [u, v] = [i / cols, j / rows];
    const [a, b, c, d] = [at(min(1, u + e), v), at(max(0, u - e), v), at(u, min(1, v + e)), at(u, max(0, v - e))];
    const [x, y] = [a.map((n, k) => n - b[k]), c.map((n, k) => n - d[k])];
    const n = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
    const long = hypot(...n) || 1;
    return n.map(k => k / long);
  };
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    for (const [a, b] of [[0, 0], [1, 0], [0, 1], [0, 1], [1, 0], [1, 1]]) {
      out.push(...p(i + a, j + b).slice(0, 3), ...normal(i + a, j + b), kind, (i + a) / cols, (j + b) / rows);
    }
  }
}
const tube = (out, path, size, kind, steps = 24) => surface(out, steps, 6, (u, v) => {
  const [a, b] = [path(max(0, u - 0.01)), path(min(1, u + 0.01))];
  const d = b.map((n, i) => n - a[i]);
  const long = hypot(...d) || 1;
  const side = [d[2] / long, 0, -d[0] / long];
  const flat = hypot(...side);
  const s = flat > 0.2 ? side.map(n => n / flat) : [1, 0, 0];
  const up = [(d[1] * s[2] - d[2] * s[1]) / long, (d[2] * s[0] - d[0] * s[2]) / long, (d[0] * s[1] - d[1] * s[0]) / long];
  const c = path(u);
  return c.map((n, i) => n + (s[i] * cos(v * 2 * PI) + up[i] * sin(v * 2 * PI)) * size);
}, kind);

// The bow of a wooden runabout, seen from the wheel. x is right, y up, z ahead.
export function boat() {
  const out = [];
  const LONG = 5.3;
  const half = u => 1.0 * (1 - u ** 3.1) ** 0.85;
  const deck = (u, v) => [half(u) * v, 0.78 + 0.2 * u * u + 0.075 * (1 - v * v) * half(u), u * LONG];
  surface(out, 34, 14, (u, v) => deck(u * 0.998, v * 2 - 1), 0);
  for (const side of [-1, 1]) {
    surface(out, 34, 6, (u, v) => {
      const [x, y, z] = deck(u * 0.998, side);
      return [x * (1 - v * 0.34 - 0.1 * v * u), lerp(y, -0.25, v), z - v * v * u * u * 1.5];
    }, 2);
    tube(out, u => deck(u * 0.998, side).map((n, i) => n + (i ? 0 : side * 0.012)), 0.024, 1, 40);
    // Windshield frame and the cleats.
    tube(out, u => [side * 0.92 * (1 - u), lerp(1.13, 1.2, u), lerp(1.55, 2.0, u)], 0.011, 1, 6);
    tube(out, u => [side * 0.92 * (1 - u), lerp(0.84, 0.88, u), lerp(1.65, 2.1, u)], 0.011, 1, 6);
    tube(out, u => [side * 0.92, lerp(0.8, 1.13, u), lerp(1.65, 1.55, u)], 0.016, 1, 4);
  }
  tube(out, u => [0, lerp(0.86, 1.2, u), lerp(2.1, 2.0, u)], 0.013, 1, 4);
  tube(out, u => [lerp(-0.13, 0.13, u), 1.0, 4.35], 0.015, 1, 6);
  for (const x of [-0.05, 0.05]) tube(out, u => [x, lerp(0.9, 1.0, u), 4.35], 0.013, 1, 3);
  // Bow light: red to port, green to starboard.
  surface(out, 10, 6, (u, v) => [-sin(u * PI) * sin(v * PI) * 0.045, 1.0 + cos(v * PI) * 0.04, 4.75 + cos(u * PI) * 0.06], 6);
  surface(out, 10, 6, (u, v) => [sin(u * PI) * sin(v * PI) * 0.045, 1.0 + cos(v * PI) * 0.04, 4.75 + cos(u * PI) * 0.06], 7);
  tube(out, u => [0, lerp(0.9, 0.98, u), 4.75], 0.05, 1, 3);
  tube(out, u => [0, lerp(0.95, 1.55, u), 5.12], 0.008, 1, 6);
  return new Float32Array(out);
}

// A lighted river buoy: steel float, open tower, solar panels, lantern, and a name board front and back.
export function buoy() {
  const out = [];
  const [LIGHT, RUBBER, PAINT, SOLAR, ZINC, BOARD] = [5, 4, 9, 10, 11, 3];
  const lathe = (points, kind, cols = 40) => points.slice(1).forEach((b, i) => {
    const a = points[i];
    surface(out, cols, 1, (u, v) => {
      const [r, y] = [lerp(a[0], b[0], v), lerp(a[1], b[1], v)];
      return [sin(u * 2 * PI) * r, y, cos(u * 2 * PI) * r];
    }, kind);
  });
  const bar = (a, b, size, kind) => tube(out, u => a.map((n, i) => lerp(n, b[i], u)), size, kind, 1);
  const ring = (x, y, z, r, size, kind, steps = 40, tip = 0) =>
    tube(out, u => [x + sin(u * 2 * PI) * r, y + tip * cos(u * 2 * PI) * r, z + (1 - tip) * cos(u * 2 * PI) * r], size, kind, steps);
  // A thin slab with its middle at c, w along one direction and h along the other.
  const slab = (c, right, up, w, h, thick, face, edge) => {
    const [r, p] = [right, up];
    const n = [r[1] * p[2] - r[2] * p[1], r[2] * p[0] - r[0] * p[2], r[0] * p[1] - r[1] * p[0]];
    const at = (s, q, o) => c.map((k, i) => k + r[i] * s * w * 0.5 + p[i] * q * h * 0.5 + n[i] * o * thick * 0.5);
    surface(out, 1, 1, (u, v) => at(u * 2 - 1, 1 - v * 2, 1), face);
    surface(out, 1, 1, (u, v) => at(u * 2 - 1, 1 - v * 2, -1), edge);
    for (const k of [-1, 1]) {
      surface(out, 1, 1, (u, v) => at(k, u * 2 - 1, v * 2 - 1), edge);
      surface(out, 1, 1, (u, v) => at(u * 2 - 1, k, v * 2 - 1), edge);
    }
  };

  // The float, with a rubber fender round it and a deck on top.
  lathe([[0.75, -0.8], [1.1, -0.5], [1.14, -0.42], [1.14, 0.36], [1.09, 0.43], [0.98, 0.46], [0, 0.5]], PAINT);
  ring(0, 0.16, 0, 1.17, 0.085, RUBBER);
  ring(0, 0.44, 0, 1.06, 0.028, PAINT);
  for (let i = 0; i < 4; i++) {
    const [x, z] = [sin((i + 0.5) * PI / 2) * 0.94, cos((i + 0.5) * PI / 2) * 0.94];
    ring(x, 0.53, z, 0.085, 0.022, ZINC, 14, i % 2 ? 0.99 : 0.98);
  }
  lathe([[0.27, 0.47], [0.27, 0.56], [0.23, 0.58], [0, 0.58]], ZINC, 20);

  // The tower: four legs leaning in, rungs and cross braces.
  const [LOW, HIGH] = [0.46, 2.72];
  const wide = y => lerp(0.68, 0.3, (y - LOW) / (HIGH - LOW));
  const corners = y => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => [x * wide(y), y, z * wide(y)]);
  const [foot, head] = [corners(LOW), corners(HIGH)];
  foot.forEach((p, i) => bar(p, head[i], 0.036, PAINT));
  for (const y of [0.86, 1.98, HIGH]) corners(y).forEach((p, i, all) => bar(p, all[(i + 1) % 4], 0.024, PAINT));
  for (const [y0, y1] of [[LOW + 0.02, 0.86], [0.86, 1.98], [1.98, HIGH]]) {
    const [low, high] = [corners(y0), corners(y1)];
    for (const i of [0, 1, 2, 3]) {
      bar(low[i], high[(i + 1) % 4], 0.014, PAINT);
      bar(low[(i + 1) % 4], high[i], 0.014, PAINT);
    }
  }

  // Name boards, leaning with the tower, held off it by brackets.
  for (const side of [-1, 1]) {
    const lean = 0.168;
    const long = hypot(1, lean);
    const up = [0, 1 / long, (-side * lean) / long];
    const z = side * (wide(1.45) + 0.1);
    slab([0, 1.45, z], [side, 0, 0], up, 1.66, 1.04, 0.05, BOARD, ZINC);
    for (const x of [-0.42, 0.42]) for (const y of [1.12, 1.78]) bar([x, y, side * wide(y)], [x, y, side * (wide(y) + 0.09)], 0.03, ZINC);
    for (const x of [-0.77, 0.77]) for (const q of [-0.46, 0.46]) {
      const c = [x, 1.45 + q * up[1], z + q * up[2] + side * 0.03];
      bar(c, [c[0], c[1], c[2] + side * 0.018], 0.02, ZINC);
    }
  }

  // Solar panels on three sides, a radar reflector inside, and the lantern.
  for (const [x, z] of [[1, 0], [-1, 0], [0, -1]]) {
    const y = 2.4;
    const far = wide(y) + 0.13;
    const tilt = 0.42;
    slab([x * far, y, z * far], [z, 0, -x], [-x * sin(tilt), cos(tilt), -z * sin(tilt)], 0.5, 0.52, 0.03, SOLAR, ZINC);
  }
  slab([0, 2.35, 0], [0.707, 0, 0.707], [0, 1, 0], 0.5, 0.5, 0.012, ZINC, ZINC);
  slab([0, 2.35, 0], [0.707, 0, -0.707], [0, 1, 0], 0.5, 0.5, 0.012, ZINC, ZINC);
  lathe([[0.44, HIGH], [0.46, HIGH + 0.02], [0.46, HIGH + 0.05], [0, HIGH + 0.06]], PAINT, 28);
  lathe([[0.44, HIGH], [0, HIGH]], PAINT, 28);
  lathe([[0.19, HIGH + 0.05], [0.19, HIGH + 0.15], [0.15, HIGH + 0.18]], RUBBER, 24);
  lathe([[0.13, HIGH + 0.18], [0.155, HIGH + 0.22], [0.155, HIGH + 0.4], [0.13, HIGH + 0.44]], LIGHT, 24);
  lathe([[0.17, HIGH + 0.44], [0.17, HIGH + 0.47], [0.1, HIGH + 0.53], [0, HIGH + 0.55]], RUBBER, 24);
  for (let i = 0; i < 4; i++) {
    const [x, z] = [sin(i * PI / 2 + 0.4) * 0.175, cos(i * PI / 2 + 0.4) * 0.175];
    bar([x, HIGH + 0.14, z], [x, HIGH + 0.46, z], 0.008, ZINC);
  }
  bar([0.1, HIGH + 0.5, 0], [0.1, HIGH + 0.78, 0], 0.006, ZINC);
  return new Float32Array(out);
}

// USS Blueback: 66.8 m long, 8.8 m wide, riding low. x runs from the stern to the bow, z across.
export function submarine() {
  const out = [];
  const LONG = 66.8;
  const girth = u => {
    const bow = min(1, (1 - u) / 0.3);
    const stern = min(1, u / 0.55);
    return 4.4 * sqrt(max(0, 1 - (1 - bow) ** 2)) * sin((stern * PI) / 2) ** 0.8;
  };
  surface(out, 60, 28, (u, v) => {
    const [a, r] = [v * 2 * PI, girth(u)];
    return [(u - 0.5) * LONG, -1.9 + min(cos(a) * r, r * 0.93), sin(a) * r];
  }, 8);
  const sail = (u, v, grow = 1) => {
    const [a, y] = [u * 2 * PI, lerp(1.8, 8.4, v)];
    const long = lerp(4.2, 3.5, v) * grow;
    return [9 + cos(a) * long, y, sin(a) * 0.98 * grow * (0.75 + 0.25 * cos(a))];
  };
  surface(out, 28, 4, (u, v) => sail(u, v), 8);
  surface(out, 28, 1, (u, v) => sail(u, 1, 1 - v), 8);
  return new Float32Array(out);
}
