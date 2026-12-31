# Vacuum arcade

Watch a robot vacuum clean the house as if it were playing an arcade game. 3D, live or replayed, with an automatic highlight reel and a score card at the end.

```
npm start
```

Then open http://127.0.0.1:8080. Needs Node 20.11+; nothing to install. To reach it from other devices on your network: `HOST=0.0.0.0 npm start`. Tests: `npm test`.

The house and the robot are simulated for now.

## What the game shows is what the robot did

| Robot | Pac-Man | Snake | Invaders |
| --- | --- | --- | --- |
| Floor cleaned | Dots eaten | Apples eaten, snake grows | Invaders shot |
| Carpet boost | Ghosts turn blue and can be eaten | | |
| Obstacle recognised | Bonus fruit | Bonus fruit | Bonus fruit |
| Room finished | Level clear, +1000 | same | same |
| Robot stuck | Life lost, ghosts close in | Life lost | Life lost |
| Floor missed | Dots left behind | Apples left | Invaders left |

Only the ghosts are invented, and they start from floor that is still dirty. **House** is the same view without a game.

Keys: `1`-`4` game, `C` camera, space to pause, arrows to skip 10 seconds, `M` sound. Drag the view to fly it yourself.

## Connecting the real robot

Replace two functions in the marked block at the top of `server.mjs`:

- `getMap()` returns the map as Valetudo v2 JSON (`pixelSize`, `layers[].compressedPixels`, `entities`). `houseFromMap` in `src/house.js` turns it into walls, rooms and dots. Optional extras in metres: `carpets: [{x, y, w, h}]` and `furniture: [{type, x, y, w, h}]`.
- `poll(run, since)` returns `{ run, samples, obstacles }` with everything newer than `since`.
  - `run`: any id that changes with each clean
  - sample: `{ t, x, y, state, battery }`, `t` in seconds since the clean began, `x`/`y` in metres in the map's frame
  - `state`: `idle`, `cleaning`, `returning`, `washing`, `charging`, `error` or `done`
  - obstacle: `{ t, x, y, type }`

A position every few seconds is enough. Every finished clean is saved in `runs/` and appears in the Clean menu. Delete `runs/` after switching from the simulated robot.

## Adding the 3D scan

1. Press **3D scan** and drop in a `.glb`. Draco or Meshopt compressed files are not supported.
2. Choose the Overhead camera, line the scan up with the dots, and press **Copy settings**.
3. Save the scan as `scans/house.glb` and the settings as `scans/scan.json`. The server loads both from then on.

The scan replaces the modelled walls and furniture, and is recoloured to suit each game. `scans/` and `runs/` are git-ignored, so your home stays out of the repository.

## Files

- `src/house.js` map raster, wall outlines, map import
- `src/track.js` samples to game facts: dots, ghosts, events, score
- `src/world.js`, `src/actors.js`, `src/skins.js` the 3D set, the characters, the colours
- `src/camera.js`, `src/highlights.js` camera shots, highlight picking
- `src/mock.js`, `src/feed.js` simulated house, robot and live feed
- `vendor/` three.js r187 (MIT) and fonts (OFL), so it runs offline
