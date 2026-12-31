// Prints the structure of the robot's map entities in Home Assistant, to help write the map import.
// Text values are shown only as lengths, so tokens, links and room names never appear. Read-only.
import { inflateSync, gunzipSync } from 'node:zlib';
import { join } from 'node:path';
try { process.loadEnvFile(join(import.meta.dirname, '..', '.env')); } catch { /* use the environment */ }
const { HA_URL, HA_TOKEN, HA_ROBOT } = process.env;
if (!HA_URL || !HA_TOKEN || !HA_ROBOT) { console.log('Create .env first, see README.md.'); process.exit(1); }

const get = (path) => fetch(new URL(path, HA_URL), { headers: { authorization: `Bearer ${HA_TOKEN}` }, signal: AbortSignal.timeout(15000) });
const SHOW = new Set(['type', '__class', 'version']); // format names, safe to print

function unpack(buf) {
  for (const f of [inflateSync, gunzipSync, (b) => b]) try { return JSON.parse(f(buf).toString()); } catch { /* next */ }
  return null;
}
function shape(v, key, pad = '  ') {
  if (typeof v === 'string') {
    if (SHOW.has(key)) return JSON.stringify(v.slice(0, 40));
    const inner = v.length > 100 ? unpack(Buffer.from(v, 'base64')) ?? unpack(Buffer.from(v)) : null;
    return `text(${v.length})${inner ? ` holding ${shape(inner, '', pad)}` : ''}`;
  }
  if (Array.isArray(v)) {
    if (v.every((n) => typeof n === 'number')) return `numbers[${v.length}] ${v.slice(0, 6).join(', ')}`;
    return `list[${v.length}]${v.slice(0, 12).map((x) => `\n${pad}- ${shape(x, '', `${pad}  `)}`).join('')}`;
  }
  if (v && typeof v === 'object') return Object.entries(v).slice(0, 40).map(([k, x]) => `\n${pad}${/^[\w ]{1,40}$/.test(k) ? k : `key(${k.length})`}: ${shape(x, k, `${pad}  `)}`).join('');
  return String(v);
}
function image(buf) {
  if (buf.subarray(1, 4).toString() !== 'PNG') return `  not a PNG, ${buf.length} bytes ${shape(unpack(buf))}`;
  const out = [];
  for (let i = 8; i + 8 <= buf.length;) {
    const n = buf.readUInt32BE(i), type = buf.toString('latin1', i + 4, i + 8), body = buf.subarray(i + 8, i + 8 + n);
    i += n + 12;
    if (type === 'IHDR') out.push(`  size ${body.readUInt32BE(0)} x ${body.readUInt32BE(4)}`);
    if (!/^(zTXt|tEXt|iTXt)$/.test(type)) continue;
    const end = body.indexOf(0), rest = body.subarray(end + (type === 'zTXt' ? 2 : 1)), data = unpack(rest);
    out.push(`  ${type} "${body.toString('latin1', 0, Math.min(end, 40))}" ${n} bytes ${data ? shape(data) : 'not JSON'}`);
  }
  return out.join('\n');
}

const res = await get('/api/states');
if (!res.ok) { console.log(`Home Assistant answered ${res.status}. Check HA_URL and HA_TOKEN in .env.`); process.exit(1); }
const cams = (await res.json()).filter((s) => s.entity_id.startsWith('camera.') && s.entity_id.includes(HA_ROBOT) && !/_map(_\d+)?$/.test(s.entity_id));
if (!cams.length) console.log('No Map Data entity found yet. If you only just enabled it, wait a minute and try again.');
for (const s of cams) {
  console.log(`\n== ${s.entity_id}${s.state === 'unavailable' ? ' (unavailable)' : ''}\nattributes: ${shape(s.attributes)}`);
  const img = await get(`/api/camera_proxy/${s.entity_id}`);
  console.log(`picture (${img.status}, ${img.headers.get('content-type')}):\n${img.ok ? image(Buffer.from(await img.arrayBuffer())) : '  none'}`);
}
