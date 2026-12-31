// Stand-in for the robot: a made-up house and a simulated vacuum that cleans it.
// Everything downstream only sees the house raster and a list of samples.
import { makeHouse, contours } from './house.js';

const CELL = 0.05, M = 3; // map margin in cells
const ROOMS = [ // id, name, x0, y0, x1, y1
  [1, 'Living room', 0, 0, 5.2, 4.6], [2, 'Kitchen', 5.3, 0, 8.8, 3.4], [3, 'Dining room', 8.9, 0, 12, 3.4],
  [4, 'Hall', 5.3, 3.5, 12, 4.7], [5, 'Bedroom', 0, 4.7, 4, 8.6], [6, 'Bathroom', 4.1, 4.8, 6.4, 8.6],
  [7, 'Study', 6.5, 4.8, 9, 8.6], [8, 'Kids room', 9.1, 4.8, 12, 8.6],
];
const DOORS = [ // room the doorway belongs to, x0, y0, x1, y1
  [4, 5.2, 3.6, 5.3, 4.5], [1, 5.2, 1.1, 5.3, 2.4], [2, 8.8, 0.9, 8.9, 2.6], [4, 6.6, 3.4, 7.5, 3.5], [4, 10.3, 3.4, 11.2, 3.5],
  [5, 2.8, 4.6, 3.7, 4.7], [4, 5.4, 4.7, 6.2, 4.8], [4, 7.2, 4.7, 8.1, 4.8], [4, 10, 4.7, 10.9, 4.8],
];
const box = (type, x, y, w, h) => ({ type, x, y, w, h });
const FURNITURE = [
  box('tv', 1.4, 0, 2, 0.4), box('sofa', 1.2, 2.9, 2.4, 0.95), box('coffee', 1.8, 1.7, 1.2, 0.6), box('plant', 4.6, 0.1, 0.45, 0.45),
  box('armchair', 0.1, 1.4, 0.85, 0.85), box('shelf', 0, 3.2, 0.35, 1.3),
  box('counter', 5.3, 0, 2.7, 0.6), box('fridge', 8.05, 0, 0.7, 0.65), box('island', 6.3, 1.55, 1.4, 0.7),
  box('table', 9.8, 0.9, 1.3, 1.5), box('shelf', 8.5, 3.5, 1, 0.3),
  box('bed', 1, 6.5, 1.8, 2.1), box('nightstand', 0.5, 8.15, 0.45, 0.45), box('nightstand', 2.85, 8.15, 0.45, 0.45), box('wardrobe', 0, 4.9, 0.6, 1.5),
  box('bath', 4.1, 7.8, 2.3, 0.8), box('toilet', 4.1, 6.3, 0.65, 0.45), box('basin', 5.9, 6.2, 0.5, 0.7),
  box('desk', 6.5, 7.9, 1.6, 0.7), box('chair', 7.05, 7.2, 0.5, 0.5), box('shelf', 8.65, 5.4, 0.35, 1.8),
  box('bed', 10.2, 6.6, 1.1, 2), box('wardrobe', 9.1, 5.4, 0.45, 1.2), box('beanbag', 9.3, 7.6, 0.8, 0.8),
];
const CARPETS = [{ x: 0.95, y: 1, w: 3.2, h: 1.95 }, { x: 0.8, y: 5.3, w: 2.4, h: 1.25 }, { x: 9.8, y: 5.3, w: 1.9, h: 1.2 }];
const OBSTACLES = [
  { type: 'Cable', x: 4.3, y: 3.1 }, { type: 'Sock', x: 3.5, y: 5.6 }, { type: 'Shoe', x: 9.6, y: 4.25 }, { type: 'Toy', x: 11.6, y: 7.2 },
];
const DOCK = { x: 11.72, y: 4.1 };

