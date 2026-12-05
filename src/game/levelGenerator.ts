import {
  getChapterConfig,
  getChapterNumberForStage,
  getStageInChapter,
  TOTAL_STAGES,
} from './biomes';
import { createRng, Rng } from './prng';
import {
  BonusRoomData,
  BonusTheme,
  Coin,
  GoalDoor,
  GravityZone,
  Hazard,
  PatrolCritter,
  Platform,
  StageData,
  WarpPipe,
  WindZone,
} from './types';

export const VIEW_WIDTH = 960;
export const VIRTUAL_HEIGHT = 540;
export const GROUND_Y = 420;
export const PLAYER_W = 24;
export const PLAYER_H = 34;
export const DOOR_W = 42;
export const DOOR_H = 56;

export const PHYSICS = {
  gravity: 1360,
  moveSpeed: 225,
  groundAccel: 1550,
  groundFriction: 1650,
  airAccel: 1250,
  airDrag: 380,
  iceAccel: 720,
  iceFriction: 155,
  jumpVel: -540,
  bounceVel: -760,
  coyoteMs: 95,
  jumpBufferMs: 125,
} as const;

function makePlatform(
  id: string,
  x: number,
  y: number,
  w: number,
  h: number,
  kind: Platform['kind'] = 'solid',
  extra: Partial<Platform> = {}
): Platform {
  return {
    id,
    x,
    y,
    w,
    h,
    kind,
    origX: x,
    origY: y,
    triggered: false,
    triggerTimer: 0,
    vy: 0,
    vx: 0,
    fallen: false,
    phase: 0,
    ...extra,
  };
}

function makeHazard(
  id: string,
  x: number,
  y: number,
  w: number,
  h: number,
  kind: Hazard['kind'],
  extra: Partial<Hazard> = {}
): Hazard {
  return {
    id,
    x,
    y,
    w,
    h,
    kind,
    dir: 'up',
    origX: x,
    origY: y,
    triggered: false,
    triggerTimer: 0,
    active: kind === 'spike' || kind === 'sawblade' || kind === 'pit_lava',
    extendProgress: kind === 'spike' || kind === 'sawblade' || kind === 'pit_lava' ? 1 : 0,
    angle: 0,
    phase: 0,
    ...extra,
  };
}

function makeDoor(x: number, y: number, extra: Partial<GoalDoor> = {}): GoalDoor {
  return {
    x,
    y,
    w: DOOR_W,
    h: DOOR_H,
    origX: x,
    origY: y,
    isRunaway: false,
    runawayTriggered: false,
    runawayProgress: 0,
    legPhase: 0,
    ...extra,
  };
}

function makeCoin(id: string, x: number, y: number, phase = 0): Coin {
  return {
    id,
    x,
    y,
    origY: y,
    collected: false,
    phase,
  };
}

function makeCritter(
  id: string,
  x: number,
  floorY: number,
  minX: number,
  maxX: number,
  speed = 62,
  critterKind: 'walker' | 'shell' = 'walker'
): PatrolCritter {
  const w = 26;
  const h = critterKind === 'shell' ? 24 : 22;
  return {
    id,
    x,
    y: floorY - h,
    w,
    h,
    minX,
    maxX: Math.max(minX + w + 8, maxX),
    vx: speed,
    squashed: false,
    squashTimer: 0,
    critterKind,
    shellState: critterKind === 'shell' ? 'walk' : undefined,
  };
}

function addMarioBlockRow(
  platforms: Platform[],
  prefix: string,
  startX: number,
  y: number,
  pattern: readonly ('brick' | 'coin' | 'mushroom')[]
): void {
  const blockSize = 34;
  const pitch = 35;
  for (let i = 0; i < pattern.length; i++) {
    const cell = pattern[i];
    const bx = startX + i * pitch;
    if (cell === 'brick') {
      platforms.push(makePlatform(`${prefix}_b_${i}`, bx, y, blockSize, blockSize, 'brick'));
    } else if (cell === 'mushroom') {
      platforms.push(
        makePlatform(`${prefix}_q_${i}`, bx, y, blockSize, blockSize, 'mystery', {
          mysteryReward: 'mushroom',
        })
      );
    } else {
      platforms.push(
        makePlatform(`${prefix}_q_${i}`, bx, y, blockSize, blockSize, 'mystery', {
          mysteryReward: 'coin',
        })
      );
    }
  }
}

function makePipe(
  id: string,
  x: number,
  floorY: number,
  h: number,
  kind: WarpPipe['kind'],
  extra: Partial<WarpPipe> = {}
): WarpPipe {
  const w = kind === 'decor' ? 50 : 56;
  return {
    id,
    x,
    y: floorY - h,
    w,
    h,
    kind,
    colorScheme: kind === 'exit' ? 'gold' : kind === 'entry' ? 'emerald' : 'emerald',
    ...extra,
  };
}

function addCoinArc(
  coins: Coin[],
  prefix: string,
  startX: number,
  endX: number,
  baseY: number,
  arcHeight = 54,
  count = 3
): void {
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    const cx = startX + (endX - startX) * t;
    const parabolic = 4 * t * (1 - t);
    const cy = baseY - parabolic * arcHeight - 28;
    coins.push(makeCoin(`${prefix}_coin_${i}`, cx, cy, i * 0.7));
  }
}

type ChapterChunkKind =
  // Ch 1: Rainy Metropolis
  | 'city_trapdoor_floor'
  | 'city_skybeam_step'
  | 'city_manhole_ambush'
  | 'city_moving_crane'
  | 'city_collapsing_street'
  // Ch 2: Sunlit Alpine Peaks
  | 'alpine_tailwind_valley'
  | 'alpine_headwind_saw'
  | 'alpine_leaf_spring_cliff'
  | 'alpine_timber_bridge'
  | 'alpine_updraft_ridge'
  // Ch 3: Sunbaked Dunes
  | 'desert_quicksand_crossing'
  | 'desert_mirage_pit'
  | 'desert_sandstone_steps'
  | 'desert_pyramid_climb'
  | 'desert_twin_quicksand'
  // Ch 4: Frozen Glacier
  | 'glacier_aurora_ledge'
  | 'glacier_ice_rink_saw'
  | 'glacier_ice_spring_vault'
  | 'glacier_shatter_steps'
  | 'glacier_twin_ice_slide'
  // Ch 5: Molten Caldera
  | 'volcano_geyser_bridge'
  | 'volcano_basalt_crumble'
  | 'volcano_twin_geysers'
  | 'volcano_magma_saws'
  | 'volcano_lava_hurdles'
  // Ch 6: Orbital Station
  | 'orbital_gravity_flip'
  | 'orbital_elevator_shaft'
  | 'orbital_dual_deck'
  | 'orbital_zero_g_hurdles'
  | 'orbital_moving_deck';

const CHAPTER_CHUNKS: Record<number, readonly ChapterChunkKind[]> = {
  1: [
    'city_trapdoor_floor',
    'city_skybeam_step',
    'city_manhole_ambush',
    'city_moving_crane',
    'city_collapsing_street',
  ],
  2: [
    'alpine_tailwind_valley',
    'alpine_headwind_saw',
    'alpine_leaf_spring_cliff',
    'alpine_timber_bridge',
    'alpine_updraft_ridge',
  ],
  3: [
    'desert_quicksand_crossing',
    'desert_mirage_pit',
    'desert_sandstone_steps',
    'desert_pyramid_climb',
    'desert_twin_quicksand',
  ],
  4: [
    'glacier_aurora_ledge',
    'glacier_ice_rink_saw',
    'glacier_ice_spring_vault',
    'glacier_shatter_steps',
    'glacier_twin_ice_slide',
  ],
  5: [
    'volcano_geyser_bridge',
    'volcano_basalt_crumble',
    'volcano_twin_geysers',
    'volcano_magma_saws',
    'volcano_lava_hurdles',
  ],
  6: [
    'orbital_gravity_flip',
    'orbital_elevator_shaft',
    'orbital_dual_deck',
    'orbital_zero_g_hurdles',
    'orbital_moving_deck',
  ],
};

const CHAPTER_STAGE_TITLES: Record<number, readonly string[]> = {
  1: [
    'First Drop',
    'Skybeam Crossing',
    'Slippery Asphalt',
    'Crane Shift',
    'Broken Crosswalk',
    'Storm Drain',
    'Skyscraper Ledge',
    'Runaway Metro',
    'Thunder Overpass',
    'City Blackout',
  ],
  2: [
    'Morning Gust',
    'Ridge Crosswind',
    'Spring Pine',
    'Timber Span',
    'Updraft Canyon',
    'Breeze & Blades',
    'Summit Leap',
    'Gale Force',
    'Cloudline Pass',
    'Peak Crown',
  ],
  3: [
    'Sinking Sand',
    'Heat Mirage',
    'Sandstone Steps',
    'Pyramid Climb',
    'Twin Oasis',
    'Dune Runner',
    'Cactus Spine',
    'Pharaoh Trap',
    'Blazing Noon',
    'Sphinx Gate',
  ],
  4: [
    'Aurora Ledge',
    'Glacier Rink',
    'Frost Vault',
    'Brittle Floe',
    'Snowdrift Slide',
    'Frost Bridge',
    'Crystal Gorge',
    'Subzero Sprint',
    'Permafrost',
    'Glacial Spire',
  ],
  5: [
    'First Eruption',
    'Basalt Crust',
    'Twin Vents',
    'Magma Wheel',
    'Caldera Run',
    'Ash Bridge',
    'Inferno Timing',
    'Obsidian Steps',
    'Eruption Gauntlet',
    'Core Escape',
  ],
  6: [
    'Zero-G Flip',
    'Orbital Lift',
    'Solar Deck',
    'Gravity Hurdles',
    'Docking Beam',
    'Hull Breach',
    'Plasma Orbit',
    'Twin Decks',
    'Airlock Prank',
    'Final Ascent',
  ],
};

