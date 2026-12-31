// Turns robot samples into game facts: which dot was eaten when, where the ghosts were,
// what happened. Append-only and deterministic, so live, replay and scrubbing all agree.
//
// sample   = { t, x, y, state, battery }   t in seconds since the run began, x/y in metres
// state    = 'idle' | 'cleaning' | 'returning' | 'washing' | 'charging' | 'error' | 'done'
// obstacle = { t, x, y, type }

export const PITCH = 0.3; // metres between dots
const REACH = 0.21, HOP = 0.5;
const PTS = { fruit: 300, clear: 1000, done: 2000 };
const GHOST = { normal: 0, scared: 1, eyes: 2 };

export class Track {
  constructor(house) {
    this.house = house;
    this.samples = []; this.events = []; this.obstacles = [];
    this.order = []; // cell indices in the order they were cleaned
    this.dist = [];  // metres travelled at each sample
    this.head = [];  // heading at each sample
    this.boost = []; // carpet boost at each sample
    this.ghosts = []; // per sample: 4 x [x, y, mode]
    this.cells = this.#layCells();
    this.total = Object.fromEntries(house.rooms.map((r) => [r.id, 0]));
    for (const c of this.cells) this.total[c.room]++;
    this.done = Object.fromEntries(house.rooms.map((r) => [r.id, 0]));
    this.cleared = new Set();
    this.seed = 7; this.combo = 0; this.offCarpet = 99; this.other = 0; this.cur = 0; this.lives = 3;
    this.bots = null;
  }

