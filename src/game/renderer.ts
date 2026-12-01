import { PLAYER_H, PLAYER_W, VIEW_WIDTH, VIRTUAL_HEIGHT } from './levelGenerator';
import { BiomeId, GoalDoor, GravityZone, Hazard, Platform, StageData } from './types';

export interface PlayerRenderState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  grounded: boolean;
  gravityDir: 1 | -1;
  scaleX: number;
  scaleY: number;
  walkDist: number;
  blinkTimer: number;
  panicked: boolean;
  dead: boolean;
  deathAngle: number;
  scarfNodes: Array<{ x: number; y: number }>;
}

export interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  gravity: number;
}

export class ParticlePool {
  public readonly items: Particle[];
  private cursor = 0;

  constructor(capacity = 180) {
    this.items = Array.from({ length: capacity }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      size: 3,
      life: 0,
      maxLife: 1,
      color: '#ffffff',
      gravity: 0,
    }));
  }

  public spawn(
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    maxLife: number,
    color: string,
    gravity = 380
  ): void {
    const p = this.items[this.cursor];
    this.cursor = (this.cursor + 1) % this.items.length;
    p.active = true;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.size = size;
    p.life = maxLife;
    p.maxLife = maxLife;
    p.color = color;
    p.gravity = gravity;
  }

  public burst(
    x: number,
    y: number,
    count: number,
    color: string,
    speed = 220,
    size = 4,
    gravity = 500
  ): void {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const mag = speed * (0.4 + Math.random() * 0.7);
      this.spawn(
        x,
        y,
        Math.cos(angle) * mag,
        Math.sin(angle) * mag - 60,
        size * (0.7 + Math.random() * 0.6),
        0.35 + Math.random() * 0.35,
        color,
        gravity
      );
    }
  }

  public update(dt: number): void {
    for (let i = 0; i < this.items.length; i++) {
      const p = this.items[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }

  public clear(): void {
    for (let i = 0; i < this.items.length; i++) {
      this.items[i].active = false;
    }
  }
}

interface AmbientMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
}

export interface ViewportLayout {
  scale: number;
  renderW: number;
  renderH: number;
  visibleWorldW: number;
  offsetX: number;
  offsetY: number;
}

export function computeViewportLayout(canvasW: number, canvasH: number): ViewportLayout {
  const safeW = Math.max(1, canvasW);
  const safeH = Math.max(1, canvasH);
  const aspect = safeW / safeH;

  if (aspect < 1.25) {
    // Portrait / narrow mobile & tablet: zoom comfortably so player & traps stay large and legible
    const targetWorldW = Math.min(VIEW_WIDTH, Math.max(520, safeW * 0.88));
    const scale = Math.min(safeW / targetWorldW, safeH / VIRTUAL_HEIGHT);
    const renderW = safeW / scale;
    const renderH = safeH / scale;
    const offsetY = Math.max(0, (renderH - VIRTUAL_HEIGHT) * 0.5);
    return {
      scale,
      renderW,
      renderH,
      visibleWorldW: Math.min(VIEW_WIDTH, renderW),
      offsetX: 0,
      offsetY,
    };
  }

  const scale = Math.min(safeW / VIEW_WIDTH, safeH / VIRTUAL_HEIGHT);
  const renderW = safeW / scale;
  const renderH = safeH / scale;
  return {
    scale,
    renderW,
    renderH,
    visibleWorldW: VIEW_WIDTH,
    offsetX: Math.max(0, (renderW - VIEW_WIDTH) * 0.5),
    offsetY: Math.max(0, (renderH - VIRTUAL_HEIGHT) * 0.5),
  };
}

export class GameRenderer {
  private motes: AmbientMote[] = [];
  private lastBiome: BiomeId | null = null;

