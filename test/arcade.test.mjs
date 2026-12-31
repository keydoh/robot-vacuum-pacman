import test from 'node:test';
import assert from 'node:assert/strict';
import { demoHouse, simulate, MISSIONS } from '../src/mock.js';
import { houseFromMap, mapFromHouse } from '../src/house.js';
import { Track } from '../src/track.js';
import { highlights } from '../src/highlights.js';

const house = demoHouse(), run = simulate(house, MISSIONS[0]);
const track = new Track(house).push(run.samples, run.obstacles);

test('the simulated robot stays on the floor and moves at a plausible speed', () => {
  run.samples.forEach((s, i) => {
    assert.ok(house.roomAt(s.x, s.y), `off the floor at t=${s.t}`);
    const p = run.samples[i - 1];
    if (p) assert.ok(Math.hypot(s.x - p.x, s.y - p.y) / (s.t - p.t) < 0.31);
  });
});

test('a full clean finishes every room and reports missed floor', () => {
  for (const r of track.rooms(track.end)) assert.ok(r.share > 0.8, `${r.name} ${r.share}`);
  assert.ok(track.rooms(track.end).some((r) => r.share < 0.95));
  assert.equal(track.events.filter((e) => e.type === 'clear').length, house.rooms.length);
});

test('live batches give the same game as a whole replay', () => {
  const live = new Track(house);
  for (let i = 0; i < run.samples.length; i += 7) {
    const batch = run.samples.slice(i, i + 7), from = run.samples[i - 1]?.t ?? -1;
    live.push(batch, run.obstacles.filter((o) => o.t > from && o.t <= batch.at(-1).t));
  }
  assert.deepEqual(live.events, track.events);
  assert.deepEqual(live.order, track.order);
  assert.deepEqual(live.ghosts, track.ghosts);
});

test('sparse samples, a few seconds apart, still clean the lanes between them', () => {
  const sparse = new Track(house).push(run.samples.filter((s, i) => i % 5 === 0), run.obstacles);
  assert.ok(sparse.order.length > track.order.length * 0.95);
});

test('score never goes down', () => {
  let last = 0;
  for (let t = 0; t <= track.end; t += 20) { const s = track.score(t); assert.ok(s >= last); last = s; }
});

test('map JSON round trip keeps rooms, floor and dock', () => {
  const back = houseFromMap(JSON.parse(JSON.stringify(mapFromHouse(house))));
  assert.deepEqual(back.rooms.map((r) => r.name), house.rooms.map((r) => r.name));
  back.rooms.forEach((r, i) => assert.ok(Math.abs(r.area - house.rooms[i].area) < 1e-9));
  assert.ok(Math.abs(back.dock.x - house.dock.x) < 1e-9);
  assert.equal(back.room(back.roomAt(1.1, 1.1)).name, 'Living room');
});

test('every highlight clip lies inside the run', () => {
  for (const game of ['pacman', 'house']) for (const m of MISSIONS) {
    const r = simulate(house, m), tr = new Track(house).push(r.samples, r.obstacles), clips = highlights(tr, game);
    assert.ok(clips.length >= 3);
    for (const c of clips) assert.ok(c.from >= 0 && c.to <= tr.end && c.to > c.from && c.rate > 0, c.title);
  }
});
