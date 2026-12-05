import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeGeyserState,
  computeMovingPlatformStep,
  computeWindForceAt,
  findFloorYBelow,
  resolveCritterInteraction,
  resolveShellHitAction,
  resolveVerticalPlatformCollision,
  shouldSkipHorizontalPushout,
  stepPowerUpItem,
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

test('wind zones apply directional push force only inside zone bounds', () => {
  const zones = [
    { id: 'w1', x: 300, y: 120, w: 220, h: 300, forceX: 460, forceY: -140, pulsing: false },
  ];
  const outside = computeWindForceAt(zones, 100, 380, 24, 34, 1.0);
  assert.equal(outside.fx, 0);
  assert.equal(outside.intensity, 0);

  const inside = computeWindForceAt(zones, 360, 260, 24, 34, 1.0);
  assert.equal(inside.fx, 460);
  assert.equal(inside.fy, -140);
  assert.equal(inside.intensity, 1);
});

test('timed lava geyser cycles safely through dormant, telegraph, and erupting phases', () => {
  const dormant = computeGeyserState(0.5, 0, 3.0);
  assert.equal(dormant.phaseName, 'dormant');
  assert.equal(dormant.active, false);

  const telegraph = computeGeyserState(1.5, 0, 3.0);
  assert.equal(telegraph.phaseName, 'telegraph');
  assert.equal(telegraph.active, false);

  const erupting = computeGeyserState(2.2, 0, 3.0);
  assert.equal(erupting.phaseName, 'erupting');
  assert.equal(erupting.active, true);
  assert.ok(erupting.extendProgress > 0.7);
});

test('falling icicle and ceiling spike find solid floor beneath instead of passing through', () => {
  const floorY = findFloorYBelow(
    [
      {
        id: 'fl',
        x: 200,
        y: 420,
        w: 300,
        h: 120,
        kind: 'solid',
        origX: 200,
        origY: 420,
        triggered: false,
        triggerTimer: 0,
        vy: 0,
        vx: 0,
        fallen: false,
        phase: 0,
      },
    ],
    270,
    36,
    220,
    600
  );
  assert.equal(floorY, 420);
});

test('landing from above stomps patrol critters while side collision hurts player', () => {
  const stomp = resolveCritterInteraction({
    px: 104,
    py: 374,
    playerW: 24,
    playerH: 34,
    prevPy: 362,
    vy: 240,
    gravityDir: 1,
    cx: 100,
    cy: 398,
    cw: 26,
    ch: 22,
  });
  assert.equal(stomp, 'stomp');

  const hurt = resolveCritterInteraction({
    px: 84,
    py: 386,
    playerW: 24,
    playerH: 34,
    prevPy: 386,
    vy: 0,
    gravityDir: 1,
    cx: 100,
    cy: 398,
    cw: 26,
    ch: 22,
  });
  assert.equal(hurt, 'hurt');
});

test('resolveShellHitAction handles walk, tucked, and sliding shell states cleanly', () => {
  assert.equal(resolveShellHitAction('shell', 'walk', 'stomp'), 'tuck');
  assert.equal(resolveShellHitAction('shell', 'walk', 'hurt'), 'hurt');
  assert.equal(resolveShellHitAction('shell', 'tucked', 'hurt'), 'kick');
  assert.equal(resolveShellHitAction('shell', 'tucked', 'stomp'), 'kick');
  assert.equal(resolveShellHitAction('shell', 'sliding', 'stomp'), 'tuck');
  assert.equal(resolveShellHitAction('shell', 'sliding', 'hurt'), 'hurt');
  assert.equal(resolveShellHitAction('walker', undefined, 'stomp'), 'tuck');
});

test('stepPowerUpItem emerges upward, falls onto solid floor, and bounces off warp pipes', () => {
  const item = {
    id: 'm1',
    kind: 'mushroom' as const,
    x: 200,
    y: 286,
    w: 24,
    h: 24,
    vx: 90,
    vy: 0,
    active: true,
    emergeTargetY: 276,
  };
  const platforms = [
    {
      id: 'floor',
      x: 0,
      y: 420,
      w: 600,
      h: 120,
      kind: 'solid' as const,
      origX: 0,
      origY: 420,
      triggered: false,
      triggerTimer: 0,
      vy: 0,
      vx: 0,
      fallen: false,
      phase: 0,
    },
  ];
  const pipes = [
    {
      id: 'pipe1',
      x: 260,
      y: 360,
      w: 52,
      h: 60,
      kind: 'entry' as const,
    },
  ];

  // Emerge to top of block (10px at 52px/s with dt=0.02 takes 10 steps)
  for (let i = 0; i < 10; i++) {
    stepPowerUpItem(item, platforms, pipes, 1200, 0.02);
  }
  assert.equal(item.emergeTargetY, undefined);
  assert.equal(item.y, 276);

  // Drop to floor and bounce off pipe on right
  for (let i = 0; i < 60; i++) {
    stepPowerUpItem(item, platforms, pipes, 1200, 0.02);
  }
  assert.equal(item.y + item.h, 420);
  assert.ok(item.vx < 0, 'Mushroom should bounce left after hitting pipe');
});
