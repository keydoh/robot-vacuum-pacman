// The static set: floor, walls, furniture, carpets, dock, and optionally a 3D scan.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { contours } from './house.js';

const PAINT_PX = 40; // floor paint pixels per metre
const TILED = /kitchen|bath|toilet|utility|wc|shower/i;

// [x, z, w, d, y0, y1, colour] as fractions of the footprint; y as fractions of full height.
const PARTS = {
  sofa: [1, 0x3f6f74, [[0, 0, 1, 1, 0, 0.45], [0, 0.72, 1, 0.28, 0.45, 1], [0, 0, 0.1, 0.72, 0.45, 0.7], [0.9, 0, 0.1, 0.72, 0.45, 0.7], [0.13, 0.05, 0.36, 0.64, 0.45, 0.56, 0x5c9298], [0.51, 0.05, 0.36, 0.64, 0.45, 0.56, 0x5c9298]]],
  armchair: [0.95, 0xd98032, [[0, 0, 1, 1, 0, 0.45], [0, 0, 0.26, 1, 0.45, 1], [0.26, 0, 0.74, 0.16, 0.45, 0.7], [0.26, 0.84, 0.74, 0.16, 0.45, 0.7]]],
  coffee: [0.42, 0x8a5a34, [[0, 0, 1, 1, 0.8, 1], [0.06, 0.1, 0.06, 0.12, 0, 0.8], [0.88, 0.1, 0.06, 0.12, 0, 0.8], [0.06, 0.78, 0.06, 0.12, 0, 0.8], [0.88, 0.78, 0.06, 0.12, 0, 0.8], [0.3, 0.3, 0.25, 0.4, 1, 1.12, 0xf4e6c8]]],
  tv: [1.05, 0x6e4a2f, [[0, 0, 1, 1, 0, 0.4], [0.12, 0.35, 0.76, 0.12, 0.44, 1, 0x15181c]]],
  plant: [1.1, 0x3d8b46, [[0.22, 0.22, 0.56, 0.56, 0, 0.35, 0xc9704a], [0.05, 0.05, 0.9, 0.9, 0.42, 0.7], [0.18, 0.18, 0.64, 0.64, 0.7, 1, 0x57a85c]]],
  shelf: [1.05, 0x9b6b40, [[0, 0, 1, 1, 0, 0.1], [0, 0, 1, 1, 0.45, 0.52], [0, 0, 1, 1, 0.93, 1], [0, 0, 1, 0.04, 0, 1], [0, 0.96, 1, 0.04, 0, 1], [0, 0, 0.04, 1, 0, 1], [0.96, 0, 0.04, 1, 0, 1], [0.12, 0.1, 0.76, 0.5, 0.1, 0.38, 0xb8432f], [0.12, 0.35, 0.76, 0.5, 0.52, 0.8, 0x2f6f9b]]],
  counter: [0.9, 0xe9e4d8, [[0, 0, 1, 0.96, 0, 0.94], [0, 0, 1, 1, 0.94, 1, 0x4a4f55], [0.55, 0.15, 0.24, 0.7, 1, 1.02, 0x15181c], [0.15, 0.2, 0.2, 0.55, 1, 1.02, 0xb9c4c9]]],
  island: [0.9, 0x2f5f73, [[0.03, 0.05, 0.94, 0.9, 0, 0.94], [0, 0, 1, 1, 0.94, 1, 0xefe9dc], [0.4, 0.3, 0.2, 0.36, 1, 1.12, 0xe07b39]]],
  fridge: [1.2, 0xd8dfe2, [[0, 0, 1, 1, 0, 1], [0.08, 1, 0.06, 0.05, 0.45, 0.9, 0x7c878c]]],
  table: [0.75, 0xa8713f, [[0.14, 0.12, 0.72, 0.76, 0.92, 1], [0.2, 0.18, 0.07, 0.06, 0, 0.92], [0.73, 0.18, 0.07, 0.06, 0, 0.92], [0.2, 0.76, 0.07, 0.06, 0, 0.92], [0.73, 0.76, 0.07, 0.06, 0, 0.92], [0, 0.18, 0.2, 0.24, 0.55, 0.6, 0x3c4a4f], [0, 0.58, 0.2, 0.24, 0.55, 0.6, 0x3c4a4f], [0.8, 0.18, 0.2, 0.24, 0.55, 0.6, 0x3c4a4f], [0.8, 0.58, 0.2, 0.24, 0.55, 0.6, 0x3c4a4f], [0, 0.18, 0.03, 0.24, 0, 1.2, 0x3c4a4f], [0, 0.58, 0.03, 0.24, 0, 1.2, 0x3c4a4f], [0.97, 0.18, 0.03, 0.24, 0, 1.2, 0x3c4a4f], [0.97, 0.58, 0.03, 0.24, 0, 1.2, 0x3c4a4f]]],
  bed: [0.95, 0xf3eee4, [[0, 0, 1, 1, 0, 0.3, 0x8a5a34], [0.03, 0.02, 0.94, 0.94, 0.3, 0.55], [0, 0, 1, 0.66, 0.42, 0.6, 0xc8553d], [0, 0.96, 1, 0.04, 0, 1, 0x8a5a34], [0.08, 0.74, 0.38, 0.18, 0.55, 0.7], [0.54, 0.74, 0.38, 0.18, 0.55, 0.7]]],
  nightstand: [0.55, 0x8a5a34, [[0, 0, 1, 1, 0, 1], [0.3, 0.3, 0.4, 0.4, 1, 1.7, 0xf6d98a]]],
  wardrobe: [1.2, 0xb98a5c, [[0, 0, 1, 1, 0, 1], [1, 0.42, 0.04, 0.03, 0.4, 0.7, 0x4a4f55], [1, 0.55, 0.04, 0.03, 0.4, 0.7, 0x4a4f55]]],
  bath: [0.6, 0xffffff, [[0, 0, 1, 0.12, 0, 1], [0, 0.88, 1, 0.12, 0, 1], [0, 0, 0.05, 1, 0, 1], [0.95, 0, 0.05, 1, 0, 1], [0, 0, 1, 1, 0, 0.3], [0.05, 0.12, 0.9, 0.76, 0.3, 0.75, 0x7cc4d8]]],
  toilet: [0.8, 0xffffff, [[0, 0, 0.3, 1, 0, 1], [0.3, 0.12, 0.7, 0.76, 0, 0.52], [0.4, 0.25, 0.5, 0.5, 0.52, 0.54, 0x7cc4d8]]],
  basin: [0.85, 0xffffff, [[0.3, 0.3, 0.7, 0.4, 0, 0.8, 0x8a5a34], [0, 0, 1, 1, 0.8, 1], [0.15, 0.15, 0.65, 0.7, 1, 1.02, 0x7cc4d8]]],
  desk: [0.75, 0xb98a5c, [[0, 0, 1, 1, 0.93, 1], [0, 0, 0.04, 1, 0, 0.93], [0.75, 0, 0.25, 1, 0, 0.93], [0.3, 0.6, 0.4, 0.08, 1.08, 1.6, 0x15181c], [0.32, 0.2, 0.36, 0.22, 1, 1.03, 0x3c4a4f]]],
  chair: [0.95, 0x3c4a4f, [[0.1, 0.1, 0.8, 0.8, 0.42, 0.52], [0.1, 0.1, 0.8, 0.1, 0.52, 1], [0.42, 0.42, 0.16, 0.16, 0.05, 0.42], [0.1, 0.42, 0.8, 0.16, 0, 0.05], [0.42, 0.1, 0.16, 0.8, 0, 0.05]]],
  beanbag: [0.6, 0xe0b43a, [[0, 0, 1, 1, 0, 0.5], [0.12, 0.12, 0.76, 0.76, 0.5, 0.85], [0.28, 0.28, 0.44, 0.44, 0.85, 1]]],
  other: [0.6, 0x9aa5a8, [[0, 0, 1, 1, 0, 1]]],
};

