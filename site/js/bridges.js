// The twelve bridges over the Willamette in Portland, north to south, built from their real
// positions, spans and heights. Each is a list of steel beams. In a bridge's own directions,
// s runs west to east from mid river, y is up from the water and t is across the deck. Metres.
const { sin, cos, abs, min, max, PI, hypot, round } = Math;

// Name, middle of the river (x, z), heading of the deck in degrees, builder, year it opened.
export const BRIDGES = [
  ['St. Johns Bridge', -7559, -6907, -34.1, stJohns, 1931],
  ['BNSF Railway Bridge', -6228, -5971, -49.6, railway, 1908],
  ['Fremont Bridge', -1203, -1651, -49.6, fremont, 1973],
  ['Broadway Bridge', -507, -970, -38.6, broadway, 1913],
  ['Steel Bridge', -131, -491, -33.3, steel, 1912],
  ['Burnside Bridge', -3, 5, 1.6, burnside, 1926],
  ['Morrison Bridge', -147, 593, 20.8, morrison, 1958],
  ['Hawthorne Bridge', -257, 1091, 20.3, hawthorne, 1910],
  ['Marquam Bridge', -120, 1680, -40.5, marquam, 1966],
  ['Tilikum Crossing', 40, 2018, -43.1, tilikum, 2015],
  ['Ross Island Bridge', 229, 2431, -6.6, rossIsland, 1926],
  ['Sellwood Bridge', 147, 6537, -0.1, sellwood, 2016],
];

const CONCRETE = [0.36, 0.35, 0.32];
const STACK = [93, 1610];
const ASPHALT = [0.07, 0.07, 0.075];

// Returns { beams, lights, traffic } for one bridge. A beam is
// [ax, ay, az, bx, by, bz, width, height, r, g, b, glow]; a light is [x, y, z, r, g, b, size].
export function build([, x, z, degrees, make], heightAt) {
  const a = (degrees * PI) / 180;
  const [ux, uz] = [cos(a), sin(a)];
  const at = (s, y, t) => [x + ux * s - uz * t, y, z + uz * s + ux * t];
  const beams = [];
  const lights = [];
  const traffic = [];
  const kit = {
    paint: [0.3, 0.3, 0.3],
    glow: 0,
    beam(p, q, w, h = w, color = kit.paint) {
      beams.push([...at(...p), ...at(...q), w, h, ...color, kit.glow]);
    },
    // The same beam on both sides of the deck.
    pair([s1, y1, t1], [s2, y2, t2], w, h, color) {
      kit.beam([s1, y1, t1], [s2, y2, t2], w, h, color);
      kit.beam([s1, y1, -t1], [s2, y2, -t2], w, h, color);
    },
    light(s, y, t, color = [1, 0.62, 0.3], size = 1) {
      lights.push([...at(s, y, t), ...color, size]);
    },
    // Traffic from one end of the road to the other: up a ramp, level from a to b, and down again.
    cars([s0, a, b, s1], y, lanes) {
      for (const t of lanes) {
        const [from, up, down, to] = t > 0 ? [s0, a, b, s1] : [s1, b, a, s0];
        traffic.push([at(from, rampEnd(kit, from), t), at(to, rampEnd(kit, to), t), abs(up - from), abs(down - from), y]);
      }
    },
    ground: s => heightAt(...[0, 2].map(i => at(s, 0, 0)[i])),
  };
  make(kit);
  return { beams, lights, traffic, x, z, axis: [ux, uz] };
}

// --- Parts ------------------------------------------------------------------------------------------
const steps = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
const each = (list, use) => list.slice(1).forEach((b, i) => use(list[i], b, i));