function appendChapterChunk(
  type: ChapterChunkKind,
  idx: number,
  cursorX: number,
  cursorY: number,
  difficulty: number, // 0..1 within chapter
  chapterNum: number,
  rng: Rng,
  platforms: Platform[],
  hazards: Hazard[],
  coins: Coin[],
  critters: PatrolCritter[],
  gravityZones: GravityZone[],
  windZones: WindZone[]
): { nextX: number; nextY: number } {
  const prefix = `c${idx}_${type}`;
  const speedScale = 0.74 + difficulty * 0.76 + (chapterNum - 1) * 0.06;
  const gap = Math.round(58 + difficulty * 48);

  switch (type) {
    // =========================================================================
    // CHAPTER 1: STORM CITY (Buildings, Rain, Trapdoors, Girder Slams)
    // =========================================================================
    case 'city_trapdoor_floor': {
      const w1 = 120;
      const wTrap = Math.round(82 + difficulty * 18);
      const w2 = 140;
      const nextY = rng.chance(0.55)
        ? cursorY
        : Math.max(275, Math.min(430, cursorY + rng.int(-26, 22)));
      platforms.push(
        makePlatform(`${prefix}_a`, cursorX, cursorY, w1, VIRTUAL_HEIGHT - cursorY, 'solid'),
        makePlatform(`${prefix}_t`, cursorX + w1, cursorY, wTrap, VIRTUAL_HEIGHT - cursorY, 'trapdoor', {
          triggerOnStep: true,
          fallDelay: Math.max(0.1, 0.28 - difficulty * 0.16),
        }),
        makePlatform(`${prefix}_b`, cursorX + w1 + wTrap, nextY, w2, VIRTUAL_HEIGHT - nextY, 'solid')
      );
      // Mario-style Brick + ? Mushroom block row above opening pad
      if (idx === 0) {
        addMarioBlockRow(platforms, `${prefix}_row`, cursorX + 18, cursorY - 102, ['brick', 'mushroom', 'brick']);
      }
      addCoinArc(coins, `${prefix}_arc`, cursorX + w1 - 8, cursorX + w1 + wTrap + 8, Math.min(cursorY, nextY), 58, 3);
      if (difficulty > 0.22) {
        hazards.push(
          makeHazard(`${prefix}_sp`, cursorX + w1 + wTrap + 54, nextY - 24, 38, 24, 'pop_spike', {
            dir: 'up',
            triggerDist: 72 + difficulty * 22,
          })
        );
      } else if (difficulty <= 0.22) {
        critters.push(
          makeCritter(
            `${prefix}_bot`,
            cursorX + w1 + wTrap + 42,
            nextY,
            cursorX + w1 + wTrap + 12,
            cursorX + w1 + wTrap + w2 - 14,
            48
          )
        );
      }
      return { nextX: cursorX + w1 + wTrap + w2, nextY };
    }

    case 'city_skybeam_step': {
      const width = 285;
      const beamY = Math.max(190, cursorY - 72);
      platforms.push(
        makePlatform(`${prefix}_floor`, cursorX, cursorY, width, VIRTUAL_HEIGHT - cursorY, 'solid'),
        makePlatform(`${prefix}_beam`, cursorX + 75, beamY, 130, 24, 'solid')
      );
      addCoinArc(coins, `${prefix}_coins`, cursorX + 86, cursorX + 194, beamY, 26, 3);
      if (difficulty > 0.35) {
        hazards.push(
          makeHazard(`${prefix}_sp`, cursorX + 122, cursorY - 22, 36, 22, 'spike', { dir: 'up' })
        );
      } else {
        critters.push(
          makeCritter(`${prefix}_bot`, cursorX + 125, cursorY, cursorX + 65, cursorX + 225, 52)
        );
      }
      return { nextX: cursorX + width, nextY: cursorY };
    }

    case 'city_manhole_ambush': {
      const width = 290;
      platforms.push(
        makePlatform(`${prefix}_floor`, cursorX, cursorY, width, VIRTUAL_HEIGHT - cursorY, 'solid')
      );
      addMarioBlockRow(platforms, `${prefix}_row`, cursorX + 94, cursorY - 104, ['brick', 'coin', 'brick']);
      addCoinArc(coins, `${prefix}_c1`, cursorX + 46, cursorX + 108, cursorY, 44, 2);
      hazards.push(
        makeHazard(`${prefix}_p1`, cursorX + 55, cursorY - 26, 44, 26, 'pop_spike', {
          dir: 'up',
          triggerDist: 78 + difficulty * 22,
        })
      );
      if (difficulty > 0.25) {
        hazards.push(
          makeHazard(`${prefix}_p2`, cursorX + 195, cursorY - 26, 44, 26, 'pop_spike', {
            dir: 'up',
            triggerDist: 78 + difficulty * 22,
          })
        );
      } else {
        critters.push(
          makeCritter(`${prefix}_bot`, cursorX + 195, cursorY, cursorX + 145, cursorX + width - 16, 48, 'shell')
        );
      }
      return { nextX: cursorX + width, nextY: cursorY };
    }

    case 'city_moving_crane': {
      const s1 = 95;
      const beamW = 95;
      const s2 = 120;
      const nextY = Math.max(270, Math.min(430, cursorY + rng.int(-30, 25)));
      platforms.push(
        makePlatform(`${prefix}_s1`, cursorX, cursorY, s1, VIRTUAL_HEIGHT - cursorY, 'solid'),
        makePlatform(`${prefix}_mv`, cursorX + s1 + 65, cursorY - 12, beamW, 26, 'moving', {
          moveAxis: 'x',
          moveRange: 48,
          moveSpeed: 1.25 * speedScale,
          phase: rng.range(0, Math.PI),
        }),
        makePlatform(`${prefix}_s2`, cursorX + s1 + 65 + beamW + 75, nextY, s2, VIRTUAL_HEIGHT - nextY, 'solid')
      );
      addCoinArc(coins, `${prefix}_arc`, cursorX + s1 + 12, cursorX + s1 + 65 + beamW + 12, cursorY - 12, 42, 3);
      return { nextX: cursorX + s1 + 65 + beamW + 75 + s2, nextY };
    }

    case 'city_collapsing_street': {
      const en = 90;
      const slabW = 86;
      const slabs = 3;
      const ex = 115;
      const fallDelay = Math.max(0.11, 0.2 - difficulty * 0.07);
      platforms.push(makePlatform(`${prefix}_en`, cursorX, cursorY, en, VIRTUAL_HEIGHT - cursorY, 'solid'));
      for (let i = 0; i < slabs; i++) {
        platforms.push(
          makePlatform(`${prefix}_t${i}`, cursorX + en + i * slabW, cursorY, slabW, VIRTUAL_HEIGHT - cursorY, 'trapdoor', {
            triggerOnStep: true,
            fallDelay,
          })
        );
      }
      addCoinArc(coins, `${prefix}_arc`, cursorX + en + 16, cursorX + en + slabs * slabW - 16, cursorY, 48, 3);
      const exX = cursorX + en + slabs * slabW;
      platforms.push(makePlatform(`${prefix}_ex`, exX, cursorY, ex, VIRTUAL_HEIGHT - cursorY, 'solid'));
      if (difficulty > 0.3) {
        hazards.push(makeHazard(`${prefix}_sp`, exX + 46, cursorY - 22, 36, 22, 'spike', { dir: 'up' }));
      }
      return { nextX: exX + ex, nextY: cursorY };
    }

    // =========================================================================
    // CHAPTER 2: SUNLIT ALPS (Sunlight, Mountains, Wind Tunnels, Leaf Springs)
    // =========================================================================
    case 'alpine_tailwind_valley': {
      const s1 = 120;
      const windSpan = 175;
      const s2 = 130;
      const nextY = Math.max(265, Math.min(425, cursorY - rng.int(10, 45)));
      platforms.push(
        makePlatform(`${prefix}_s1`, cursorX, cursorY, s1, VIRTUAL_HEIGHT - cursorY, 'solid'),
        makePlatform(`${prefix}_s2`, cursorX + s1 + windSpan, nextY, s2, VIRTUAL_HEIGHT - nextY, 'solid')
      );
      windZones.push({
        id: `${prefix}_wind`,
        x: cursorX + s1 - 15,
        y: Math.max(70, nextY - 190),
        w: windSpan + 45,
        h: 265,
        forceX: 430 + difficulty * 120,
        forceY: -120,
        pulsing: false,
      });
      addCoinArc(coins, `${prefix}_arc`, cursorX + s1 + 14, cursorX + s1 + windSpan - 14, Math.min(cursorY, nextY), 64, 3);
      if (difficulty > 0.25) {
        hazards.push(
          makeHazard(`${prefix}_saw`, cursorX + s1 + windSpan + 52, nextY - 22, 36, 36, 'sawblade', {
            moveAxis: 'y',
            moveRange: 38,
            moveSpeed: 1.2 * speedScale,
            phase: rng.range(0, Math.PI * 2),
          })
        );
      }
      return { nextX: cursorX + s1 + windSpan + s2, nextY };
    }

    case 'alpine_headwind_saw': {
      const width = 310;
      platforms.push(
        makePlatform(`${prefix}_fl`, cursorX, cursorY, width, VIRTUAL_HEIGHT - cursorY, 'solid'),
        makePlatform(`${prefix}_q`, cursorX + 195, cursorY - 104, 34, 34, 'mystery')
      );
      windZones.push({
        id: `${prefix}_wind`,
        x: cursorX + 35,
        y: Math.max(85, cursorY - 210),
        w: 220,
        h: 220,
        forceX: -(260 + difficulty * 130),
        forceY: 0,
        pulsing: true,
      });
      hazards.push(
        makeHazard(`${prefix}_saw`, cursorX + 115, cursorY - 20, 38, 38, 'sawblade', {
          moveAxis: 'x',
          moveRange: 44,
          moveSpeed: 1.15 * speedScale,
          phase: rng.range(0, Math.PI * 2),
        })
      );
      addCoinArc(coins, `${prefix}_arc`, cursorX + 86, cursorX + 178, cursorY - 22, 46, 3);
      return { nextX: cursorX + width, nextY: cursorY };
    }

    case 'alpine_leaf_spring_cliff': {
      const s1 = 95;
      const bW = 78;
      const highY = Math.max(220, cursorY - 125);
      const endW = 140;
      platforms.push(
        makePlatform(`${prefix}_s1`, cursorX, cursorY, s1, VIRTUAL_HEIGHT - cursorY, 'solid'),
        makePlatform(`${prefix}_b`, cursorX + s1, cursorY + 4, bW, VIRTUAL_HEIGHT - cursorY, 'bounce', {
          bounceForce: -820,
        }),
        makePlatform(`${prefix}_hi`, cursorX + s1 + bW + 70, highY, endW, VIRTUAL_HEIGHT - highY, 'solid')
      );
      if (difficulty > 0.2) {
        windZones.push({
          id: `${prefix}_up`,
          x: cursorX + s1 + bW - 10,
          y: Math.max(70, highY - 120),
          w: 95,
          h: cursorY - highY + 140,
          forceX: 160,
          forceY: -180,
          pulsing: false,
        });
      }
      return { nextX: cursorX + s1 + bW + 70 + endW, nextY: highY };
    }

    case 'alpine_timber_bridge': {
      const s1 = 85;
      const plankW = Math.max(66, Math.round(82 - difficulty * 14));
      const pGap = Math.min(96, gap);
      const y1 = Math.max(265, Math.min(420, cursorY - 15));
      const y2 = Math.max(265, Math.min(420, y1 - 15));
      const endW = 115;
      const delay = Math.max(0.24, 0.38 - difficulty * 0.12);
      platforms.push(
        makePlatform(`${prefix}_s1`, cursorX, cursorY, s1, VIRTUAL_HEIGHT - cursorY, 'solid'),
        makePlatform(`${prefix}_p1`, cursorX + s1 + pGap, y1, plankW, 26, 'crumble', { fallDelay: delay }),
        makePlatform(`${prefix}_p2`, cursorX + s1 + pGap + plankW + pGap, y2, plankW, 26, 'crumble', {
          fallDelay: delay,
        }),
        makePlatform(
          `${prefix}_s2`,
          cursorX + s1 + (pGap + plankW) * 2 + pGap,
          y2,
          endW,
          VIRTUAL_HEIGHT - y2,
          'solid'
        )
      );
      return { nextX: cursorX + s1 + (pGap + plankW) * 2 + pGap + endW, nextY: y2 };
    }

    case 'alpine_updraft_ridge': {
      const s1 = 100;
      const midW = 90;
      const s2 = 125;
      const midY = Math.max(240, cursorY - 65);
      const endY = Math.max(260, Math.min(420, midY + 45));
      platforms.push(
        makePlatform(`${prefix}_s1`, cursorX, cursorY, s1, VIRTUAL_HEIGHT - cursorY, 'solid'),
        makePlatform(`${prefix}_mid`, cursorX + s1 + 100, midY, midW, VIRTUAL_HEIGHT - midY, 'solid'),
        makePlatform(`${prefix}_s2`, cursorX + s1 + 100 + midW + 105, endY, s2, VIRTUAL_HEIGHT - endY, 'solid')
      );
      windZones.push({
        id: `${prefix}_gust`,
        x: cursorX + s1 + 85,
        y: Math.max(80, midY - 160),
        w: 165,
        h: 220,
        forceX: difficulty > 0.5 ? -220 : 280,
        forceY: -210,
        pulsing: true,
      });
      return { nextX: cursorX + s1 + 100 + midW + 105 + s2, nextY: endY };
    }

    // =========================================================================
    // CHAPTER 3: SUNBAKED DUNES (Desert, Quicksand, Mirage Floors, Pyramids)
    // =========================================================================
    case 'desert_quicksand_crossing': {
      const s1 = 100;
      const qs1 = 105;
      const pillar = 68;
      const qs2 = 105;
      const s2 = 115;
      platforms.push(
        makePlatform(`${prefix}_s1`, cursorX, cursorY, s1, VIRTUAL_HEIGHT - cursorY, 'solid'),
        makePlatform(`${prefix}_q1`, cursorX + s1, cursorY + 4, qs1, 86, 'quicksand'),
        makePlatform(`${prefix}_pil`, cursorX + s1 + qs1, cursorY - 6, pillar, VIRTUAL_HEIGHT - (cursorY - 6), 'solid'),
        makePlatform(`${prefix}_q2`, cursorX + s1 + qs1 + pillar, cursorY + 4, qs2, 86, 'quicksand'),
        makePlatform(`${prefix}_s2`, cursorX + s1 + qs1 + pillar + qs2, cursorY, s2, VIRTUAL_HEIGHT - cursorY, 'solid')
      );
      if (difficulty > 0.25) {
        hazards.push(
          makeHazard(`${prefix}_sp`, cursorX + s1 + qs1 + 16, cursorY - 28, 34, 22, 'pop_spike', {
            dir: 'up',
            triggerDist: 75,
          })
        );
      }
      return { nextX: cursorX + s1 + qs1 + pillar + qs2 + s2, nextY: cursorY };
    }

    case 'desert_mirage_pit': {
      const s1 = 105;
      const mirageW = 108;
      const s2 = 125;
      const nextY = Math.max(270, Math.min(430, cursorY + rng.int(-30, 20)));
      platforms.push(
        makePlatform(`${prefix}_s1`, cursorX, cursorY, s1, VIRTUAL_HEIGHT - cursorY, 'solid'),
        makePlatform(`${prefix}_mir`, cursorX + s1, cursorY, mirageW, 28, 'fake_floor'),
        makePlatform(`${prefix}_s2`, cursorX + s1 + mirageW, nextY, s2, VIRTUAL_HEIGHT - nextY, 'solid')
      );
      hazards.push(
        makeHazard(`${prefix}_cactus`, cursorX + s1 + mirageW + 46, nextY - 24, 38, 24, 'spike', { dir: 'up' })
      );
      return { nextX: cursorX + s1 + mirageW + s2, nextY };
    }

    case 'desert_sandstone_steps': {
      const s1 = 90;
      const stepW = Math.max(66, Math.round(82 - difficulty * 14));
      const delay = Math.max(0.22, 0.36 - difficulty * 0.1);
      const y1 = Math.max(255, cursorY - 28);
      const y2 = Math.max(245, y1 - 24);
      const s2 = 115;
      platforms.push(
        makePlatform(`${prefix}_s1`, cursorX, cursorY, s1, VIRTUAL_HEIGHT - cursorY, 'solid'),
        makePlatform(`${prefix}_c1`, cursorX + s1 + gap, y1, stepW, 28, 'crumble', { fallDelay: delay }),
        makePlatform(`${prefix}_c2`, cursorX + s1 + gap + stepW + gap, y2, stepW, 28, 'crumble', {
          fallDelay: delay,
        }),
        makePlatform(`${prefix}_s2`, cursorX + s1 + (gap + stepW) * 2 + gap, y2, s2, VIRTUAL_HEIGHT - y2, 'solid')
      );
      return { nextX: cursorX + s1 + (gap + stepW) * 2 + gap + s2, nextY: y2 };
    }

    case 'desert_pyramid_climb': {
      const s1 = 95;
      const y1 = Math.max(260, cursorY - 42);
      const y2 = Math.max(225, y1 - 44);
      const y3 = Math.max(265, Math.min(420, y2 + 48));
      const stepGap = Math.min(90, gap);
      platforms.push(
        makePlatform(`${prefix}_s1`, cursorX, cursorY, s1, VIRTUAL_HEIGHT - cursorY, 'solid'),
        makePlatform(`${prefix}_p1`, cursorX + s1 + stepGap, y1, 90, VIRTUAL_HEIGHT - y1, 'solid'),
        makePlatform(`${prefix}_p2`, cursorX + s1 + stepGap + 90 + stepGap, y2, 100, VIRTUAL_HEIGHT - y2, 'solid'),
        makePlatform(
          `${prefix}_p3`,
          cursorX + s1 + stepGap * 3 + 190,
          y3,
          115,
          VIRTUAL_HEIGHT - y3,
          'solid'
        )
      );
      hazards.push(
        makeHazard(`${prefix}_sp1`, cursorX + s1 + stepGap + 28, y1 - 24, 34, 24, 'pop_spike', {
          dir: 'up',
          triggerDist: 75 + difficulty * 20,
        })
      );
      if (difficulty > 0.35) {
        hazards.push(
          makeHazard(`${prefix}_sp2`, cursorX + s1 + stepGap + 90 + stepGap + 30, y2 - 22, 36, 22, 'spike', {
            dir: 'up',
          })
        );
      }
      return { nextX: cursorX + s1 + stepGap * 3 + 190 + 115, nextY: y3 };
    }

    case 'desert_twin_quicksand': {
      const s1 = 90;
      const qsW = 140;
      const bW = 70;
      const s2 = 125;
      const highY = Math.max(250, cursorY - 95);
      platforms.push(
        makePlatform(`${prefix}_s1`, cursorX, cursorY, s1, VIRTUAL_HEIGHT - cursorY, 'solid'),
        makePlatform(`${prefix}_qs`, cursorX + s1, cursorY + 4, qsW, 90, 'quicksand'),
        makePlatform(`${prefix}_b`, cursorX + s1 + 48, cursorY + 12, bW, 30, 'bounce', {
          bounceForce: -780,
        }),
        makePlatform(`${prefix}_s2`, cursorX + s1 + qsW + 40, highY, s2, VIRTUAL_HEIGHT - highY, 'solid')
      );
      return { nextX: cursorX + s1 + qsW + 40 + s2, nextY: highY };
    }

    // =========================================================================
    // CHAPTER 4: FROZEN GLACIER (Aurora, Snow, Brittle Floes, Frictionless Ice)
    // =========================================================================
    case 'glacier_aurora_ledge': {
      const width = 300;
      const ledgeY = Math.max(195, cursorY - 72);
      platforms.push(
        makePlatform(`${prefix}_fl`, cursorX, cursorY, width, VIRTUAL_HEIGHT - cursorY, 'ice'),
        makePlatform(`${prefix}_ledge`, cursorX + 82, ledgeY, 132, 24, 'ice')
      );
      addCoinArc(coins, `${prefix}_coins`, cursorX + 94, cursorX + 200, ledgeY, 26, 3);
      critters.push(
        makeCritter(`${prefix}_frost`, cursorX + 125, cursorY, cursorX + 42, cursorX + width - 24, 54 + difficulty * 24)
      );
      return { nextX: cursorX + width, nextY: cursorY };
    }

    case 'glacier_ice_rink_saw': {
      const iceW = 240;
      const landW = 115;
      platforms.push(
        makePlatform(`${prefix}_ice`, cursorX, cursorY, iceW, VIRTUAL_HEIGHT - cursorY, 'ice'),
        makePlatform(`${prefix}_land`, cursorX + iceW + gap, cursorY, landW, VIRTUAL_HEIGHT - cursorY, 'solid')
      );
      hazards.push(
        makeHazard(`${prefix}_saw`, cursorX + 120, cursorY - 22, 40, 40, 'sawblade', {
          moveAxis: 'y',
          moveRange: 44,
          moveSpeed: 1.25 * speedScale,
          phase: rng.range(0, Math.PI * 2),
        })
      );
      return { nextX: cursorX + iceW + gap + landW, nextY: cursorY };
    }

    case 'glacier_ice_spring_vault': {
      const iceW = 175;
      const bW = 75;
      const highY = Math.max(225, cursorY - 115);
      const endW = 130;
      platforms.push(
        makePlatform(`${prefix}_ice`, cursorX, cursorY, iceW, VIRTUAL_HEIGHT - cursorY, 'ice'),
        makePlatform(`${prefix}_b`, cursorX + iceW, cursorY + 5, bW, VIRTUAL_HEIGHT - cursorY, 'bounce', {
          bounceForce: -820,
        }),
        makePlatform(`${prefix}_end`, cursorX + iceW + bW + 72, highY, endW, VIRTUAL_HEIGHT - highY, 'solid')
      );
      hazards.push(
        makeHazard(`${prefix}_sp`, cursorX + 82, cursorY - 22, 34, 22, 'spike', { dir: 'up' })
      );
      return { nextX: cursorX + iceW + bW + 72 + endW, nextY: highY };
    }

    case 'glacier_shatter_steps': {
      const s1 = 90;
      const floeW = 82;
      const delay = Math.max(0.22, 0.36 - difficulty * 0.12);
      const stepY = Math.max(250, cursorY - 18);
      platforms.push(
        makePlatform(`${prefix}_s1`, cursorX, cursorY, s1, VIRTUAL_HEIGHT - cursorY, 'solid'),
        makePlatform(`${prefix}_f1`, cursorX + s1 + gap, stepY, floeW, 26, 'crumble', { fallDelay: delay }),
        makePlatform(`${prefix}_f2`, cursorX + s1 + gap * 2 + floeW, stepY - 12, floeW, 26, 'crumble', { fallDelay: delay }),
        makePlatform(`${prefix}_s2`, cursorX + s1 + gap * 3 + floeW * 2, cursorY, 120, VIRTUAL_HEIGHT - cursorY, 'ice')
      );
      addCoinArc(
        coins,
        `${prefix}_arc`,
        cursorX + s1 + gap + 14,
        cursorX + s1 + gap * 2 + floeW + floeW - 14,
        stepY - 10,
        42,
        3
      );
      return { nextX: cursorX + s1 + gap * 3 + floeW * 2 + 120, nextY: cursorY };
    }

    case 'glacier_twin_ice_slide': {
      const ice1 = 165;
      const ice2 = 165;
      platforms.push(
        makePlatform(`${prefix}_i1`, cursorX, cursorY, ice1, VIRTUAL_HEIGHT - cursorY, 'ice'),
        makePlatform(`${prefix}_i2`, cursorX + ice1 + gap, cursorY, ice2, VIRTUAL_HEIGHT - cursorY, 'ice')
      );
      addCoinArc(coins, `${prefix}_arc`, cursorX + ice1 - 10, cursorX + ice1 + gap + 10, cursorY, 54, 3);
      if (difficulty > 0.35) {
        hazards.push(
          makeHazard(`${prefix}_sp`, cursorX + ice1 + gap + 66, cursorY - 22, 34, 22, 'pop_spike', {
            dir: 'up',
            triggerDist: 78 + difficulty * 18,
          })
        );
      } else {
        critters.push(
          makeCritter(
            `${prefix}_frost`,
            cursorX + ice1 + gap + 65,
            cursorY,
            cursorX + ice1 + gap + 18,
            cursorX + ice1 + gap + ice2 - 18,
            52
          )
        );
      }
      return { nextX: cursorX + ice1 + gap + ice2, nextY: cursorY };
    }

    // =========================================================================
    // CHAPTER 5: MOLTEN CALDERA (Volcano, Lava Glow, Timed Flame Geysers)
    // =========================================================================
    case 'volcano_geyser_bridge': {
      const s1 = 115;
      const midW = 140;
      const s2 = 120;
      platforms.push(
        makePlatform(`${prefix}_s1`, cursorX, cursorY, s1, VIRTUAL_HEIGHT - cursorY, 'solid'),
        makePlatform(`${prefix}_mid`, cursorX + s1 + 52, cursorY, midW, VIRTUAL_HEIGHT - cursorY, 'solid'),
        makePlatform(`${prefix}_s2`, cursorX + s1 + 52 + midW + 52, cursorY, s2, VIRTUAL_HEIGHT - cursorY, 'solid')
      );
      hazards.push(
        makeHazard(`${prefix}_g1`, cursorX + s1 + 10, cursorY - 145, 34, 155, 'geyser', {
          dir: 'up',
          cycleDuration: Math.max(2.3, 3.2 - difficulty * 0.6),
          phase: rng.range(0, 1.5),
        }),
        makeHazard(`${prefix}_g2`, cursorX + s1 + 52 + midW + 10, cursorY - 145, 34, 155, 'geyser', {
          dir: 'up',
          cycleDuration: Math.max(2.3, 3.2 - difficulty * 0.6),
          phase: rng.range(1.2, 2.8),
        })
      );
      return { nextX: cursorX + s1 + 52 + midW + 52 + s2, nextY: cursorY };
    }

    case 'volcano_basalt_crumble': {
      const s1 = 90;
      const bW = Math.max(66, Math.round(80 - difficulty * 14));
      const delay = Math.max(0.22, 0.36 - difficulty * 0.12);
      const y1 = Math.max(265, cursorY - 24);
      const s2 = 120;
      platforms.push(
        makePlatform(`${prefix}_s1`, cursorX, cursorY, s1, VIRTUAL_HEIGHT - cursorY, 'solid'),
        makePlatform(`${prefix}_b1`, cursorX + s1 + gap, y1, bW, 28, 'crumble', { fallDelay: delay }),
        makePlatform(`${prefix}_b2`, cursorX + s1 + gap + bW + gap, y1, bW, 28, 'crumble', { fallDelay: delay }),
        makePlatform(`${prefix}_s2`, cursorX + s1 + (gap + bW) * 2 + gap, cursorY, s2, VIRTUAL_HEIGHT - cursorY, 'solid')
      );
      if (difficulty > 0.25) {
        hazards.push(
          makeHazard(`${prefix}_sp`, cursorX + s1 + (gap + bW) * 2 + gap + 42, cursorY - 24, 38, 24, 'pop_spike', {
            dir: 'up',
            triggerDist: 75,
          })
        );
      }
      return { nextX: cursorX + s1 + (gap + bW) * 2 + gap + s2, nextY: cursorY };
    }

    case 'volcano_twin_geysers': {
      const w = 310;
      platforms.push(
        makePlatform(`${prefix}_fl`, cursorX, cursorY, w, VIRTUAL_HEIGHT - cursorY, 'solid')
      );
      const cycle = Math.max(2.2, 3.0 - difficulty * 0.5);
      hazards.push(
        makeHazard(`${prefix}_g1`, cursorX + 95, cursorY - 125, 34, 125, 'geyser', {
          dir: 'up',
          cycleDuration: cycle,
          phase: 0,
        }),
        makeHazard(`${prefix}_g2`, cursorX + 205, cursorY - 125, 34, 125, 'geyser', {
          dir: 'up',
          cycleDuration: cycle,
          phase: cycle * 0.5,
        })
      );
      return { nextX: cursorX + w, nextY: cursorY };
    }

    case 'volcano_magma_saws': {
      const s1 = 100;
      const bW = 75;
      const highY = Math.max(225, cursorY - 115);
      const s2 = 155;
      platforms.push(
        makePlatform(`${prefix}_s1`, cursorX, cursorY, s1, VIRTUAL_HEIGHT - cursorY, 'solid'),
        makePlatform(`${prefix}_b`, cursorX + s1, cursorY + 4, bW, VIRTUAL_HEIGHT - cursorY, 'bounce', {
          bounceForce: -820,
        }),
        makePlatform(`${prefix}_hi`, cursorX + s1 + bW + 65, highY, s2, VIRTUAL_HEIGHT - highY, 'solid')
      );
      hazards.push(
        makeHazard(`${prefix}_saw`, cursorX + s1 + bW + 135, highY - 20, 40, 40, 'sawblade', {
          moveAxis: 'x',
          moveRange: 46,
          moveSpeed: 1.3 * speedScale,
          phase: rng.range(0, Math.PI * 2),
        })
      );
      return { nextX: cursorX + s1 + bW + 65 + s2, nextY: highY };
    }

    case 'volcano_lava_hurdles': {
      const s1 = 115;
      const s2 = 140;
      platforms.push(
        makePlatform(`${prefix}_s1`, cursorX, cursorY, s1, VIRTUAL_HEIGHT - cursorY, 'solid'),
        makePlatform(`${prefix}_s2`, cursorX + s1 + 78, cursorY, s2, VIRTUAL_HEIGHT - cursorY, 'solid'),
        makePlatform(`${prefix}_q`, cursorX + s1 + 132, cursorY - 104, 34, 34, 'mystery')
      );
      addCoinArc(coins, `${prefix}_arc`, cursorX + s1 + 8, cursorX + s1 + 70, cursorY - 38, 48, 3);
      hazards.push(
        makeHazard(`${prefix}_g`, cursorX + s1 + 22, cursorY - 135, 34, 145, 'geyser', {
          dir: 'up',
          cycleDuration: 2.8,
          phase: rng.range(0, 2.0),
        })
      );
      return { nextX: cursorX + s1 + 78 + s2, nextY: cursorY };
    }

    // =========================================================================
    // CHAPTER 6: ORBITAL STATION (Reverse Gravity, Elevators, Plasma Rings)
    // =========================================================================
    case 'orbital_gravity_flip': {
      const entryW = 100;
      const ceilW = 255;
      const exitW = 120;
      const ceilY = 105;
      const exitY = 405;
      platforms.push(
        makePlatform(`${prefix}_en`, cursorX, cursorY, entryW, VIRTUAL_HEIGHT - cursorY, 'solid'),
        makePlatform(`${prefix}_ceil`, cursorX + entryW - 10, ceilY, ceilW, 30, 'solid'),
        makePlatform(`${prefix}_ex`, cursorX + entryW + ceilW - 20, exitY, exitW, VIRTUAL_HEIGHT - exitY, 'solid')
      );
      if (difficulty > 0.25) {
        hazards.push(
          makeHazard(`${prefix}_cpop`, cursorX + entryW + 100, ceilY + 30, 44, 24, 'pop_spike', {
            dir: 'down',
            triggerDist: 82,
          })
        );
      }
      gravityZones.push({
        id: `${prefix}_gz`,
        x: cursorX + entryW - 5,
        y: 80,
        w: ceilW - 15,
        h: 375,
        gravityScale: -1,
      });
      return { nextX: cursorX + entryW + ceilW - 20 + exitW, nextY: exitY };
    }

    case 'orbital_elevator_shaft': {
      const startW = 95;
      const liftW = 92;
      const topY = Math.max(230, cursorY - 105);
      const endW = 140;
      platforms.push(
        makePlatform(`${prefix}_s0`, cursorX, cursorY, startW, VIRTUAL_HEIGHT - cursorY, 'solid'),
        makePlatform(`${prefix}_lift`, cursorX + startW + 60, cursorY - 45, liftW, 26, 'moving', {
          moveAxis: 'y',
          moveRange: 56,
          moveSpeed: 1.35 * speedScale,
          phase: rng.range(0, Math.PI),
        }),
        makePlatform(`${prefix}_top`, cursorX + startW + 60 + liftW + 65, topY, endW, VIRTUAL_HEIGHT - topY, 'solid')
      );
      hazards.push(
        makeHazard(`${prefix}_saw`, cursorX + startW + 60 + liftW + 14, topY - 42, 38, 38, 'sawblade', {
          moveAxis: 'y',
          moveRange: 36,
          moveSpeed: 1.25 * speedScale,
          phase: rng.range(0, Math.PI * 2),
        })
      );
      return { nextX: cursorX + startW + 60 + liftW + 65 + endW, nextY: topY };
    }

    case 'orbital_dual_deck': {
      const entryW = 95;
      const bW = 70;
      const laneW = 225;
      const exitW = 115;
      const highY = Math.max(215, cursorY - 130);
      platforms.push(
        makePlatform(`${prefix}_s0`, cursorX, cursorY, entryW, VIRTUAL_HEIGHT - cursorY, 'solid'),
        makePlatform(`${prefix}_b`, cursorX + entryW, cursorY + 4, bW, VIRTUAL_HEIGHT - cursorY, 'bounce', {
          bounceForce: -820,
        }),
        makePlatform(`${prefix}_low`, cursorX + entryW + bW + 10, cursorY, laneW, VIRTUAL_HEIGHT - cursorY, 'solid'),
        makePlatform(`${prefix}_hi`, cursorX + entryW + bW + 40, highY, laneW - 35, 26, 'solid'),
        makePlatform(
          `${prefix}_ex`,
          cursorX + entryW + bW + 10 + laneW + 65,
          cursorY,
          exitW,
          VIRTUAL_HEIGHT - cursorY,
          'solid'
        )
      );
      hazards.push(
        makeHazard(`${prefix}_lp1`, cursorX + entryW + bW + 85, cursorY - 24, 42, 24, 'pop_spike', {
          dir: 'up',
          triggerDist: 78,
        }),
        makeHazard(`${prefix}_hsaw`, cursorX + entryW + bW + 135, highY - 22, 36, 36, 'sawblade', {
          moveAxis: 'y',
          moveRange: 34,
          moveSpeed: 1.3 * speedScale,
          phase: rng.range(0, Math.PI * 2),
        })
      );
      return { nextX: cursorX + entryW + bW + 10 + laneW + 65 + exitW, nextY: cursorY };
    }

    case 'orbital_zero_g_hurdles': {
      const en = 95;
      const ceilW = 240;
      const ex = 115;
      const ceilY = 100;
      platforms.push(
        makePlatform(`${prefix}_en`, cursorX, cursorY, en, VIRTUAL_HEIGHT - cursorY, 'solid'),
        makePlatform(`${prefix}_ceil`, cursorX + en - 10, ceilY, ceilW, 30, 'solid'),
        makePlatform(`${prefix}_churd`, cursorX + en + 105, ceilY + 30, 40, 36, 'solid'),
        makePlatform(`${prefix}_ex`, cursorX + en + ceilW - 15, cursorY, ex, VIRTUAL_HEIGHT - cursorY, 'solid')
      );
      gravityZones.push({
        id: `${prefix}_gz`,
        x: cursorX + en - 5,
        y: 80,
        w: ceilW - 15,
        h: 375,
        gravityScale: -1,
      });
      return { nextX: cursorX + en + ceilW - 15 + ex, nextY: cursorY };
    }

    case 'orbital_moving_deck':
    default: {
      const s1 = 90;
      const mvW = 92;
      const s2 = 120;
      const nextY = Math.max(260, Math.min(425, cursorY + rng.int(-30, 25)));
      platforms.push(
        makePlatform(`${prefix}_s1`, cursorX, cursorY, s1, VIRTUAL_HEIGHT - cursorY, 'solid'),
        makePlatform(`${prefix}_mv`, cursorX + s1 + 62, cursorY, mvW, 26, 'moving', {
          moveAxis: 'x',
          moveRange: 48,
          moveSpeed: 1.35 * speedScale,
          phase: rng.range(0, Math.PI),
        }),
        makePlatform(`${prefix}_s2`, cursorX + s1 + 62 + mvW + 72, nextY, s2, VIRTUAL_HEIGHT - nextY, 'solid')
      );
      hazards.push(
        makeHazard(`${prefix}_saw`, cursorX + s1 + 62 + mvW + 18, nextY - 40, 36, 36, 'sawblade', {
          moveAxis: 'y',
          moveRange: 38,
          moveSpeed: 1.25 * speedScale,
          phase: rng.range(0, Math.PI * 2),
        })
      );
      return { nextX: cursorX + s1 + 62 + mvW + 72 + s2, nextY };
    }
  }
}

