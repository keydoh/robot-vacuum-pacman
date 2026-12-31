import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { homeAssistant, houseFromCamera, point } from '../src/homeassistant.js';
import { houseFromMap } from '../src/house.js';
import { Track } from '../src/track.js';

// Made-up flat, in the shape the add-on uses.
const camera = {
  charger_position: { x: 200, y: 300, a: 0 }, vacuum_position: { x: 200, y: 300, a: 0 },
  rooms: {
    1: { x0: 0, y0: 0, x1: 4000, y1: 3000, room_id: 1, name: 'Lounge', visibility: 'Visible' },
    2: { x0: 0, y0: 2000, x1: 1000, y1: 3000, room_id: 2, name: 'Loo', visibility: 'Visible' },
    3: { x0: 0, y0: 3000, x1: 9000, y1: 9000, room_id: 3, name: 'Terrace', visibility: 'Hidden' },
  },
  carpets: [[1500, 500, 2500, 500, 2500, 1500, 1500, 1500], [1500, 500, 2500, 500, 2500, 1500, 1500, 1500]],
  furnitures: [{ type: 'Two-Seat Sofa', x0: 2000, y0: 2200, width: 1600, height: 800, angle: 0 }, { type: 'Food Bowl', x0: 100, y0: 100, width: 200, height: 200, angle: 0 }],
  obstacles: { 1: { x: 3000, y: 1000, type: 'Sock' }, 2: { x: 3000, y: 1100, type: 'Base' } },
};

test('positions are read from objects and from text, with y flipped', () => {
  assert.deepEqual(point('(-500, 250, a = 90)'), { x: -0.5, y: -0.25 });
  assert.deepEqual(point({ x: 1000, y: -2000 }), { x: 1, y: 2 });
  assert.equal(point(null), null);
});

test('room rectangles become a house', () => {
  const h = houseFromCamera(camera), name = (x, y) => h.room(h.roomAt(x, -y))?.name;
  assert.equal(name(3.5, 0.5), 'Lounge');
  assert.equal(name(0.5, 2.5), 'Loo'); // the smaller room wins where boxes overlap
  assert.equal(name(5, 5), undefined); // hidden room left out
  assert.equal(name(2.8, 2.6), undefined); // sofa blocks the floor
  assert.equal(h.carpets.length, 1);
  assert.ok(h.onCarpet(2, -1));
});

test('a clean polled from Home Assistant plays as a game', async (t) => {
  const vac = { state: 'docked', attributes: { battery: 90, started: false, docked: true } }, cam = { state: 'x', attributes: structuredClone(camera) };
  const srv = createServer((q, r) => {
    if (q.headers.authorization !== 'Bearer secret') return r.writeHead(401).end();
    r.end(JSON.stringify(q.url.includes('vacuum.') ? vac : cam));
  }).listen(0);
  t.after(() => srv.close());
  await new Promise((r) => srv.once('listening', r));
  let clock = 1000;
  const url = `http://127.0.0.1:${srv.address().port}`, ha = homeAssistant({ url, token: 'secret', robot: 'r', now: () => clock });
  const house = houseFromMap(await ha.getMap()), track = new Track(house);
  const idle = await ha.poll();
  assert.equal(idle.samples[0].state, 'idle');
  assert.equal((await ha.poll()).samples.length, 0); // nothing new while docked

  const step = async (state, attributes, x, y) => {
    clock += 3000;
    vac.state = state; Object.assign(vac.attributes, attributes);
    cam.attributes.vacuum_position = { x, y, a: 0 };
    const got = await ha.poll();
    track.push(got.samples, got.obstacles);
    return got.run;
  };
  const run = await step('cleaning', { started: true, docked: false }, 500, 1000);
  assert.notEqual(run, idle.run);
  for (let x = 1300; x <= 3700; x += 800) await step('cleaning', {}, x, 1000);
  await step('error', {}, 3700, 1000);
  await step('cleaning', {}, 3700, 1200);
  await step('cleaning', { washing: true }, 200, 300);
  await step('returning', { washing: false, returning: true }, 300, 300);
  assert.equal(await step('docked', { started: false, returning: false }, 200, 300), run);
  assert.deepEqual(track.samples.map((s) => s.state).slice(-5), ['error', 'cleaning', 'washing', 'returning', 'done']);
  const kinds = track.events.map((e) => e.type);
  for (const k of ['power', 'fruit', 'stuck', 'free', 'washing', 'done']) assert.ok(kinds.includes(k), k);
  assert.deepEqual(track.obstacles.map((o) => o.type), ['Sock']);
  assert.ok(track.order.length > 8);

  await assert.rejects(homeAssistant({ url, token: 'wrong', robot: 'r' }).poll(), /401/);
});