  private initMotes(biomeId: BiomeId): void {
    this.lastBiome = biomeId;
    this.motes = Array.from({ length: 42 }, () => ({
      x: Math.random() * VIEW_WIDTH,
      y: Math.random() * VIRTUAL_HEIGHT,
      vx:
        biomeId === 'cryo'
          ? (Math.random() - 0.5) * 28
          : biomeId === 'foundry'
          ? (Math.random() - 0.5) * 22
          : (Math.random() - 0.5) * 16,
      vy:
        biomeId === 'cryo'
          ? 28 + Math.random() * 36
          : biomeId === 'foundry' || biomeId === 'factory'
          ? -(20 + Math.random() * 35)
          : (Math.random() - 0.5) * 12,
      r: biomeId === 'orbital' ? 0.9 + Math.random() * 1.6 : 1.5 + Math.random() * 2.5,
      alpha: 0.25 + Math.random() * 0.65,
    }));
  }

  public render(
    ctx: CanvasRenderingContext2D,
    canvasW: number,
    canvasH: number,
    stage: StageData,
    player: PlayerRenderState,
    particles: ParticlePool,
    cameraX: number,
    shakeX: number,
    shakeY: number,
    timeSec: number,
    trapRadarActive: boolean,
    dt: number
  ): void {
    if (this.lastBiome !== stage.biome.id) {
      this.initMotes(stage.biome.id);
    }

    const { scale, renderW, renderH, offsetX, offsetY } = computeViewportLayout(canvasW, canvasH);
    const groundSkirtBottom = renderH - offsetY + 40;

    ctx.save();
    ctx.scale(scale, scale);

    // Fill outer overscan with biome sky
    const skyGrad = ctx.createLinearGradient(0, 0, 0, renderH);
    skyGrad.addColorStop(0, stage.biome.skyTop);
    skyGrad.addColorStop(0.55, stage.biome.skyMid);
    skyGrad.addColorStop(1, stage.biome.skyBottom);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, renderW, renderH);

    // Draw biome parallax backdrop in screen space
    this.drawBiomeBackdrop(ctx, renderW, renderH, stage, cameraX, timeSec, dt);

    // World space transform
    ctx.save();
    ctx.translate(offsetX - cameraX + shakeX, offsetY + shakeY);

    // Gravity zones (underneath platforms)
    for (const gz of stage.gravityZones) {
      this.drawGravityZone(ctx, gz, timeSec);
    }

    // Platforms (2.5D extruded)
    for (const plat of stage.platforms) {
      if (plat.fallen && plat.y > VIRTUAL_HEIGHT + 160) continue;
      this.drawPlatform25D(ctx, plat, stage, timeSec, trapRadarActive, groundSkirtBottom);
    }

    // Hazards
    for (const haz of stage.hazards) {
      this.drawHazard(ctx, haz, stage, timeSec, trapRadarActive);
    }

    // Fake doors & Real exit door
    for (const fake of stage.fakeGoals) {
      this.drawGoalDoor(ctx, fake, stage, timeSec, trapRadarActive);
    }
    this.drawGoalDoor(ctx, stage.goal, stage, timeSec, trapRadarActive);

    // Player character
    this.drawPlayer(ctx, player, stage.biome.accentColor, timeSec);

    // Pooled particles
    this.drawParticles(ctx, particles);

    // Trap radar overlay hint banner inside world
    if (trapRadarActive) {
      for (const plat of stage.platforms) {
        if (plat.kind === 'trapdoor' || plat.kind === 'fake_floor' || plat.kind === 'crumble') {
          this.drawRadarBox(ctx, plat.x, plat.y, plat.w, plat.h, timeSec, plat.kind === 'fake_floor' ? 'FAKE' : 'TRAP');
        }
      }
      for (const haz of stage.hazards) {
        if (haz.kind === 'pop_spike' || haz.kind === 'ceiling_spike') {
          this.drawRadarBox(ctx, haz.x, haz.y, haz.w, haz.h, timeSec, 'AMBUSH');
        }
      }
      if (stage.goal.isRunaway) {
        this.drawRadarBox(ctx, stage.goal.x, stage.goal.y, stage.goal.w, stage.goal.h, timeSec, 'RUNAWAY');
      }
      for (const fake of stage.fakeGoals) {
        this.drawRadarBox(ctx, fake.x, fake.y, fake.w, fake.h, timeSec, 'DECOY');
      }
    }

