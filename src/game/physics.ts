import { Platform, PowerUpItem, WarpPipe, WindZone } from './types';

export interface MovingStepResult {
  prevX: number;
  prevY: number;
  x: number;
  y: number;
  deltaX: number;
  deltaY: number;
  vx: number;
  vy: number;
}

export function computeMovingPlatformStep(
  plat: Pick<Platform, 'x' | 'y' | 'origX' | 'origY' | 'moveAxis' | 'moveRange' | 'moveSpeed' | 'phase'>,
  timeSec: number,
  dt: number
): MovingStepResult {
  const prevX = plat.x;
  const prevY = plat.y;
  const range = plat.moveRange ?? 0;
  const speed = plat.moveSpeed ?? 0;
  const offset = Math.sin(timeSec * speed + plat.phase) * range;
  const x = plat.moveAxis === 'x' ? plat.origX + offset : plat.x;
  const y = plat.moveAxis === 'y' ? plat.origY + offset : plat.y;
  const deltaX = x - prevX;
  const deltaY = y - prevY;
  const safeDt = Math.max(dt, 0.001);
  return {
    prevX,
    prevY,
    x,
    y,
    deltaX,
    deltaY,
    vx: deltaX / safeDt,
    vy: deltaY / safeDt,
  };
}

export interface HorizontalClipCheckParams {
  py: number;
  playerH: number;
  vy: number;
  prevPy: number;
  gravityDir: 1 | -1;
  platY: number;
  platH: number;
  platVy: number;
  prevPlatY: number;
  dt: number;
}

export function shouldSkipHorizontalPushout(p: HorizontalClipCheckParams): boolean {
  const stepAllowance = Math.max(8, Math.abs(p.platVy) * p.dt + 6);
  if (p.gravityDir === 1) {
    const footPen = p.py + p.playerH - p.platY;
    return (
      p.vy >= -40 &&
      footPen > 0 &&
      footPen <= stepAllowance &&
      p.prevPy + p.playerH <= p.prevPlatY + 6
    );
  }
  const headPen = p.platY + p.platH - p.py;
  return (
    p.vy <= 40 &&
    headPen > 0 &&
    headPen <= stepAllowance &&
    p.prevPy >= p.prevPlatY + p.platH - 6
  );
}

export interface VerticalCollisionParams {
  px: number;
  py: number;
  playerW: number;
  playerH: number;
  vy: number;
  prevPy: number;
  gravityDir: 1 | -1;
  platX: number;
  platY: number;
  platW: number;
  platH: number;
  platVy: number;
  prevPlatY: number;
}

export type VerticalResolution = 'top' | 'bottom' | 'none';

export function resolveVerticalPlatformCollision(
  p: VerticalCollisionParams
): VerticalResolution {
  const overlapX = p.px + p.playerW > p.platX && p.px < p.platX + p.platW;
  if (!overlapX) return 'none';

  const overlapY = p.py < p.platY + p.platH && p.py + p.playerH > p.platY;
  const wasAbove = p.prevPy + p.playerH <= p.prevPlatY + 6;
  const wasBelow = p.prevPy >= p.prevPlatY + p.platH - 6;

  if (p.gravityDir === 1) {
    const crossedTop = wasAbove && p.py + p.playerH >= p.platY && p.vy >= p.platVy;
    if ((wasAbove && overlapY) || crossedTop) {
      return 'top';
    }
    if (!overlapY) return 'none';
    if (wasBelow) {
      return 'bottom';
    }
    const topPen = p.py + p.playerH - p.platY;
    const botPen = p.platY + p.platH - p.py;
    if (p.vy >= p.platVy && topPen <= botPen + 4) return 'top';
    return p.vy < 0 ? 'bottom' : 'top';
  }

  const crossedBottom = wasBelow && p.py <= p.platY + p.platH && p.vy <= p.platVy;
  if ((wasBelow && overlapY) || crossedBottom) {
    return 'bottom';
  }
  if (!overlapY) return 'none';
  if (wasAbove) {
    return 'top';
  }
  return p.vy <= p.platVy ? 'bottom' : 'top';
}

