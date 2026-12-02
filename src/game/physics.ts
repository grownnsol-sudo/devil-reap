import { Platform } from './types';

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

/**
 * Prevents top/bottom surface overlaps caused by rising/descending platforms
 * (or minor ledge clips) from triggering horizontal wall-ejection.
 */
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

/**
 * Resolves vertical collision against a platform using previous-frame relative
 * positions and relative velocity so a rising up/down platform never teleports
 * a jumping player underneath the floor.
 */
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
