import { describe, expect, it } from 'vitest';
import { createSpring, updateSpring } from '../src/spring';
import type { SpringState } from '../src/types';

// Defaults baked into src/spring.ts.
const STIFFNESS = 340;
const DAMPING = 26;

const FRAME_60 = 1 / 60;
const FRAME_30 = 1 / 30;
// LiquidGlassNav.tsx clamps its frame delta with Math.min(elapsed, 0.064).
const DT_CLAMP = 0.064;

/** Steps until the spring snaps to its target, or `null` if it never does. */
function stepUntilSettled(
  s: SpringState,
  dt: number,
  maxSteps = 1000,
  stiffness?: number,
  damping?: number,
): number | null {
  for (let i = 1; i <= maxSteps; i++) {
    updateSpring(s, dt, stiffness, damping);
    if (!Number.isFinite(s.current)) return null;
    if (s.current === s.target && s.velocity === 0) return i;
  }
  return null;
}

describe('createSpring', () => {
  it('starts at rest on the seed value', () => {
    expect(createSpring(12.5)).toEqual({ current: 12.5, target: 12.5, velocity: 0 });
  });

  it('produces independent state per call', () => {
    const a = createSpring(0);
    const b = createSpring(0);
    a.target = 100;
    expect(b.target).toBe(0);
  });
});

describe('convergence', () => {
  it('reaches the target at 60fps', () => {
    const s = createSpring(0);
    s.target = 100;
    const steps = stepUntilSettled(s, FRAME_60);
    expect(steps).not.toBeNull();
    // ~0.5s of animation. Guards against a retune that makes the nav sluggish.
    expect(steps!).toBeLessThanOrEqual(40);
    expect(s.current).toBe(100);
    expect(s.velocity).toBe(0);
  });

  it('reaches the target when moving in the negative direction', () => {
    const s = createSpring(240);
    s.target = -60;
    expect(stepUntilSettled(s, FRAME_60)).not.toBeNull();
    expect(s.current).toBe(-60);
    expect(s.velocity).toBe(0);
  });

  it('reaches the target at 30fps', () => {
    const s = createSpring(0);
    s.target = 100;
    expect(stepUntilSettled(s, FRAME_30)).not.toBeNull();
    expect(s.current).toBe(100);
  });

  it('overshoots before settling (it is underdamped, not critically damped)', () => {
    const s = createSpring(0);
    s.target = 100;
    let peak = 0;
    for (let i = 0; i < 40; i++) {
      updateSpring(s, FRAME_60);
      peak = Math.max(peak, s.current);
    }
    expect(peak).toBeGreaterThan(100);
    // Overshoot stays under 2% so the pill does not visibly bounce past a tab.
    expect(peak).toBeLessThan(102);
  });

  it('is a no-op once current already equals target', () => {
    const s = createSpring(50);
    updateSpring(s, FRAME_60);
    expect(s).toEqual({ current: 50, target: 50, velocity: 0 });
  });
});