export function computeWindForceAt(
  windZones: readonly WindZone[],
  px: number,
  py: number,
  playerW: number,
  playerH: number,
  timeSec: number
): { fx: number; fy: number; intensity: number } {
  const cx = px + playerW * 0.5;
  const cy = py + playerH * 0.5;
  let fx = 0;
  let fy = 0;
  let intensity = 0;

  for (let i = 0; i < windZones.length; i++) {
    const wz = windZones[i];
    if (cx >= wz.x && cx <= wz.x + wz.w && cy >= wz.y && cy <= wz.y + wz.h) {
      const pulse = wz.pulsing ? 0.58 + 0.42 * Math.sin(timeSec * 2.4 + wz.x * 0.01) : 1;
      fx += wz.forceX * pulse;
      fy += wz.forceY * pulse;
      intensity = Math.max(intensity, pulse);
    }
  }
  return { fx, fy, intensity };
}

export interface GeyserState {
  phaseName: 'dormant' | 'telegraph' | 'erupting';
  extendProgress: number;
  active: boolean;
}

export function computeGeyserState(
  timeSec: number,
  phase: number,
  cycleDuration = 3.2
): GeyserState {
  const safeCycle = Math.max(1.6, cycleDuration);
  const t = ((timeSec + phase) % safeCycle + safeCycle) % safeCycle;
  const norm = t / safeCycle;

  // 0.00..0.44 dormant, 0.44..0.64 glowing telegraph, 0.64..0.94 full eruption, 0.94..1.0 retract
  if (norm < 0.44) {
    return { phaseName: 'dormant', extendProgress: 0, active: false };
  }
  if (norm < 0.64) {
    const p = (norm - 0.44) / 0.2;
    return { phaseName: 'telegraph', extendProgress: 0.14 * p, active: false };
  }
  if (norm < 0.92) {
    const p = Math.min(1, (norm - 0.64) / 0.08);
    return { phaseName: 'erupting', extendProgress: 0.25 + 0.75 * p, active: true };
  }
  const p = 1 - (norm - 0.92) / 0.08;
  return { phaseName: 'erupting', extendProgress: Math.max(0, p), active: p > 0.35 };
}

export function findFloorYBelow(
  platforms: readonly Platform[],
  hx: number,
  hw: number,
  hazardBottomY: number,
  fallbackY: number
): number {
  let bestY = fallbackY;
  for (let i = 0; i < platforms.length; i++) {
    const p = platforms[i];
    if (p.fallen || p.kind === 'fake_floor' || p.kind === 'quicksand') continue;
    if (hx + hw > p.x + 2 && hx < p.x + p.w - 2 && p.y >= hazardBottomY - 6) {
      if (p.y < bestY) {
        bestY = p.y;
      }
    }
  }
  return bestY;
}

export type CritterHitResult = 'none' | 'stomp' | 'hurt';

export function resolveCritterInteraction(params: {
  px: number;
  py: number;
  playerW: number;
  playerH: number;
  prevPy: number;
  vy: number;
  gravityDir: 1 | -1;
  cx: number;
  cy: number;
  cw: number;
  ch: number;
}): CritterHitResult {
  const { px, py, playerW, playerH, prevPy, vy, gravityDir, cx, cy, cw, ch } = params;
  const overlap =
    px + playerW - 3 > cx + 2 &&
    px + 3 < cx + cw - 2 &&
    py + playerH - 2 > cy + 2 &&
    py + 2 < cy + ch - 2;
  if (!overlap) return 'none';

  if (gravityDir === 1) {
    const prevBottom = prevPy + playerH;
    const isFallingOnto = vy > 20 && prevBottom <= cy + ch * 0.55;
    if (isFallingOnto || (vy >= 0 && py + playerH <= cy + ch * 0.45)) {
      return 'stomp';
    }
  } else {
    const prevTop = prevPy;
    if (vy < -20 && prevTop >= cy + ch * 0.45) {
      return 'stomp';
    }
  }
  return 'hurt';
}

