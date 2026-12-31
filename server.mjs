// Serves the page and three small endpoints. No dependencies.
//   GET /api/house            the map (Valetudo v2 JSON, plus optional carpets, furniture, scan)
//   GET /api/live?run=&since= new samples from the clean in progress
//   GET /api/runs[/id]        finished cleans, recorded in runs/
import { createServer } from 'node:http';
import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { join, normalize, extname, sep } from 'node:path';
import { demoHouse } from './src/mock.js';
import { mapFromHouse } from './src/house.js';
import { simulatedFeed } from './src/feed.js';

const ROOT = import.meta.dirname, RUNS = join(ROOT, 'runs');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary' };
const PUBLIC = /^(index\.html|style\.css|(src|vendor|scans)\/.+)$/;

// ---- The robot. Swap these two for the real Dreame API. ----
const house = demoHouse();
const getMap = async () => mapFromHouse(house);
const poll = simulatedFeed(house, { speed: Number(process.env.SIM_SPEED ?? 1) });
// ------------------------------------------------------------

// Record every clean as it happens. Save it when the robot is done, or when the next one starts
// (the last sample may never arrive if the connection drops).
let rec = { run: null, since: -1, samples: [], obstacles: [] };
async function record() {
  const { run, samples, obstacles } = await poll(rec.run, rec.since);
  if (run !== rec.run) {
    await save();
    rec = { run, started: Date.now(), since: -1, samples: [], obstacles: [], saved: false };
  }
  rec.samples.push(...samples); rec.obstacles.push(...obstacles);
  rec.since = rec.samples.at(-1)?.t ?? -1;
  if (rec.samples.at(-1)?.state === 'done') await save();
}
async function save() {
  if (rec.saved || rec.samples.length < 2) return;
  rec.saved = true;
  await mkdir(RUNS, { recursive: true });
  const name = new Date(rec.started).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
  await writeFile(join(RUNS, `${rec.started}.json`), JSON.stringify({ name, samples: rec.samples, obstacles: rec.obstacles }));
}
setInterval(() => record().catch((e) => console.error('poll failed:', e.message)), 1000);

const routes = {
  async house() {
    const scan = await readFile(join(ROOT, 'scans/scan.json'), 'utf8').then(JSON.parse, () => null);
    return { ...(await getMap()), scan };
  },
  live(url) {
    const same = url.searchParams.get('run') === rec.run, since = same ? Number(url.searchParams.get('since')) : -1;
    return { run: rec.run, samples: rec.samples.filter((s) => s.t > since), obstacles: rec.obstacles.filter((o) => o.t > since) };
  },
  async runs(url) {
    const id = url.pathname.split('/')[3];
    if (id) return JSON.parse(await readFile(join(RUNS, `${Number(id)}.json`), 'utf8'));
    const ids = (await readdir(RUNS).catch(() => [])).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort().reverse().slice(0, 20);
    return Promise.all(ids.map(async (id) => ({ id, name: JSON.parse(await readFile(join(RUNS, `${id}.json`), 'utf8')).name })));
  },
};

const port = Number(process.env.PORT ?? 8080), host = process.env.HOST ?? '127.0.0.1';
createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x'), [, api, name] = url.pathname.split('/');
    if (api === 'api' && Object.hasOwn(routes, name)) {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify(await routes[name](url)));
    }
    const path = normalize(decodeURIComponent(url.pathname)).slice(1).split(sep).join('/') || 'index.html';
    if (!PUBLIC.test(path)) throw new Error('not public');
    const body = await readFile(join(ROOT, path));
    res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(body);
  } catch { res.writeHead(404).end('Not found'); }
}).listen(port, host, () => console.log(`http://${host}:${port}`));