  #layCells() {
    const { house } = this, { bounds: b } = house, cells = [], index = new Map(), g = 0.13;
    const open = (x, y) => house.roomAt(x, y);
    for (let j = 0; b.y0 + (j + 0.5) * PITCH < b.y1; j++) for (let i = 0; b.x0 + (i + 0.5) * PITCH < b.x1; i++) {
      const x = b.x0 + (i + 0.5) * PITCH, y = b.y0 + (j + 0.5) * PITCH;
      if (open(x, y) && open(x - g, y) && open(x + g, y) && open(x, y - g) && open(x, y + g)) {
        index.set(j * 4096 + i, cells.length);
        cells.push({ x, y, i, j, room: open(x, y), t: Infinity, next: [] });
      }
    }
    this.index = index;
    cells.forEach((c) => {
      for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
        const n = index.get((c.j + dy) * 4096 + c.i + dx);
        if (n === undefined) continue;
        if ([0.35, 0.5, 0.65].every((f) => open(c.x + dx * PITCH * f, c.y + dy * PITCH * f))) c.next.push(n);
      }
    });
    return cells;
  }

  #cellNear(x, y) {
    const { x0, y0 } = this.house.bounds, i = Math.floor((x - x0) / PITCH), j = Math.floor((y - y0) / PITCH);
    let best = -1, bd = Infinity;
    for (let b = j - 2; b <= j + 2; b++) for (let a = i - 2; a <= i + 2; a++) {
      const n = this.index.get(b * 4096 + a);
      if (n === undefined) continue;
      const d = Math.hypot(this.cells[n].x - x, this.cells[n].y - y);
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  }

  #rand() { // small seeded generator, so a replay always tells the same story
    this.seed = (this.seed * 1664525 + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  #event(t, type, x, y, pts = 0, extra = {}) {
    this.events.push({ t, type, x, y, pts, room: this.house.roomAt(x, y), ...extra });
  }

  get end() { return this.samples.at(-1)?.t ?? 0; }

  push(samples, obstacles = []) {
    const spots = [...obstacles].sort((a, b) => a.t - b.t);
    for (const s of samples) {
      while (spots.length && spots[0].t <= s.t) this.#spot(spots.shift());
      this.#step(s);
    }
    spots.forEach((o) => this.#spot(o));
    this.events.sort((a, b) => a.t - b.t);
    return this;
  }

  #spot(o) {
    if (this.obstacles.some((p) => p.type === o.type && Math.hypot(p.x - o.x, p.y - o.y) < 0.3)) return;
    this.obstacles.push(o);
    this.#event(o.t, 'fruit', o.x, o.y, PTS.fruit, { label: o.type });
  }

  #step(s) {
    const p = this.samples.at(-1);
    if (p && s.t <= p.t) return;
    const d = p ? Math.hypot(s.x - p.x, s.y - p.y) : 0, dt = p ? s.t - p.t : 0;
    this.samples.push(s);
    this.dist.push((this.dist.at(-1) ?? 0) + d);
    this.head.push(d > 0.02 ? Math.atan2(s.y - p.y, s.x - p.x) : this.head.at(-1) ?? Math.PI);
    if (!p) this.#event(s.t, 'start', s.x, s.y);

    if (s.state === 'cleaning') {
      if (p) this.#eat(p, s, d);
      this.#enterRoom(s, dt);
    }

    const on = s.state === 'cleaning' && this.house.onCarpet(s.x, s.y), was = this.boost.at(-1) ?? false;
    this.offCarpet = on ? 0 : this.offCarpet + dt;
    const boost = on || (was && s.state === 'cleaning' && this.offCarpet < 8);
    if (boost && !was) { this.combo = 0; this.#event(s.t, 'power', s.x, s.y); }
    this.boost.push(boost);

    if (p && s.state !== p.state) {
      if (s.state === 'error') this.#event(s.t, 'stuck', s.x, s.y, 0, { lives: --this.lives });
      if (p.state === 'error') { this.#event(s.t, 'free', s.x, s.y); this.bots = null; }
      if (s.state === 'washing' || s.state === 'charging') this.#event(s.t, s.state, s.x, s.y);
      if (s.state === 'done') { this.#clear(this.cur, s); this.#event(s.t, 'done', s.x, s.y, PTS.done); }
    }
    for (let left = dt; left > 1e-6; left -= HOP) this.#moveGhosts(s, Math.min(left, HOP), boost);
    this.ghosts.push((this.bots ?? []).flatMap((g) => [g.x, g.y, g.mode]));
  }

  #eat(a, b, d) {
    const { x0, y0 } = this.house.bounds, hit = [];
    const lo = (p, q, o) => Math.floor((Math.min(p, q) - REACH - o) / PITCH), hi = (p, q, o) => Math.floor((Math.max(p, q) + REACH - o) / PITCH);
    for (let j = lo(a.y, b.y, y0); j <= hi(a.y, b.y, y0); j++) for (let i = lo(a.x, b.x, x0); i <= hi(a.x, b.x, x0); i++) {
      const n = this.index.get(j * 4096 + i), c = this.cells[n];
      if (!c || c.t < Infinity) continue;
      const f = d ? Math.min(1, Math.max(0, ((c.x - a.x) * (b.x - a.x) + (c.y - a.y) * (b.y - a.y)) / (d * d))) : 0;
      if (Math.hypot(a.x + (b.x - a.x) * f - c.x, a.y + (b.y - a.y) * f - c.y) > REACH) continue;
      c.t = a.t + (b.t - a.t) * f;
      hit.push(n);
    }
    hit.sort((m, n) => this.cells[m].t - this.cells[n].t);
    for (const n of hit) { this.order.push(n); this.done[this.cells[n].room]++; }
  }

  // A room is over once the robot has been cleaning somewhere else for a while.
  #enterRoom(s, dt) {
    const room = this.house.roomAt(s.x, s.y);
    if (!room || room === this.cur) { this.other = 0; return; }
    this.other += dt;
    if (this.cur && this.other < 20) return;
    this.#clear(this.cur, s);
    this.cur = room; this.other = 0;
  }

  #clear(id, s) {
    if (!id || this.cleared.has(id) || this.done[id] < this.total[id] * 0.8) return;
    this.cleared.add(id);
    this.#event(s.t, 'clear', s.x, s.y, PTS.clear, { room: id, label: this.house.room(id).name });
  }

  // Ghosts are fiction, but bound to fact: they come out of floor that is still dirty,
  // turn blue while the robot is boosting on carpet, and only catch it when it is really stuck.
  #moveGhosts(s, dt, boost) {
    const { cells } = this, home = this.#cellNear(s.x, s.y);
    if (home < 0) return;
    const dist = new Int16Array(cells.length).fill(-1), queue = [home];
    dist[home] = 0;
    for (let i = 0; i < queue.length; i++) for (const n of cells[queue[i]].next) if (dist[n] < 0) { dist[n] = dist[queue[i]] + 1; queue.push(n); }
    const lair = () => {
      let pick = queue[Math.floor(this.#rand() * queue.length)];
      for (let k = 0; k < 30; k++) {
        const n = queue[Math.floor(this.#rand() * queue.length)];
        if (cells[n].t === Infinity && dist[n] > 8 && dist[n] < 30) { pick = n; break; }
      }
      return pick;
    };
    this.bots ??= [0, 1, 2, 3].map(() => {
      const at = lair();
      return { at, to: at, from: -1, f: 0, x: cells[at].x, y: cells[at].y, mode: 0 };
    });
    this.bots.forEach((g, i) => {
      if (g.mode === GHOST.eyes) { // fly home, over the walls
        const c = cells[g.to], d = Math.hypot(c.x - g.x, c.y - g.y), m = Math.min(d, 1.2 * dt);
        if (d < 0.05) Object.assign(g, { mode: 0, at: g.to, from: -1, f: 0 });
        else { g.x += ((c.x - g.x) * m) / d; g.y += ((c.y - g.y) * m) / d; }
        return;
      }
      g.mode = boost ? GHOST.scared : GHOST.normal;
      const stuck = s.state === 'error', keep = stuck ? 1 : 3 + 2 * i;
      g.f += (dt * (boost ? 0.12 : 0.3)) / PITCH;
      while (g.f >= 1) {
        g.f -= 1;
        const opts = cells[g.to].next.filter((n) => n !== g.at || cells[g.to].next.length === 1);
        g.at = g.to;
        if (!opts.length) break;
        const gap = dist[g.at], want = gap > keep ? 1 : gap < keep ? -1 : 0;
        const wander = !stuck && this.#rand() < (boost ? 0.7 : 0.25);
        g.to = wander || !want ? opts[Math.floor(this.#rand() * opts.length)] : opts.reduce((b, n) => ((dist[n] - dist[b]) * want < 0 ? n : b));
      }
      if (g.f > 1) g.f = 0;
      if (dist[g.at] < 0 || dist[g.at] > 45) { g.at = g.to = lair(); g.f = 0; }
      const a = cells[g.at], b = cells[g.to];
      g.x = a.x + (b.x - a.x) * g.f; g.y = a.y + (b.y - a.y) * g.f;
      if (boost && Math.hypot(g.x - s.x, g.y - s.y) < 0.33) {
        this.combo = Math.min(4, this.combo + 1);
        this.#event(s.t, 'ghost', g.x, g.y, 100 * 2 ** this.combo, { combo: this.combo, who: i });
        g.mode = GHOST.eyes; g.to = lair();
      }
    });
  }

  // ---- queries ----
  #sampleAt(t) { return Math.max(0, upper(this.samples, (s) => s.t <= t) - 1); }

  at(t) {
    const i = this.#sampleAt(t), a = this.samples[i], b = this.samples[i + 1] ?? a;
    const f = b === a ? 0 : Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t)));
    const ha = this.head[i], hb = this.head[i + 1] ?? ha, turn = Math.atan2(Math.sin(hb - ha), Math.cos(hb - ha));
    const ga = this.ghosts[i], gb = this.ghosts[i + 1] ?? ga, ghosts = [];
    for (let k = 0; k < ga.length; k += 3) {
      const jump = gb.length !== ga.length || Math.hypot(gb[k] - ga[k], gb[k + 1] - ga[k + 1]) > 1.5;
      ghosts.push({ x: jump ? ga[k] : lerp(ga[k], gb[k], f), y: jump ? ga[k + 1] : lerp(ga[k + 1], gb[k + 1], f), mode: ga[k + 2] });
    }
    return {
      x: lerp(a.x, b.x, f), y: lerp(a.y, b.y, f), heading: ha + turn * f, state: a.state, battery: a.battery, boost: this.boost[i],
      dist: lerp(this.dist[i], this.dist[i + 1] ?? this.dist[i], f), room: this.house.roomAt(a.x, a.y), ghosts,
    };
  }

  // Position the robot had after travelling d metres; used for tails and follow cameras.
  along(d) {
    const i = Math.max(0, upper(this.dist, (v) => v <= d) - 1), a = this.samples[i], b = this.samples[i + 1] ?? a;
    const span = (this.dist[i + 1] ?? this.dist[i]) - this.dist[i], f = span ? Math.min(1, Math.max(0, (d - this.dist[i]) / span)) : 0;
    return { x: lerp(a.x, b.x, f), y: lerp(a.y, b.y, f) };
  }

  eaten(t) { return upper(this.order, (n) => this.cells[n].t <= t); }

  score(t, ghosts = true) {
    let s = this.eaten(t) * 10;
    for (const e of this.events) if (e.t <= t && (ghosts || e.type !== 'ghost')) s += e.pts;
    return s;
  }

  // Square metres cleaned: each room's real floor area times the share of its dots eaten.
  area(t) { return this.rooms(t).reduce((a, r) => a + r.area * r.share, 0); }

  rooms(t) {
    const n = Object.fromEntries(this.house.rooms.map((r) => [r.id, 0])), k = this.eaten(t);
    for (let i = 0; i < k; i++) n[this.cells[this.order[i]].room]++;
    return this.house.rooms.map((r) => ({ ...r, share: this.total[r.id] ? n[r.id] / this.total[r.id] : 0 }));
  }
}

const lerp = (a, b, f) => a + (b - a) * f;
function upper(arr, test) { // first index where test is false
  let lo = 0, hi = arr.length;
  while (lo < hi) { const m = (lo + hi) >> 1; test(arr[m]) ? (lo = m + 1) : (hi = m); }
  return lo;
}
