// Picks the moments worth watching again and turns them into an edit list.
// clip = { from, to, rate, shot, title, sub }  (from/to in run seconds, rate = playback speed)

export function highlights(track, game) {
  const { events, house, end } = track, clips = [];
  const add = (from, to, rate, shot, title, sub) => clips.push({ from: Math.max(0, from), to: Math.min(end, to), rate, shot, title, sub });
  const clock = (t) => (t < 60 ? 'in the first minute' : `${Math.floor(t / 60)} min in`), done = track.samples.at(-1).state === 'done';
  const name = (id) => house.room(id)?.name ?? 'the house';
  const rooms = track.rooms(end).filter((r) => r.share > 0.8);

  // Best ghost combo of each boost, top two.
  if (game === 'pacman') {
    const best = events.filter((e) => e.type === 'ghost').sort((a, b) => b.combo - a.combo || a.t - b.t);
    for (const e of best.filter((e, i) => best.findIndex((o) => Math.abs(o.t - e.t) < 90) === i).slice(0, 2))
      add(e.t - 14, e.t + 4, 3.5, 'crane', e.combo > 1 ? `${e.combo}-ghost combo` : 'Ghost eaten', `Carpet boost in the ${name(e.room).toLowerCase()}, ${clock(e.t)}`);
  }
  for (const e of events.filter((e) => e.type === 'fruit').slice(0, 2)) add(e.t - 9, e.t + 9, 3.5, 'low', `${e.label} dodged`, `${name(e.room)}, ${clock(e.t)}`);
  for (const e of events.filter((e) => e.type === 'stuck').slice(0, 2)) {
    const free = events.find((f) => f.type === 'free' && f.t > e.t);
    add(e.t - 12, (free?.t ?? e.t + 20) + 6, 9, 'crane', 'Stuck!', `${name(e.room)}, ${free ? `free after ${Math.round(free.t - e.t)} seconds` : 'needed a hand'}`);
  }
  const clears = events.filter((e) => e.type === 'clear');
  if (clears.length) {
    const biggest = clears.reduce((b, e) => (house.room(e.room).area > house.room(b.room).area ? e : b));
    const start = clears.filter((e) => e.t < biggest.t).at(-1)?.t ?? 0;
    add(start, biggest.t, Math.max(8, (biggest.t - start) / 8), 'follow', `${biggest.label} cleared`, `${house.room(biggest.room).area.toFixed(0)} m² in ${Math.round((biggest.t - start) / 60)} minutes, time lapse`);
  }
  clips.sort((a, b) => a.from - b.from);
  clips.unshift({ from: 0, to: end, rate: Math.max(20, end / 9), shot: 'top', title: done ? 'The whole run' : 'The run so far', sub: `${rooms.length} ${rooms.length === 1 ? 'room' : 'rooms'} finished, ${Math.round(end / 60)} minutes, one time lapse` });
  if (done) add(end - 26, end, 6, 'chase', 'Home to the dock', `${track.samples.at(-1).battery}% battery left`);
  return clips.filter((c) => c.to - c.from > 1);
}