function appendStageArchetypeSetpiece(
  stageInCh: number,
  chapterNum: number,
  cursorX: number,
  cursorY: number,
  difficulty: number,
  rng: Rng,
  platforms: Platform[],
  hazards: Hazard[],
  coins: Coin[],
  critters: PatrolCritter[],
  gravityZones: GravityZone[],
  windZones: WindZone[]
): { nextX: number; nextY: number } {
  const prefix = `arch_s${stageInCh}`;
  const deckKind: Platform['kind'] = chapterNum === 4 ? 'ice' : 'solid';
  const speedScale = 0.8 + difficulty * 0.7 + (chapterNum - 1) * 0.06;

  switch (stageInCh) {
    case 2: {
      // Ascending Staircase Climb high into the sky!
      let x = cursorX;
      let y = cursorY;
      const stepW = 92;
      const stepGap = 54;
      for (let s = 0; s < 3; s++) {
        x += stepGap;
        y = Math.max(205, y - 56);
        platforms.push(makePlatform(`${prefix}_step_${s}`, x, y, stepW, 26, deckKind));
        addCoinArc(coins, `${prefix}_c_${s}`, x + 16, x + stepW - 16, y, 24, 2);
        x += stepW;
      }
      platforms.push(makePlatform(`${prefix}_summit_q`, x - 64, y - 96, 34, 34, 'mystery'));
      return { nextX: x, nextY: y };
    }

    case 3: {
      // Open-abyss Floating Sky Islands (no ground pillars!)
      let x = cursorX;
      let y = cursorY - 24;
      const islands = [
        { w: 118, dy: -22 },
        { w: 108, dy: -36 },
        { w: 128, dy: 28 },
      ];
      islands.forEach((isl, idx) => {
        const g = 68 + idx * 6;
        addCoinArc(coins, `${prefix}_gap_${idx}`, x + 6, x + g - 6, y, 48, 3);
        x += g;
        y = Math.max(210, Math.min(395, y + isl.dy));
        platforms.push(makePlatform(`${prefix}_isl_${idx}`, x, y, isl.w, 26, deckKind));
        if (idx === 1) {
          if (chapterNum === 2) {
            windZones.push({
              id: `${prefix}_wind`,
              x: x - 20,
              y: Math.max(70, y - 165),
              w: isl.w + 70,
              h: 195,
              forceX: 300,
              forceY: -90,
              pulsing: false,
            });
          } else {
            critters.push(makeCritter(`${prefix}_cr`, x + 36, y, x + 12, x + isl.w - 12, 52));
          }
        }
        x += isl.w;
      });
      return { nextX: x, nextY: y };
    }

    case 4: {
      // High & Low Mario Twin-Route Split!
      const stepW = 76;
      const laneW = 265;
      const stepY = Math.max(230, cursorY - 56);
      const highY = Math.max(175, stepY - 56);
      // Entry stepping stone onto upper sky deck
      platforms.push(
        makePlatform(`${prefix}_low`, cursorX, cursorY, laneW + 90, VIRTUAL_HEIGHT - cursorY, deckKind),
        makePlatform(`${prefix}_step`, cursorX + 18, stepY, stepW, 22, 'solid'),
        makePlatform(`${prefix}_high`, cursorX + 108, highY, laneW - 35, 24, 'solid')
      );
      addMarioBlockRow(platforms, `${prefix}_qrow`, cursorX + 140, highY - 94, ['brick', 'coin', 'brick', 'mushroom']);
      addCoinArc(coins, `${prefix}_hi_coins`, cursorX + 122, cursorX + 108 + laneW - 55, highY, 26, 4);
      critters.push(
        makeCritter(`${prefix}_low_c1`, cursorX + 120, cursorY, cursorX + 75, cursorX + laneW + 40, 58, 'shell'),
        makeCritter(`${prefix}_low_c2`, cursorX + 240, cursorY, cursorX + 160, cursorX + laneW + 75, -62, 'walker')
      );
      return { nextX: cursorX + laneW + 90, nextY: cursorY };
    }

    case 5: {
      // Deep Valley Spring & Bounce Tower Vault!
      const valleyY = 445;
      const towerY = Math.max(225, valleyY - 135);
      const bW = 76;
      const towerW = 145;
      platforms.push(
        makePlatform(`${prefix}_drop`, cursorX, valleyY, 105, VIRTUAL_HEIGHT - valleyY, 'solid'),
        makePlatform(`${prefix}_spr`, cursorX + 105, valleyY + 4, bW, VIRTUAL_HEIGHT - valleyY, 'bounce', {
          bounceForce: -835,
        }),
        makePlatform(`${prefix}_tower`, cursorX + 105 + bW + 75, towerY, towerW, VIRTUAL_HEIGHT - towerY, deckKind)
      );
      addCoinArc(
        coins,
        `${prefix}_vault_coins`,
        cursorX + 105 + bW * 0.5,
        cursorX + 105 + bW + 95,
        towerY - 24,
        58,
        4
      );
      return { nextX: cursorX + 105 + bW + 75 + towerW, nextY: towerY };
    }

    case 6: {
      // Mario Brick + Mystery Row & Stomp/Shell Chain Parade!
      const deckW = 340;
      platforms.push(
        makePlatform(`${prefix}_deck`, cursorX, cursorY, deckW, VIRTUAL_HEIGHT - cursorY, deckKind)
      );
      addMarioBlockRow(platforms, `${prefix}_mrow`, cursorX + 86, cursorY - 102, ['brick', 'coin', 'brick', 'mushroom', 'brick']);
      critters.push(
        makeCritter(`${prefix}_c1`, cursorX + 95, cursorY, cursorX + 40, cursorX + 290, 58, 'shell'),
        makeCritter(`${prefix}_c2`, cursorX + 215, cursorY, cursorX + 115, cursorX + deckW - 25, -64, 'walker')
      );
      addCoinArc(coins, `${prefix}_top_coins`, cursorX + 95, cursorX + 213, cursorY - 122, 22, 3);
      return { nextX: cursorX + deckW, nextY: cursorY };
    }

    case 7: {
      // Suspended Moving Skyway Gauntlet!
      const s1 = 85;
      const mW = 88;
      const restW = 90;
      const y1 = Math.max(255, cursorY - 28);
      const y2 = Math.max(245, y1 - 32);
      platforms.push(
        makePlatform(`${prefix}_s0`, cursorX, cursorY, s1, VIRTUAL_HEIGHT - cursorY, 'solid'),
        makePlatform(`${prefix}_m1`, cursorX + s1 + 56, y1, mW, 24, 'moving', {
          moveAxis: 'x',
          moveRange: 44,
          moveSpeed: 1.75 * speedScale,
          phase: 0,
        }),
        makePlatform(`${prefix}_rest`, cursorX + s1 + 56 + mW + 64, y1, restW, 26, deckKind),
        makePlatform(`${prefix}_m2`, cursorX + s1 + 56 + mW + 64 + restW + 52, y2, mW, 24, 'moving', {
          moveAxis: 'y',
          moveRange: 42,
          moveSpeed: 1.85 * speedScale,
          phase: Math.PI * 0.5,
        })
      );
      addCoinArc(coins, `${prefix}_mcoins`, cursorX + s1 + 60, cursorX + s1 + 56 + mW + 60, y1, 46, 3);
      return { nextX: cursorX + s1 + 56 + mW + 64 + restW + 52 + mW, nextY: y2 };
    }

    case 8: {
      // Fast Collapse / Sinking Chain Rush!
      let x = cursorX;
      const y = cursorY;
      const stepKind: Platform['kind'] =
        chapterNum === 1 ? 'trapdoor' : chapterNum === 3 ? 'crumble' : 'crumble';
      const delay = Math.max(0.18, 0.3 - difficulty * 0.08);
      for (let k = 0; k < 4; k++) {
        const w = 78;
        const g = 54;
        const stepY = y - (k % 2) * 18;
        x += g;
        platforms.push(
          makePlatform(`${prefix}_col_${k}`, x, stepY, w, stepKind === 'trapdoor' ? VIRTUAL_HEIGHT - stepY : 26, stepKind, {
            triggerOnStep: true,
            fallDelay: delay,
          })
        );
        coins.push(makeCoin(`${prefix}_cc_${k}`, x + w * 0.5, stepY - 32, k * 0.5));
        x += w;
      }
      return { nextX: x, nextY: y };
    }

    case 9: {
      // Dramatic High Cliff Descent & Ascent!
      let x = cursorX;
      let y = cursorY;
      const tiers = [70, 68, -56, -54];
      tiers.forEach((dy, idx) => {
        x += 62;
        y = Math.max(210, Math.min(425, y + dy));
        const w = 104;
        platforms.push(makePlatform(`${prefix}_tier_${idx}`, x, y, w, 26, deckKind));
        addCoinArc(coins, `${prefix}_dc_${idx}`, x - 48, x + 16, Math.min(y, y - dy), 36, 2);
        if (idx === 1) {
          critters.push(makeCritter(`${prefix}_cr`, x + 36, y, x + 10, x + w - 10, 62));
        }
        x += w;
      });
      return { nextX: x, nextY: y };
    }

    case 10: {
      // Chapter Grand Finale Multi-Tier Gauntlet!
      const stepW = 86;
      const y1 = Math.max(255, cursorY - 54);
      const y2 = Math.max(210, y1 - 54);
      platforms.push(
        makePlatform(`${prefix}_f1`, cursorX + 54, y1, stepW, 26, deckKind),
        makePlatform(`${prefix}_f2`, cursorX + 54 + stepW + 58, y2, 160, 26, deckKind),
        makePlatform(`${prefix}_fq`, cursorX + 54 + stepW + 120, y2 - 96, 34, 34, 'mystery'),
        makePlatform(`${prefix}_mv`, cursorX + 54 + stepW + 58 + 160 + 60, y2 + 30, 92, 24, 'moving', {
          moveAxis: 'x',
          moveRange: 44,
          moveSpeed: 2.0 * speedScale,
          phase: 0.4,
        })
      );
      addCoinArc(coins, `${prefix}_fc`, cursorX + 54 + stepW + 76, cursorX + 54 + stepW + 202, y2, 32, 3);
      critters.push(
        makeCritter(
          `${prefix}_boss_bot`,
          cursorX + 54 + stepW + 115,
          y2,
          cursorX + 54 + stepW + 68,
          cursorX + 54 + stepW + 208,
          72
        )
      );
      if (chapterNum === 6) {
        gravityZones.push({
          id: `${prefix}_gz`,
          x: cursorX + 40,
          y: 70,
          w: 170,
          h: 220,
          gravityScale: -1,
        });
      }
      void rng;
      return { nextX: cursorX + 54 + stepW + 58 + 160 + 60 + 92, nextY: y2 + 30 };
    }

    case 1:
    default:
      return { nextX: cursorX, nextY: cursorY };
  }
}