export function demoHouse() {
  const w = Math.round(12 / CELL) + 2 * M, h = Math.round(8.6 / CELL) + 2 * M, grid = new Uint8Array(w * h);
  const fill = (id, x0, y0, x1, y1) => {
    const g = (v) => Math.round(v / CELL) + M;
    for (let y = g(y0); y < g(y1); y++) grid.fill(id, y * w + g(x0), y * w + g(x1));
  };
  for (const r of ROOMS) fill(r[0], ...r.slice(2));
  for (const d of DOORS) fill(...d);
  for (const f of FURNITURE) fill(0, f.x, f.y, f.x + f.w, f.y + f.h);
  return makeHouse({
    cell: CELL, w, h, ox: -M * CELL, oy: -M * CELL, grid,
    rooms: ROOMS.map(([id, name]) => ({ id, name })), dock: DOCK, carpets: CARPETS, furniture: FURNITURE,
  });
}

export const MISSIONS = [
  { id: 'full', name: 'Whole house', rooms: [4, 1, 2, 3, 5, 6, 7, 8], stuckIn: 7 },
  { id: 'dinner', name: 'After dinner', rooms: [3, 2] },
  { id: 'bedrooms', name: 'Bedrooms', rooms: [5, 8] },
];

const SPEED = 0.3, DT = 0.5, RADIUS = 0.17, LANE = 0.2;