function deck(k, s0, s1, y, wide, { thick = 1.4, lamps = 32, color = CONCRETE, rail = true } = {}) {
  const at = typeof y === 'function' ? y : () => y;
  each(steps(s0, s1, max(1, round(abs(s1 - s0) / 30))), (a, b) => {
    k.beam([a, at(a) - thick / 2, 0], [b, at(b) - thick / 2, 0], wide, thick, color);
    k.beam([a, at(a) + 0.06, 0], [b, at(b) + 0.06, 0], wide - 4, 0.12, ASPHALT);
    if (rail) k.pair([a, at(a) + 1.05, wide / 2], [b, at(b) + 1.05, wide / 2], 0.14, 0.14);
    if (rail) k.pair([a, at(a) + 0.5, wide / 2], [b, at(b) + 0.5, wide / 2], 0.1, 0.5);
  });
  if (!lamps) return;
  for (let s = s0 + lamps / 2; s < s1; s += lamps) {
    k.pair([s, at(s), wide / 2 - 0.6], [s, at(s) + 7, wide / 2 - 0.6], 0.16);
    k.light(s, at(s) + 7.1, wide / 2 - 0.9);
    k.light(s, at(s) + 7.1, 0.9 - wide / 2);
  }
}
// Runs a deck from the bridge down to the land, on columns.
const rampEnd = (k, s) => k.ground(s) + 1.5;
function approach(k, s0, s1, y0, wide, options = {}) {
  const y1 = rampEnd(k, s1);
  // The car shader follows this same curve.
  const y = s => y0 + (y1 - y0) * ((s - s0) / (s1 - s0)) ** 1.25;
  deck(k, min(s0, s1), max(s0, s1), y, wide, options);
  const n = max(2, round(abs(s1 - s0) / 34));
  steps(s0, s1, n).slice(1, -1).forEach(s => {
    if (y(s) < 4) return;
    k.pair([s, -2, wide * 0.32], [s, y(s) - 1, wide * 0.32], 1.5, 1.5, CONCRETE);
    k.beam([s, y(s) - 2.2, -wide * 0.42], [s, y(s) - 2.2, wide * 0.42], 1.6, 1.6, CONCRETE);
  });
}
function pier(k, s, top, wide, long = 7) {
  k.beam([s, -4, 0], [s, 2.2, 0], wide + 5, long + 3, CONCRETE);
  k.beam([s, 2, 0], [s, top, 0], wide, long, CONCRETE);
}
// A pair of trusses between two curves, with bracing. `over` ties the tops together.
function truss(k, s0, s1, low, high, half, n, { chord = 0.75, web = 0.45, over = true, under = false } = {}) {
  const [bottom, top] = [low, high].map(f => (typeof f === 'function' ? f : () => f));
  each(steps(s0, s1, n), (a, b, i) => {
    k.pair([a, bottom(a), half], [b, bottom(b), half], chord);
    k.pair([a, top(a), half], [b, top(b), half], chord);
    k.pair([b, bottom(b), half], [b, top(b), half], web);
    if (!i) k.pair([a, bottom(a), half], [a, top(a), half], web);
    const lean = i < n / 2;
    k.pair([lean ? a : b, top(lean ? a : b), half], [lean ? b : a, bottom(lean ? b : a), half], web);
    if (over) {
      k.beam([b, top(b), -half], [b, top(b), half], web);
      k.beam([a, top(a), -half], [b, top(b), half], web * 0.7);
      k.beam([a, top(a), half], [b, top(b), -half], web * 0.7);
    }
    if (under) k.beam([b, bottom(b), -half], [b, bottom(b), half], web);
  });
}
// A pointed arch across the deck, between two tower legs.
function gothic(k, s, half, base, peak, w) {
  const curve = f => [half * (1 - f * f * 0.35 - f * 0.65), base + (peak - base) * sin((f * PI) / 2.35) / sin(PI / 2.35)];
  each(steps(0, 1, 7), (a, b) => {
    const [[t1, y1], [t2, y2]] = [curve(a), curve(b)];
    k.pair([s, y1, t1], [s, y2, t2], w);
  });
}
// The tower of a lift bridge: four legs, laced.
function liftTower(k, s, base, top, half, deep = 7, w = 0.9) {
  for (const d of [-deep / 2, deep / 2]) {
    k.pair([s + d, base, half], [s + d * 0.75, top, half], w);
    each(steps(base + 14, top, 4), (a, b) => {
      k.beam([s + d, a, -half], [s + d, b, half], w * 0.45);
      k.beam([s + d, a, half], [s + d, b, -half], w * 0.45);
      k.beam([s + d, b, -half], [s + d, b, half], w * 0.7);
    });
  }
  each(steps(base, top, round((top - base) / 7)), (a, b, i) => {
    k.pair([s - deep / 2, i % 2 ? a : b, half], [s + deep / 2, i % 2 ? b : a, half], w * 0.45);
    k.pair([s - deep / 2, b, half], [s + deep / 2, b, half], w * 0.45);
  });
  k.beam([s - deep / 2 - 1, top, 0], [s + deep / 2 + 1, top, 0], half * 2 + 2, 1.2);
  k.pair([s, top + 0.6, half - 1.6], [s, top + 0.6, half + 1.6], 4.4, 4.4); // the sheaves
  k.light(s, top + 4, 0, [1, 0.06, 0.03], 1.2);
}