function generateBonusRoom(
  chapterNum: number,
  stageInCh: number
): BonusRoomData {
  const themes: BonusTheme[] = ['crystal_cavern', 'gold_vault', 'starlight_bunker'];
  const theme = themes[(chapterNum + stageInCh) % themes.length];
  const titles: Record<BonusTheme, string> = {
    crystal_cavern: 'Crystal Pipe Cavern',
    gold_vault: 'Hidden Gold Vault',
    starlight_bunker: 'Starlight Treasure Room',
  };

  const worldWidth = 1040;
  const floorY = 435;
  const ceilH = 44;
  const platforms: Platform[] = [
    makePlatform('bonus_floor', 0, floorY, worldWidth, VIRTUAL_HEIGHT - floorY, 'solid'),
    makePlatform('bonus_ceil', 0, 0, worldWidth, ceilH, 'solid'),
    makePlatform('bonus_wall_l', 0, ceilH, 28, floorY - ceilH, 'solid'),
    makePlatform('bonus_wall_r', worldWidth - 28, ceilH, 28, floorY - ceilH, 'solid'),
  ];
  const coins: Coin[] = [];
  const critters: PatrolCritter[] = [];
  const pipes: WarpPipe[] = [];

  const layoutVariant = (chapterNum * 2 + stageInCh) % 3;
  if (layoutVariant === 0) {
    // Double-Deck Coin Vault with bounce spring up to golden sky bridge
    platforms.push(
      makePlatform('bonus_b1', 210, floorY - 12, 72, 16, 'bounce', { bounceForce: -780 }),
      makePlatform('bonus_hi', 310, 235, 360, 26, 'solid')
    );
    addMarioBlockRow(platforms, 'bonus_row', 375, 136, ['brick', 'coin', 'mushroom', 'coin', 'brick']);
    for (let i = 0; i < 8; i++) {
      coins.push(makeCoin(`bc_hi_${i}`, 335 + i * 42, 200 - (i % 2) * 14, i * 0.4));
    }
    for (let i = 0; i < 7; i++) {
      coins.push(makeCoin(`bc_lo_${i}`, 340 + i * 52, floorY - 34, i * 0.6));
    }
    critters.push(makeCritter('bonus_cr1', 460, floorY, 330, 740, 56, 'shell'));
  } else if (layoutVariant === 1) {
    // Staircase Treasury
    platforms.push(
      makePlatform('bonus_st1', 220, 365, 110, 24, 'solid'),
      makePlatform('bonus_st2', 360, 300, 120, 24, 'solid'),
      makePlatform('bonus_st3', 515, 240, 220, 24, 'solid')
    );
    addMarioBlockRow(platforms, 'bonus_row', 550, 140, ['brick', 'mushroom', 'brick', 'coin']);
    addCoinArc(coins, 'bc_s1', 235, 315, 365, 24, 3);
    addCoinArc(coins, 'bc_s2', 375, 465, 300, 24, 3);
    for (let i = 0; i < 6; i++) {
      coins.push(makeCoin(`bc_top_${i}`, 535 + i * 36, 206, i * 0.5));
      coins.push(makeCoin(`bc_bot_${i}`, 360 + i * 68, floorY - 34, i * 0.4));
    }
    critters.push(makeCritter('bonus_cr1', 520, floorY, 340, 770, -60, 'shell'));
  } else {
    // Floating Crystal Vault
    platforms.push(
      makePlatform('bonus_d1', 220, 335, 145, 24, 'solid'),
      makePlatform('bonus_d2', 425, 265, 170, 24, 'solid'),
      makePlatform('bonus_d3', 655, 335, 145, 24, 'solid')
    );
    addMarioBlockRow(platforms, 'bonus_row', 455, 162, ['brick', 'mushroom', 'brick']);
    for (let i = 0; i < 4; i++) {
      coins.push(makeCoin(`bc_d1_${i}`, 245 + i * 32, 302, i * 0.4));
      coins.push(makeCoin(`bc_d2_${i}`, 450 + i * 38, 232, i * 0.5));
      coins.push(makeCoin(`bc_d3_${i}`, 680 + i * 32, 302, i * 0.6));
    }
    for (let i = 0; i < 5; i++) {
      coins.push(makeCoin(`bc_fl_${i}`, 300 + i * 95, floorY - 32, i * 0.7));
    }
    critters.push(makeCritter('bonus_cr1', 480, floorY, 260, 760, 62, 'shell'));
  }

  // Exit Pipe cleanly placed on right side
  pipes.push(makePipe('bonus_exit_pipe', 895, floorY, 72, 'exit', { colorScheme: 'gold' }));

  return {
    theme,
    title: titles[theme],
    worldWidth,
    spawn: { x: 86, y: floorY - PLAYER_H },
    platforms,
    coins,
    critters,
    pipes,
  };
}

