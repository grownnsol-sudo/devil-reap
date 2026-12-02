import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeMovingPlatformStep,
  resolveVerticalPlatformCollision,
  shouldSkipHorizontalPushout,
} from './physics';

test('vertical moving platform step computes accurate delta and velocity', () => {
  const plat = {
    x: 400,
    y: 300,
    origX: 400,
    origY: 300,
    moveAxis: 'y' as const,
    moveRange: 40,
    moveSpeed: 2,
    phase: 0,
  };
  const step = computeMovingPlatformStep(plat, 0.25, 0.016);
  assert.equal(step.prevX, 400);
  assert.equal(step.prevY, 300);
  assert.equal(step.deltaX, 0);
  assert.ok(step.deltaY > 0);
  assert.ok(step.vy > 0);
});

test('rising up/down platform does not trigger horizontal wall-ejection when landing or standing', () => {
  const skip = shouldSkipHorizontalPushout({
    py: 268,
    playerH: 34,
    vy: 20,
    prevPy: 266,
    gravityDir: 1,
    platY: 299,
    platH: 26,
    platVy: -120,
    prevPlatY: 302,
    dt: 0.02,
  });
  assert.equal(skip, true);

  // Genuine side wall collision against a tall hurdle must NOT be skipped
  const hitWall = shouldSkipHorizontalPushout({
    py: 386,
    playerH: 34,
    vy: 0,
    prevPy: 386,
    gravityDir: 1,
    platY: 374,
    platH: 46,
    platVy: 0,
    prevPlatY: 374,
    dt: 0.016,
  });
  assert.equal(hitWall, false);
});

test('short-hopping or standing on a rising floor resolves to top instead of teleporting underneath', () => {
  // Player released jump early (vy = -58) while floor rose up into their feet
  const res = resolveVerticalPlatformCollision({
    px: 420,
    py: 268,
    playerW: 24,
    playerH: 34,
    vy: -58,
    prevPy: 269,
    gravityDir: 1,
    platX: 400,
    platY: 299,
    platW: 90,
    platH: 26,
    platVy: -150,
    prevPlatY: 303,
  });
  assert.equal(res, 'top');

  // Player jumping from below into the underside of a platform must still head-bonk
  const headBonk = resolveVerticalPlatformCollision({
    px: 420,
    py: 322,
    playerW: 24,
    playerH: 34,
    vy: -420,
    prevPy: 332,
    gravityDir: 1,
    platX: 400,
    platY: 300,
    platW: 90,
    platH: 26,
    platVy: 0,
    prevPlatY: 300,
  });
  assert.equal(headBonk, 'bottom');
});

test('swept top landing catches fast falls onto thin moving platforms', () => {
  const res = resolveVerticalPlatformCollision({
    px: 420,
    py: 310,
    playerW: 24,
    playerH: 34,
    vy: 600,
    prevPy: 260,
    gravityDir: 1,
    platX: 400,
    platY: 300,
    platW: 90,
    platH: 26,
    platVy: -50,
    prevPlatY: 302,
  });
  assert.equal(res, 'top');
});
