# Rekindle

A small, cozy 3D adventure that runs in the browser. You play a little lantern spirit in a red knitted
hood, relighting ice lanterns in a snowy valley on the longest night of winter. Each lantern you kindle
sends warmth and color washing across the snow, switches on strings of Christmas lights, wakes the
snowdrops and adds a layer to the music. Light all three and the northern lights come out.

This is the **feel test** (build 2): one clearing, three lanterns, placeholder art. Its job is to check
that walking, playing in the snow and kindling feel great.

Design doc: https://claude.ai/artifact/T36MYE4TS5sdJSce1TtWBo

## Controls

| Key | What it does |
| --- | --- |
| W A S D / arrows | Walk |
| Mouse | Look around (click the game first) |
| Space | Hop (hold for a floatier hop) |
| Shift | Dive onto your belly: from a run it's a little leap, in mid-hop it's a second burst |
| Hold E or hold click | Gather light by a dark lantern, then let go to kindle it |
| M | Sound on/off |
| F | Full screen |
| Esc | Pause |

Moves chain together: run, hop, Shift to dive, land in a belly slide that keeps your speed, Space to
hop back out, Shift to dive again. Landing from a hop while holding Shift also flops you onto your belly.
The snow is deep: you wade through it and carve real trenches that slowly fill back in.

Your lantern's flame is your warmth. It shrinks slowly in the dark and refills near lit lanterns.
If it goes out, you drift back to the last lantern you lit and keep your progress.

## Tuning the feel

Every number that shapes how the game feels (walk speed, hop height, slide, camera, how long kindling
takes, how fast the cold bites) lives in [`src/config.ts`](src/config.ts).

## Running it yourself

```bash
npm install
```

```bash
npm run dev
```

`npm run build` makes a playable copy in `dist/`. It also writes `dist/artifact.html`, the version used
for the shareable claude.ai link. `npm run build:lab` builds the character lineup page into `dist-lab/`.

## How it's built

- [Three.js](https://threejs.org) for 3D, [Vite](https://vite.dev) + TypeScript for the build.
- No image or sound files: the world, the snow, the lights and all audio (footstep crunches, wind,
  kantele-like plucks, bells, choir) are generated in code.
- `src/world/` holds the clearing, lanterns, lights, sky and snow. `src/player/` holds the spirit, its
  pendulum lantern and the camera. `src/audio/` is the sound and music. `src/game.ts` ties it together.
