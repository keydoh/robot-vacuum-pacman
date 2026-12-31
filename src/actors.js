// Everything that moves. Each game dresses the same facts (track) in a different costume.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const lambert = (color, o = {}) => new THREE.MeshLambertMaterial({ color, ...o });
const glow = (color, o = {}) => new THREE.MeshBasicMaterial({ color, ...o });
const mesh = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; return m; };
const M = new THREE.Matrix4(), HIDE = new THREE.Matrix4().makeScale(0, 0, 0);

// One instance per floor cell; instances vanish as the track eats them, and return on rewind.
class Dots {
  constructor(track, pick, geo, mat, place) {
    this.track = track; this.k = 0;
    this.slot = new Map();
    track.cells.forEach((c, n) => pick(c, n) && this.slot.set(n, this.slot.size));
    this.mesh = new THREE.InstancedMesh(geo, mat, this.slot.size);
    this.mesh.frustumCulled = false;
    this.place = place;
    for (const [n, i] of this.slot) this.mesh.setMatrixAt(i, place(track.cells[n], n));
  }
  to(k) {
    const { order, cells } = this.track, from = this.k;
    if (k === from) return;
    for (let i = Math.min(k, from); i < Math.max(k, from); i++) {
      const s = this.slot.get(order[i]);
      if (s !== undefined) this.mesh.setMatrixAt(s, k > from ? HIDE : this.place(cells[order[i]], order[i]));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.k = k;
  }
}

const hash = (n) => ((n * 2654435761) >>> 0) / 4294967296;

// ---- models ----
function vacuum(natural) {
  const g = new THREE.Group(), body = natural ? 0xf4f6f6 : 0x30343c;
  g.add(mesh(new THREE.CylinderGeometry(0.175, 0.175, 0.075, 40), lambert(body), 0, 0.055, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.178, 0.178, 0.02, 40), lambert(0x15181c), 0, 0.035, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 24), lambert(natural ? 0x2a2f33 : 0x555c68), -0.03, 0.107, 0));
  g.add(mesh(new THREE.BoxGeometry(0.02, 0.006, 0.05), glow(0x59d7ff), 0.1, 0.095, 0));
  return g;
}

function chomper() {
  const g = new THREE.Group(), skin = lambert(0xffe100, { emissive: 0x6b5200, side: THREE.DoubleSide }), mouth = glow(0x3a0a12, { side: THREE.DoubleSide });
  const half = (up) => {
    const h = new THREE.Group();
    h.add(mesh(new THREE.SphereGeometry(0.27, 40, 20, 0, Math.PI * 2, up ? 0 : Math.PI / 2, Math.PI / 2), skin));
    const lid = mesh(new THREE.CircleGeometry(0.268, 40), mouth);
    lid.rotation.x = -Math.PI / 2;
    h.add(lid);
    return h;
  };
  const top = half(true), low = half(false);
  for (const s of [-1, 1]) top.add(mesh(new THREE.SphereGeometry(0.032, 14, 10), glow(0x0a0a0a), 0.1, 0.2, s * 0.14));
  g.add(top, low);
  g.position.y = 0.36;
  g.userData.chomp = (a) => { top.rotation.z = a; low.rotation.z = -a; };
  return g;
}

function ghost(color) {
  const g = new THREE.Group(), pts = [];
  for (let i = 0; i <= 8; i++) pts.push(new THREE.Vector2(Math.sin((i / 8) * Math.PI / 2) * 0.2, 0.3 + Math.cos((i / 8) * Math.PI / 2) * 0.2));
  const geo = new THREE.LatheGeometry([...pts, new THREE.Vector2(0.205, 0.16), new THREE.Vector2(0.21, 0.06)], 32);
  const p = geo.attributes.position; // scalloped hem
  for (let i = 0; i < p.count; i++) if (p.getY(i) < 0.1) p.setY(i, 0.075 + 0.045 * Math.cos(Math.atan2(p.getZ(i), p.getX(i)) * 7));
  geo.computeVertexNormals();
  const body = mesh(geo, lambert(color, { emissive: color, emissiveIntensity: 0.4, side: THREE.DoubleSide })), eyes = new THREE.Group();
  for (const s of [-1, 1]) {
    const white = mesh(new THREE.SphereGeometry(0.06, 16, 12), glow(0xffffff), 0.155, 0.32, s * 0.078);
    white.scale.set(0.7, 1.2, 1);
    eyes.add(white, mesh(new THREE.SphereGeometry(0.03, 12, 10), glow(0x1a2bd8), 0.195, 0.32, s * 0.078));
  }
  g.add(body, eyes);
  return Object.assign(g, { body, eyes, color });
}