// --- The bridges -------------------------------------------------------------------------------------
function stJohns(k) {
  k.paint = [0.14, 0.27, 0.2];
  k.glow = 0.5;
  const y = 63;
  const [tower, end] = [184, 315];
  for (const s of [-tower, tower]) {
    k.glow = 0;
    pier(k, s, 9, 28, 14);
    k.glow = 1;
    for (const d of [-2.6, 2.6]) {
      k.pair([s + d, 8, 12], [s + d * 0.8, 64, 10.4], 2.1);
      k.pair([s + d * 0.8, 64, 10.4], [s + d * 0.55, 116, 9.2], 1.7);
      k.pair([s + d, 8, 8.4], [s + d * 0.8, 64, 7.6], 1.3);
      k.pair([s + d * 0.8, 64, 7.6], [s + d * 0.55, 116, 7.2], 1.1);
    }
    k.pair([s, 116, 8.3], [s, 121, 8.3], 4.4, 4.4);
    k.pair([s, 121, 8.3], [s, 126, 8.3], 2.4);
    k.pair([s, 126, 8.3], [s, 135, 8.3], 0.8);
    gothic(k, s, 7.6, 30, 55, 1.5);
    gothic(k, s, 7.4, 84, 108, 1.4);
    gothic(k, s, 7.4, 66, 80, 0.9);
    for (const [h, w] of [[29, 2.4], [57, 3], [82, 2], [110, 2.6], [114, 1.8]]) k.beam([s, h, -8], [s, h, 8], w, w * 0.8);
    for (let t = -6; t <= 6; t += 2) k.beam([s, 110, t], [s, 114, t], 0.4);
    k.light(s, 136, 8.3, [1, 0.05, 0.03], 1.4);
    k.light(s, 136, -8.3, [1, 0.05, 0.03], 1.4);
  }
  k.glow = 0.35;
  const cable = s => (abs(s) <= tower ? 69 + 50 * (s / tower) ** 2 : 119 - ((abs(s) - tower) / (end - tower)) * 56 - 9 * sin(((abs(s) - tower) / (end - tower)) * PI));
  each(steps(-end, end, 84), (a, b) => k.pair([a, cable(a), 8.6], [b, cable(b), 8.6], 0.55));
  steps(-end + 12, end - 12, 50).forEach(s => abs(abs(s) - tower) > 5 && cable(s) > y + 1.5 && k.pair([s, y, 8.6], [s, cable(s), 8.6], 0.16));
  steps(-end, end, 42).forEach(s => (k.light(s, cable(s) + 0.6, 8.6, [1, 0.85, 0.6], 0.45), k.light(s, cable(s) + 0.6, -8.6, [1, 0.85, 0.6], 0.45)));
  truss(k, -end, end, y - 6, y - 0.8, 8.4, 70, { chord: 0.6, web: 0.32, over: false, under: true });
  k.glow = 0;
  deck(k, -end, end, y, 17);
  for (const s of [-end, end]) pier(k, s, y - 2, 17, 6);
  approach(k, -end, -560, y, 15);
  approach(k, end, 760, y, 15);
  k.cars([-560, -end, end, 760], y, [3.4, -3.4]);
}

function railway(k) {
  k.paint = [0.2, 0.19, 0.17];
  const y = 17;
  const [lift, far] = [79, 268];
  const curve = (a, b, tall) => s => y + tall * (0.72 + 0.28 * sin((PI * (s - a)) / (b - a)));
  for (const side of [-1, 1]) {
    liftTower(k, side * (lift + 7), 4, 76, 5.2, 9);
    pier(k, side * (lift + 7), 14, 12, 12);
    const joints = [lift + 13, 178, far];
    each(joints, (a, b) => {
      truss(k, side * a, side * b, y, curve(side * a, side * b, 14), 4.8, 9);
      pier(k, side * b, 15, 11);
    });
    k.beam([side * (lift + 8), 34, 0], [side * (lift + 8), 48, 0], 8, 5, CONCRETE);
  }
  truss(k, -lift, lift, y, curve(-lift, lift, 19), 4.8, 14);
  deck(k, -far, far, y, 9, { lamps: 0, color: [0.12, 0.11, 0.1], rail: false });
  approach(k, -far, -430, y, 8, { lamps: 0, rail: false });
  approach(k, far, 480, y, 8, { lamps: 0, rail: false });
}