function buildOpeningArea(
  openingStyle: number,
  chapterNum: number,
  stageInCh: number,
  platforms: Platform[],
  pipes: WarpPipe[],
  coins: Coin[],
  critters: PatrolCritter[]
): { nextX: number; nextY: number; startY: number } {
  const deckKind: Platform['kind'] = chapterNum === 4 ? 'ice' : 'solid';
  const openCritterKind: 'walker' | 'shell' = stageInCh % 2 === 0 ? 'shell' : 'walker';
  switch (openingStyle) {
    case 1: {
      // Immediate Ascending Mario Step Blocks
      const startY = GROUND_Y;
      platforms.push(
        makePlatform('start_pad', 0, startY, 210, VIRTUAL_HEIGHT - startY, 'solid'),
        makePlatform('open_s1', 265, startY - 48, 95, VIRTUAL_HEIGHT - (startY - 48), deckKind),
        makePlatform('open_s2', 415, startY - 96, 120, VIRTUAL_HEIGHT - (startY - 96), deckKind)
      );
      addMarioBlockRow(platforms, 'open_row', 422, startY - 196, ['brick', 'mushroom', 'brick']);
      addCoinArc(coins, 'open_arc1', 180, 285, startY - 24, 42, 3);
      addCoinArc(coins, 'open_arc2', 330, 445, startY - 72, 42, 3);
      return { nextX: 535, nextY: startY - 96, startY };
    }
    case 2: {
      // High Cliff Overlook descending onto wide bridge with pipe hurdle
      const startY = 285;
      platforms.push(
        makePlatform('start_pad', 0, startY, 215, VIRTUAL_HEIGHT - startY, 'solid'),
        makePlatform('open_mid', 280, 385, 250, VIRTUAL_HEIGHT - 385, deckKind)
      );
      addMarioBlockRow(platforms, 'open_row', 298, 283, ['brick', 'mushroom', 'brick']);
      pipes.push(makePipe('open_pipe', 425, 385, 52, 'decor', { colorScheme: 'emerald' }));
      addCoinArc(coins, 'open_drop', 185, 315, 295, 36, 4);
      addCoinArc(coins, 'open_p_arc', 405, 495, 330, 36, 3);
      return { nextX: 530, nextY: 385, startY };
    }
    case 3: {
      // Spring Launch Tower Opening
      const startY = 425;
      const hiY = 300;
      platforms.push(
        makePlatform('start_pad', 0, startY, 175, VIRTUAL_HEIGHT - startY, 'solid'),
        makePlatform('open_spr', 175, startY + 4, 72, VIRTUAL_HEIGHT - startY, 'bounce', {
          bounceForce: -810,
        }),
        makePlatform('open_hi', 315, hiY, 185, VIRTUAL_HEIGHT - hiY, deckKind)
      );
      addMarioBlockRow(platforms, 'open_row', 355, hiY - 100, ['brick', 'mushroom', 'brick']);
      addCoinArc(coins, 'open_vault', 195, 345, hiY - 24, 52, 4);
      return { nextX: 500, nextY: hiY, startY };
    }
    case 4: {
      // Elevated Pipe Runway
      const startY = 370;
      platforms.push(
        makePlatform('start_pad', 0, startY, 410, VIRTUAL_HEIGHT - startY, 'solid')
      );
      addMarioBlockRow(platforms, 'open_row', 148, startY - 100, ['brick', 'mushroom', 'brick']);
      pipes.push(makePipe('open_pipe', 295, startY, 54, 'decor', { colorScheme: 'emerald' }));
      addCoinArc(coins, 'open_arc', 275, 365, startY - 56, 36, 3);
      critters.push(makeCritter('open_cr', 175, startY, 120, 275, 52, openCritterKind));
      return { nextX: 410, nextY: startY, startY };
    }
    case 5: {
      // Twin-Deck Split Start
      const startY = 410;
      platforms.push(
        makePlatform('start_pad', 0, startY, 420, VIRTUAL_HEIGHT - startY, 'solid'),
        makePlatform('open_step', 130, startY - 54, 72, 22, deckKind),
        makePlatform('open_sky', 225, startY - 108, 170, 24, deckKind)
      );
      addMarioBlockRow(platforms, 'open_row', 260, startY - 204, ['brick', 'mushroom', 'brick']);
      addCoinArc(coins, 'open_sky_c', 235, 375, startY - 108, 24, 3);
      critters.push(makeCritter('open_cr', 250, startY, 155, 395, -56, openCritterKind));
      return { nextX: 420, nextY: startY, startY };
    }
    case 0:
    default: {
      // Classic Wide Mario Opening + Pipe Hurdle + Mushroom Block Row + Shell/Walker Critter
      const startY = GROUND_Y;
      platforms.push(
        makePlatform('start_pad', 0, startY, 440, VIRTUAL_HEIGHT - startY, 'solid')
      );
      addMarioBlockRow(platforms, 'open_row', 136, startY - 102, ['brick', 'mushroom', 'brick', 'coin']);
      pipes.push(makePipe('open_pipe', 325, startY, 50, 'decor', { colorScheme: 'emerald' }));
      addCoinArc(coins, 'open_arc', 305, 395, startY - 54, 38, 3);
      critters.push(makeCritter('open_cr', 225, startY, 130, 305, 50, openCritterKind));
      return { nextX: 440, nextY: startY, startY };
    }
  }
}