const colour = (geo, hex) => {
  const c = new THREE.Color(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  return geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
};

// Compass side (degrees clockwise from the top of the map) that each model's back is on.
const BACK = { sofa: 180, bed: 180, desk: 180, armchair: 270, toilet: 270, wardrobe: 270, shelf: 270 };

// Cut the corners off a contour so it reads as an arcade maze wall.
function rounded(loop, r) {
  return loop.flatMap((p, i) => {
    const a = loop.at(i - 1), b = loop[(i + 1) % loop.length], out = [];
    const la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]), k = Math.min(r, la / 2, lb / 2);
    const s = [p[0] + ((a[0] - p[0]) * k) / la, p[1] + ((a[1] - p[1]) * k) / la], e = [p[0] + ((b[0] - p[0]) * k) / lb, p[1] + ((b[1] - p[1]) * k) / lb];
    for (let j = 0; j <= 4; j++) {
      const t = j / 4, u = 1 - t;
      out.push([u * u * s[0] + 2 * u * t * p[0] + t * t * e[0], u * u * s[1] + 2 * u * t * p[1] + t * t * e[1]]);
    }
    return out;
  }).filter((p, i, all) => { const q = all.at(i - 1); return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-4; });
}

// A closed square-section neon tube along a loop.
function tube(loop, y, w) {
  const n = loop.length, pos = [], idx = [];
  loop.forEach((p, i) => {
    const a = loop.at(i - 1), b = loop[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    const nx = (-dy / l) * w, ny = (dx / l) * w;
    pos.push(p[0] + nx, y, p[1] + ny, p[0], y + w, p[1], p[0] - nx, y, p[1] - ny, p[0], y - w, p[1]);
    const j = (i + 1) % n;
    for (let k = 0; k < 4; k++) { const A = i * 4 + k, B = i * 4 + ((k + 1) % 4), C = j * 4 + k, D = j * 4 + ((k + 1) % 4); idx.push(A, C, B, B, C, D); }
  });
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

// Scans have stray points below the floor, so find the most common height among
// upward-facing vertices in the lower part of the scan.
function floorLevel(root, box) {
  const bins = new Map(), top = box.min.y + (box.max.y - box.min.y) * 0.4, p = new THREE.Vector3(), n = new THREE.Vector3(), step = 0.04;
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const { position, normal } = o.geometry?.attributes ?? {};
    if (!position || !normal) return;
    for (let i = 0; i < position.count; i += Math.ceil(position.count / 50000)) {
      if (n.fromBufferAttribute(normal, i).transformDirection(o.matrixWorld).y < 0.8) continue;
      const y = p.fromBufferAttribute(position, i).applyMatrix4(o.matrixWorld).y;
      if (y < top) bins.set(Math.round(y / step), (bins.get(Math.round(y / step)) ?? 0) + 1);
    }
  });
  const best = [...bins].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
  return best ? best[0] * step : box.min.y;
}