    ctx.restore();

    // Subtle biome-bottom hazard glow for pits
    const pitGlow = ctx.createLinearGradient(0, renderH - 55, 0, renderH);
    pitGlow.addColorStop(0, 'rgba(0,0,0,0)');
    pitGlow.addColorStop(
      1,
      stage.biome.id === 'foundry'
        ? 'rgba(249, 115, 22, 0.35)'
        : 'rgba(15, 23, 42, 0.45)'
    );
    ctx.fillStyle = pitGlow;
    ctx.fillRect(0, renderH - 55, renderW, 55);

    ctx.restore();
  }

  private drawBiomeBackdrop(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    stage: StageData,
    cameraX: number,
    timeSec: number,
    dt: number
  ): void {
    const biome = stage.biome;
    const p1 = -(cameraX * 0.14) % 420;
    const p2 = -(cameraX * 0.32) % 360;

    if (biome.id === 'construction') {
      // Warm sunset orb
      const sunGrad = ctx.createRadialGradient(w * 0.72, h * 0.34, 10, w * 0.72, h * 0.34, 150);
      sunGrad.addColorStop(0, 'rgba(255, 232, 163, 0.92)');
      sunGrad.addColorStop(0.35, 'rgba(251, 146, 60, 0.45)');
      sunGrad.addColorStop(1, 'rgba(251, 146, 60, 0)');
      ctx.fillStyle = sunGrad;
      ctx.beginPath();
      ctx.arc(w * 0.72, h * 0.34, 150, 0, Math.PI * 2);
      ctx.fill();

      // City skyline silhouettes
      ctx.fillStyle = biome.parallaxFar;
      for (let x = p1 - 420; x < w + 420; x += 140) {
        const bh = 130 + ((Math.abs(Math.floor(x / 140)) * 47) % 110);
        ctx.fillRect(x, h - bh, 118, bh);
        ctx.fillRect(x + 25, h - bh - 24, 52, 24);
      }

      // Near crane silhouettes
      ctx.fillStyle = biome.parallaxNear;
      for (let x = p2 - 360; x < w + 360; x += 360) {
        ctx.fillRect(x + 60, h - 320, 14, 320);
        ctx.fillRect(x + 20, h - 310, 210, 10);
        ctx.strokeStyle = biome.parallaxNear;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x + 67, h - 335);
        ctx.lineTo(x + 200, h - 305);
        ctx.stroke();
      }
    } else if (biome.id === 'factory') {
      // Rotating giant gears
      ctx.fillStyle = biome.parallaxFar;
      for (let i = 0; i < 4; i++) {
        const gx = ((p1 + i * 290 + 160) % (w + 300)) - 100;
        const gy = 170 + (i % 2) * 110;
        const r = 74 + (i % 2) * 28;
        this.drawGear(ctx, gx, gy, r, 10, timeSec * (i % 2 === 0 ? 0.35 : -0.28));
      }
      // Factory vertical girders
      ctx.fillStyle = biome.parallaxNear;
      for (let x = p2 - 360; x < w + 360; x += 240) {
        ctx.fillRect(x + 40, 0, 22, h);
        ctx.fillRect(x, 120, 240, 14);
      }
    } else if (biome.id === 'cryo') {
      // Aurora shimmer
      const aurGrad = ctx.createLinearGradient(0, 40, w, 240);
      aurGrad.addColorStop(0, 'rgba(56, 189, 248, 0.03)');
      aurGrad.addColorStop(0.5, 'rgba(34, 211, 238, 0.16)');
      aurGrad.addColorStop(1, 'rgba(129, 140, 248, 0.05)');
      ctx.fillStyle = aurGrad;
      ctx.beginPath();
      ctx.moveTo(0, 180);
      for (let x = 0; x <= w; x += 80) {
        ctx.lineTo(x, 110 + Math.sin(x * 0.008 + timeSec * 0.8) * 32);
      }
      ctx.lineTo(w, 260);
      ctx.lineTo(0, 260);
      ctx.closePath();
      ctx.fill();

      // Glacial peaks
      ctx.fillStyle = biome.parallaxFar;
      for (let x = p1 - 420; x < w + 420; x += 210) {
        ctx.beginPath();
        ctx.moveTo(x, h);
        ctx.lineTo(x + 105, h - 190);
        ctx.lineTo(x + 220, h);
        ctx.closePath();
        ctx.fill();
      }
    } else if (biome.id === 'foundry') {
      // Molten glow at horizon
      const lavaGlow = ctx.createLinearGradient(0, h - 220, 0, h);
      lavaGlow.addColorStop(0, 'rgba(239, 68, 68, 0)');
      lavaGlow.addColorStop(1, 'rgba(249, 115, 22, 0.35)');
      ctx.fillStyle = lavaGlow;
      ctx.fillRect(0, h - 220, w, 220);

      // Basalt pillars
      ctx.fillStyle = biome.parallaxFar;
      for (let x = p1 - 420; x < w + 420; x += 180) {
        ctx.fillRect(x + 25, 0, 56, h);
      }
    } else {
      // Orbital Station: Planet arc + stars
      const planetGrad = ctx.createRadialGradient(w * 0.78, h * 0.82, 40, w * 0.78, h * 0.82, 260);
      planetGrad.addColorStop(0, '#312e81');
      planetGrad.addColorStop(0.7, '#1e1b4b');
      planetGrad.addColorStop(0.95, 'rgba(129, 140, 248, 0.38)');
      planetGrad.addColorStop(1, 'rgba(129, 140, 248, 0)');
      ctx.fillStyle = planetGrad;
      ctx.beginPath();
      ctx.arc(w * 0.78, h * 0.82, 260, 0, Math.PI * 2);
      ctx.fill();

      // Hull window ribs
      ctx.fillStyle = biome.parallaxNear;
      for (let x = p2 - 360; x < w + 360; x += 320) {
        ctx.fillRect(x, 0, 18, h);
      }
    }

    // Update & render ambient particles
    ctx.fillStyle = biome.particleColor;
    for (let i = 0; i < this.motes.length; i++) {
      const m = this.motes[i];
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.x < 0) m.x += w;
      if (m.x > w) m.x -= w;
      if (m.y < 0) m.y += h;
      if (m.y > h) m.y -= h;

      ctx.globalAlpha = m.alpha;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private drawGear(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    r: number,
    teeth: number,
    angle: number
  ): void {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.82, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < teeth; i++) {
      const a = (i / teeth) * Math.PI * 2;
      ctx.save();
      ctx.rotate(a);
      ctx.fillRect(-r * 0.14, -r, r * 0.28, r * 0.25);
      ctx.restore();
    }
    ctx.restore();
  }

  private drawGravityZone(
    ctx: CanvasRenderingContext2D,
    gz: GravityZone,
    timeSec: number
  ): void {
    const grad = ctx.createLinearGradient(gz.x, gz.y, gz.x, gz.y + gz.h);
    grad.addColorStop(0, 'rgba(56, 189, 248, 0.22)');
    grad.addColorStop(0.5, 'rgba(129, 140, 248, 0.12)');
    grad.addColorStop(1, 'rgba(56, 189, 248, 0.22)');
    ctx.fillStyle = grad;
    ctx.fillRect(gz.x, gz.y, gz.w, gz.h);

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 6]);
    ctx.strokeRect(gz.x, gz.y, gz.w, gz.h);
    ctx.setLineDash([]);

    // Rising upward chevrons
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.55)';
    ctx.lineWidth = 2;
    const cols = Math.max(2, Math.floor(gz.w / 85));
    for (let c = 0; c < cols; c++) {
      const cx = gz.x + ((c + 0.5) / cols) * gz.w;
      for (let r = 0; r < 3; r++) {
        const yOff = ((timeSec * 55 + r * 95) % (gz.h - 30));
        const cy = gz.y + gz.h - 15 - yOff;
        ctx.beginPath();
        ctx.moveTo(cx - 8, cy + 5);
        ctx.lineTo(cx, cy - 4);
        ctx.lineTo(cx + 8, cy + 5);
        ctx.stroke();
      }
    }
  }

  private drawPlatform25D(
    ctx: CanvasRenderingContext2D,
    p: Platform,
    stage: StageData,
    timeSec: number,
    trapRadar: boolean,
    groundSkirtBottom: number
  ): void {
    const biome = stage.biome;
    const depth = 7;
    const jitterX = p.triggered && !p.fallen ? (Math.random() - 0.5) * 4 : 0;
    const x = p.x + jitterX;
    const y = p.y;
    const drawH =
      !p.fallen && p.kind !== 'trapdoor' && p.kind !== 'fake_floor' && p.y + p.h >= VIRTUAL_HEIGHT - 2
        ? Math.max(p.h, groundSkirtBottom - y)
        : p.h;

    ctx.save();
    if (p.kind === 'fake_floor') {
      ctx.globalAlpha = trapRadar ? 0.65 : 0.94;
    }

    // 2.5D Right/Bottom extrusion shadow
    ctx.fillStyle = biome.platformSide;
    ctx.beginPath();
    ctx.moveTo(x + p.w, y);
    ctx.lineTo(x + p.w + depth, y + depth);
    ctx.lineTo(x + p.w + depth, y + drawH + depth);
    ctx.lineTo(x + depth, y + drawH + depth);
    ctx.lineTo(x, y + drawH);
    ctx.closePath();
    ctx.fill();

    // Front face
    const frontGrad = ctx.createLinearGradient(x, y, x, y + drawH);
    if (p.kind === 'ice') {
      frontGrad.addColorStop(0, '#7dd3fc');
      frontGrad.addColorStop(1, '#0284c7');
    } else if (p.kind === 'bounce') {
      frontGrad.addColorStop(0, '#475569');
      frontGrad.addColorStop(1, '#1e293b');
    } else {
      frontGrad.addColorStop(0, biome.platformFront);
      frontGrad.addColorStop(1, biome.platformSide);
    }
    ctx.fillStyle = frontGrad;
    ctx.fillRect(x, y, p.w, drawH);

    // Top 2.5D lip
    const topColor =
      p.kind === 'ice'
        ? '#e0f2fe'
        : p.kind === 'bounce'
        ? '#10b981'
        : p.kind === 'crumble'
        ? '#94a3b8'
        : biome.platformTop;
    ctx.fillStyle = topColor;
    ctx.fillRect(x, y, p.w, 8);

    // Subtle top specular highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.fillRect(x, y, p.w, 2);

    // Biome & kind surface details
    if (p.kind === 'ice') {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
      for (let sx = x + 14; sx < x + p.w - 20; sx += 46) {
        ctx.beginPath();
        ctx.moveTo(sx, y + 8);
        ctx.lineTo(sx + 16, y + 8);
        ctx.lineTo(sx + 6, y + Math.min(p.h, 38));
        ctx.lineTo(sx - 10, y + Math.min(p.h, 38));
        ctx.closePath();
        ctx.fill();
      }
    } else if (p.kind === 'bounce') {
      // Coiled spring pad on top
      const coilW = Math.min(p.w - 16, 68);
      const coilX = x + (p.w - coilW) * 0.5;
      const bounceLift = p.triggered ? Math.sin(timeSec * 30) * 3 : 0;
      ctx.fillStyle = '#34d399';
      ctx.fillRect(coilX, y - 6 + bounceLift, coilW, 7);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(coilX + 8, y);
      ctx.lineTo(coilX + coilW - 8, y - 4 + bounceLift);
      ctx.stroke();
    } else {
      // Rivets / panel lines
      ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
      for (let rx = x + 14; rx < x + p.w - 10; rx += 36) {
        ctx.beginPath();
        ctx.arc(rx, y + 16, 2, 0, Math.PI * 2);
        ctx.fill();
      }
      if (p.kind === 'trapdoor') {
        // Subtle seam line only visible closely or when triggered
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fillRect(x + 2, y + 10, 4, 6);
        ctx.fillRect(x + p.w - 6, y + 10, 4, 6);
      } else if (p.kind === 'crumble') {
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x + p.w * 0.35, y + 4);
        ctx.lineTo(x + p.w * 0.45, y + p.h * 0.6);
        ctx.lineTo(x + p.w * 0.62, y + p.h);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  private drawHazard(
    ctx: CanvasRenderingContext2D,
    h: Hazard,
    stage: StageData,
    timeSec: number,
    _trapRadar: boolean
  ): void {
    if (h.kind === 'sawblade') {
      const cx = h.x + h.w * 0.5;
      const cy = h.y + h.h * 0.5;
      const r = h.w * 0.5;

      // Subtle red hazard aura
      ctx.fillStyle = 'rgba(239, 68, 68, 0.18)';
      ctx.beginPath();
      ctx.arc(cx, cy, r + 5, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(timeSec * 10 + h.angle);
      ctx.fillStyle = '#e2e8f0';
      const teeth = 10;
      ctx.beginPath();
      for (let i = 0; i < teeth * 2; i++) {
        const rad = i % 2 === 0 ? r : r * 0.68;
        const a = (i / (teeth * 2)) * Math.PI * 2;
        if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.32, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    // Spikes (static, pop_spike, ceiling_spike)
    const progress = h.extendProgress;
    if (progress <= 0.02) {
      // Draw tiny flush slot indicator
      ctx.fillStyle = 'rgba(15, 23, 42, 0.7)';
      const slotY = h.dir === 'down' ? h.y : h.y + h.h - 3;
      ctx.fillRect(h.x + 2, slotY, h.w - 4, 3);
      return;
    }

    const spikeCount = Math.max(2, Math.round(h.w / 14));
    const sw = h.w / spikeCount;
    const spikeH = h.h * progress;

    ctx.save();
    for (let i = 0; i < spikeCount; i++) {
      const sx = h.x + i * sw;
      const grad = ctx.createLinearGradient(sx, h.y, sx + sw, h.y);
      grad.addColorStop(0, '#f8fafc');
      grad.addColorStop(0.5, '#cbd5e1');
      grad.addColorStop(1, '#64748b');
      ctx.fillStyle = grad;

      ctx.beginPath();
      if (h.dir === 'down') {
        ctx.moveTo(sx, h.y);
        ctx.lineTo(sx + sw * 0.5, h.y + spikeH);
        ctx.lineTo(sx + sw, h.y);
      } else {
        const baseY = h.y + h.h;
        ctx.moveTo(sx, baseY);
        ctx.lineTo(sx + sw * 0.5, baseY - spikeH);
        ctx.lineTo(sx + sw, baseY);
      }
      ctx.closePath();
      ctx.fill();

      // Blood-orange warning tip
      ctx.fillStyle = stage.biome.hazardGlow;
      ctx.beginPath();
      if (h.dir === 'down') {
        ctx.moveTo(sx + sw * 0.34, h.y + spikeH * 0.65);
        ctx.lineTo(sx + sw * 0.5, h.y + spikeH);
        ctx.lineTo(sx + sw * 0.66, h.y + spikeH * 0.65);
      } else {
        const baseY = h.y + h.h;
        ctx.moveTo(sx + sw * 0.34, baseY - spikeH * 0.65);
        ctx.lineTo(sx + sw * 0.5, baseY - spikeH);
        ctx.lineTo(sx + sw * 0.66, baseY - spikeH * 0.65);
      }
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  private drawGoalDoor(
    ctx: CanvasRenderingContext2D,
    door: GoalDoor,
    stage: StageData,
    timeSec: number,
    _trapRadar: boolean
  ): void {
    const x = door.x;
    const y = door.y;
    const w = door.w;
    const h = door.h;

    // Subtle doorway glow
    const glowColor = door.isFake ? 'rgba(244, 63, 94, 0.25)' : 'rgba(52, 211, 153, 0.26)';
    const aura = ctx.createRadialGradient(x + w * 0.5, y + h * 0.5, 4, x + w * 0.5, y + h * 0.5, 46);
    aura.addColorStop(0, glowColor);
    aura.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(x + w * 0.5, y + h * 0.5, 46, 0, Math.PI * 2);
    ctx.fill();

    // If runaway triggered, draw animated scurrying legs!
    if (door.runawayTriggered && door.runawayProgress < 1) {
      const stride = Math.sin(door.legPhase * 18) * 7;
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x + 12, y + h - 2);
      ctx.lineTo(x + 10 + stride, y + h + 10);
      ctx.moveTo(x + w - 12, y + h - 2);
      ctx.lineTo(x + w - 10 - stride, y + h + 10);
      ctx.stroke();
    }

    // 2.5D Door frame
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(x - 3, y - 3, w + 6, h + 3, [12, 12, 2, 2]);
    ctx.fill();

    // Door body
    const doorGrad = ctx.createLinearGradient(x, y, x, y + h);
    if (door.isFake) {
      doorGrad.addColorStop(0, '#fb7185');
      doorGrad.addColorStop(1, '#9f1239');
    } else {
      doorGrad.addColorStop(0, '#34d399');
      doorGrad.addColorStop(1, '#059669');
    }
    ctx.fillStyle = doorGrad;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, [10, 10, 0, 0]);
    ctx.fill();

    // Inner recessed arch
    ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
    ctx.beginPath();
    ctx.roundRect(x + 7, y + 8, w - 14, h - 14, [7, 7, 0, 0]);
    ctx.fill();

    // Door handle or comical eyes when running away
    if (door.runawayTriggered && door.runawayProgress < 1) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x + 14, y + 22, 4, 0, Math.PI * 2);
      ctx.arc(x + w - 14, y + 22, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(x + 13, y + 22, 2, 0, Math.PI * 2);
      ctx.arc(x + w - 15, y + 22, 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Shimmering doorknob / beacon
      const pulse = 0.75 + Math.sin(timeSec * 5) * 0.25;
      ctx.fillStyle = `rgba(254, 240, 138, ${pulse})`;
      ctx.beginPath();
      ctx.arc(x + w - 10, y + h * 0.56, 3.5, 0, Math.PI * 2);
      ctx.fill();

      // Subtle arrow sign above real exit on stage 1
      if (stage.stageNumber === 1 && !door.isFake) {
        const bob = Math.sin(timeSec * 4) * 3;
        ctx.fillStyle = '#34d399';
        ctx.beginPath();
        ctx.moveTo(x + w * 0.5 - 7, y - 16 + bob);
        ctx.lineTo(x + w * 0.5 + 7, y - 16 + bob);
        ctx.lineTo(x + w * 0.5, y - 8 + bob);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  private drawPlayer(
    ctx: CanvasRenderingContext2D,
    p: PlayerRenderState,
    accentColor: string,
    timeSec: number
  ): void {
    // Trailing scarf (drawn behind character)
    if (p.scarfNodes.length >= 2) {
      ctx.save();
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(p.scarfNodes[0].x, p.scarfNodes[0].y);
      for (let i = 1; i < p.scarfNodes.length; i++) {
        ctx.lineTo(p.scarfNodes[i].x, p.scarfNodes[i].y);
      }
      ctx.stroke();

      ctx.strokeStyle = '#fca5a5';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p.scarfNodes[0].x, p.scarfNodes[0].y - 1);
      for (let i = 1; i < Math.min(3, p.scarfNodes.length); i++) {
        ctx.lineTo(p.scarfNodes[i].x, p.scarfNodes[i].y - 1);
      }
      ctx.stroke();
      ctx.restore();
    }

    const cx = p.x + PLAYER_W * 0.5;
    const anchorY = p.gravityDir === 1 ? p.y + PLAYER_H : p.y;

    ctx.save();
    ctx.translate(cx, anchorY);
    if (p.dead) {
      ctx.translate(0, -PLAYER_H * 0.5);
      ctx.rotate(p.deathAngle);
      ctx.translate(0, PLAYER_H * 0.5);
    }
    ctx.scale(p.scaleX, p.scaleY * p.gravityDir);

    const w = PLAYER_W;
    const h = PLAYER_H;
    const stride = p.grounded && Math.abs(p.vx) > 15 ? Math.sin(p.walkDist * 0.14) * 5 : 0;

    // Legs
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-4, -9);
    ctx.lineTo(-4 - stride, -1);
    ctx.moveTo(4, -9);
    ctx.lineTo(4 + stride, -1);
    ctx.stroke();

    // Torso / adventurer tunic
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.roundRect(-w * 0.44, -h + 11, w * 0.88, h - 18, 5);
    ctx.fill();

    // Vest / belt accent
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-w * 0.42, -13, w * 0.84, 5);
    ctx.fillStyle = accentColor;
    ctx.fillRect(-3, -13, 6, 5);

    // Head
    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.roundRect(-w * 0.46, -h, w * 0.92, 16, 6);
    ctx.fill();

    // Adventurer cap / helmet visor
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.roundRect(-w * 0.5, -h - 2, w, 7, 4);
    ctx.fill();
    ctx.fillRect(p.facing === 1 ? 0 : -w * 0.62, -h + 2, w * 0.62, 3);

    // Expressive eyes
    const blinking = p.blinkTimer > 0 && p.blinkTimer < 0.11;
    const lookX = p.facing * 1.8;
    if (blinking && !p.dead && !p.panicked) {
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-6 + lookX, -h + 10);
      ctx.lineTo(-2 + lookX, -h + 10);
      ctx.moveTo(2 + lookX, -h + 10);
      ctx.lineTo(6 + lookX, -h + 10);
      ctx.stroke();
    } else if (p.dead) {
      // Comical X eyes
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-6, -h + 8);
      ctx.lineTo(-2, -h + 12);
      ctx.moveTo(-2, -h + 8);
      ctx.lineTo(-6, -h + 12);
      ctx.moveTo(2, -h + 8);
      ctx.lineTo(6, -h + 12);
      ctx.moveTo(6, -h + 8);
      ctx.lineTo(2, -h + 12);
      ctx.stroke();
    } else {
      const eyeR = p.panicked ? 3.2 : 2.3;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-4 + lookX, -h + 10, eyeR, 0, Math.PI * 2);
      ctx.arc(4 + lookX, -h + 10, eyeR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#0f172a';
      const pupilR = p.panicked ? 1.2 : 1.4;
      ctx.beginPath();
      ctx.arc(-4 + lookX * 1.3, -h + 10, pupilR, 0, Math.PI * 2);
      ctx.arc(4 + lookX * 1.3, -h + 10, pupilR, 0, Math.PI * 2);
      ctx.fill();

      // Panicked open mouth + sweat drop
      if (p.panicked) {
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(lookX, -h + 14.5, 2, 0, Math.PI * 2);
        ctx.fill();

        const sweatDrop = (timeSec * 20) % 6;
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(-p.facing * 11, -h + 5 + sweatDrop, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  private drawParticles(ctx: CanvasRenderingContext2D, pool: ParticlePool): void {
    for (let i = 0; i < pool.items.length; i++) {
      const p = pool.items[i];
      if (!p.active) continue;
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private drawRadarBox(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    timeSec: number,
    label: string
  ): void {
    const pulse = 0.55 + Math.sin(timeSec * 7) * 0.35;
    ctx.save();
    ctx.strokeStyle = `rgba(248, 113, 113, ${pulse})`;
    ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(x - 3, y - 3, w + 6, h + 6);
    ctx.setLineDash([]);

    ctx.fillStyle = `rgba(239, 68, 68, ${0.85})`;
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.fillText(label, x, Math.max(14, y - 7));
    ctx.restore();
  }
}