export function generateStage(stageNumber: number): StageData {
  const clamped = Math.max(1, Math.min(TOTAL_STAGES, Math.floor(stageNumber)));
  const chapterNum = getChapterNumberForStage(clamped);
  const stageInCh = getStageInChapter(clamped);
  const chapter = getChapterConfig(chapterNum);

  const seed = Math.imul(clamped, 2654435761) ^ (chapterNum * 0x517cc1b7);
  const rng = createRng(seed);
  const difficulty = (stageInCh - 1) / (chapter.stageCount - 1); // 0..1 inside chapter

  // Big Mario-scale stage lengths (4 to 6 chunks + varied opening + pipe terraces + 2 setpieces)
  const chunkCount = stageInCh === 1 ? 4 : stageInCh <= 4 ? 4 : stageInCh <= 7 ? 5 : 6;
  const platforms: Platform[] = [];
  const pipes: WarpPipe[] = [];
  const hazards: Hazard[] = [];
  const coins: Coin[] = [];
  const critters: PatrolCritter[] = [];
  const gravityZones: GravityZone[] = [];
  const windZones: WindZone[] = [];
  const fakeGoals: GoalDoor[] = [];

  const openingStyle = (chapterNum * 2 + stageInCh) % 6;
  const opening = buildOpeningArea(openingStyle, chapterNum, stageInCh, platforms, pipes, coins, critters);
  const startY = opening.startY;
  let cursorX = opening.nextX;
  let cursorY = opening.nextY;

  const pool = CHAPTER_CHUNKS[chapterNum] ?? CHAPTER_CHUNKS[1];
  let lastType: ChapterChunkKind | null = null;

  const archA = stageInCh;
  const archB = ((stageInCh + chapterNum * 2 - 1) % 9) + 2;
  const insertArchAAt = stageInCh === 1 ? 1 : 0;
  const insertArchBAt = Math.max(2, chunkCount - 2);
  const entryPipeAfterChunk = 1;
  const checkpointAfterChunk = Math.floor(chunkCount / 2);
  const exitPipeAfterChunk = Math.max(2, chunkCount - 1);

  let entryPipeRef: WarpPipe | null = null;
  let checkpoint: { x: number; y: number } | undefined;

  for (let i = 0; i < chunkCount; i++) {
    if (i === insertArchAAt && archA >= 2) {
      const archGap = rng.int(56, 76);
      addCoinArc(coins, `agapA_${i}`, cursorX + 4, cursorX + archGap - 4, cursorY, 44, 3);
      const archRes = appendStageArchetypeSetpiece(
        archA,
        chapterNum,
        cursorX + archGap,
        cursorY,
        difficulty,
        rng,
        platforms,
        hazards,
        coins,
        critters,
        gravityZones,
        windZones
      );
      cursorX = archRes.nextX;
      cursorY = archRes.nextY;
    }

    if (i === insertArchBAt && i !== insertArchAAt) {
      const archGap = rng.int(56, 78);
      addCoinArc(coins, `agapB_${i}`, cursorX + 4, cursorX + archGap - 4, cursorY, 44, 3);
      const archRes = appendStageArchetypeSetpiece(
        archB,
        chapterNum,
        cursorX + archGap,
        cursorY,
        difficulty,
        rng,
        platforms,
        hazards,
        coins,
        critters,
        gravityZones,
        windZones
      );
      cursorX = archRes.nextX;
      cursorY = archRes.nextY;
    }

    const preferredIdx = (stageInCh + i * 2 + chapterNum) % pool.length;
    const preferred = pool[preferredIdx];
    const chosen: ChapterChunkKind =
      preferred !== lastType ? preferred : rng.pick(pool.filter((c) => c !== lastType));
    lastType = chosen;

    const entryGap = rng.int(58, Math.round(78 + difficulty * 32));
    addCoinArc(coins, `gap_${i}`, cursorX + 4, cursorX + entryGap - 4, cursorY, 48, 3);
    cursorX += entryGap;
    cursorY = Math.max(255, Math.min(425, cursorY + rng.int(-24, 24)));

    const res = appendChapterChunk(
      chosen,
      i,
      cursorX,
      cursorY,
      difficulty,
      chapterNum,
      rng,
      platforms,
      hazards,
      coins,
      critters,
      gravityZones,
      windZones
    );
    cursorX = res.nextX;
    cursorY = res.nextY;

    if (i % 2 === 1 && chosen !== 'orbital_gravity_flip') {
      platforms.push(
        makePlatform(`myst_${i}`, cursorX - 66, res.nextY - 104, 34, 34, 'mystery')
      );
    }

    // Place Secret Bonus Entry Pipe Terrace around early-mid stage
    if (i === entryPipeAfterChunk) {
      const pipeGap = 62;
      const terraceW = 210;
      const terraceY = Math.max(275, Math.min(415, cursorY));
      const terraceX = cursorX + pipeGap;
      addCoinArc(coins, 'ep_arc', cursorX + 4, terraceX - 4, Math.min(cursorY, terraceY), 46, 3);
      platforms.push(
        makePlatform('entry_pipe_pad', terraceX, terraceY, terraceW, VIRTUAL_HEIGHT - terraceY, 'solid')
      );
      entryPipeRef = makePipe('bonus_entry_pipe', terraceX + 76, terraceY, 58, 'entry', {
        colorScheme: 'emerald',
      });
      pipes.push(entryPipeRef);
      coins.push(makeCoin('ep_hint_coin', terraceX + 104, terraceY - 92, 0));
      cursorX = terraceX + terraceW;
      cursorY = terraceY;
    }

    // Place Midway Checkpoint Flag cleanly on a safe platform
    if (i === checkpointAfterChunk) {
      const cpGap = 58;
      const cpW = 160;
      const cpY = Math.max(265, Math.min(420, cursorY));
      const cpX = cursorX + cpGap;
      platforms.push(
        makePlatform('checkpoint_pad', cpX, cpY, cpW, VIRTUAL_HEIGHT - cpY, chapterNum === 4 ? 'ice' : 'solid')
      );
      checkpoint = { x: cpX + 72, y: cpY };
      cursorX = cpX + cpW;
      cursorY = cpY;
    }

    // Place Bonus Pipe Exit Terrace past midpoint
    if (i === exitPipeAfterChunk && entryPipeRef) {
      const exGap = 60;
      const exW = 215;
      const exY = Math.max(275, Math.min(415, cursorY));
      const exX = cursorX + exGap;
      platforms.push(
        makePlatform('exit_pipe_pad', exX, exY, exW, VIRTUAL_HEIGHT - exY, 'solid')
      );
      const exitPipe = makePipe('bonus_out_pipe', exX + 74, exY, 58, 'decor', {
        colorScheme: 'gold',
      });
      pipes.push(exitPipe);
      entryPipeRef.destX = exitPipe.x + (exitPipe.w - PLAYER_W) * 0.5;
      entryPipeRef.destY = exitPipe.y - PLAYER_H;
      cursorX = exX + exW;
      cursorY = exY;
    }
  }

  // Final landing pad tailored to the chapter's theme
  const endGap = rng.int(58, Math.round(74 + difficulty * 30));
  addCoinArc(coins, 'end_arc', cursorX + 4, cursorX + endGap - 4, cursorY, 48, 3);
  const endY = Math.max(245, Math.min(425, cursorY + rng.int(-24, 22)));
  const endPadX = cursorX + endGap;
  const endPadW = 305;

  if (chapterNum === 1 && stageInCh >= 3) {
    const trapW = 68;
    platforms.push(
      makePlatform('end_trap', endPadX, endY, trapW, VIRTUAL_HEIGHT - endY, 'trapdoor', {
        triggerOnStep: true,
        fallDelay: Math.max(0.11, 0.22 - difficulty * 0.09),
      }),
      makePlatform('end_pad', endPadX + trapW, endY, endPadW - trapW, VIRTUAL_HEIGHT - endY, 'solid')
    );
  } else if (chapterNum === 4) {
    platforms.push(makePlatform('end_pad', endPadX, endY, endPadW, VIRTUAL_HEIGHT - endY, 'ice'));
  } else {
    platforms.push(makePlatform('end_pad', endPadX, endY, endPadW, VIRTUAL_HEIGHT - endY, 'solid'));
  }

  // Patrol critter / shell trooper on safe end pad in early stages, hazards on Stage 4+
  if (stageInCh <= 3) {
    critters.push(
      makeCritter(
        'end_critter',
        endPadX + 125,
        endY,
        endPadX + 76,
        endPadX + endPadW - 104,
        48 + difficulty * 28,
        'shell'
      )
    );
  } else {
    if (chapterNum === 5) {
      hazards.push(
        makeHazard('end_geyser', endPadX + 118, endY - 125, 32, 125, 'geyser', {
          dir: 'up',
          cycleDuration: 2.6,
          phase: 0.9,
        })
      );
    } else if (chapterNum === 2) {
      windZones.push({
        id: 'end_breeze',
        x: endPadX + 20,
        y: endY - 165,
        w: 145,
        h: 175,
        forceX: -220,
        forceY: 0,
        pulsing: true,
      });
    } else if (chapterNum !== 3) {
      hazards.push(
        makeHazard('end_guard', endPadX + 128, endY - 24, 38, 24, 'pop_spike', {
          dir: 'up',
          triggerDist: 75 + difficulty * 20,
        })
      );
    }
  }

  // Runaway exit door starts gradually at Stage 4+, and NEVER overlaps end_guard / end_geyser!
  const isRunaway =
    (chapterNum === 1 || chapterNum === 5 || chapterNum === 6) &&
    stageInCh >= 4 &&
    rng.chance(0.32 + difficulty * 0.28);

  const doorX = endPadX + endPadW - 76;
  const doorY = endY - DOOR_H;
  const safeRunawayX = endPadX + 54;
  const goal = makeDoor(doorX, doorY, {
    isRunaway,
    runawayTriggerDist: 98,
    runawayTargetX: safeRunawayX,
    runawayTargetY: doorY,
  });

  // Occasional decoy exit door in Chapters 5 & 6 (Stage 4+)
  if ((chapterNum === 5 || chapterNum === 6) && stageInCh >= 4 && rng.chance(0.45) && platforms.length > 4) {
    const decoyPlat = platforms[Math.floor(platforms.length * 0.65)];
    if (decoyPlat.kind === 'solid' && decoyPlat.w >= 110) {
      fakeGoals.push(
        makeDoor(decoyPlat.x + decoyPlat.w * 0.5 - DOOR_W * 0.5, decoyPlat.y - DOOR_H, {
          isFake: true,
          isRunaway: true,
          runawayTriggerDist: 80,
          runawayTargetX: Math.max(20, decoyPlat.x - 150),
          runawayTargetY: decoyPlat.y - DOOR_H,
        })
      );
    }
  }

  const bonusRoom = generateBonusRoom(chapterNum, stageInCh);
  const worldWidth = Math.max(VIEW_WIDTH, endPadX + endPadW + 40);
  const titleList = CHAPTER_STAGE_TITLES[chapterNum] ?? CHAPTER_STAGE_TITLES[1];
  const title = titleList[(stageInCh - 1) % titleList.length];
  const subtitle = `Ch ${chapterNum} · ${chapter.name} · Stage ${stageInCh}/${chapter.stageCount}`;

  return {
    stageNumber: clamped,
    chapterNumber: chapterNum,
    stageInChapter: stageInCh,
    title,
    subtitle,
    biome: chapter,
    worldWidth,
    worldHeight: VIRTUAL_HEIGHT,
    spawn: { x: 56, y: startY - PLAYER_H },
    checkpoint,
    platforms,
    pipes,
    hazards,
    coins,
    critters,
    gravityZones,
    windZones,
    goal,
    fakeGoals,
    bonusRoom,
    hasTrapPrank: true,
  };
}

