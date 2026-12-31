// A house is a raster: one byte per map pixel, 0 = not floor, otherwise a room id.
// That is what the robot itself knows, so walls, mazes and pellets are all derived from it.
// Units are metres. Map x is world x, map y is world z.

export function makeHouse({ cell, w, h, ox = 0, oy = 0, grid, rooms, dock, carpets = [], furniture = [] }) {
  const at = (ix, iy) => (ix < 0 || iy < 0 || ix >= w || iy >= h ? 0 : grid[iy * w + ix]);
  const roomAt = (x, y) => at(Math.floor((x - ox) / cell), Math.floor((y - oy) / cell));
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  const stat = new Map(rooms.map((r) => [r.id, { n: 0, x: 0, y: 0 }]));
  for (let iy = 0; iy < h; iy++) for (let ix = 0; ix < w; ix++) {
    const id = at(ix, iy);
    if (!id) continue;
    x0 = Math.min(x0, ix); x1 = Math.max(x1, ix + 1);
    y0 = Math.min(y0, iy); y1 = Math.max(y1, iy + 1);
    const s = stat.get(id);
    if (s) { s.n++; s.x += ix + 0.5; s.y += iy + 0.5; }
  }
  rooms = rooms.filter((r) => stat.get(r.id).n).map((r) => {
    const s = stat.get(r.id);
    return { ...r, area: s.n * cell * cell, x: ox + (s.x / s.n) * cell, y: oy + (s.y / s.n) * cell };
  });
  return {
    cell, w, h, ox, oy, grid, rooms, dock, carpets, furniture, at, roomAt,
    room: (id) => rooms.find((r) => r.id === id),
    onCarpet: (x, y) => carpets.some((c) => x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h),
    bounds: { x0: ox + x0 * cell, y0: oy + y0 * cell, x1: ox + x1 * cell, y1: oy + y1 * cell },
  };
}

// Outlines of every region where inside(ix, iy) is true, as closed loops of grid corners.
export function contours(w, h, inside) {
  const next = new Map();
  const key = (x, y) => y * (w + 1) + x;
  const add = (ax, ay, bx, by) => {
    const k = key(ax, ay);
    next.has(k) ? next.get(k).push([bx, by]) : next.set(k, [[bx, by]]);
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!inside(x, y)) continue;
    if (!inside(x, y - 1)) add(x, y, x + 1, y);
    if (!inside(x + 1, y)) add(x + 1, y, x + 1, y + 1);
    if (!inside(x, y + 1)) add(x + 1, y + 1, x, y + 1);
    if (!inside(x - 1, y)) add(x, y + 1, x, y);
  }
  const loops = [];
  for (const [k, outs] of next) {
    while (outs.length) {
      let [x, y] = [k % (w + 1), Math.floor(k / (w + 1))];
      const loop = [];
      for (let e = outs; e?.length; e = next.get(key(x, y))) {
        loop.push([x, y]);
        [x, y] = e.pop();
      }
      loops.push(loop.filter(([px, py], i) => {
        const a = loop.at(i - 1), b = loop[(i + 1) % loop.length];
        return (px - a[0]) * (b[1] - py) !== (py - a[1]) * (b[0] - px);
      }));
    }
  }
  return loops;
}

// ---- Valetudo v2 map JSON <-> house -------------------------------------------------
// Points are centimetres, pixels are multiples of pixelSize (also cm).
// carpets/furniture are our own optional extras, in metres.

export function houseFromMap(map) {
  const px = map.pixelSize, cell = px / 100;
  const runs = [], rooms = [];
  for (const layer of map.layers) {
    if (layer.type !== 'segment' && layer.type !== 'floor') continue;
    const id = layer.type === 'floor' ? 255 : rooms.length + 1;
    if (id === 255 && !rooms.some((r) => r.id === 255)) rooms.push({ id, name: 'Floor' });
    else if (id !== 255) rooms.push({ id, name: layer.metaData.name || `Room ${layer.metaData.segmentId}` });
    const c = layer.compressedPixels ?? [], p = layer.pixels ?? [];
    for (let i = 0; i < c.length; i += 3) runs.push([c[i], c[i + 1], c[i + 2], id]);
    for (let i = 0; i < p.length; i += 2) runs.push([p[i], p[i + 1], 1, id]);
  }
  let x0 = Infinity, y0 = Infinity, x1 = 0, y1 = 0;
  for (const [x, y, n] of runs) {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + n); y1 = Math.max(y1, y + 1);
  }
  x0 -= 3; y0 -= 3;
  const w = x1 + 3 - x0, h = y1 + 3 - y0, grid = new Uint8Array(w * h);
  runs.sort((a, b) => b[3] - a[3]); // plain floor first, so named rooms win
  for (const [x, y, n, id] of runs) grid.fill(id, (y - y0) * w + x - x0, (y - y0) * w + x - x0 + n);
  const dock = map.entities.find((e) => e.type === 'charger_location')?.points ?? [0, 0];
  return makeHouse({
    cell, w, h, ox: x0 * cell, oy: y0 * cell, grid, rooms,
    dock: { x: dock[0] / 100, y: dock[1] / 100 }, carpets: map.carpets, furniture: map.furniture,
  });
}

export function mapFromHouse(house) {
  const { cell, w, h, ox, oy, at } = house, bx = Math.round(ox / cell), by = Math.round(oy / cell);
  return {
    metaData: { version: 2 },
    pixelSize: Math.round(cell * 100),
    layers: house.rooms.map((r) => {
      const compressedPixels = [];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (at(x, y) !== r.id) continue;
        const s = x;
        while (at(x + 1, y) === r.id) x++;
        compressedPixels.push(s + bx, y + by, x - s + 1);
      }
      return { type: 'segment', metaData: { segmentId: String(r.id), name: r.name }, compressedPixels };
    }),
    entities: [{ type: 'charger_location', points: [house.dock.x * 100, house.dock.y * 100] }],
    carpets: house.carpets,
    furniture: house.furniture,
  };
}
