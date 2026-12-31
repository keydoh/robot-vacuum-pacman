# Vacuum arcade

Watch a robot vacuum clean the house as if it were playing an arcade game. 3D, live or replayed, with an automatic highlight reel and a score card at the end.

```
npm start
```

Then open http://127.0.0.1:8080. Needs Node 20.12+; nothing to install. To reach it from other devices on your network: `HOST=0.0.0.0 npm start`. Tests: `npm test`.

Without a connected robot it shows a made-up house and a simulated clean.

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

Needs Home Assistant with the [dreame-vacuum](https://github.com/Tasshack/dreame-vacuum) add-on. Create a file called `.env` next to `server.mjs`:

```
HA_URL=http://homeassistant.local:8123
HA_TOKEN=a long-lived access token from your Home Assistant profile page
HA_ROBOT=my_robot
```

`HA_ROBOT` is the entity name after `vacuum.`; the map is read from `camera.<HA_ROBOT>_map`. The token gives full access to Home Assistant, so keep `.env` private (it is git-ignored). Without the file you get the demo robot.

The add-on's map camera only describes rooms as rectangles, so walls, doorways and the missed-floor figures are approximate. Every finished clean is saved in `runs/` and appears in the Clean menu.

For any other source, write a module like `src/homeassistant.js` with `getMap()` (Valetudo v2 map JSON) and `poll()` (samples as described at the top of `src/track.js`).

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
- `src/homeassistant.js` the real robot, through Home Assistant
- `src/mock.js`, `src/feed.js` simulated house, robot and live feed
- `vendor/` three.js r187 (MIT) and fonts (OFL), so it runs offline