export function validateStageReachability(stage: StageData): {
  valid: boolean;
  reason?: string;
} {
  if (stage.platforms.length < 2) {
    return { valid: false, reason: 'Insufficient platforms' };
  }
  const spawnFloor = stage.platforms.find(
    (p) =>
      p.kind === 'solid' &&
      stage.spawn.x + PLAYER_W > p.x &&
      stage.spawn.x < p.x + p.w &&
      Math.abs(stage.spawn.y + PLAYER_H - p.y) < 4
  );
  if (!spawnFloor) {
    return { valid: false, reason: 'Spawn is not resting on a solid floor' };
  }

  for (const h of stage.hazards) {
    const overlapX = stage.spawn.x < h.x + h.w && stage.spawn.x + PLAYER_W > h.x;
    const overlapY = stage.spawn.y < h.y + h.h && stage.spawn.y + PLAYER_H > h.y;
    if (overlapX && overlapY) {
      return { valid: false, reason: `Hazard ${h.id} overlaps spawn` };
    }
  }

  if (
    Number.isNaN(stage.goal.x) ||
    Number.isNaN(stage.goal.y) ||
    stage.goal.x < 0 ||
    stage.goal.x + stage.goal.w > stage.worldWidth
  ) {
    return { valid: false, reason: 'Goal out of world bounds' };
  }

  // Ensure runaway door never lands on top of a hazard
  if (stage.goal.isRunaway && stage.goal.runawayTargetX !== undefined) {
    const rx = stage.goal.runawayTargetX;
    const ry = stage.goal.runawayTargetY ?? stage.goal.y;
    for (const h of stage.hazards) {
      const overlapsTarget =
        rx + 6 < h.x + h.w &&
        rx + stage.goal.w - 6 > h.x &&
        ry + 6 < h.y + h.h &&
        ry + stage.goal.h > h.y;
      if (overlapsTarget) {
        return { valid: false, reason: `Runaway door target overlaps hazard ${h.id}` };
      }
    }
  }

  const usable = [...stage.platforms]
    .filter((p) => p.kind !== 'fake_floor' && p.kind !== 'mystery' && p.kind !== 'brick')
    .sort((a, b) => a.x - b.x);
  let maxReachX = usable[0].x + usable[0].w;
  for (let i = 1; i < usable.length; i++) {
    const p = usable[i];
    const extraSpan = p.moveAxis === 'x' && p.moveRange ? p.moveRange : 0;
    const gap = p.x - extraSpan - maxReachX;
    const assisted =
      stage.windZones.some((w) => w.forceX > 150 && w.x <= maxReachX + 20 && w.x + w.w >= p.x - 20) ||
      usable.some((u) => u.kind === 'bounce' && u.x + u.w >= maxReachX - 90 && u.x <= p.x);
    const maxAllowedGap = assisted ? 235 : 155;
    if (gap > maxAllowedGap) {
      return { valid: false, reason: `Unreachable horizontal gap ${gap}px at ${p.id}` };
    }
    maxReachX = Math.max(maxReachX, p.x + p.w + extraSpan);
  }

  const entryPipe = stage.pipes.find((p) => p.kind === 'entry');
  if (!entryPipe || entryPipe.destX === undefined || entryPipe.destY === undefined) {
    return { valid: false, reason: 'Stage missing entry warp pipe destination' };
  }
  if (!stage.bonusRoom || stage.bonusRoom.coins.length < 10) {
    return { valid: false, reason: 'Stage missing rich bonus room' };
  }

  return { valid: true };
}