function fremont(k) {
  k.paint = [0.46, 0.49, 0.46];
  const [upper, lower] = [65, 56];
  const [spring, end] = [191, 328];
  const rib = s => (abs(s) <= spring ? 114 - 76 * (s / spring) ** 2 : 38 + 18 * (1 - ((end - abs(s)) / (end - spring)) ** 2));
  k.glow = 0.3;
  each(steps(-end, end, 66), (a, b) => k.pair([a, rib(a), 11.4], [b, rib(b), 11.4], 1.5, 2.8));
  steps(-spring, spring, 28).forEach((s, i) => {
    k.pair([s, rib(s), 11.4], [s, rib(s) > upper ? upper : lower, 11.4], rib(s) > upper ? 0.32 : 1.1);
    if (rib(s) > upper + 9 && i % 2 === 0) k.beam([s, rib(s), -11.4], [s, rib(s), 11.4], 1.1);
  });
  each(steps(-150, 150, 12), (a, b) => rib(a) > upper + 9 && rib(b) > upper + 9 && (k.beam([a, rib(a), -11.4], [b, rib(b), 11.4], 0.5), k.beam([a, rib(a), 11.4], [b, rib(b), -11.4], 0.5)));
  steps(spring + 14, end - 8, 8).forEach(s => [-s, s].forEach(q => k.pair([q, rib(q), 11.4], [q, lower, 11.4], 1.1)));
  k.pair([-end, upper - 1.6, 11.4], [end, upper - 1.6, 11.4], 1.2, 3.2);
  k.glow = 0;
  for (const s of [-spring, spring]) pier(k, s, 37, 26, 9);
  for (const y of [upper, lower]) {
    deck(k, -end, end, y, 21);
    approach(k, -end, -760, y, 19);
    approach(k, end, 800, y, 19);
    k.cars([-760, -end, end, 800], y, y === upper ? [2, 5.5] : [-2, -5.5]);
  }
  for (const t of [-11.4, 11.4]) {
    k.beam([0, 115, t], [0, 127, t], 0.25);
    k.beam([0.2, 124.5, t], [6, 124, t], 0.08, 3.4, t < 0 ? [0.03, 0.07, 0.3] : [0.45, 0.04, 0.05]);
    k.light(0, 127.5, t, [1, 0.05, 0.03], 1.4);
  }
}

function broadway(k) {
  k.paint = [0.4, 0.055, 0.025]; // the same red as the Golden Gate
  const y = 24;
  const arc = (a, b, tall) => s => y + 1 + tall * (0.6 + 0.4 * sin((PI * (s - a)) / (b - a)));
  const leaf = s => y + 6 + 10 * min(1, (abs(s) / 42) ** 1.5);
  truss(k, -42, 0, y - 1, leaf, 8.6, 6);
  truss(k, 0, 42, y - 1, leaf, 8.6, 6);
  for (const side of [-1, 1]) {
    each([42, 131, 215, 265], (a, b, i) => {
      truss(k, side * a, side * b, y - 1, arc(side * a, side * b, i < 2 ? 15 : 11), 8.6, i < 2 ? 10 : 6, { chord: 0.85, web: 0.5 });
      pier(k, side * a, y - 2.5, 19, 7);
    });
    pier(k, side * 265, y - 2.5, 19, 5);
    k.pair([side * 47, y, 12], [side * 47, y + 7, 12], 4.5, 4.5, CONCRETE);
    k.light(side * 47, y + 8, 12, [1, 0.1, 0.05]);
  }
  deck(k, -265, 265, y, 21);
  approach(k, -265, -430, y, 19);
  approach(k, 265, 430, y, 19);
  k.cars([-430, -265, 265, 430], y, [2.2, 5.4, -2.2, -5.4]);
}

