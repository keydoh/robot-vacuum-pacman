// One entry per cabinet. Colours for the 3D world, plus the matching page colours (css).
export const SKINS = {
  pacman: {
    name: 'Pac-Man', wallH: 0.34, tall: 0.5,
    bg: 0x02020a, floor: 0x07071a, wall: 0x0a0a44, line: 0x2a45ff, furniture: 0x0d0d52, edge: 0x2f49e8, carpet: 0x2a0f4d,
    paint: 'rgba(60,80,255,.13)', ambient: 1.1, sun: 1.6, bloom: 0.55, scan: [0x02020f, 0x4b63ff],
    css: { bg: '#02020a', ink: '#ffffff', dim: '#aab4ff', key: '#ffe600', line: '#2a45ff', hot: '#ff4a4a', panel: 'rgba(4,4,24,.82)' },
  },
  snake: {
    name: 'Snake', wallH: 0.4, tall: 0.55,
    bg: 0xb4c878, floor: 0xc4d68a, wall: 0x3f6638, line: null, furniture: 0x76994f, edge: null, carpet: 0xa3ba66,
    paint: 'rgba(70,105,55,.34)', ambient: 2.0, sun: 1.7, bloom: 0, scan: [0x1c381c, 0xd6e6a0], lcd: true,
    css: { bg: '#9bbc0f', ink: '#0f2f0f', dim: '#23491c', key: '#0f2f0f', line: '#306230', hot: '#0f2f0f', panel: 'rgba(166,194,48,.9)' },
  },
  invaders: {
    name: 'Invaders', wallH: 0.26, tall: 0.45,
    bg: 0x000000, floor: 0x020303, wall: 0x0a0e0c, line: 0x9fb3a8, furniture: 0x07381b, edge: 0x35ff7c, carpet: 0x150c10,
    paint: 'rgba(53,255,124,.05)', ambient: 1.2, sun: 1.5, bloom: 0.2, scan: [0x000000, 0x46ff8c],
    css: { bg: '#000000', ink: '#f4fff8', dim: '#b9cfc2', key: '#35ff7c', line: '#4d6357', hot: '#ff5340', panel: 'rgba(6,12,9,.84)' },
  },
  house: {
    name: 'House', wallH: 0.42, tall: 0.75, natural: true,
    bg: 0x9fc4cf, floor: 0xcfa775, wall: 0xf6f3ec, line: null, furniture: 0xffffff, edge: null, carpet: 0x35708a,
    paint: 'rgba(255,255,255,.26)', ambient: 1.25, sun: 2.1, bloom: 0, scan: null,
    css: { bg: '#9fc4cf', ink: '#0d2a33', dim: '#24505d', key: '#c23a10', line: '#5d8e9c', hot: '#c23a10', panel: 'rgba(240,248,250,.9)' },
  },
};