export type ShellAction = 'none' | 'tuck' | 'kick' | 'hurt';

export function resolveShellHitAction(
  critterKind: 'walker' | 'shell' | undefined,
  shellState: 'walk' | 'tucked' | 'sliding' | undefined,
  hit: CritterHitResult
): ShellAction {
  if (hit === 'none') return 'none';
  if (critterKind !== 'shell') {
    return hit === 'stomp' ? 'tuck' : 'hurt';
  }
  const state = shellState ?? 'walk';
  if (state === 'tucked') {
    return 'kick';
  }
  if (state === 'walk') {
    return hit === 'stomp' ? 'tuck' : 'hurt';
  }
  // sliding shell
  return hit === 'stomp' ? 'tuck' : 'hurt';
}

export function stepPowerUpItem(
  item: PowerUpItem,
  platforms: readonly Platform[],
  pipes: readonly WarpPipe[],
  worldWidth: number,
  dt: number
): void {
  if (!item.active) return;

  if (item.emergeTargetY !== undefined) {
    item.y -= 52 * dt;
    if (item.y <= item.emergeTargetY) {
      item.y = item.emergeTargetY;
      item.emergeTargetY = undefined;
      item.vy = 0;
    }
    return;
  }

  // Gravity
  item.vy = Math.min(720, item.vy + 1100 * dt);

  // Horizontal movement & wall/pipe bounce
  item.x += item.vx * dt;
  if (item.x < 4) {
    item.x = 4;
    item.vx = Math.abs(item.vx);
  } else if (item.x + item.w > worldWidth - 4) {
    item.x = worldWidth - 4 - item.w;
    item.vx = -Math.abs(item.vx);
  }

  for (let i = 0; i < platforms.length; i++) {
    const p = platforms[i];
    if (p.fallen || p.kind === 'fake_floor' || p.kind === 'quicksand') continue;
    const overlap =
      item.x < p.x + p.w &&
      item.x + item.w > p.x &&
      item.y + 3 < p.y + p.h &&
      item.y + item.h - 4 > p.y;
    if (overlap) {
      if (item.vx > 0) {
        item.x = p.x - item.w;
        item.vx = -Math.abs(item.vx);
      } else {
        item.x = p.x + p.w;
        item.vx = Math.abs(item.vx);
      }
    }
  }

  for (let i = 0; i < pipes.length; i++) {
    const pipe = pipes[i];
    const overlap =
      item.x < pipe.x + pipe.w &&
      item.x + item.w > pipe.x &&
      item.y + 3 < pipe.y + pipe.h &&
      item.y + item.h - 4 > pipe.y;
    if (overlap) {
      if (item.vx > 0) {
        item.x = pipe.x - item.w;
        item.vx = -Math.abs(item.vx);
      } else {
        item.x = pipe.x + pipe.w;
        item.vx = Math.abs(item.vx);
      }
    }
  }

  // Vertical landing
  const prevBottom = item.y + item.h;
  item.y += item.vy * dt;
  for (let i = 0; i < platforms.length; i++) {
    const p = platforms[i];
    if (p.fallen || p.kind === 'fake_floor' || p.kind === 'quicksand') continue;
    if (item.x + item.w > p.x + 2 && item.x < p.x + p.w - 2) {
      if (item.vy >= 0 && prevBottom <= p.y + 8 && item.y + item.h >= p.y) {
        item.y = p.y - item.h;
        item.vy = 0;
        break;
      }
    }
  }
  for (let i = 0; i < pipes.length; i++) {
    const pipe = pipes[i];
    if (item.x + item.w > pipe.x + 2 && item.x < pipe.x + pipe.w - 2) {
      if (item.vy >= 0 && prevBottom <= pipe.y + 8 && item.y + item.h >= pipe.y) {
        item.y = pipe.y - item.h;
        item.vy = 0;
        break;
      }
    }
  }

  if (item.y > 620) {
    item.active = false;
  }
}