function steel(k) {
  k.paint = [0.035, 0.037, 0.04];
  const [upper, lower, top] = [23, 9, 33];
  for (const side of [-1, 1]) {
    liftTower(k, side * 37, 2, 64, 9.6, 8, 1.1);
    pier(k, side * 37, 7, 24, 11);
    pier(k, side * 130, 7, 24, 6);
    truss(k, side * 42, side * 130, lower, top, 9.6, 9, { chord: 1, web: 0.6 });
    k.beam([side * 38, 42, 0], [side * 38, 53, 0], 15, 5, CONCRETE);
    k.beam([side * 37, 58, -6], [side * 37, 58, 6], 3.5, 5);
  }
  truss(k, -32, 32, lower, top, 9.6, 7, { chord: 1, web: 0.6 });
  deck(k, -130, 130, upper, 21);
  deck(k, -130, 130, lower, 12, { color: [0.1, 0.1, 0.1] });
  approach(k, -130, -330, upper, 19);
  approach(k, 130, 340, upper, 19);
  approach(k, -130, -210, lower, 11);
  approach(k, 130, 220, lower, 11);
  // Cars keep to the outside lanes. The two in the middle are for MAX trains, and the lower deck is
  // for freight trains, Amtrak and people on foot.
  k.cars([-330, -130, 130, 340], upper, [6, -6]);
}

// A small stone watch house with a tiled roof.
function house(k, s, y, t, roof, tall = 8) {
  k.beam([s, y - 6, t], [s, y + tall, t], 5, 5, CONCRETE);
  k.beam([s, y + tall, t], [s, y + tall + 0.6, t], 6.2, 6.2, CONCRETE);
  for (let i = 0; i < 6; i++) k.beam([s, y + tall + 0.6 + i * 0.6, t], [s, y + tall + 1.2 + i * 0.6, t], 5.6 - i * 0.95, 5.6 - i * 0.95, roof);
  k.beam([s, y + 3, t], [s, y + 5.4, t], 5.1, 3, [0.9, 0.62, 0.3]);
  k.light(s, y + 4.2, t + Math.sign(t) * 2.8, [1, 0.7, 0.4], 0.8);
}

function burnside(k) {
  k.paint = [0.3, 0.31, 0.29];
  const y = 21;
  const belly = (a, b, d) => s => y - 3 - d * abs((2 * (s - a)) / (b - a) - 1) ** 1.7;
  truss(k, -38, 0, s => y - 3 - 7 * (abs(s) / 38) ** 1.6, y - 1.6, 9, 6, { over: false });
  truss(k, 0, 38, s => y - 3 - 7 * (abs(s) / 38) ** 1.6, y - 1.6, 9, 6, { over: false });
  for (const side of [-1, 1]) {
    truss(k, side * 52, side * 134, belly(side * 52, side * 134, 9), y - 1.6, 9, 11, { over: false });
    pier(k, side * 45, y - 1.6, 30, 15);
    pier(k, side * 137, y - 1.6, 24, 7);
    house(k, side * 45, y, 13.6, [0.32, 0.1, 0.05]);
    house(k, side * 45, y, -13.6, [0.32, 0.1, 0.05]);
  }
  deck(k, -137, 137, y, 26, { lamps: 24 });
  approach(k, -137, -330, y, 25);
  approach(k, 137, 420, y, 25);
  k.cars([-330, -137, 137, 420], y, [2, 5.4, 8.6, -2, -5.4, -8.6]);
}

