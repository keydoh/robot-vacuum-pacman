// Reads a Dreame robot through Home Assistant's REST API and the dreame-vacuum add-on.
// Add-on coordinates are millimetres with y pointing up; ours are metres with y pointing down.
import { makeHouse, mapFromHouse } from './house.js';

const CELL = 0.05;
const KINDS = [[/sofa|couch/i, 'sofa'], [/armchair/i, 'armchair'], [/dining/i, 'table'], [/coffee|tea table/i, 'coffee'], [/tv/i, 'tv'], [/bedside|nightstand/i, 'nightstand'], [/bed/i, 'bed'],
  [/wardrobe/i, 'wardrobe'], [/shel|bookcase|cabinet/i, 'shelf'], [/fridge|refrigerator/i, 'fridge'], [/toilet/i, 'toilet'], [/bath/i, 'bath'], [/desk/i, 'desk'], [/chair/i, 'chair'], [/plant/i, 'plant']];
const DRIVES_UNDER = new Set(['table', 'chair']);
const NOT_CLUTTER = /^base$|furniture/i; // furniture parts the add-on also lists as obstacles

// Positions arrive as { x, y, a } or as text like "(-487, -72, a = 0)".
export function point(p) {
  const [x, y] = typeof p === 'string' ? p.match(/-?\d+(\.\d+)?/g)?.map(Number) ?? [] : [p?.x, p?.y];
  return Number.isFinite(x) && Number.isFinite(y) ? { x: x / 1000, y: -y / 1000 } : null;
}

// The map camera only gives each room's bounding box, so this plan is approximate.
export function houseFromCamera(a) {
  const rooms = Object.values(a.rooms ?? {}).filter((r) => r.visibility !== 'Hidden')
    .sort((p, q) => (q.x1 - q.x0) * (q.y1 - q.y0) - (p.x1 - p.x0) * (p.y1 - p.y0)); // smaller rooms drawn last, on top
  if (!rooms.length) throw new Error('the map has no rooms yet');
  const C = (mm) => Math.round(mm / 1000 / CELL), M = 3;
  const left = Math.min(...rooms.map((r) => C(r.x0))) - M, top = Math.min(...rooms.map((r) => C(-r.y1))) - M;
  const w = Math.max(...rooms.map((r) => C(r.x1))) + M - left, h = Math.max(...rooms.map((r) => C(-r.y0))) + M - top;
  const grid = new Uint8Array(w * h);
  const fill = (id, x0, y0, x1, y1) => {
    for (let y = Math.max(0, y0 - top); y < Math.min(h, y1 - top); y++) for (let x = Math.max(0, x0 - left); x < Math.min(w, x1 - left); x++) if (id || grid[y * w + x]) grid[y * w + x] = id;
  };
  for (const r of rooms) fill(r.room_id, C(r.x0), C(-r.y1), C(r.x1), C(-r.y0));
  const furniture = (a.furnitures ?? []).flatMap((f) => {
    const type = KINDS.find(([re]) => re.test(f.type))?.[1];
    return type ? [{ type, x: f.x0 / 1000, y: -(f.y0 + f.height) / 1000, w: f.width / 1000, h: f.height / 1000, angle: f.angle }] : [];
  });
  for (const f of furniture) if (!DRIVES_UNDER.has(f.type)) fill(0, C(f.x * 1000), C(f.y * 1000), C((f.x + f.w) * 1000), C((f.y + f.h) * 1000));
  const carpets = [...new Set((a.carpets ?? []).map(String))].map((s) => {
    const n = s.split(',').map(Number), xs = n.filter((v, i) => i % 2 === 0), ys = n.filter((v, i) => i % 2);
    return { x: Math.min(...xs) / 1000, y: -Math.max(...ys) / 1000, w: (Math.max(...xs) - Math.min(...xs)) / 1000, h: (Math.max(...ys) - Math.min(...ys)) / 1000 };
  });
  return makeHouse({
    cell: CELL, w, h, ox: left * CELL, oy: top * CELL, grid, carpets, furniture,
    rooms: rooms.map((r) => ({ id: r.room_id, name: r.name })), dock: point(a.charger_position) ?? { x: 0, y: 0 },
  });
}

// Our state names, or null when the robot is not on a job.
export function stateOf({ state, attributes: a }) {
  if (state === 'error') return 'error';
  if (a.washing) return 'washing';
  if (a.returning || a.returning_to_wash || state === 'returning') return 'returning';
  if (state === 'cleaning') return 'cleaning';
  if (a.started) return a.charging ? 'charging' : 'idle'; // topping up or paused mid-clean
  return null;
}

export function homeAssistant({ url, token, robot, now = Date.now }) {
  const read = async (entity) => {
    const r = await fetch(new URL(`/api/states/${entity}`, url), { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(`Home Assistant answered ${r.status} for ${entity}`);
    return r.json();
  };
  const camera = `camera.${robot}_map`;
  let job = null, seen = new Set(), last = null, map = null;

  return {
    async getMap() {
      try { map = mapFromHouse(houseFromCamera((await read(camera)).attributes)); } catch (e) { if (!map) throw e; }
      return map;
    },
    // Returns only what is new. The server calls this on a timer and keeps the history.
    async poll() {
      const [vac, cam] = await Promise.all([read(`vacuum.${robot}`), read(camera)]);
      if (vac.state === 'unavailable' || cam.state === 'unavailable') throw new Error('the robot is unavailable');
      const a = cam.attributes, at = point(a.vacuum_position) ?? last ?? point(a.charger_position) ?? { x: 0, y: 0 }, state = stateOf(vac);
      const working = state && !(state === 'error' && !vac.attributes.started && !job?.active);
      if (!job || (working && !job.active)) { job = { run: String(now()), start: now(), active: !!working }; seen = new Set(); last = null; }
      const t = (now() - job.start) / 1000, samples = [], obstacles = [];
      const next = { ...at, state: working ? state : job.active ? 'done' : 'idle', battery: Number(vac.attributes.battery ?? vac.attributes.battery_level ?? 0) };
      if (!last || next.state !== last.state || Math.hypot(at.x - last.x, at.y - last.y) > 0.01 || (job.active && t - last.t > 10)) {
        last = { t, ...next };
        samples.push(last);
      }
      if (!working) job.active = false;
      else for (const o of Object.values(a.obstacles ?? {})) {
        const p = point(o), key = `${o.type}${o.x},${o.y}`;
        if (seen.has(key) || NOT_CLUTTER.test(o.type) || Math.hypot(p.x - at.x, p.y - at.y) > 0.8) continue;
        seen.add(key); obstacles.push({ ...p, t, type: o.type });
      }
      return { run: job.run, samples, obstacles };
    },
  };
}
