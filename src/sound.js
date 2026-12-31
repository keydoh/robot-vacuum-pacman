// Small synthesised cabinet sounds. Off until the player turns them on.
let ctx;
export const sound = {
  on: false,
  toggle() { this.on = !this.on; if (this.on) { ctx ??= new AudioContext(); ctx.resume(); this.play('start'); } return this.on; },
  // notes: [frequency, length][]
  tune(notes, type = 'square', vol = 0.04) {
    if (!this.on) return;
    let t = ctx.currentTime;
    for (const [f, len] of notes) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + len);
      o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + len);
      t += len * 0.9;
    }
  },
  flip: 0, last: 0,
  eat() {
    if (!this.on || ctx.currentTime - this.last < 0.09) return;
    this.last = ctx.currentTime;
    this.tune([[(this.flip ^= 1) ? 330 : 440, 0.07]], 'triangle', 0.06);
  },
  play(type) {
    const T = {
      start: [[392, 0.12], [523, 0.12], [659, 0.12], [784, 0.24]], power: [[196, 0.1], [294, 0.1], [392, 0.16]], ghost: [[440, 0.06], [660, 0.06], [880, 0.06], [1320, 0.14]],
      fruit: [[988, 0.08], [1319, 0.22]], clear: [[523, 0.1], [659, 0.1], [784, 0.1], [1047, 0.3]], stuck: [[330, 0.16], [262, 0.16], [208, 0.16], [156, 0.4]], done: [[523, 0.12], [523, 0.12], [784, 0.12], [1047, 0.4]],
    }[type];
    if (T) this.tune(T);
  },
};