function morrison(k) {
  k.paint = [0.27, 0.31, 0.33];
  const y = 22;
  const colors = [[0.75, 0.08, 1], [0.1, 0.3, 1]];
  truss(k, -43, 0, s => y - 3 - 6 * (abs(s) / 43) ** 1.5, y - 1.6, 11, 6, { over: false });
  truss(k, 0, 43, s => y - 3 - 6 * (abs(s) / 43) ** 1.5, y - 1.6, 11, 6, { over: false });
  for (const side of [-1, 1]) {
    k.pair([side * 57, y - 3, 11], [side * 118, y - 3, 11], 1, 3.4);
    k.beam([side * 57, y - 3, 0], [side * 118, y - 3, 0], 1, 3.4);
    pier(k, side * 50, y - 1.6, 34, 14);
    pier(k, side * 118, y - 1.6, 26, 5);
    for (const t of [-16.5, 16.5]) {
      k.beam([side * 50, y - 8, t], [side * 50, y + 6, t], 6, 6, CONCRETE);
      k.beam([side * 50, y + 6, t], [side * 50, y + 8.6, t], 6.6, 6.6, [0.12, 0.2, 0.24]);
      k.beam([side * 50, y + 8.6, t], [side * 50, y + 9.2, t], 8, 8);
      for (let i = 0; i < 4; i++) k.light(side * 50 + (i - 1.5) * 3.4, 4 + i * 3.4, t * 1.08, colors[side > 0 ? 1 : 0], 1.7);
    }
  }
  deck(k, -118, 118, y, 28, { lamps: 28 });
  approach(k, -118, -330, y, 26);
  approach(k, 118, 420, y, 26);
  k.cars([-330, -118, 118, 420], y, [2, 5.4, 8.8, -2, -5.4, -8.8]);
}

function hawthorne(k) {
  k.paint = [0.055, 0.16, 0.12];
  const y = 17;
  const red = [0.33, 0.045, 0.025];
  const parker = (a, b, tall) => s => y + tall * (0.62 + 0.38 * sin((PI * (s - a)) / (b - a)));
  for (const side of [-1, 1]) {
    liftTower(k, side * 41, 3, 56, 7.4, 7, 0.9);
    pier(k, side * 41, 13, 20, 9);
    k.beam([side * 42, 33, 0], [side * 42, 44, 0], 12, 4, red);
    each(side < 0 ? [45, 109, 172, 212] : [45, 109, 172, 210], (a, b) => {
      truss(k, side * a, side * b, y - 1, parker(side * a, side * b, 13), 7.4, 7);
      pier(k, side * b, 14, 17, 4);
    });
  }
  truss(k, -37, 37, y - 1, parker(-37, 37, 14), 7.4, 9);
  k.beam([-4, y + 14.5, 0], [4, y + 14.5, 0], 6, 4, red);
  deck(k, -212, 210, y, 22, { lamps: 26 });
  approach(k, -212, -330, y, 20);
  approach(k, 210, 470, y, 20);
  k.cars([-330, -212, 210, 470], y, [2, 5, -2, -5]);
}

function marquam(k) {
  k.paint = [0.25, 0.27, 0.26];
  const [lower, upper] = [43, 51.5];
  const dip = s => {
    const d = abs(abs(s) - 67);
    return lower - 1.5 - 13 * max(0, 1 - d / 62) ** 1.6;
  };
  truss(k, -159, 159, dip, upper + 2, 9.6, 32, { chord: 1.2, web: 0.75 });
  for (const s of [-67, 67, -159, 159]) {
    k.pair([s, -4, 9], [s, dip(s), 9], 4.4, 4.4, CONCRETE);
    k.beam([s, 14, -9], [s, 14, 9], 3, 3, CONCRETE);
    k.beam([s, -4, 0], [s, 2, 0], 26, 10, CONCRETE);
  }
  for (const y of [lower, upper]) {
    deck(k, -159, 159, y, 18);
    approach(k, -159, -620, y, 17);
    approach(k, 159, 640, y, 17);
    k.cars([-620, -159, 159, 640], y, y === lower ? [-1.8, -5.2, 1.8] : [1.8, 5.2, -1.8]);
  }
}