export function simulate(house, mission) {
  const { w, h, at, cell, ox, oy } = house;
  const cx = (x) => Math.floor((x - ox) / cell), cy = (y) => Math.floor((y - oy) / cell);
  const px = (ix) => ox + (ix + 0.5) * cell, py = (iy) => oy + (iy + 0.5) * cell;

  // Where the robot's centre can go: floor, minus its own radius, minus things it steers around.
  const free = new Uint8Array(w * h).fill(1);
  const block = (x, y, r) => {
    const n = Math.ceil(r / cell);
    for (let dy = -n; dy <= n; dy++) for (let dx = -n; dx <= n; dx++) {
      const X = x + dx, Y = y + dy;
      if (X >= 0 && Y >= 0 && X < w && Y < h && Math.hypot(dx, dy) * cell < r) free[Y * w + X] = 0;
    }
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!at(x, y)) block(x, y, RADIUS + cell / 2);
  for (const o of OBSTACLES) block(cx(o.x), cy(o.y), RADIUS + 0.1);
  const isFree = (x, y) => x >= 0 && y >= 0 && x < w && y < h && free[y * w + x] === 1;

  const clear = (a, b) => {
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (cell / 2));
    for (let i = 0; i <= n; i++) if (!isFree(cx(a[0] + ((b[0] - a[0]) * i) / (n || 1)), cy(a[1] + ((b[1] - a[1]) * i) / (n || 1)))) return false;
    return true;
  };
  const route = (from, to) => {
    if (clear(from, to)) return [to];
    const snap = (p) => {
      let best, d = Infinity;
      for (let y = cy(p[1]) - 6; y <= cy(p[1]) + 6; y++) for (let x = cx(p[0]) - 6; x <= cx(p[0]) + 6; x++) {
        const e = Math.hypot(px(x) - p[0], py(y) - p[1]);
        if (e < d && isFree(x, y)) { d = e; best = y * w + x; }
      }
      return best;
    };
    const s = snap(from), g = snap(to), prev = new Int32Array(w * h).fill(-1), queue = [g];
    prev[g] = g;
    for (let i = 0; i < queue.length && prev[s] < 0; i++) {
      const c = queue[i], x = c % w, y = (c - x) / w;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const n = c + dy * w + dx;
        if (isFree(x + dx, y + dy) && isFree(x + dx, y) && isFree(x, y + dy) && prev[n] < 0) { prev[n] = c; queue.push(n); }
      }
    }
    if (prev[s] < 0) return [];
    const cells = [];
    for (let c = s; ; c = prev[c]) { cells.push([px(c % w), py(Math.floor(c / w))]); if (c === g) break; }
    const out = [cells[0]];
    for (let i = 0; i < cells.length - 1;) { // straighten
      let j = cells.length - 1;
      while (j > i + 1 && !clear(cells[i], cells[j])) j--;
      out.push(cells[(i = j)]);
    }
    return [...out, to];
  };

  const samples = [], obstacles = [], seen = new Set();
  let pos = [house.dock.x, house.dock.y], t = 0, battery = 100, carry = 0;
  const emit = (state) => {
    samples.push({ t, x: +pos[0].toFixed(3), y: +pos[1].toFixed(3), state, battery: Math.round(battery) });
    for (const o of OBSTACLES) if (state === 'cleaning' && !seen.has(o) && Math.hypot(o.x - pos[0], o.y - pos[1]) < 0.5) {
      seen.add(o); obstacles.push({ ...o, t });
    }
    t += DT;
    battery -= state === 'cleaning' ? 0.017 : state === 'returning' ? 0.01 : 0;
  };
  const wait = (state, secs) => { for (let i = 0; i < secs / DT; i++) emit(state); };
  const drive = (points, state) => {
    for (const p of points) {
      let d;
      while ((d = Math.hypot(p[0] - pos[0], p[1] - pos[1])) > 1e-6) {
        const step = Math.min(d, SPEED * DT - carry);
        pos = [pos[0] + ((p[0] - pos[0]) * step) / d, pos[1] + ((p[1] - pos[1]) * step) / d];
        carry += step;
        if (carry > SPEED * DT - 1e-6) { carry = 0; emit(state); }
      }
    }
  };
  const go = (to, state = 'cleaning') => drive(route(pos, to), state);

  emit('idle');
  let sinceWash = 0;
  for (const id of mission.rooms) {
    const mine = (x, y) => isFree(x, y) && at(x, y) === id;
    // Edges first...
    const loops = contours(w, h, mine).map((l) => l.map(([x, y]) => [ox + x * cell, oy + y * cell])).filter((l) => l.length > 3);
    loops.sort((a, b) => b.length - a.length);
    for (const loop of loops) {
      const near = loop.reduce((b, p, i) => (Math.hypot(p[0] - pos[0], p[1] - pos[1]) < Math.hypot(loop[b][0] - pos[0], loop[b][1] - pos[1]) ? i : b), 0);
      go(loop[near]);
      drive([...loop.slice(near), ...loop.slice(0, near + 1)], 'cleaning');
    }
    // ...then back and forth along the longer side.
    let x0 = w, y0 = h, x1 = 0, y1 = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mine(x, y)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const flip = y1 - y0 > x1 - x0, lanes = [], step = Math.round(LANE / cell);
    const [u0, u1, v0, v1] = flip ? [y0, y1, x0, x1] : [x0, x1, y0, y1];
    for (let v = v0 + step; v < v1; v += step) for (let u = u0; u <= u1; u++) {
      const ok = (k) => (flip ? mine(v, k) : mine(k, v));
      if (!ok(u)) continue;
      const s = u;
      while (ok(u + 1)) u++;
      lanes.push(flip ? [[px(v), py(s)], [px(v), py(u)]] : [[px(s), py(v)], [px(u), py(v)]]);
    }
    const total = lanes.length;
    while (lanes.length) {
      let bi = 0, bf = false, bd = Infinity;
      lanes.forEach(([a, b], i) => [a, b].forEach((p, k) => {
        const d = Math.hypot(p[0] - pos[0], p[1] - pos[1]) + (clear(pos, p) ? 0 : 1);
        if (d < bd) { bd = d; bi = i; bf = k === 1; }
      }));
      const [a, b] = lanes.splice(bi, 1)[0];
      go(bf ? b : a);
      drive([bf ? a : b], 'cleaning');
      if (mission.stuckIn === id && lanes.length === Math.floor(total / 2)) {
        wait('error', 40);
        lanes.splice(0, 6); // gives up on the awkward corner, so the demo has some missed floor
      }
    }
    sinceWash += house.room(id).area;
    if (sinceWash > 28 && id !== mission.rooms.at(-1)) {
      go([house.dock.x, house.dock.y], 'returning');
      wait('washing', 60);
      sinceWash = 0;
    }
  }
  go([house.dock.x, house.dock.y], 'returning');
  wait('done', 3);
  return { samples, obstacles };
}
