# Rekindle: notes for Claude

## Who you're working with
The owner is the "vibe designer" and does not code. They judge by playing: explain changes in plain
language, describe what they'll *feel*, and never ask them to run commands. You own all engineering.

Design doc (decisions, scope, milestones): https://claude.ai/artifact/T36MYE4TS5sdJSce1TtWBo

## Current milestone
Feel test (build 1). Next is the vertical slice: a polished Birch Wood plus a small first lodge. Keep
scope small and polish high. Characters are wordless. Controls are keyboard + mouse only for now.

## Conventions
- All feel/tuning numbers live in `src/config.ts`. Put new knobs there, not inline.
- Art and audio are procedural (no asset files). Every world material goes through
  `patchMaterial()` in `src/world/warmth.ts` so it takes part in the cold → warm color grade.
- Keep light intensities modest: ACES tone mapping + bloom blow highlights out quickly. Check
  screenshots after any lighting change.
- Original designs only: inspired by the *feel* of Zelda / Tiny Glade / Finnish winter, never copies.

## How the deep snow works
`src/world/trail.ts` keeps a GPU "footprint map" (red = pressed down, green = snow pushed up beside it).
The dense inner terrain mesh (`src/world/terrain.ts`, 0.12 spacing inside ±27.6) is displaced by it in the
vertex shader; the fragment shader lights the trench walls from the same map. The player stands
`SNOW.depth * walkSink` below the surface (`Player.groundAt`). Outside ±27.6 a coarse mesh takes over.

## Character lineup
`lab.html` + `src/lab.ts` show candidate characters (`src/characters/concepts.ts`) in the lit clearing with
orbit controls. Build with `npm run build:lab` (→ `dist-lab/`), publish like the game.

## Build and publish
- `npm run build` → `dist/index.html`, `dist/assets/game.js` and `dist/artifact.html` (the page without
  the html/head/body wrapper, for the claude.ai Artifact host).
- Publish with the Artifact tool: `file_path` = `dist/artifact.html`, `files` =
  `{"assets/game.js": "dist/assets/game.js"}`. Redeploy to the same artifact URL to keep the link.
  Game: https://claude.ai/artifact/BqcYbQXczbkSxuMrsWcsvp

## Testing in the headless browser
- Serve with `npx vite preview --port 4173 --host 127.0.0.1`, drive with Playwright + SwiftShader
  (`--use-angle=swiftshader --enable-unsafe-swiftshader`).
- The game exposes `window.__game`. Set `__game.manual = true` and call `__game.frame(1/30)` to step
  deterministically; teleport with `__game.player.spawn(x, z, yaw)` and `__game.cam.snap()`.
- Before starting, stub `__game.input.requestLock = () => {}` and call `__game.begin()` directly.
  A real pointer-lock request in headless Chrome balloons memory and crashes the tab.