function tilikum(k) {
  k.paint = [0.66, 0.68, 0.68];
  const y = 25;
  const led = [0.08, 0.5, 1];
  k.glow = 1;
  for (const s of [-119, 119]) {
    k.glow = 0;
    pier(k, s, 5, 34, 10);
    k.glow = 1;
    k.pair([s, 4, 14.5], [s, y, 13.4], 4.6, 3.4);
    k.pair([s, y, 13.4], [s, 55, 11.4], 3.6, 2.6);
    k.beam([s, y - 3.5, -13], [s, y - 3.5, 13], 4, 3);
    for (let i = 0; i < 11; i++) {
      const [far, up] = [14 + i * 9.7, 29 + i * 2.35];
      for (const side of [-1, 1]) k.pair([s, up, 11.9 - i * 0.05], [s + side * far, y + 0.3, 11.6], 0.2);
    }
    for (const t of [-15, 15]) for (let i = 0; i < 4; i++) k.light(s, 6 + i * 5, t, led, 1.7);
    k.light(s, 56, 11.4, [1, 0.05, 0.03]);
    k.light(s, 56, -11.4, [1, 0.05, 0.03]);
  }
  k.glow = 0.4;
  k.pair([-236, y - 0.9, 11.4], [236, y - 0.9, 11.4], 0.9, 1.8);
  steps(-230, 230, 46).forEach(s => (k.light(s, y - 0.4, 12.2, led, 0.8), k.light(s, y - 0.4, -12.2, led, 0.8)));
  k.glow = 0;
  deck(k, -262, 262, y, 23, { thick: 1.2, lamps: 0 });
  for (const s of [-236, 236]) pier(k, s, y - 1.2, 18, 3.5);
  approach(k, -262, -400, y, 21);
  approach(k, 262, 430, y, 21);
}

function rossIsland(k) {
  k.paint = [0.07, 0.2, 0.24];
  const y = 43;
  const dip = s => {
    const d = abs(abs(s) - 82);
    return y - 7 - 15 * max(0, 1 - d / 82) ** 1.7;
  };
  truss(k, -182, 182, dip, y - 1.5, 6.4, 34, { chord: 0.95, web: 0.55, over: false, under: true });
  for (const s of [-82, 82, -182, 182, 236]) {
    k.pair([s, -4, 6.2], [s, dip(min(182, s)), 6.2], 4, 4, CONCRETE);
    gothic(k, s, 5, 12, 20, 1.4);
    k.beam([s, -4, 0], [s, 3, 0], 21, 9, CONCRETE);
  }
  truss(k, 182, 236, y - 7, y - 1.5, 6.4, 5, { over: false });
  deck(k, -182, 236, y, 15.5);
  approach(k, -182, -520, y, 15);
  approach(k, 236, 620, y, 15);
  k.cars([-520, -182, 236, 620], y, [1.8, 5, -1.8, -5]);
}

function sellwood(k) {
  k.paint = [0.34, 0.36, 0.36];
  const y = 29;
  for (const [a, b] of [[-190, -73], [-71, 71], [73, 190]]) {
    const rib = s => 7 + (y - 9.6) * (1 - ((2 * (s - a)) / (b - a) - 1) ** 2);
    each(steps(a, b, 20), (p, q) => k.pair([p, rib(p), 7], [q, rib(q), 7], 1.1, 1.9));
    steps(a, b, 16).forEach(s => {
      k.pair([s, rib(s), 7], [s, y - 1.4, 7], 0.75);
      k.beam([s, rib(s), -7], [s, rib(s), 7], 0.6);
    });
  }
  for (const s of [-191, -72, 72, 191]) pier(k, s, 8, 22, 6);
  k.pair([-191, y - 2, 7], [191, y - 2, 7], 0.9, 1.6);
  deck(k, -191, 191, y, 20, { lamps: 30 });
  approach(k, -191, -330, y, 19);
  approach(k, 191, 420, y, 19);
  k.cars([-330, -191, 191, 420], y, [2, -2]);
}

// Landmarks made the same way: the KOIN Tower's pointed crown and the Convention Center's glass spires.
export function landmarks(heightAt) {
  const beams = [];
  const stack = (x, z, base, tall, wide, color, glow, power = 1) => {
    const n = 44;
    for (let i = 0; i < n; i++) {
      const w = wide * (1 - i / n) ** power;
      beams.push([x, base + (tall * i) / n, z, x, base + (tall * (i + 1)) / n, z, w, w, ...color, glow]);
    }
  };
  // OMSI's red smokestack, from its days as a power station.
  beams.push([STACK[0], 0, STACK[1], STACK[0], heightAt(...STACK) + 60, STACK[1], 3.6, 3.6, 0.3, 0.045, 0.035, 0.12]);
  const [kx, kz] = [-809, 1108];
  stack(kx, kz, heightAt(kx, kz) + 128, 27, 24, [0.13, 0.22, 0.34], 0.5);
  for (const dz of [-34, 34]) stack(336, -559 + dz, heightAt(336, -559), 76, 20, [0.2, 0.36, 0.33], 0.7, 0.8);
  return beams;
}
