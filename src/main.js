import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { houseFromMap } from './house.js';
import { demoHouse, simulate, MISSIONS } from './mock.js';
import { simulatedFeed } from './feed.js';
import { Track } from './track.js';
import { SKINS } from './skins.js';
import { World } from './world.js';
import { Actors } from './actors.js';
import { Director, CAMERAS } from './camera.js';
import { highlights } from './highlights.js';
import { sound } from './sound.js';

const $ = (id) => document.getElementById(id);
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const LAG = 3; // seconds the live view stays behind the newest sample, so motion is smooth

// ---- renderer ----
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.localClippingEnabled = true;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(46, 1, 0.05, 200);
const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, target);
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.45, 0.62);
// Last pass: handheld LCD (big pixels, four greens) for Snake, faint scanlines for the other cabinets.
const screen = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, size: { value: new THREE.Vector2() }, lcd: { value: 0 }, lines: { value: 0 }, px: { value: 1 } },
  vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform vec2 size; uniform float lcd, lines, px; varying vec2 u;
    float bayer(vec2 p){ p = mod(p, 2.); return (p.x < .5 ? (p.y < .5 ? 0. : 3.) : (p.y < .5 ? 2. : 1.)) / 4. - .375; }
    void main(){
      vec2 p = u * size;
      if (lcd > .5) {
        vec2 c = floor(p / px);
        vec3 t = texture2D(tDiffuse, (c + .5) * px / size).rgb;
        float l = floor(clamp(dot(t, vec3(.3, .59, .11)) * 3.75 + bayer(c) * .55, 0., 3.) + .5);
        vec3 g = l < .5 ? vec3(.06,.22,.06) : l < 1.5 ? vec3(.19,.38,.19) : l < 2.5 ? vec3(.545,.675,.06) : vec3(.608,.737,.06);
        vec2 e = fract(p / px);
        gl_FragColor = vec4(g * (min(e.x, e.y) < .16 ? .96 : 1.), 1.);
      } else {
        vec3 t = texture2D(tDiffuse, u).rgb;
        gl_FragColor = vec4(t * (1. - lines * step(.5, fract(p.y / (3. * px)))), 1.);
      }
    }`,
});
composer.addPass(new RenderPass(scene, camera));
composer.addPass(bloom); composer.addPass(new OutputPass()); composer.addPass(screen);

function resize() {
  const w = innerWidth, h = innerHeight, dpr = Math.min(devicePixelRatio, 2) * quality;
  renderer.setPixelRatio(dpr); composer.setPixelRatio(dpr);
  renderer.setSize(w, h, false); composer.setSize(w, h);
  camera.aspect = w / h; camera.fov = w < h ? 58 : 46;
  // Keep the action clear of the control panel at the bottom.
  const foot = document.querySelector('footer').offsetHeight, top = w <= 600 ? 210 : 60;
  camera.setViewOffset(w, h, 0, Math.round((foot - top) / 2), w, h);
  camera.updateProjectionMatrix();
  director.usable = (h - foot - top) / h;
  screen.uniforms.size.value.set(w * dpr, h * dpr);
  setPixel();
}
const setPixel = () => { screen.uniforms.px.value = Math.max(1, Math.round(renderer.getPixelRatio() * (game === 'snake' ? 3 : 1))); };

// Drop resolution on machines that can't keep up.
let quality = 1, slow = 0, adapt = true;
function pace(ms) {
  slow = slow * 0.97 + ms * 0.03;
  if (adapt && slow > 30 && quality > 0.5) { quality -= 0.15; slow = 0; resize(); }
}

// ---- state ----
const world = new World(scene), actors = new Actors(scene, camera.position), director = new Director(camera, $('view'), still);
let game = SKINS[store.get('game')] ? store.get('game') : 'pacman', mode = 'replay', house, runs = [], run, track;
let t = 0, playing = true, rate = 4, now = 0, lastEaten = 0, lastEvent = 0, reel = [], clip = 0, live = null, liveTrack = null, server = false;

function setGame(id) {
  game = id; store.set('game', id);
  const skin = SKINS[id];
  document.body.dataset.game = id;
  for (const [k, v] of Object.entries(skin.css)) document.documentElement.style.setProperty(`--${k}`, v);
  bloom.enabled = skin.bloom > 0; bloom.strength = skin.bloom;
  screen.uniforms.lcd.value = skin.lcd ? 1 : 0;
  screen.uniforms.lines.value = skin.natural || skin.lcd ? 0 : 0.14;
  setPixel();
  for (const b of $('games').children) b.setAttribute('aria-pressed', b.dataset.v === id);
  world.build(house, skin);
  actors.build(id, skin, track);
  if (mode === 'reel') startReel();
  drawLine(); showHigh();
}

function setTrack(tr) {
  track = tr;
  actors.build(game, SKINS[game], track);
  world.paint.t = Infinity;
  seek(0);
  drawLine();
}

function seek(to) {
  t = Math.min(Math.max(0, to), track.end);
  lastEaten = track.eaten(t);
  lastEvent = track.events.filter((e) => e.t <= t).length;
}

function trackOf(r) {
  r.track ??= new Track(house).push(r.samples, r.obstacles);
  return r.track;
}

async function loadRun(r) {
  if (!r.samples) Object.assign(r, r.mission ? simulate(house, r.mission) : await (await fetch(`api/runs/${r.id}`)).json());
  run = r;
  $('run').value = r.id;
  setTrack(trackOf(r));
}

async function setMode(m) {
  const was = mode;
  mode = m; document.body.dataset.mode = m;
  for (const b of $('modes').children) b.setAttribute('aria-pressed', b.dataset.v === m);
  $('card').hidden = m !== 'reel';
  director.cut = true;
  setPlaying(true);
  if (m === 'live') { if (liveTrack) { setTrack(liveTrack); seek(track.end - LAG); } await pollLive(); }
  else if (was === 'live') await loadRun(keepLive());
  if (m === 'reel') startReel();
  resize();
}

function setPlaying(p) { playing = p; $('play').textContent = p ? 'Pause' : 'Play'; }

// ---- live ----
async function pollLive() {
  if (mode !== 'live') return;
  clearTimeout(pollLive.timer);
  try {
    const got = server ? await (await fetch(`api/live?run=${encodeURIComponent(live?.run ?? '')}&since=${liveTrack?.end ?? -1}`)).json() : pollLive.local(live?.run, liveTrack?.end ?? -1);
    if (mode !== 'live') return;
    if (got.run !== live?.run || !liveTrack) { live = { run: got.run }; liveTrack = null; }
    if (got.samples.length || (liveTrack && got.obstacles.length)) {
      const fresh = !liveTrack;
      (liveTrack ??= new Track(house)).push(got.samples, got.obstacles);
      if (fresh || track !== liveTrack) { setTrack(liveTrack); seek(track.end - LAG); }
    }
    live.lost = false;
    drawLine();
  } catch { live = { ...live, lost: true }; }
  if (mode === 'live') pollLive.timer = setTimeout(pollLive, 1000);
}

// Leaving live view keeps the clean in progress as something to replay.
function keepLive() {
  if (!liveTrack) return run;
  let r = runs.find((o) => o.id === 'live');
  if (!r) { r = { id: 'live', name: 'This clean' }; runs.unshift(r); $('run').prepend(el('option', { value: 'live', textContent: r.name })); }
  Object.assign(r, { samples: liveTrack.samples, track: liveTrack });
  return r;
}

// ---- highlights ----
function startReel() {
  reel = highlights(track, game); clip = -1;
  nextClip();
}
function nextClip() {
  if (++clip >= reel.length) { setMode('replay').then(() => { seek(track.end); setPlaying(false); showResults(); }); return; }
  const c = reel[clip];
  seek(c.from);
  $('card').querySelector('b').textContent = c.title;
  $('card').querySelector('span').textContent = c.sub;
}

// ---- panels ----
const pad = (n) => String(n).padStart(2, '0'), clock = (s) => `${Math.floor(s / 60)}:${pad(Math.floor(s % 60))}`;
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

function showHigh() { high = Math.max(...runs.filter((r) => r.samples).map((r) => trackOf(r).score(Infinity, game === 'pacman')), 0); }
let high = 0;

function drawLine() {
  if (!track?.samples.length) return;
  const end = Math.max(track.end, 1), spans = [], S = track.samples;
  for (let i = 0; i < S.length; i++) {
    const id = S[i].state === 'cleaning' ? house.roomAt(S[i].x, S[i].y) : 0, last = spans.at(-1);
    if (last?.id === id) last.to = S[i].t; else spans.push({ id, from: S[i].t, to: S[i].t });
  }
  // Fold blips (doorways, corners) into their neighbours.
  const tidy = [];
  for (const s of spans) { const p = tidy.at(-1); if (p && (p.id === s.id || s.to - s.from < end * 0.012)) p.to = s.to; else tidy.push({ ...s, from: p ? p.to : s.from }); }
  $('spans').replaceChildren(...tidy.map((s) => {
    const name = house.room(s.id)?.name ?? '', wide = ((s.to - s.from) / end) * innerWidth > name.length * 7.5 + 12;
    const d = el('div', { className: s.id ? '' : 'idle', title: name || 'At the dock', textContent: wide ? name : '' });
    d.style.left = `${(s.from / end) * 100}%`; d.style.width = `${((s.to - s.from) / end) * 100}%`;
    return d;
  }));
  $('marks').replaceChildren(...track.events.filter((e) => ['fruit', 'stuck', 'clear'].includes(e.type) || (e.type === 'ghost' && game === 'pacman')).map((e) => {
    const i = el('i', { className: e.type });
    i.style.left = `${(e.t / end) * 100}%`;
    return i;
  }));
  $('scrub').max = end;
}

const WORDS = { idle: 'Ready', returning: 'Heading home', washing: 'Washing the mop', charging: 'Charging', error: 'Stuck, needs help', done: 'Finished' };
const LIFE = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 10 18.7 5A10 10 0 1 0 18.7 15Z"/></svg>';
let lifeCount = -1, hudAt = 0;

function hud(s) {
  if (now - hudAt < 0.12) return;
  hudAt = now;
  const ghosts = game === 'pacman', k = track.eaten(t), score = track.score(t, ghosts);
  $('score').textContent = score; $('high').textContent = Math.max(high, score);
  const lives = 3 - track.events.filter((e) => e.type === 'stuck' && e.t <= t).length;
  if (lives !== lifeCount) {
    lifeCount = lives;
    $('lives').innerHTML = [0, 1, 2].map((i) => LIFE.replace('<svg', i < lives ? '<svg' : '<svg class="gone"')).join('');
    $('lives').setAttribute('aria-label', `${lives} of 3`);
  }
  $('battery').style.setProperty('--p', `${s.battery}%`);
  $('battery').style.setProperty('--c', s.battery < 20 ? 'var(--hot)' : 'var(--key)');
  $('battery').lastElementChild.textContent = `${s.battery}%`;
  const room = house.room(s.room)?.name;
  $('now').textContent = mode === 'live' && live?.lost ? 'No signal from the robot' : WORDS[s.state] ?? (room ? `Cleaning ${room.toLowerCase()}` : 'Cleaning');
  $('area').textContent = `${track.area(t).toFixed(1)} m²`;
  $('time').textContent = mode === 'live' ? clock(t) : `${clock(t)} / ${clock(track.end)}`;
  const extra = {
    pacman: () => ['Dots left', track.cells.length - k], snake: () => ['Length', actors.length ?? 5],
    invaders: () => ['Invaders left', actors.dots.reduce((n, d) => n + d.slot.size, 0) / 2 - countSolid(k)], house: () => ['Suction', s.boost ? 'Carpet boost' : 'Normal'],
  }[game]();
  $('extraName').textContent = extra[0]; $('extra').textContent = extra[1];
  $('rooms').replaceChildren(...track.rooms(t).map((r) => {
    const li = el('li', { className: r.id === s.room && s.state === 'cleaning' ? 'here' : '' }, el('span', { textContent: r.name }), el('span', { textContent: `${Math.floor(r.share * 100)}%` }));
    li.style.setProperty('--p', `${r.share * 100}%`);
    return li;
  }));
  $('scrub').value = t;
  $('head').style.left = `${(t / Math.max(track.end, 1)) * 100}%`;
}
function countSolid(k) { let n = 0; for (let i = 0; i < k; i++) if (actors.solid(track.cells[track.order[i]])) n++; return n; }

function banner(text) { const b = $('banner'); b.textContent = text; b.classList.remove('on'); void b.offsetWidth; b.classList.add('on'); }
const SAY = { start: () => 'Ready!', clear: (e) => `${e.label} clear`, stuck: () => 'Stuck!', washing: () => 'Pit stop: mop wash', done: () => 'House clear!' };

function showResults() {
  const rooms = track.rooms(track.end).filter((r) => r.share > 0.8), ghosts = game === 'pacman';
  const least = rooms.reduce((a, r) => (!a || r.share < a.share ? r : a), null);
  $('resTitle').textContent = `${track.score(track.end, ghosts)} points`;
  $('resSub').textContent = `${track.area(track.end).toFixed(0)} m² in ${Math.round(track.end / 60)} minutes. ` + (least && least.share < 0.95 ? `${least.name} needs another go: ${Math.round((1 - least.share) * 100)}% was missed.` : 'Nothing worth mentioning was missed.');
  $('resRooms').replaceChildren(...rooms.map((r) => { const li = el('li', {}, el('span', { textContent: r.name }), el('span', { textContent: `${Math.floor(r.share * 100)}%` })); li.style.setProperty('--p', `${r.share * 100}%`); return li; }));
  const table = runs.filter((r) => r.samples).map((r) => [r, trackOf(r).score(Infinity, ghosts)]).sort((a, b) => b[1] - a[1]).slice(0, 5);
  $('resTable').replaceChildren(...table.map(([r, s]) => el('tr', { className: r === run ? 'this' : '' }, el('td', { textContent: r.name }), el('td', { textContent: s }))));
  $('results').returnValue = '';
  if (!$('results').open) $('results').showModal();
}

// ---- 3D scan ----
let place = null;
const SLIDERS = { x: ['Left, right', -6, 6, 0.02, 'm'], y: ['Up, down', -6, 6, 0.02, 'm'], turn: ['Turn', -180, 180, 0.5, '°'], scale: ['Size', 0.5, 2, 0.005, '×'], lift: ['Floor height', -0.5, 0.5, 0.01, 'm'], cut: ['Cut height', 0.2, 3, 0.05, 'm'] };
async function openScan(data, saved) {
  $('scanMsg').textContent = 'Reading the scan…';
  try { place = { ...(await world.loadScan(data)), ...saved }; } catch (e) { $('scanMsg').textContent = `That file could not be read: ${e.message}`; return; }
  world.placeScan(place);
  $('scanSliders').replaceChildren(...Object.entries(SLIDERS).map(([k, [name, min, max, step, unit]]) => {
    const input = el('input', { type: 'range', id: `scan-${k}`, min, max, step }), out = el('span');
    input.value = place[k];
    const show = () => { out.textContent = `${+(+input.value).toFixed(2)}${unit}`; };
    input.oninput = () => { place[k] = +input.value; show(); world.placeScan(place); };
    show();
    return el('label', {}, name, input, out);
  }));
  for (const id of ['scanSliders', 'scanCopy', 'scanRemove']) $(id).hidden = false;
  $('scanMsg').textContent = 'Scan loaded. The Overhead camera is the easiest for lining it up.';
}
$('scanFile').onchange = async (e) => { const f = e.target.files[0]; if (f) openScan(await f.arrayBuffer()); };
$('scanCopy').onclick = async () => {
  const text = JSON.stringify({ url: 'scans/house.glb', place }, null, 2);
  try { await navigator.clipboard.writeText(text); $('scanMsg').textContent = 'Copied. Save it as scans/scan.json, next to the file as scans/house.glb.'; } catch { $('scanMsg').textContent = text; }
};
$('scanRemove').onclick = () => { world.removeScan(); $('scanFile').value = ''; $('scanMsg').textContent = ''; for (const id of ['scanSliders', 'scanCopy', 'scanRemove']) $(id).hidden = true; };
const showScan = (on) => { $('scan').hidden = !on; $('scanOpen').setAttribute('aria-expanded', on); };
$('scanOpen').onclick = () => showScan($('scan').hidden);
$('scanClose').onclick = () => { showScan(false); $('scanOpen').focus(); };
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', async (e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) { showScan(true); openScan(await f.arrayBuffer()); } });

// ---- controls ----
$('games').append(...Object.entries(SKINS).map(([id, s]) => { const b = el('button', { textContent: s.name, onclick: () => setGame(id) }); b.dataset.v = id; return b; }));
$('camera').append(...Object.entries(CAMERAS).map(([id, name]) => el('option', { value: id, textContent: name })));
const setCamera = (id) => { $('camera').value = id; director.set(id); };
$('camera').onchange = (e) => setCamera(e.target.value);
$('modes').onclick = (e) => e.target.dataset.v && setMode(e.target.dataset.v);
$('play').onclick = () => { if (!playing && mode === 'replay' && t >= track.end) seek(0); setPlaying(!playing); };
$('rate').onchange = (e) => { rate = +e.target.value; };
$('run').onchange = async (e) => {
  const next = runs.find((r) => String(r.id) === e.target.value);
  if (mode === 'live') await setMode('replay');
  await loadRun(next); showHigh();
  if (mode === 'reel') startReel();
};
$('scrub').oninput = async (e) => {
  const to = +e.target.value;
  if (mode === 'live') { run = keepLive(); $('run').value = run.id; }
  if (mode !== 'replay') { mode = 'replay'; document.body.dataset.mode = 'replay'; $('card').hidden = true; for (const b of $('modes').children) b.setAttribute('aria-pressed', b.dataset.v === 'replay'); }
  seek(to);
};
$('mute').onclick = () => $('mute').setAttribute('aria-pressed', sound.toggle());
$('scoresOpen').onclick = showResults;
$('results').onclose = () => { if ($('results').returnValue === 'again') setMode('reel'); };
// Grabbing the view takes over the camera.
$('view').addEventListener('pointerdown', () => { if (mode !== 'reel' && director.mode !== 'orbit') setCamera('orbit'); }, true);
$('view').addEventListener('wheel', () => { if (mode !== 'reel' && director.mode !== 'orbit') setCamera('orbit'); }, { passive: true, capture: true });
addEventListener('keydown', (e) => {
  if (/INPUT|SELECT|TEXTAREA|BUTTON/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey || $('results').open) return;
  const games = Object.keys(SKINS), cams = Object.keys(CAMERAS);
  if (e.key === ' ') { e.preventDefault(); if (mode !== 'live') $('play').click(); }
  else if (games[+e.key - 1]) setGame(games[+e.key - 1]);
  else if (e.key === 'c') setCamera(cams[(cams.indexOf(director.mode) + 1) % cams.length]);
  else if (e.key === 'm') $('mute').click();
  else if (e.key.startsWith('Arrow') && mode === 'replay') seek(t + ({ ArrowLeft: -10, ArrowRight: 10 }[e.key] ?? 0));
});
addEventListener('resize', () => { resize(); drawLine(); });

// ---- loop ----
let before = performance.now();
function loop(ms) {
  requestAnimationFrame(loop);
  if (ms - before < 500) pace(ms - before); // longer gaps are a hidden tab
  const dt = Math.min(0.1, (ms - before) / 1000);
  before = ms; now += dt;
  let speed = mode === 'reel' ? reel[clip].rate : mode === 'live' ? 1 : rate;
  if (mode === 'live') {
    const aim = track.samples.at(-1).state === 'done' ? track.end : track.end - LAG, off = aim - t;
    t = Math.max(0, Math.abs(off) > 6 ? aim : Math.min(track.end, t + dt * (1 + off * 0.3)));
  } else if (playing) {
    t = Math.min(track.end, t + dt * speed);
    if (mode === 'reel' && t >= reel[clip].to) { nextClip(); speed = mode === 'reel' && reel[clip] ? reel[clip].rate : rate; }
    else if (mode === 'replay' && t >= track.end) setPlaying(false);
  }
  const s = track.at(t);
  const eaten = track.eaten(t);
  if (eaten > lastEaten && eaten - lastEaten < 60) sound.eat();
  lastEaten = eaten;
  while (track.events[lastEvent]?.t <= t) {
    const e = track.events[lastEvent++];
    if (e.type === 'ghost' && game !== 'pacman') continue;
    if (speed <= 30) { sound.play(e.type); if (mode !== 'reel' && SAY[e.type]) banner(SAY[e.type](e)); }
  }
  world.paintTo(track, t);
  actors.frame(s, t, now, speed, director.shot === 'eyes');
  director.frame(s, now, dt, mode === 'reel' && reel[clip] ? (still ? 'top' : reel[clip].shot) : null);
  scene.fog.near = Math.max(18, camera.position.y * 1.5); scene.fog.far = scene.fog.near * 2.6;
  hud(s);
  composer.render(dt);
}

// ---- start ----
async function start() {
  const map = await fetch('api/house').then((r) => (r.ok && /json/.test(r.headers.get('content-type')) ? r.json() : null)).catch(() => null);
  server = !!map;
  house = map ? houseFromMap(map) : demoHouse();
  if (!server) pollLive.local = simulatedFeed(house);
  const saved = server ? await fetch('api/runs').then((r) => r.json()).catch(() => []) : [];
  const demo = !map || map.demo;
  if (!demo) $('note').textContent = '';
  runs = [...saved, ...(demo ? MISSIONS.map((m) => ({ id: m.id, name: m.name, mission: m })) : [])];
  if (!runs.length) runs.push({ id: 'none', name: 'No cleans yet', obstacles: [], samples: [{ t: 0, ...house.dock, state: 'idle', battery: 0 }] });
  $('run').append(...runs.map((r) => el('option', { value: r.id, textContent: r.name })));
  for (const r of runs) if (r.mission) Object.assign(r, simulate(house, r.mission));
  run = runs.find((r) => r.mission) ?? runs[0];
  if (!run.samples) Object.assign(run, await (await fetch(`api/runs/${run.id}`)).json());
  track = trackOf(run);
  director.setHouse(house);
  setGame(game);
  await loadRun(run);
  if (demo) seek(395); // open mid-game, on the living room rug
  await setMode(demo ? 'replay' : 'live');
  await document.fonts.ready;
  $('loading').remove();
  window.arcade = { seek, setGame, setCamera, get t() { return t; }, get track() { return track; }, get mode() { return mode; }, get reel() { return reel; }, get clip() { return clip; }, set adapt(v) { adapt = v; quality = 1; resize(); }, renderer }; // handy in the console
  requestAnimationFrame(loop);
  if (map?.scan) openScan(await (await fetch(map.scan.url)).arrayBuffer(), map.scan.place);
}
start().catch((e) => { $('loading').textContent = `Could not start: ${e.message}`; throw e; });