function fruit(type, plain) {
  const g = new THREE.Group(), leaf = plain ?? 0x43c04a, red = plain ?? 0xff2f3f;
  const ball = (r, c, x, y, z) => mesh(new THREE.SphereGeometry(r, 20, 14), lambert(c, { emissive: c, emissiveIntensity: 0.25 }), x, y, z);
  const stem = (x0, y0, x1, y1) => { const l = Math.hypot(x1 - x0, y1 - y0), m = mesh(new THREE.CylinderGeometry(0.012, 0.012, l, 6), lambert(leaf), (x0 + x1) / 2, (y0 + y1) / 2); m.rotation.z = -Math.atan2(x1 - x0, y1 - y0); return m; };
  const k = [...type].reduce((a, c) => a + c.charCodeAt(0), 0) % 3;
  if (k === 0) g.add(ball(0.09, red, -0.09, 0.1, 0), ball(0.09, red, 0.09, 0.08, 0.02), stem(-0.09, 0.18, 0.03, 0.36), stem(0.09, 0.16, 0.03, 0.36));
  else if (k === 1) { g.add(ball(0.13, plain ?? 0xff9a2b, 0, 0.15, 0), stem(0, 0.27, 0.03, 0.34)); }
  else { const b = mesh(new THREE.ConeGeometry(0.12, 0.24, 20), lambert(red, { emissive: red, emissiveIntensity: 0.25 }), 0, 0.15, 0); b.rotation.x = Math.PI; g.add(b, mesh(new THREE.ConeGeometry(0.12, 0.05, 7), lambert(leaf), 0, 0.29, 0)); }
  g.scale.setScalar(1.25);
  return g;
}

function clutter() { // plain house view: a marker cone for something on the floor
  const g = new THREE.Group();
  g.add(mesh(new THREE.ConeGeometry(0.09, 0.26, 20), lambert(0xe4571f), 0, 0.14, 0), mesh(new THREE.CylinderGeometry(0.058, 0.072, 0.05, 20), lambert(0xffffff), 0, 0.13, 0), mesh(new THREE.BoxGeometry(0.22, 0.02, 0.22), lambert(0xe4571f), 0, 0.01, 0));
  return g;
}

const BUGS = [ // original sprites, two frames each
  [['..#....#..', '...####...', '.########.', '##.####.##', '##########', '#.######.#', '#.#....#.#', '...#..#...'],
    ['..#....#..', '#..####..#', '#.######.#', '##.####.##', '##########', '.########.', '..#....#..', '.#......#.']],
  [['....##....', '..######..', '.########.', '.#.####.#.', '.########.', '...#..#...', '..#.##.#..', '.#.#..#.#.'],
    ['....##....', '..######..', '.########.', '.#.####.#.', '.########.', '..#.##.#..', '.#......#.', '..#....#..']],
  [['...####...', '.########.', '##########', '#..####..#', '##########', '..##..##..', '.##.##.##.', '##......##'],
    ['...####...', '.########.', '##########', '#..####..#', '##########', '...#..#...', '..##..##..', '...##.##..']],
];
const voxels = (rows, s) => mergeGeometries(rows.flatMap((r, y) => [...r].flatMap((c, x) => (c === '#' ? [new THREE.BoxGeometry(s, s, s * 1.6).translate((x - 4.5) * s, (7.5 - y) * s, 0)] : []))));