describe('settle threshold', () => {
  // The snap exists so `current` lands on an exact integer-ish pixel instead of
  // creeping toward it forever with float residue.
  it('snaps current onto target exactly, with no float residue', () => {
    const s: SpringState = { current: 100.05, target: 100, velocity: 0 };
    updateSpring(s, FRAME_60);
    expect(s.current).toBe(100);
    expect(s.velocity).toBe(0);
    expect(s.current - s.target).toBe(0);
  });

  it('does not settle while velocity is above threshold', () => {
    // Displacement is well inside the 0.4 window, but it is still moving fast.
    const s: SpringState = { current: 100.1, target: 100, velocity: 5 };
    updateSpring(s, FRAME_60);
    expect(s.current).not.toBe(100);
    expect(s.velocity).not.toBe(0);
  });

  it('does not settle while displacement is above threshold', () => {
    // Tiny dt keeps velocity inside the 0.4 window, so only the displacement
    // guard can be what prevents the snap.
    const s: SpringState = { current: 105, target: 100, velocity: 0 };
    updateSpring(s, 0.0001);
    expect(Math.abs(s.velocity)).toBeLessThan(0.4);
    expect(s.current).not.toBe(100);
    expect(s.velocity).not.toBe(0);
  });

  // The two tests below pin the 0.4 constants. A tiny dt keeps velocity far
  // inside its own window so only the displacement guard can decide, and vice
  // versa. Without these, widening either threshold passes the whole suite.
  it('puts the displacement cutoff at 0.4px', () => {
    const under: SpringState = { current: 0.399, target: 0, velocity: 0 };
    updateSpring(under, 0.001);
    expect(under.current).toBe(0);

    const over: SpringState = { current: 0.401, target: 0, velocity: 0 };
    updateSpring(over, 0.001);
    expect(Math.abs(over.velocity)).toBeLessThan(0.4);
    expect(over.current).not.toBe(0);
  });

  it('puts the velocity cutoff at 0.4px/s', () => {
    // Chosen so the post-step velocity lands at 0.39899 and 0.40103.
    const under: SpringState = { current: 0.001, target: 0, velocity: 0.7141 };
    updateSpring(under, FRAME_60);
    expect(under.current).toBe(0);

    const over: SpringState = { current: 0.001, target: 0, velocity: 0.7177 };
    updateSpring(over, FRAME_60);
    expect(over.velocity).toBeCloseTo(0.40103, 4);
    expect(over.current).not.toBe(0);
  });

  it('tests displacement from before the integration step', () => {
    // displacement is captured at the top of updateSpring, so a spring sitting
    // just inside the window snaps on this call rather than the next one, even
    // though the force applied this step points away from the target.
    const s: SpringState = { current: 100.39, target: 100, velocity: 4.5 };
    updateSpring(s, FRAME_60);
    expect(s.current).toBe(100);
    expect(s.velocity).toBe(0);
  });
});

describe('per-call stiffness and damping overrides', () => {
  it('omitting both matches passing the module defaults', () => {
    const implicit = createSpring(0);
    const explicitState = createSpring(0);
    implicit.target = 100;
    explicitState.target = 100;

    for (let i = 0; i < 10; i++) {
      updateSpring(implicit, FRAME_60);
      updateSpring(explicitState, FRAME_60, STIFFNESS, DAMPING);
    }
    expect(implicit).toEqual(explicitState);
  });

  it('higher stiffness accelerates harder toward the target', () => {
    const soft = createSpring(0);
    const stiff = createSpring(0);
    soft.target = 100;
    stiff.target = 100;

    updateSpring(soft, FRAME_60);
    updateSpring(stiff, FRAME_60, 1000);

    // v = stiffness * displacement * dt; x = v * dt
    expect(soft.velocity).toBeCloseTo((STIFFNESS * 100) / 60, 6);
    expect(stiff.velocity).toBeCloseTo((1000 * 100) / 60, 6);
    expect(stiff.current).toBeGreaterThan(soft.current);
  });

  it('higher damping bleeds off more velocity', () => {
    const loose: SpringState = { current: 0, target: 100, velocity: 100 };
    const tight: SpringState = { current: 0, target: 100, velocity: 100 };

    updateSpring(loose, FRAME_60);
    updateSpring(tight, FRAME_60, STIFFNESS, 52);

    expect(loose.velocity).toBeCloseTo(100 + (34000 - 26 * 100) / 60, 6);
    expect(tight.velocity).toBeCloseTo(100 + (34000 - 52 * 100) / 60, 6);
    expect(tight.velocity).toBeLessThan(loose.velocity);
  });

  it('accepts a stiffness override while keeping the default damping', () => {
    const s: SpringState = { current: 0, target: 100, velocity: 10 };
    updateSpring(s, FRAME_60, 500);
    expect(s.velocity).toBeCloseTo(10 + (500 * 100 - DAMPING * 10) / 60, 6);
  });

  it('converges under the tunings LiquidGlassNav passes', () => {
    for (const [stiffness, damping] of [
      [260, 16], // springBulge
      [150, 7], // springSkew
    ]) {
      const s = createSpring(0);
      s.target = 1;
      expect(stepUntilSettled(s, FRAME_60, 1000, stiffness, damping)).not.toBeNull();
      expect(s.current).toBe(1);
    }
  });
});

