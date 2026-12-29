// The ships and landmarks on the water, made of beams like the bridges, at their real places.
const { sin, cos, PI } = Math;

// Name, middle (x, z), heading from stern to bow in degrees, builder.
export const SHIPS = [
  ['Portland', -177, 327, 111.3, sternwheeler], // the Oregon Maritime Museum
  ['USS Blueback', 48.5, 1692, 80, moorings], // the submarine at OMSI
  ['LCI 713', -3353, -4418, 213, landingCraft],
];

const WHITE = [0.62, 0.64, 0.63];
const BLACK = [0.022, 0.023, 0.026];
const TEAL = [0.02, 0.28, 0.42];
const RED = [0.24, 0.035, 0.025];

// The steam tug Portland, 1947: 66.8 m long and 12.8 m wide, with a 7.6 m red paddlewheel.
function sternwheeler(k) {
  const house = (s0, s1, y0, y1, wide) => {
    k.glow = 0.16;
    k.beam([s0, (y0 + y1) / 2, 0], [s1, (y0 + y1) / 2, 0], wide, y1 - y0, WHITE);
    k.glow = 0;
    k.beam([s0 - 0.6, y1 + 0.1, 0], [s1 + 1.4, y1 + 0.1, 0], wide + 1.3, 0.22, TEAL);
  };
  const windows = (s0, s1, y, half, gap = 2.3) => {
    k.glow = 1.5;
    for (let s = s0; s <= s1; s += gap) k.pair([s - 0.38, y, half + 0.03], [s + 0.38, y, half + 0.03], 0.1, 0.8, [1, 0.66, 0.32]);
    k.glow = 0;
  };
  const rail = (s0, s1, y, half) => {
    k.pair([s0, y + 1, half], [s1, y + 1, half], 0.07, 0.07, WHITE);
    k.pair([s0, y + 0.5, half], [s1, y + 0.5, half], 0.05, 0.05, WHITE);
    for (let s = s0; s <= s1; s += 2) k.pair([s, y, half], [s, y + 1, half], 0.06, 0.06, WHITE);
  };
  for (const [a, b, wide, top] of [[-25, 19, 12.8, 1.5], [19, 23, 11.4, 1.6], [23, 27, 8.8, 1.75], [27, 30.5, 5.6, 1.9], [30.5, 33.4, 2.4, 2.1]]) {
    k.beam([a, top / 2 - 0.5, 0], [b, top / 2 - 0.5, 0], wide, top + 1, BLACK);
    k.beam([a, top + 0.1, 0], [b, top + 0.1, 0], wide + 0.15, 0.3, TEAL);
  }
  house(-24, 16, 1.6, 4.7, 11.2);
  house(-10, 16, 4.9, 7.5, 9.4);
  house(3, 14, 7.7, 10, 7);
  house(8.5, 12.5, 10.2, 12.7, 4.8);
  windows(-22, 14, 3.4, 5.6);
  windows(-8, 14, 6.4, 4.7);
  windows(4.5, 13, 9, 3.5);
  windows(9.3, 12, 11.8, 2.4, 1.2);
  k.glow = 1.4;
  k.beam([12.53, 11.8, -1.8], [12.53, 11.8, 1.8], 0.1, 0.9, [1, 0.66, 0.32]);
  k.glow = 0;
  rail(-10, 17, 4.9, 6);
  rail(-10, 17, 7.7, 5.2);
  rail(16, 27, 2, 4.4);
  k.beam([1, 7.6, 0], [1, 17.5, 0], 2.3, 2.3, BLACK);
  k.beam([1, 15.6, 0], [1, 16.6, 0], 2.4, 2.4, TEAL);
  // The wheel, on two arms behind the hull.
  const [hub, up, big] = [-29.4, 3, 3.8];
  k.pair([-24, 2.4, 4.9], [hub, up, 4.9], 0.5, 0.8, WHITE);
  k.beam([hub, up, -4.8], [hub, up, 4.8], 0.5, 0.5, RED);
  k.glow = 0.08;
  for (let i = 0; i < 18; i++) {
    const [a, b] = [(i / 18) * 2 * PI, ((i + 1) / 18) * 2 * PI];
    const at = (angle, r, t) => [hub + cos(angle) * r, up + sin(angle) * r, t];
    k.beam(at(a, big, -3.9), at(a, big, 3.9), 0.1, 0.6, RED);
    for (const t of [-3.8, 0, 3.8]) {
      k.beam(at(a, big * 0.92, t), at(b, big * 0.92, t), 0.14, 0.2, RED);
      k.beam(at(a, big * 0.55, t), at(b, big * 0.55, t), 0.12, 0.14, RED);
      k.beam(at(a, 0.3, t), at(a, big, t), 0.12, 0.16, RED);
    }
  }
  k.glow = 0;
  k.beam([30, 2, 0], [30, 13, 0], 0.16, 0.16, WHITE);
  k.beam([-14, 4.8, 0], [-14, 16, 0], 0.14, 0.14, WHITE);
  for (const s of [-20, -8, 4, 15]) for (const t of [-5.9, 5.9]) k.light(s, 4.4, t, [1, 0.72, 0.42], 0.5);
  k.light(10.5, 14.2, 0, [1, 0.85, 0.65], 0.7);
}

// Blueback's sail planes, masts and rudder, and the rusty frames that hold her. The hull is in boats.js.
function moorings(k) {
  const steel = [0.2, 0.085, 0.045];
  k.glow = 0.7;
  k.beam([9.5, 5, -5.4], [9.5, 5, 5.4], 2, 0.3, [0.06, 0.063, 0.07]);
  k.beam([-29.5, 0.2, 0], [-29.5, 2.9, 0], 0.35, 2.6, BLACK);
  for (const [s, top, w] of [[7.4, 16, 0.2], [8.6, 14.6, 0.34], [9.6, 16.8, 0.22], [10.8, 13, 0.16]]) k.beam([s, 8.3, 0], [s, top, 0], w, w, [0.2, 0.21, 0.21]);
  for (const s of [-12, 18]) {
    k.beam([s - 1, -2, -6.2], [s - 1, 13, -6.2], 1, 0.7, steel);
    k.beam([s + 1, -2, -6.2], [s + 1, 13, -6.2], 1, 0.7, steel);
    for (const d of [-1, 1]) k.beam([s + d, 13, -6.4], [s + d, -2, -14.5], 0.8, 0.8, steel);
    k.beam([s, 4, -6.2], [s, 4, -11.2], 1.8, 0.5, steel);
  }
  for (let s = -26; s <= 30; s += 14) k.beam([s, -2, -8.6], [s, 8.5, -8.6], 0.65, 0.65, [0.3, 0.46, 0.35]);
  k.pair([-20, 2.6, 1.6], [2, 2.7, 1.6], 0.05, 0.05, WHITE);
  for (const s of [-24, -8, 8, 24]) k.light(s, 5.4, -10.4, [1, 0.8, 0.55], 0.8);
}

function landingCraft(k) {
  const grey = [0.2, 0.23, 0.25];
  for (const [a, b, wide] of [[-24, 14, 7.1], [14, 20, 5.6], [20, 24, 3]]) k.beam([a, 0.8, 0], [b, 0.8, 0], wide, 3.6, grey);
  k.beam([-14, 4, 0], [2, 4, 0], 4.6, 3, grey);
  k.beam([-5, 7, 0], [-1, 7, 0], 3, 3, grey);
  k.beam([-3, 8, 0], [-3, 14, 0], 0.2, 0.2, grey);
}