function label(text, color) { // floating score text
  const c = document.createElement('canvas'), g = c.getContext('2d'), font = '32px "Press Start 2P", monospace';
  g.font = font;
  c.width = g.measureText(text).width + 16; c.height = 48;
  g.font = font; g.textBaseline = 'middle';
  g.fillStyle = '#000'; g.fillText(text, 11, 29);
  g.fillStyle = color; g.fillText(text, 8, 26);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, fog: false }));
  s.renderOrder = 9;
  s.userData.wide = c.width / c.height;
  return s;
}

const POPUP = {
  fruit: (e) => `${e.label.toUpperCase()} +${e.pts}`, ghost: (e) => `${e.pts}`, clear: () => 'CLEAR +1000', stuck: () => 'STUCK!', power: () => 'BOOST!',
};

export class Actors {
  constructor(scene, eye) { this.eye = eye; // camera position
    this.scene = scene; this.group = new THREE.Group(); scene.add(this.group); }

  build(id, skin, track) {
    this.group.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose?.(); });
    this.group.clear();
    Object.assign(this, { id, skin, track, dots: [], fruits: new Map(), pops: new Map() });
    this.robot = new THREE.Group();
    this.robot.add(vacuum(skin.natural));
    this.group.add(this.robot);
    this[id]?.();
    // Debris bits, shared by every game.
    this.bits = new THREE.InstancedMesh(new THREE.BoxGeometry(0.035, 0.035, 0.035), glow(skin.lcd ? 0x1c381c : 0xffffff), 160);
    this.bits.frustumCulled = false;
    if (id !== 'house') this.group.add(this.bits);
  }

  #dots(pick, geo, mat, place) {
    const d = new Dots(this.track, pick, geo, mat, place);
    this.dots.push(d); this.group.add(d.mesh);
    return d;
  }

  pacman() {
    const { track } = this, corners = new Set();
    for (const c of track.house.carpets) for (const [x, y] of [[0.3, 0.3], [c.w - 0.3, 0.3], [0.3, c.h - 0.3], [c.w - 0.3, c.h - 0.3]]) {
      let best = -1, d = 0.6;
      track.cells.forEach((k, n) => { const e = Math.hypot(k.x - c.x - x, k.y - c.y - y); if (e < d) { d = e; best = n; } });
      if (best >= 0) corners.add(best);
    }
    this.#dots((c, n) => !corners.has(n), new THREE.IcosahedronGeometry(0.036, 1), glow(0xffc2a0), (c) => M.makeTranslation(c.x, 0.14, c.y));
    this.big = this.#dots((c, n) => corners.has(n), new THREE.SphereGeometry(0.1, 20, 14), glow(0xffd9c4), (c) => M.makeTranslation(c.x, 0.16, c.y));
    this.hero = chomper();
    this.robot.add(this.hero);
    this.ghosts = [0xff2020, 0xff9ed8, 0x20e8ff, 0xffa63d].map(ghost);
    this.group.add(...this.ghosts);
    this.update = (s, t, now) => {
      const moving = s.state === 'cleaning' || s.state === 'returning';
      this.hero.userData.chomp(moving ? 0.08 + 0.5 * Math.abs(Math.sin(now * 9)) : s.state === 'error' ? 1.1 : 0.12);
      this.hero.scale.setScalar(s.boost ? 1.25 + 0.05 * Math.sin(now * 14) : 1);
      this.big.mesh.visible = now % 0.5 < 0.36;
      const away = s.state === 'washing' || s.state === 'charging' || s.state === 'done' || s.state === 'idle';
      this.ghosts.forEach((g, i) => {
        const p = s.ghosts[i];
        g.visible = !!p && !away;
        if (!g.visible) return;
        const old = g.position, dx = p.x - old.x, dz = p.y - old.z;
        g.position.set(p.x, 0.03 + 0.03 * Math.sin(now * 5 + i), p.y);
        if (Math.hypot(dx, dz) > 1e-4) g.rotation.y = turnTo(g.rotation.y, -Math.atan2(dz, dx), 0.2);
        g.body.visible = p.mode !== 2;
        const c = p.mode === 1 ? 0x2840ff : g.color;
        g.body.material.color.setHex(c); g.body.material.emissive.setHex(c);
      });
    };
  }

  snake() {
    const dark = 0x1c381c;
    const apple = mergeGeometries([new THREE.BoxGeometry(0.2, 0.2, 0.2).translate(0, 0.12, 0), new THREE.BoxGeometry(0.05, 0.1, 0.05).translate(0, 0.27, 0), new THREE.BoxGeometry(0.1, 0.05, 0.05).translate(0.07, 0.29, 0)]);
    const d = this.#dots((c, n) => hash(n) < 0.14, apple, lambert(dark), (c, n) => M.makeRotationY(hash(n + 9) * 1.5).setPosition(c.x, 0, c.y));
    d.mesh.castShadow = true;
    const head = new THREE.Group();
    head.add(mesh(new THREE.BoxGeometry(0.42, 0.32, 0.42), lambert(dark), 0, 0.27, 0));
    for (const s of [-1, 1]) head.add(mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), glow(0xeaf5b8), 0.16, 0.42, s * 0.13));
    this.tongue = mesh(new THREE.BoxGeometry(0.22, 0.03, 0.05), lambert(dark), 0.3, 0.2, 0);
    head.add(this.tongue);
    this.robot.add(head);
    this.body = new THREE.InstancedMesh(new THREE.BoxGeometry(0.17, 0.2, 0.15), lambert(0x17351a), 160);
    this.body.castShadow = true; this.body.frustumCulled = false;
    this.group.add(this.body);
    const { track } = this, slots = d.slot;
    this.update = (s, t, now) => {
      this.tongue.visible = now % 1.2 < 0.25;
      let apples = 0;
      for (let i = 0, k = track.eaten(t); i < k; i++) if (slots.has(track.order[i])) apples++;
      this.length = Math.min(160, 5 + apples * 2);
      for (let i = 0; i < 160; i++) {
        const back = s.dist - (i + 1.2) * 0.2, on = i < this.length && back > 0;
        if (!on) { this.body.setMatrixAt(i, HIDE); continue; }
        const p = track.along(back), q = track.along(back + 0.1);
        this.body.setMatrixAt(i, M.makeRotationY(-Math.atan2(q.y - p.y, q.x - p.x)).setPosition(p.x, 0.15, p.y));
      }
      this.body.instanceMatrix.needsUpdate = true;
    };
  }

  invaders() {
    const { track } = this, on = (c) => c.i % 2 === 0 && c.j % 2 === 0, tint = [0xf4fff8, 0x35ff7c, 0xff5340];
    this.fleet = new THREE.Group();
    this.frames = [[], []];
    BUGS.forEach((pair, b) => pair.forEach((rows, f) => {
      const d = this.#dots((c) => on(c) && (c.j / 2) % 3 === b, voxels(rows, 0.04), glow(tint[b]), (c) => M.makeRotationX(-0.6).setPosition(c.x, 0.06, c.y));
      this.frames[f].push(d.mesh); this.fleet.add(d.mesh);
    }));
    this.group.add(this.fleet);
    const g = 0x35ff7c, hull = lambert(g, { emissive: 0x0a5a28 });
    this.robot.add(mesh(new THREE.BoxGeometry(0.36, 0.13, 0.44), hull, 0, 0.17, 0), mesh(new THREE.BoxGeometry(0.2, 0.12, 0.22), hull, 0.02, 0.28, 0), mesh(new THREE.BoxGeometry(0.3, 0.06, 0.06), hull, 0.2, 0.29, 0));
    this.bolts = Array.from({ length: 6 }, () => mesh(new THREE.BoxGeometry(0.26, 0.05, 0.05), glow(0xffffff)));
    this.group.add(...this.bolts);
    this.lead = 2.4; // shoots things a moment before the robot reaches them
    this.update = (s, t, now) => {
      const beat = Math.floor(now * 1.8), f = beat % 2;
      this.frames.forEach((m, i) => m.forEach((o) => { o.visible = i === f; }));
      this.fleet.position.x = [0, 0.06, 0.12, 0.06, 0, -0.06, -0.12, -0.06][beat % 8];
      const k = track.eaten(t + this.lead), next = [];
      for (let i = k; i < track.order.length && next.length < 6; i++) {
        const c = track.cells[track.order[i]];
        if (c.t > t + this.lead + 1.6) break;
        if (on(c)) next.push(c);
      }
      this.bolts.forEach((b, i) => {
        const c = next[i];
        b.visible = !!c;
        if (!c) return;
        const u = 1 - (c.t - t - this.lead) / 1.6;
        b.position.set(s.x + (c.x - s.x) * u, 0.26, s.y + (c.y - s.y) * u);
        b.rotation.y = -Math.atan2(c.y - s.y, c.x - s.x);
      });
    };
    this.solid = on;
  }

  house() { this.update = null; }

  // t = run time, now = wall clock, rate = playback speed
  frame(s, t, now, rate, onBoard) {
    const { track } = this;
    this.robot.position.set(s.x, 0, s.y);
    this.robot.visible = !onBoard;
    this.robot.rotation.y = -s.heading;
    if (s.state === 'error') this.robot.rotation.y += 0.25 * Math.sin(now * 22);
    const lead = this.id === 'invaders' ? this.lead : 0, k = track.eaten(t + lead);
    for (const d of this.dots) d.to(k);
    this.update?.(s, t, now);

    // Debris from the last few things eaten.
    let b = 0;
    const life = Math.max(0.6, 0.45 * rate);
    for (let i = k - 1; i >= 0 && b < 155; i--) {
      const n = track.order[i], c = track.cells[n], age = (t + lead - c.t) / life;
      if (age > 1) break;
      if (this.solid && !this.solid(c)) continue;
      for (let j = 0; j < (this.solid ? 8 : 4); j++) {
        const a = hash(n * 7 + j) * 6.28, r = age * (this.solid ? 0.35 : 0.2);
        this.bits.setMatrixAt(b++, M.makeScale(1 - age, 1 - age, 1 - age).setPosition(c.x + Math.cos(a) * r, 0.15 + age * (1 - age) * 1.4 * hash(n + j), c.y + Math.sin(a) * r));
      }
    }
    for (; b < 160; b++) this.bits.setMatrixAt(b, HIDE);
    this.bits.instanceMatrix.needsUpdate = true;

    // Real obstacles the robot recognised: bonus fruit.
    for (const o of track.obstacles) {
      let f = this.fruits.get(o);
      if (!f) { f = this.skin.natural ? clutter() : fruit(o.type, this.skin.lcd ? 0x1c381c : undefined); f.position.set(o.x, 0, o.y); this.fruits.set(o, f); this.group.add(f); }
      f.visible = this.skin.natural || t < o.t + 1.5 * rate;
      if (this.skin.natural) continue;
      f.rotation.y = now * 1.5;
      f.position.y = 0.05 + 0.05 * Math.sin(now * 3);
    }

    // Floating score text.
    const show = 1.6 * rate;
    for (const e of track.events) {
      const live = t >= e.t && t < e.t + show && POPUP[e.type] && !(this.id !== 'pacman' && (e.type === 'ghost' || e.type === 'power'));
      let p = this.pops.get(e);
      if (!live) { if (p) { this.group.remove(p); p.material.map.dispose(); p.material.dispose(); this.pops.delete(e); } continue; }
      if (!p) { p = label(POPUP[e.type](e), e.type === 'stuck' ? this.skin.css.hot : this.skin.css.key); this.pops.set(e, p); this.group.add(p); }
      const u = (t - e.t) / show;
      p.position.set(e.x, 0.8 + u * 0.7, e.y);
      const size = Math.min(0.42, Math.max(0.1, this.eye.distanceTo(p.position) * 0.036));
      p.scale.set(size * p.userData.wide, size, 1);
      p.material.opacity = Math.min(1, (1 - u) * 3);
    }
  }
}

export function turnTo(a, b, f) { return a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * f; }