describe('behavior at the 0.064 dt clamp', () => {
  // Semi-implicit Euler is only stable while dt stays small relative to the
  // spring period. One unsplit step of 0.064 at the default stiffness overshoots
  // a 100px move to 139px and grows from there, reaching NaN in ~90 frames --
  // which is what a phone sustaining 15fps would feed it. updateSpring splits
  // long frames to stay stable, so these tests pin that it converges instead.
  it('converges at the clamp instead of diverging', () => {
    const s = createSpring(0);
    s.target = 100;

    // The old single-step integrator put this at 139.264.
    updateSpring(s, DT_CLAMP);
    expect(s.current).toBeLessThan(110);

    expect(stepUntilSettled(s, DT_CLAMP)).not.toBeNull();
    expect(s.current).toBe(100);
    expect(s.velocity).toBe(0);
  });

  it('stays finite under a sustained stall', () => {
    const s = createSpring(0);
    s.target = 100;
    for (let i = 0; i < 5000; i++) {
      updateSpring(s, DT_CLAMP);
      if (!Number.isFinite(s.current)) break;
    }
    expect(Number.isFinite(s.current)).toBe(true);
    expect(s.current).toBe(100);
  });

  it('never overshoots far enough to leave the navbar', () => {
    // The pill is positioned from this value. A spring that overshoots by more
    // than the bar's own width would visibly fly off the component.
    const s = createSpring(0);
    s.target = 100;
    let peak = 0;
    for (let i = 0; i < 200; i++) {
      updateSpring(s, DT_CLAMP);
      peak = Math.max(peak, Math.abs(s.current));
    }
    expect(peak).toBeLessThan(120);
  });

  it('recovers from a short stall once frames return to 60fps', () => {
    const s = createSpring(0);
    s.target = 100;
    for (let i = 0; i < 5; i++) updateSpring(s, DT_CLAMP);

    expect(stepUntilSettled(s, FRAME_60)).not.toBeNull();
    expect(s.current).toBe(100);
  });

  it('is stable at 0.064 for the softer tunings the component uses', () => {
    for (const [stiffness, damping] of [
      [260, 16], // springBulge
      [150, 7], // springSkew
    ]) {
      const s = createSpring(0);
      s.target = 1;
      expect(stepUntilSettled(s, DT_CLAMP, 1000, stiffness, damping)).not.toBeNull();
    }
  });
});

describe('sub-stepping', () => {
  // MAX_STEP is 1/50, above a 60fps frame, so the common path must still be a
  // single step -- otherwise the change would have retuned every animation.
  it('leaves a 60fps frame on the single-step path', () => {
    const s: SpringState = { current: 0, target: 100, velocity: 0 };
    updateSpring(s, FRAME_60);
    // Exactly one unsplit step: v = k * displacement * dt, x = v * dt.
    const v = (STIFFNESS * 100) / 60;
    expect(s.velocity).toBeCloseTo(v, 9);
    expect(s.current).toBeCloseTo(v / 60, 9);
  });

  it('splits a frame longer than MAX_STEP', () => {
    const split: SpringState = { current: 0, target: 100, velocity: 0 };
    updateSpring(split, 0.05);
    // One step of 0.05 would give v = 340 * 100 * 0.05 = 1700, x = 85.
    expect(split.current).toBeLessThan(85);
  });

  it('approaches the same trajectory as the equivalent small steps', () => {
    const coarse = createSpring(0);
    const fine = createSpring(0);
    coarse.target = 100;
    fine.target = 100;

    updateSpring(coarse, DT_CLAMP);
    for (let i = 0; i < 4; i++) updateSpring(fine, DT_CLAMP / 4);

    expect(coarse.current).toBeCloseTo(fine.current, 1);
  });
});
