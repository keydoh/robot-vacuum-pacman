// Camera director. Every shot returns where to stand and where to look; the director blends or cuts.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export const CAMERAS = { fly: 'Flyby', chase: 'Chase', top: 'Overhead', eyes: 'On board', orbit: 'Free' };
const V = (x, y, z) => new THREE.Vector3(x, y, z);

export class Director {
  constructor(camera, dom, still) {
    this.camera = camera; this.still = still;
    this.controls = new OrbitControls(camera, dom);
    Object.assign(this.controls, { enableDamping: true, maxPolarAngle: 1.5, minDistance: 0.8, enabled: false });
    this.look = V(0, 0, 0); this.pos = V(0, 0, 0); this.yaw = 0;
    this.usable = 1; // share of the screen height not covered by panels
    this.mode = 'fly'; this.shot = null; this.cut = true;
  }

  setHouse(house) {
    const b = house.bounds;
    this.mid = V((b.x0 + b.x1) / 2, 0, (b.y0 + b.y1) / 2); this.w = b.x1 - b.x0; this.d = b.y1 - b.y0;
    this.cut = true;
  }

  set(mode) { this.mode = mode; this.controls.enabled = mode === 'orbit'; if (mode === 'orbit') this.controls.target.copy(this.look); }

  // Distance needed to fit w x d metres on screen when seen from a given tilt.
  #fit(w, d, tilt) {
    const v = Math.tan((this.camera.fov * Math.PI) / 360), tall = v * this.usable;
    return Math.max((d * Math.sin(tilt) + 0.6) / 2 / tall + d * Math.cos(tilt) * 0.25, (w * 1.08) / 2 / (v * this.camera.aspect) + d * Math.cos(tilt) * 0.3);
  }

  // On a tall screen, view a wide house from its side so it fills the height.
  get side() { return this.camera.aspect < 0.8 && this.w > this.d; }

  shots = {
    wide: (s, a) => {
      const r = this.#fit(...(this.side ? [this.d, this.w] : [this.w, this.d]), 0.85) * 1.13, g = (this.side ? 0 : Math.PI / 2) + Math.sin(a * 0.12) * 0.55;
      return [V(this.mid.x + Math.cos(g) * r * 0.66, r * 0.75, this.mid.z + Math.sin(g) * r * 0.66), V(this.mid.x, 0, this.mid.z + (this.side ? 0 : 0.3))];
    },
    top: () => {
      const r = this.#fit(...(this.side ? [this.d, this.w] : [this.w, this.d]), 1.45);
      return [V(this.mid.x + (this.side ? r * 0.1 : 0), r, this.mid.z + (this.side ? 0 : r * 0.1)), this.mid.clone()];
    },
    chase: (s) => [V(s.x - Math.cos(this.yaw) * 2.7, 1.9, s.y - Math.sin(this.yaw) * 2.7), V(s.x + Math.cos(this.yaw) * 0.9, 0.1, s.y + Math.sin(this.yaw) * 0.9)],
    eyes: (s) => [V(s.x, 0.5, s.y), V(s.x + Math.cos(this.yaw) * 1.6, 0.22, s.y + Math.sin(this.yaw) * 1.6)],
    crane: (s, a) => { const g = a * 0.16 + 1; return [V(s.x + Math.cos(g) * 2.6, 2.3 + Math.sin(a * 0.3) * 0.5, s.y + Math.sin(g) * 2.6), V(s.x, 0.1, s.y)]; },
    low: (s, a) => { const g = 1.1 + Math.sin(a * 0.2) * 0.7; return [V(s.x + Math.cos(g) * 1.9, 1.0, s.y + Math.sin(g) * 1.9), V(s.x, 0.2, s.y)]; },
    follow: (s) => [V(s.x * 0.8 + this.mid.x * 0.2, 5.6, s.y + 3.2), V(s.x, 0, s.y)],
    room: (s, a) => { const r = 1.6 * Math.max(2.4, this.#fit(3.4, 3.4, 0.8) * 0.55); return [V(s.x + Math.sin(a * 0.15) * 1.6, r, s.y + r * 0.8), V(s.x, 0, s.y - 0.2)]; },
  };

  // Which shot the flyby is on. Changes every few seconds.
  #auto(now) {
    if (this.still) return 'top';
    const reel = ['wide', 'follow', 'chase', 'room', 'crane', 'wide', 'low', 'chase'];
    return reel[Math.floor(now / 9) % reel.length];
  }

  frame(s, now, dt, forced) {
    if (this.mode === 'orbit' && !forced) { this.controls.update(); this.look.copy(this.controls.target); return; }
    const name = forced ?? (this.mode === 'fly' ? this.#auto(now) : this.mode);
    this.yaw += Math.atan2(Math.sin(s.heading - this.yaw), Math.cos(s.heading - this.yaw)) * (1 - Math.exp(-dt * 2.2));
    const [pos, look] = this.shots[name](s, now);
    const jump = this.cut || (forced && this.shot !== name);
    const k = jump ? 1 : 1 - Math.exp(-dt * (this.still ? 30 : name === 'eyes' ? 9 : 2.4));
    this.pos.lerp(pos, k); this.look.lerp(look, k);
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.look);
    this.shot = name; this.cut = false;
  }
}
