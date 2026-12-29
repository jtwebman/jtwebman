// Pictures the river scene draws for itself: trees, buoy labels, water and noise.
import { dice, clamp, lerp, rest } from './world.js';

const sheet = (width, height) => {
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  return [canvas, canvas.getContext('2d')];
};
const grey = (v, a = 1) => `rgba(${v | 0},${v | 0},${v | 0},${a})`;

// Eight trees in a row, 256 by 512 each: three firs, three in leaf, two bare. Grey, tinted later.
export async function treeArt() {
  const [canvas, pen] = sheet(2048, 512);
  const roll = dice(7);
  pen.lineCap = 'round';
  for (let i = 0; i < 8; i++) {
    pen.save();
    pen.beginPath();
    pen.rect(i * 256 + 2, 0, 252, 512);
    pen.clip();
    pen.translate(i * 256 + 128, 508);
    if (i < 3) fir(pen, roll, i);
    else if (i < 6) leafy(pen, roll, i);
    else bare(pen, roll);
    pen.restore();
    await rest();
  }
  return canvas;
}

function fir(pen, roll, kind) {
  const tall = 498;
  const wide = [92, 74, 108][kind];
  pen.strokeStyle = grey(70);
  for (let y = 0; y < tall; y += 6) {
    pen.lineWidth = lerp(9, 1, y / tall);
    pen.beginPath();
    pen.moveTo(0, -y);
    pen.lineTo(0, -y - 7);
    pen.stroke();
  }
  const rows = 64;
  for (let r = 0; r < rows; r++) {
    const f = r / rows; // 0 at the lowest branch, 1 at the tip
    const y = lerp(46, tall - 6, f ** 0.94);
    const reach = wide * (1 - f) ** 0.82 * (0.72 + roll() * 0.42) + 3;
    const arms = 9;
    for (let n = 0; n < arms; n++) {
      const turn = (n / (arms - 1)) * 2 - 1 + (roll() - 0.5) * 0.2;
      const long = reach * turn * (0.8 + roll() * 0.3);
      const front = 1 - Math.abs(turn); // toward us
      const droop = reach * (0.16 + front * 0.32) + roll() * 6;
      const count = 8 + Math.abs(long) * 0.5 + front * 12;
      for (let k = 0; k < count; k++) {
        const t = (k + roll()) / count;
        const [x, down] = [long * t, droop * t ** 1.5 - 4 * Math.sin(t * 3)];
        const light = 62 + t * 95 + roll() * 55 + front * 14;
        pen.strokeStyle = grey(light, 0.95);
        pen.lineWidth = 0.9 + roll() * 0.9;
        const spread = 4 + 7 * (1 - f) + 4 * t;
        pen.beginPath();
        pen.moveTo(x, -y + down);
        pen.lineTo(x + Math.sign(long) * roll() * spread * 0.9 + (roll() - 0.5) * spread, -y + down + spread * (0.25 + roll() * 0.8));
        pen.stroke();
      }
    }
  }
}

function limbs(pen, roll, x, y, angle, long, thick, depth, tips) {
  const [ex, ey] = [x + Math.sin(angle) * long, y - Math.cos(angle) * long];
  pen.strokeStyle = grey(80 + roll() * 60 + (6 - depth) * 9);
  pen.lineWidth = thick;
  pen.beginPath();
  pen.moveTo(x, y);
  pen.quadraticCurveTo(lerp(x, ex, 0.5) + (roll() - 0.5) * long * 0.2, lerp(y, ey, 0.5), ex, ey);
  pen.stroke();
  if (!depth) return void tips?.push([ex, ey]);
  const n = depth > 4 ? 3 : 2 + (roll() < 0.5);
  for (let i = 0; i < n; i++) {
    const lean = (i / (n - 1) - 0.5) * (1.15 + roll() * 0.4) + (roll() - 0.5) * 0.3;
    limbs(pen, roll, ex, ey, (angle + lean) * 0.94, long * (0.68 + roll() * 0.18), Math.max(0.7, thick * 0.62), depth - 1, tips);
  }
}
const bare = (pen, roll) => limbs(pen, roll, 0, 0, 0, 118, 13, 7);

function leafy(pen, roll, kind) {
  limbs(pen, roll, 0, 0, 0, 105, 14, 3);
  const puffs = Array.from({ length: 24 }, () => {
    const a = roll() * Math.PI * 2;
    const d = Math.sqrt(roll());
    return [Math.cos(a) * d * (kind === 4 ? 66 : 84), -295 - Math.sin(a) * d * (kind === 5 ? 118 : 142), 30 + roll() * 22];
  }).sort((a, b) => a[1] + a[2] - (b[1] + b[2])).reverse();
  for (const [px, py, size] of puffs) {
    for (let k = 0; k < 520; k++) {
      const a = roll() * Math.PI * 2;
      const d = Math.sqrt(roll()) * (0.86 + roll() * 0.28);
      const [dx, dy] = [Math.cos(a) * d, Math.sin(a) * d];
      const high = clamp((-py - dy * size - 130) / 320);
      const light = 58 + 62 * high + 46 * (0.5 - dy * 0.5) + roll() * 58;
      pen.fillStyle = grey(light, 0.96);
      pen.beginPath();
      pen.ellipse(px + dx * size, py + dy * size, 2.7, 1.5, roll() * 3, 0, 7);
      pen.fill();
    }
  }
}

