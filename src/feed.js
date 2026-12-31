// Live feed contract, shared by the server and the page:
//   poll(run, since) -> { run, samples, obstacles }
// run identifies the clean; if it differs from what the page has, the page starts over.
import { simulate, MISSIONS } from './mock.js';

export function simulatedFeed(house, { speed = 1, skip = 0.12 } = {}) {
  const { samples, obstacles } = simulate(house, MISSIONS[0]), end = samples.at(-1).t;
  let started = Date.now() - (skip * end * 1000) / speed, n = 1;
  return (run, since) => {
    let t = ((Date.now() - started) / 1000) * speed;
    if (t > end + 60) { started = Date.now(); t = 0; n++; }
    const id = `demo-${n}`, from = run === id ? since : -1;
    return { run: id, samples: samples.filter((s) => s.t > from && s.t <= t), obstacles: obstacles.filter((o) => o.t > from && o.t <= t) };
  };
}