export class World {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.scanGroup = new THREE.Group();
    this.sun = new THREE.DirectionalLight(0xffffff, 2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.02;
    this.ambient = new THREE.HemisphereLight(0xffffff, 0x667788, 1);
    this.clip = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1.2);
    scene.add(this.group, this.scanGroup, this.sun, this.sun.target, this.ambient);
  }

  build(house, skin) {
    this.house = house; this.skin = skin;
    this.group.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); });
    this.group.clear();
    const { bounds: b, cell, w, h, ox, oy, at } = house, cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, size = Math.max(b.x1 - b.x0, b.y1 - b.y0);
    this.scene.background = new THREE.Color(skin.bg);
    this.scene.fog = new THREE.Fog(skin.bg, size * 1.3, size * 3.2);
    this.ambient.intensity = skin.ambient;
    this.sun.intensity = skin.sun;
    this.sun.position.set(cx - size * 0.45, size * 0.9, cy - size * 0.35);
    this.sun.target.position.set(cx, 0, cy);
    Object.assign(this.sun.shadow.camera, { left: -size * 0.75, right: size * 0.75, top: size * 0.75, bottom: -size * 0.75, near: 0.1, far: size * 3 });
    this.sun.shadow.camera.updateProjectionMatrix();

    // Floor: the raster itself, painted into a texture that also records where the robot has been.
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * cell * PAINT_PX); canvas.height = Math.round(h * cell * PAINT_PX);
    const base = document.createElement('canvas');
    base.width = canvas.width; base.height = canvas.height;
    const g = base.getContext('2d'), s = cell * PAINT_PX;
    const tone = new THREE.Color(), shades = [0, 0.03, -0.03, 0.045, -0.015];
    house.rooms.forEach((r, i) => {
      const tiled = skin.natural && TILED.test(r.name);
      tone.set(tiled ? 0xdfe6e4 : skin.floor).offsetHSL(0, 0, shades[i % 5] * (skin.natural || skin.lcd ? 0.6 : 0.5));
      g.fillStyle = tone.getStyle();
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (at(x, y) === r.id) g.fillRect(x * s, y * s, s + 0.5, s + 0.5);
      if (!skin.natural) return;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { // boards or tiles
        if (at(x, y) !== r.id) continue;
        g.fillStyle = tiled ? 'rgba(60,90,95,.28)' : 'rgba(90,55,20,.22)';
        if (y % (tiled ? 8 : 4) === 0) g.fillRect(x * s, y * s, s + 0.5, 0.8);
        if (tiled ? x % 8 === 0 : (x + Math.floor(y / 4) * 13) % 32 === 0) g.fillRect(x * s, y * s, 0.8, s + 0.5);
      }
    });
    for (const c of house.carpets) {
      const [x, y, W, H] = [(c.x - ox) * PAINT_PX, (c.y - oy) * PAINT_PX, c.w * PAINT_PX, c.h * PAINT_PX], col = new THREE.Color(skin.carpet);
      g.fillStyle = col.getStyle(); g.fillRect(x, y, W, H);
      g.strokeStyle = col.offsetHSL(0, 0, skin.lcd ? -0.12 : 0.16).getStyle(); g.lineWidth = 3;
      g.strokeRect(x + 5, y + 5, W - 10, H - 10);
      g.lineWidth = 1.5; g.strokeRect(x + 10, y + 10, W - 20, H - 20);
    }
    // Furniture stands on whatever floor surrounds it.
    if (skin.natural || skin.lcd) for (const f of house.furniture) {
      const r = house.roomAt(f.x + f.w / 2, f.y + f.h + 0.1) || house.roomAt(f.x + f.w / 2, f.y - 0.1) || house.roomAt(f.x + f.w + 0.1, f.y + f.h / 2);
      g.globalCompositeOperation = 'destination-over';
      g.fillStyle = tone.set(skin.natural && TILED.test(house.room(r)?.name) ? 0xdfe6e4 : skin.floor).getStyle();
      g.fillRect((f.x - ox) * PAINT_PX, (f.y - oy) * PAINT_PX, f.w * PAINT_PX, f.h * PAINT_PX);
      g.globalCompositeOperation = 'source-over';
    }
    this.paint = { base, canvas, ctx: canvas.getContext('2d'), tex: new THREE.CanvasTexture(canvas), t: Infinity };
    this.paint.tex.colorSpace = THREE.SRGBColorSpace;
    this.paint.tex.anisotropy = 8;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(w * cell, h * cell), new THREE.MeshLambertMaterial({ map: this.paint.tex, transparent: true, depthWrite: false }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(ox + (w * cell) / 2, 0, oy + (h * cell) / 2);
    floor.receiveShadow = true;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(size * 9, size * 9), new THREE.MeshLambertMaterial({ color: skin.bg }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(cx, -0.03, cy);
    ground.receiveShadow = true;
    this.group.add(ground, floor);
    this.floor = floor;
    if (!skin.natural && !skin.lcd) {
      const grid = new THREE.GridHelper(size * 6, Math.round(size * 6), skin.line, skin.line);
      grid.material.transparent = true; grid.material.opacity = 0.09;
      grid.position.set(cx, -0.02, cy);
      this.group.add(grid);
    }

    this.fixtures = new THREE.Group();
    this.group.add(this.fixtures);
    this.#walls();
    house.furniture.forEach((f) => this.#furniture(f));

    // Dock
    const dock = new THREE.Group(), dark = new THREE.MeshLambertMaterial({ color: skin.natural ? 0x22282b : skin.furniture }), glow = new THREE.MeshBasicMaterial({ color: skin.line ?? 0x2fa36b });
    const tower = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.46, 0.4), dark), light = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.05, 0.26), glow);
    const ramp = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.02, 0.4), dark);
    tower.position.set(0.2, 0.23, 0); light.position.set(0.08, 0.38, 0); ramp.position.set(-0.08, 0.01, 0);
    tower.castShadow = true;
    dock.add(tower, light, ramp);
    dock.position.set(house.dock.x, 0, house.dock.y);
    const side = [[0.35, 0, 0], [0, 0.35, -Math.PI / 2], [-0.35, 0, Math.PI], [0, -0.35, Math.PI / 2]].find(([x, y]) => !house.roomAt(house.dock.x + x, house.dock.y + y));
    dock.rotation.y = side ? side[2] : 0; // back to the nearest wall
    this.group.add(dock);
    this.#dressScan();
  }

  #walls() {
    const { house, skin } = this, { w, h, cell, ox, oy, at } = house, H = skin.wallH;
    const X = (v) => ox + v * cell, Y = (v) => oy + v * cell;
    const inFurniture = new Uint8Array(w * h);
    for (const f of house.furniture) for (let y = Math.round((f.y - oy) / cell); y < Math.round((f.y + f.h - oy) / cell); y++)
      for (let x = Math.round((f.x - ox) / cell); x < Math.round((f.x + f.w - ox) / cell); x++) inFurniture[y * w + x] = 1;
    // Wall = not floor, not furniture, within two pixels of either.
    const solid = new Uint8Array(w * h), near = (x, y) => {
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (at(x + i, y + j) || inFurniture[(y + j) * w + x + i]) return true;
      return false;
    };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) solid[y * w + x] = !at(x, y) && !inFurniture[y * w + x] && near(x, y) ? 1 : 0;
    const boxes = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { // greedy merge into boxes
      if (!solid[y * w + x]) continue;
      let W = 1, D = 1;
      while (x + W < w && solid[y * w + x + W]) W++;
      grow: while (y + D < h) { for (let i = 0; i < W; i++) if (!solid[(y + D) * w + x + i]) break grow; D++; }
      for (let j = 0; j < D; j++) solid.fill(0, (y + j) * w + x, (y + j) * w + x + W);
      boxes.push([x, y, W, D]);
    }
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: skin.wall }), boxes.length), m = new THREE.Matrix4();
    boxes.forEach(([x, y, W, D], i) => mesh.setMatrixAt(i, m.makeScale(W * cell, H, D * cell).setPosition(X(x + W / 2), H / 2, Y(y + D / 2))));
    mesh.castShadow = mesh.receiveShadow = true;
    this.fixtures.add(mesh);
    if (skin.line === null) return;
    const lines = contours(w, h, (x, y) => at(x, y) > 0).filter((l) => l.length > 3)
      .map((l) => tube(rounded(l.map(([x, y]) => [X(x), Y(y)]), 0.12), H + 0.015, 0.022));
    this.fixtures.add(new THREE.Mesh(mergeGeometries(lines), new THREE.MeshBasicMaterial({ color: skin.line, side: THREE.DoubleSide })));
  }

  #furniture(f) {
    const { skin } = this, [height, main, parts] = PARTS[f.type] ?? PARTS.other, H = height * (skin.tall / 1.05);
    // A stated angle wins; otherwise only shelves are turned, to run along their longer side.
    const turns = f.angle === undefined ? (f.type === 'shelf' && f.w > f.h ? 1 : 0) : (((Math.round((f.angle - (BACK[f.type] ?? 0)) / 90) % 4) + 4) % 4);
    const geos = parts.map(([x, z, w, d, y0, y1, c]) => {
      for (let i = 0; i < turns; i++) [x, z, w, d] = [1 - z - d, x, d, w];
      const g = new THREE.BoxGeometry(w * f.w, (y1 - y0) * H, d * f.h).translate((x + w / 2) * f.w, ((y0 + y1) / 2) * H, (z + d / 2) * f.h);
      return colour(g, skin.natural ? c ?? main : skin.furniture);
    });
    const mesh = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshLambertMaterial({ vertexColors: true }));
    mesh.position.set(f.x, 0.001, f.y);
    mesh.castShadow = mesh.receiveShadow = true;
    this.fixtures.add(mesh);
    if (skin.edge === null) return;
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry), new THREE.LineBasicMaterial({ color: skin.edge, transparent: true, opacity: 0.6 }));
    e.position.copy(mesh.position);
    this.fixtures.add(e);
  }

  // Paint the cleaned lane up to time t. Rewinding repaints from the start.
  paintTo(track, t) {
    const p = this.paint, { ctx } = p, { ox, oy } = this.house;
    if (Math.abs(t - p.t) < 0.4) return;
    if (t < p.t) {
      p.i = 1; p.t = 0;
      ctx.clearRect(0, 0, p.canvas.width, p.canvas.height);
      if (!this.scan) ctx.drawImage(p.base, 0, 0); // over a scan, show only the lanes
    }
    const S = track.samples;
    ctx.strokeStyle = this.skin.paint; ctx.lineWidth = 0.19 * PAINT_PX; ctx.lineCap = 'butt'; ctx.lineJoin = 'round';
    ctx.beginPath();
    let pen = false;
    for (; p.i < S.length && S[p.i].t <= t; p.i++) {
      const a = S[p.i - 1], b = S[p.i];
      if (b.state !== 'cleaning') { pen = false; continue; }
      if (!pen) ctx.moveTo((a.x - ox) * PAINT_PX, (a.y - oy) * PAINT_PX);
      ctx.lineTo((b.x - ox) * PAINT_PX, (b.y - oy) * PAINT_PX);
      pen = true;
    }
    ctx.stroke();
    p.t = t;
    p.tex.needsUpdate = true;
  }

  // ---- 3D scan ----
  async loadScan(data) { // ArrayBuffer of a .glb
    const { scene } = await new GLTFLoader().parseAsync(data, '');
    this.scanGroup.clear();
    this.scan = scene;
    this.scanGroup.add(scene);
    const box = new THREE.Box3().setFromObject(scene), mid = box.getCenter(new THREE.Vector3());
    scene.position.set(-mid.x, -floorLevel(scene, box), -mid.z);
    this.#dressScan();
    // First guess: right size already (scans are in metres), centred, whichever quarter turn fits the plan best.
    const b = this.house.bounds, wide = b.x1 - b.x0 > b.y1 - b.y0, sWide = box.max.x - box.min.x > box.max.z - box.min.z;
    return { x: 0, y: 0, turn: wide === sWide ? 0 : 90, scale: 1, lift: 0, cut: 1.2 };
  }

  placeScan({ x, y, turn, scale, lift, cut }) {
    const b = this.house.bounds;
    this.scanGroup.position.set((b.x0 + b.x1) / 2 + x, lift, (b.y0 + b.y1) / 2 + y);
    this.scanGroup.rotation.y = (-turn * Math.PI) / 180;
    this.scanGroup.scale.setScalar(scale);
    this.clip.constant = cut;
  }

  removeScan() { this.scanGroup.clear(); this.scan = null; this.#dressScan(); }

  // The scan replaces walls and furniture; in a game its colours are remapped to that game's two tones.
  #dressScan() {
    if (this.fixtures) {
      this.fixtures.visible = !this.scan;
      this.floor.position.y = this.scan ? 0.03 : 0;
      this.paint.t = Infinity;
    }
    const tones = this.skin?.scan?.map((c) => new THREE.Color(c));
    this.scan?.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = o.receiveShadow = true;
      o.userData.original ??= o.material;
      const dress = (src) => {
        const m = src.clone();
        m.clippingPlanes = [this.clip]; m.side = THREE.DoubleSide;
        if ('metalness' in m) { m.metalness = 0; m.metalnessMap = null; m.roughness = 1; } // no environment to reflect
        if (tones) {
          m.onBeforeCompile = (sh) => {
            Object.assign(sh.uniforms, { toneA: { value: tones[0] }, toneB: { value: tones[1] } });
            sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'uniform vec3 toneA, toneB;\nvoid main() {')
              .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(toneA, toneB, sqrt(dot(diffuseColor.rgb, vec3(.3, .59, .11))));');
          };
          m.customProgramCacheKey = () => 'tones';
        }
        return m;
      };
      const src = o.userData.original;
      o.material = Array.isArray(src) ? src.map(dress) : dress(src);
    });
  }
}