// Buoy name boards, four across and three down: white with an orange border, like an information buoy.
export async function buoyArt(names) {
  await document.fonts?.load('800 80px "National Park"').catch(() => {});
  const [canvas, pen] = sheet(2048, 960);
  const roll = dice(12);
  for (const [i, name] of names.entries()) {
    const [x, y] = [(i % 4) * 512, (i >> 2) * 320];
    pen.fillStyle = '#eceae1';
    pen.fillRect(x, y, 512, 320);
    pen.lineWidth = 20;
    pen.strokeStyle = '#e2560f';
    pen.strokeRect(x + 21, y + 21, 470, 278);
    pen.fillStyle = '#10100f';
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    const lines = name.length > 9 ? name.replace('-', '-\n').replace(' ', '\n').split('\n') : [name];
    const font = size => (pen.font = `800 ${size}px "National Park", sans-serif`);
    font(100);
    const size = Math.min(lines.length > 1 ? 104 : 150, Math.floor((100 * 408) / Math.max(...lines.map(l => pen.measureText(l).width))));
    font(size);
    lines.forEach((l, n) => pen.fillText(l, x + 256, y + 165 + (n - (lines.length - 1) / 2) * size * 1.0));
    // Weather: rust from the bolts, and faint streaks.
    for (const bolt of [19, 493]) for (let k = 0; k < 14; k++) {
      pen.fillStyle = `rgba(110,52,18,${0.05 + roll() * 0.12})`;
      pen.fillRect(x + bolt - 5 + roll() * 9, y + 20, 1 + roll() * 2, 12 + roll() * 70);
    }
    for (let k = 0; k < 60; k++) {
      pen.fillStyle = `rgba(70,55,35,${roll() * 0.07})`;
      pen.fillRect(x + roll() * 506, y + roll() * 240, 1 + roll() * 5, 20 + roll() * 80);
    }
    await rest();
  }
  return canvas;
}

// Waves that tile (size must be a power of two): slope in red and green, height in blue. Many small sines, mostly along the wind.
export function waveArt(size = 256) {
  const roll = dice(33);
  const waves = Array.from({ length: 46 }, (_, i) => {
    const k = 1 + (i / 46) ** 1.6 * 30;
    const a = 0.7 + (roll() + roll() - 1) * 1.5;
    const [kx, kz] = [Math.round(Math.cos(a) * k), Math.round(Math.sin(a) * k)];
    const [p, tall] = [roll() * 6.283, 1 / (Math.hypot(kx, kz) + 0.6) ** 1.15];
    // A wave only ever has `size` different heights, so work them out once.
    const turns = Array.from({ length: size }, (_, n) => (n * Math.PI * 2) / size + p);
    return [kx, kz, Float64Array.from(turns, v => Math.cos(v) * tall), Float64Array.from(turns, v => Math.sin(v) * tall)];
  });
  const data = new Uint8Array(size * size * 4);
  for (let y = 0, o = 0; y < size; y++) {
    for (let x = 0; x < size; x++, o += 4) {
      let [dx, dz, h] = [0, 0, 0];
      for (const [kx, kz, across, up] of waves) {
        const n = (kx * x + kz * y) & (size - 1);
        const c = across[n];
        dx += c * kx;
        dz += c * kz;
        h += up[n];
      }
      data[o] = clamp(128 + dx * 13, 0, 255);
      data[o + 1] = clamp(128 + dz * 13, 0, 255);
      data[o + 2] = clamp(128 + h * 34, 0, 255);
      data[o + 3] = 255;
    }
  }
  return data;
}

// Soft cloud noise that tiles, four different ones.
export function noiseArt(size = 256) {
  const data = new Uint8Array(size * size * 4);
  for (let ch = 0; ch < 4; ch++) {
    const roll = dice(ch * 97 + 5);
    const sum = new Float32Array(size * size);
    for (let cells = ch === 3 ? 32 : 4, gain = 0.5; cells <= 128; cells *= 2, gain *= 0.52) {
      const grid = Float32Array.from({ length: cells * cells }, roll);
      const scale = cells / size;
      for (let y = 0; y < size; y++) {
        const fy = y * scale;
        const y0 = fy | 0;
        const ty = (fy - y0) ** 2 * (3 - 2 * (fy - y0));
        const [r0, r1] = [y0 * cells, ((y0 + 1) % cells) * cells];
        for (let x = 0; x < size; x++) {
          const fx = x * scale;
          const x0 = fx | 0;
          const tx = (fx - x0) ** 2 * (3 - 2 * (fx - x0));
          const x1 = (x0 + 1) % cells;
          sum[y * size + x] += gain * lerp(lerp(grid[r0 + x0], grid[r0 + x1], tx), lerp(grid[r1 + x0], grid[r1 + x1], tx), ty);
        }
      }
    }
    let [low, high] = [9, -9];
    for (const v of sum) (low = Math.min(low, v)), (high = Math.max(high, v));
    for (let i = 0; i < sum.length; i++) data[i * 4 + ch] = ((sum[i] - low) / (high - low)) * 255;
  }
  return data;
}
