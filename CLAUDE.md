# CLAUDE.md

## Project Overview

WebGL-powered Apple Liquid Glass navbar component for React. Ships as an npm package (`webgl-liquid-glass`).

## Architecture

The glass effect is composited from three layers:

1. **CSS `backdrop-filter`** on the nav — real frosted glass blur
2. **CSS pill element** with brightness/saturation `backdrop-filter` — refraction contrast
3. **WebGL canvas overlay** — SDF-based edge highlights, specular, chromatic aberration, motion shimmer

Spring physics drive all animations (pill position, bubble morph, skew/stretch). No animation library dependencies.

## Key Files

- `src/shaders.ts` — GLSL vertex + fragment shaders (SDF rounded box, Blinn-Phong specular, chromatic aberration)
- `src/renderer.ts` — WebGL context, shader compilation, uniform management
- `src/LiquidGlassNav.tsx` — Main React component, pointer handling, animation loop
- `src/spring.ts` — Damped spring physics with configurable stiffness/damping
- `src/motion.ts` — Pointer + gyroscope light position tracking
- `example/` — Vite-served demo app (not part of the npm package)

## Commands

- `npm run dev` — Start Vite dev server with example app
- `npm run build` — Build library with tsup (CJS + ESM + .d.ts)
- `npm run typecheck` — Run `tsc --noEmit`
- `npm test` — Run Vitest (`test/`, currently `spring.ts` only)
- `npm run format` / `format:check` — Prettier; CI runs the check

## Conventions

- All animation state lives in refs (no React re-renders during the animation loop)
- Shader uniforms are in CSS pixels, scaled by `devicePixelRatio` in the renderer
- Spring physics use `updateSpring(state, dt, stiffness?, damping?)` — optional params for per-spring tuning
- `updateSpring` sub-steps any frame longer than 1/50s; semi-implicit Euler diverges at the loop's 0.064s dt clamp
- The pill's CSS transforms (scale, skew) are driven by dedicated morph springs (`springSkew`, `springBulge`)
- The active-text overlay is clipped by an SVG `clipPath` carrying the pill's own transform, so the two cannot drift apart. Change one and change the other.
- Velocity tracking uses exponential moving average to prevent shader flicker

## The render loop idles

The loop stops when the springs and the light have settled and no drag is active. `schedule()` inside the loop effect is the single wake path, exposed to handlers through `wakeRef`. Anything that can change the picture must go through it, including things outside React: `createMotionTracker`'s `onWake` (edge-triggered on settled → moving) and `LiquidGlassRenderer`'s `onInvalidate` (context restore, DPR change, both of which clear the canvas).

A new input path that forgets to wake will look correct in dev, where something else is usually animating, and fail at rest.
