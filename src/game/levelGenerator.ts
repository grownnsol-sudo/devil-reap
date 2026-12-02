import { getBiomeForStage } from './biomes';
import { createRng, Rng } from './prng';
import {
  GoalDoor,
  GravityZone,
  Hazard,
  Platform,
  PlatformKind,
  StageData,
} from './types';

export const VIEW_WIDTH = 960;
export const VIRTUAL_HEIGHT = 540;
export const PLAYER_W = 24;
export const PLAYER_H = 34;

export const PHYSICS = {
  gravity: 1650,
  moveSpeed: 275,
  jumpVel: -620,
  bounceVel: -830,
  coyoteMs: 85,
  jumpBufferMs: 115,
  groundAccel: 2600,
  groundFriction: 2200,
  iceAccel: 620,
  iceFriction: 190,
  airAccel: 1750,
  airDrag: 480,
} as const;

export const GROUND_Y = 420;
const DOOR_W = 42;
const DOOR_H = 58;

function makePlatform(
  id: string,
  x: number,
  y: number,
  w: number,
  h: number,
  kind: PlatformKind = 'solid',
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
  const startsActive = kind === 'spike' || kind === 'sawblade' || kind === 'pit_lava';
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
    active: startsActive,
    extendProgress: startsActive ? 1 : 0,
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

const PRANK_TITLES = [
  'Trust Issues',
  'Mind the Gap',
  'Floor Is Optional',
  'Surprise Delivery',
  'Watch Your Head',
  'Gravity Tax',
  'Slippery Business',
  'Spring Cleaning',
  'Runaway Exit',
  'Bait & Switch',
  'Steel Trap',
  'False Security',
  'Upward Mobility',
  'Panic Button',
  'No Refunds',
] as const;

function buildTutorialStage(stageNumber: number): StageData {
  const biome = getBiomeForStage(stageNumber);
  const platforms: Platform[] = [];
  const hazards: Hazard[] = [];
  const gravityZones: GravityZone[] = [];
  const fakeGoals: GoalDoor[] = [];
  let goal: GoalDoor;
  let title = '';
  let subtitle = '';
  let worldWidth = 1600;

  switch (stageNumber) {
    case 1: {
      title = 'First Step';
      subtitle = 'Watch your footing—solid ground can drop right out from under you.';
      worldWidth = 1640;
      platforms.push(
        makePlatform('s1_p1', 0, GROUND_Y, 300, 120, 'solid'),
        makePlatform('s1_trap', 300, GROUND_Y, 105, 120, 'trapdoor', {
          triggerOnStep: true,
          fallDelay: 0.14,
        }),
        makePlatform('s1_p2', 405, GROUND_Y, 360, 120, 'solid'),
        makePlatform('s1_hurdle', 575, GROUND_Y - 46, 68, 46, 'solid'),
        makePlatform('s1_step', 855, 365, 130, 28, 'solid'),
        makePlatform('s1_mv', 1065, 355, 110, 28, 'moving', {
          moveAxis: 'x',
          moveRange: 42,
          moveSpeed: 1.8,
          phase: 0.4,
        }),
        makePlatform('s1_p3', 1265, GROUND_Y, 140, 120, 'solid'),
        makePlatform('s1_hurdle2', 1335, GROUND_Y - 44, 52, 44, 'solid'),
        makePlatform('s1_trap2', 1405, GROUND_Y, 85, 120, 'trapdoor', {
          triggerOnStep: true,
          fallDelay: 0.12,
        }),
        makePlatform('s1_p4', 1490, GROUND_Y, 150, 120, 'solid')
      );
      hazards.push(
        makeHazard('s1_sp', 515, GROUND_Y - 22, 38, 22, 'spike', { dir: 'up' }),
        makeHazard('s1_sp2', 705, GROUND_Y - 22, 38, 22, 'spike', { dir: 'up' }),
        makeHazard('s1_pop', 1505, GROUND_Y - 24, 36, 24, 'pop_spike', {
          dir: 'up',
          triggerDist: 75,
        })
      );
      goal = makeDoor(1560, GROUND_Y - DOOR_H);
      break;
    }
    case 2: {
      title = 'Ceiling Check';
      subtitle = 'Hurdle the beam, bait the ceiling, watch the collapsing floor.';
      worldWidth = 1680;
      platforms.push(
        makePlatform('s2_p1', 0, GROUND_Y, 440, 120, 'solid'),
        makePlatform('s2_floor_trap', 440, GROUND_Y, 95, 120, 'trapdoor', {
          triggerOnStep: true,
          fallDelay: 0.13,
        }),
        makePlatform('s2_p1b', 535, GROUND_Y, 205, 120, 'solid'),
        makePlatform('s2_step', 210, GROUND_Y - 46, 64, 46, 'solid'),
        makePlatform('s2_roof', 345, 130, 190, 32, 'solid'),
        makePlatform('s2_bridge', 830, 365, 175, 28, 'solid'),
        makePlatform('s2_trap', 1005, 365, 95, 28, 'trapdoor', {
          triggerOnStep: true,
          fallDelay: 0.12,
        }),
        makePlatform('s2_roof2', 1140, 120, 170, 30, 'solid'),
        makePlatform('s2_p2', 1125, GROUND_Y, 555, 120, 'solid')
      );
      hazards.push(
        makeHazard('s2_ceil', 360, 162, 160, 30, 'ceiling_spike', {
          dir: 'down',
          triggerDist: 95,
        }),
        makeHazard('s2_pop', 610, GROUND_Y - 26, 48, 26, 'pop_spike', {
          dir: 'up',
          triggerDist: 80,
        }),
        makeHazard('s2_ceil2', 1165, 150, 120, 28, 'ceiling_spike', {
          dir: 'down',
          triggerDist: 90,
        }),
        makeHazard('s2_sp', 1390, GROUND_Y - 22, 42, 22, 'spike', { dir: 'up' })
      );
      goal = makeDoor(1570, GROUND_Y - DOOR_H);
      break;
    }
    case 3: {
      title = 'Cold Feet';
      subtitle = 'The exit door has stage fright—chase it over weak ground.';
      worldWidth = 1660;
      platforms.push(
        makePlatform('s3_p1', 0, GROUND_Y, 340, 120, 'solid'),
        makePlatform('s3_p2', 435, GROUND_Y, 295, 120, 'solid'),
        makePlatform('s3_trap', 730, GROUND_Y, 85, 120, 'trapdoor', {
          triggerOnStep: true,
          fallDelay: 0.12,
        }),
        makePlatform('s3_p2b', 815, GROUND_Y, 70, 120, 'solid'),
        makePlatform('s3_hurdle', 565, GROUND_Y - 48, 65, 48, 'solid'),
        makePlatform('s3_mid', 970, 365, 150, 28, 'solid'),
        makePlatform('s3_p3', 1190, GROUND_Y, 470, 120, 'solid'),
        makePlatform('s3_hurdle2', 1330, GROUND_Y - 44, 60, 44, 'solid')
      );
      hazards.push(
        makeHazard('s3_sp1', 240, GROUND_Y - 22, 38, 22, 'spike', { dir: 'up' }),
        makeHazard('s3_sp2', 665, GROUND_Y - 22, 42, 22, 'spike', { dir: 'up' }),
        makeHazard('s3_pop', 1245, GROUND_Y - 24, 42, 24, 'pop_spike', {
          dir: 'up',
          triggerDist: 80,
        })
      );
      goal = makeDoor(1545, GROUND_Y - DOOR_H, {
        isRunaway: true,
        runawayTriggerDist: 120,
        runawayTargetX: 1205,
        runawayTargetY: GROUND_Y - DOOR_H,
      });
      break;
    }
    case 4: {
      title = 'Illusion Bridge';
      subtitle = 'Not every girder holds weight across the skyline.';
      worldWidth = 1720;
      platforms.push(
        makePlatform('s4_p1', 0, GROUND_Y, 270, 120, 'solid'),
        makePlatform('s4_fake', 270, 355, 150, 26, 'fake_floor'),
        makePlatform('s4_low', 310, 455, 130, 85, 'bounce', { bounceForce: -790 }),
        makePlatform('s4_mid', 480, 355, 180, 26, 'solid'),
        makePlatform('s4_p2', 745, GROUND_Y, 265, 120, 'solid'),
        makePlatform('s4_fake2', 1010, 360, 135, 26, 'fake_floor'),
        makePlatform('s4_low2', 1045, 455, 120, 85, 'bounce', { bounceForce: -790 }),
        makePlatform('s4_mid2', 1210, 345, 165, 28, 'solid'),
        makePlatform('s4_trap', 1455, GROUND_Y, 70, 120, 'trapdoor', {
          triggerOnStep: true,
          fallDelay: 0.13,
        }),
        makePlatform('s4_end', 1525, GROUND_Y, 195, 120, 'solid')
      );
      hazards.push(
        makeHazard('s4_saw', 545, 333, 38, 38, 'sawblade', {
          moveAxis: 'x',
          moveRange: 45,
          moveSpeed: 2.0,
        }),
        makeHazard('s4_sp', 865, GROUND_Y - 22, 42, 22, 'spike', { dir: 'up' }),
        makeHazard('s4_saw2', 1275, 323, 38, 38, 'sawblade', {
          moveAxis: 'y',
          moveRange: 42,
          moveSpeed: 2.1,
        })
      );
      goal = makeDoor(1605, GROUND_Y - DOOR_H);
      break;
    }
    case 5: {
      title = 'Pop Quiz';
      subtitle = 'Hidden floor spikes, crumbling ledges, and a collapsing exit floor.';
      worldWidth = 1740;
      platforms.push(
        makePlatform('s5_p1', 0, GROUND_Y, 275, 120, 'solid'),
        makePlatform('s5_p2', 365, GROUND_Y, 310, 120, 'solid'),
        makePlatform('s5_step', 675, GROUND_Y - 46, 70, 46, 'solid'),
        makePlatform('s5_c1', 835, 365, 85, 28, 'crumble', { fallDelay: 0.34 }),
        makePlatform('s5_c2', 1010, 335, 85, 28, 'crumble', { fallDelay: 0.34 }),
        makePlatform('s5_p3', 1185, GROUND_Y, 355, 120, 'solid'),
        makePlatform('s5_hurdle', 1360, GROUND_Y - 48, 65, 48, 'solid'),
        makePlatform('s5_trap', 1540, GROUND_Y, 75, 120, 'trapdoor', {
          triggerOnStep: true,
          fallDelay: 0.11,
        }),
        makePlatform('s5_p4', 1615, GROUND_Y, 125, 120, 'solid')
      );
      hazards.push(
        makeHazard('s5_pop1', 410, GROUND_Y - 26, 48, 26, 'pop_spike', {
          dir: 'up',
          triggerDist: 85,
        }),
        makeHazard('s5_pop2', 515, GROUND_Y - 26, 48, 26, 'pop_spike', {
          dir: 'up',
          triggerDist: 85,
        }),
        makeHazard('s5_pop3', 1255, GROUND_Y - 26, 44, 26, 'pop_spike', {
          dir: 'up',
          triggerDist: 80,
        }),
        makeHazard('s5_pop4', 1475, GROUND_Y - 26, 46, 26, 'pop_spike', {
          dir: 'up',
          triggerDist: 85,
        })
      );
      goal = makeDoor(1640, GROUND_Y - DOOR_H);
      break;
    }
    case 6: {
      title = 'Upside Down Day';
      subtitle = 'Gravity is just a suggestion across both shafts.';
      worldWidth = 1780;
      platforms.push(
        makePlatform('s6_start', 0, GROUND_Y, 260, 120, 'solid'),
        makePlatform('s6_ceil', 260, 110, 410, 34, 'solid'),
        makePlatform('s6_ceil_trap', 430, 110, 90, 34, 'trapdoor', {
          triggerDist: 75,
          fallDelay: 0.1,
        }),
        makePlatform('s6_mid', 690, GROUND_Y, 290, 120, 'solid'),
        makePlatform('s6_ceil2', 980, 120, 380, 34, 'solid'),
        makePlatform('s6_end', 1380, GROUND_Y, 400, 120, 'solid')
      );
      hazards.push(
        makeHazard('s6_csp', 330, 144, 46, 24, 'spike', { dir: 'down' }),
        makeHazard('s6_pop', 765, GROUND_Y - 26, 44, 26, 'pop_spike', {
          dir: 'up',
          triggerDist: 75,
        }),
        makeHazard('s6_csp2', 1150, 154, 46, 26, 'pop_spike', {
          dir: 'down',
          triggerDist: 85,
        }),
        makeHazard('s6_saw', 1515, GROUND_Y - 20, 40, 40, 'sawblade', {
          moveAxis: 'y',
          moveRange: 44,
          moveSpeed: 2.1,
        })
      );
      gravityZones.push(
        {
          id: 's6_gz',
          x: 250,
          y: 90,
          w: 420,
          h: 360,
          gravityScale: -1,
        },
        {
          id: 's6_gz2',
          x: 970,
          y: 90,
          w: 390,
          h: 360,
          gravityScale: -1,
        }
      );
      goal = makeDoor(1670, GROUND_Y - DOOR_H);
      break;
    }
    case 7: {
      title = 'Black Ice';
      subtitle = 'Mind your momentum near spinning steel.';
      worldWidth = 1760;
      platforms.push(
        makePlatform('s7_p1', 0, GROUND_Y, 220, 120, 'solid'),
        makePlatform('s7_ice', 220, GROUND_Y, 470, 120, 'ice'),
        makePlatform('s7_mid', 775, 375, 165, 165, 'solid'),
        makePlatform('s7_ice2', 1025, 375, 390, 165, 'ice'),
        makePlatform('s7_trap', 1495, GROUND_Y, 80, 120, 'trapdoor', {
          triggerOnStep: true,
          fallDelay: 0.12,
        }),
        makePlatform('s7_end', 1575, GROUND_Y, 185, 120, 'solid')
      );
      hazards.push(
        makeHazard('s7_sp', 285, GROUND_Y - 22, 40, 22, 'spike', { dir: 'up' }),
        makeHazard('s7_saw', 485, GROUND_Y - 22, 44, 44, 'sawblade', {
          moveAxis: 'x',
          moveRange: 105,
          moveSpeed: 2.35,
        }),
        makeHazard('s7_sp2', 1120, 353, 40, 22, 'spike', { dir: 'up' }),
        makeHazard('s7_saw2', 1280, 353, 42, 42, 'sawblade', {
          moveAxis: 'y',
          moveRange: 45,
          moveSpeed: 2.3,
        })
      );
      goal = makeDoor(1655, GROUND_Y - DOOR_H);
      break;
    }
    case 8: {
      title = 'Spring Loaded';
      subtitle = 'Look before you launch across high rooftops.';
      worldWidth = 1800;
      platforms.push(
        makePlatform('s8_p1', 0, GROUND_Y, 250, 120, 'solid'),
        makePlatform('s8_bounce', 250, GROUND_Y, 100, 120, 'bounce', {
          bounceForce: -830,
        }),
        makePlatform('s8_roof', 235, 100, 150, 28, 'solid'),
        makePlatform('s8_high', 430, 270, 250, 30, 'solid'),
        makePlatform('s8_mid', 770, 370, 180, 170, 'solid'),
        makePlatform('s8_bounce2', 950, 380, 95, 160, 'bounce', {
          bounceForce: -820,
        }),
        makePlatform('s8_high2', 1125, 250, 255, 30, 'solid'),
        makePlatform('s8_trap', 1470, GROUND_Y, 75, 120, 'trapdoor', {
          triggerOnStep: true,
          fallDelay: 0.12,
        }),
        makePlatform('s8_end', 1545, GROUND_Y, 255, 120, 'solid')
      );
      hazards.push(
        makeHazard('s8_ceil', 255, 128, 100, 28, 'ceiling_spike', {
          dir: 'down',
          triggerDist: 160,
        }),
        makeHazard('s8_sp', 535, 244, 46, 26, 'spike', { dir: 'up' }),
        makeHazard('s8_saw', 1230, 228, 38, 38, 'sawblade', {
          moveAxis: 'x',
          moveRange: 55,
          moveSpeed: 2.2,
        }),
        makeHazard('s8_pop', 1580, GROUND_Y - 26, 44, 26, 'pop_spike', {
          dir: 'up',
          triggerDist: 75,
        })
      );
      goal = makeDoor(1685, GROUND_Y - DOOR_H);
      break;
    }
    case 9: {
      title = 'The Fakeout';
      subtitle = 'Ignore the decoys and climb to the real exit.';
      worldWidth = 1840;
      platforms.push(
        makePlatform('s9_p1', 0, GROUND_Y, 360, 120, 'solid'),
        makePlatform('s9_mid', 445, 355, 180, 28, 'solid'),
        makePlatform('s9_trap', 515, 355, 65, 28, 'trapdoor', {
          triggerDist: 70,
          fallDelay: 0.08,
        }),
        makePlatform('s9_high', 690, 295, 290, 245, 'solid'),
        makePlatform('s9_mv', 1065, 315, 110, 28, 'moving', {
          moveAxis: 'x',
          moveRange: 48,
          moveSpeed: 2.0,
        }),
        makePlatform('s9_p3', 1270, 345, 230, 195, 'solid'),
        makePlatform('s9_end', 1575, 285, 265, 255, 'solid')
      );
      hazards.push(
        makeHazard('s9_saw', 795, 275, 38, 38, 'sawblade', {
          moveAxis: 'x',
          moveRange: 48,
          moveSpeed: 2.1,
        }),
        makeHazard('s9_pop', 1350, 321, 44, 24, 'pop_spike', {
          dir: 'up',
          triggerDist: 80,
        })
      );
      fakeGoals.push(
        makeDoor(270, GROUND_Y - DOOR_H, {
          isFake: true,
          isRunaway: true,
          runawayTriggerDist: 85,
          runawayTargetX: 30,
          runawayTargetY: GROUND_Y - DOOR_H,
        }),
        makeDoor(1415, 345 - DOOR_H, {
          isFake: true,
          isRunaway: true,
          runawayTriggerDist: 80,
          runawayTargetX: 1280,
          runawayTargetY: 345 - DOOR_H,
        })
      );
      goal = makeDoor(1730, 285 - DOOR_H);
      break;
    }
    case 10:
    default: {
      title = "Devil's Diploma";
      subtitle = 'Everything you learned across one massive skyline run.';
      worldWidth = 2080;
      platforms.push(
        makePlatform('s10_p1', 0, GROUND_Y, 210, 120, 'solid'),
        makePlatform('s10_t1', 210, GROUND_Y, 90, 120, 'trapdoor', {
          triggerOnStep: true,
          fallDelay: 0.11,
        }),
        makePlatform('s10_p2', 370, GROUND_Y, 240, 120, 'solid'),
        makePlatform('s10_c1', 690, 370, 75, 28, 'crumble', { fallDelay: 0.34 }),
        makePlatform('s10_b', 835, GROUND_Y + 10, 95, 110, 'bounce', {
          bounceForce: -820,
        }),
        makePlatform('s10_hi', 990, 300, 280, 240, 'solid'),
        makePlatform('s10_ice', 1345, 330, 240, 210, 'ice'),
        makePlatform('s10_mv', 1660, 320, 100, 28, 'moving', {
          moveAxis: 'y',
          moveRange: 38,
          moveSpeed: 2.2,
        }),
        makePlatform('s10_end', 1835, 300, 245, 240, 'solid')
      );
      hazards.push(
        makeHazard('s10_pop', 460, GROUND_Y - 26, 52, 26, 'pop_spike', {
          dir: 'up',
          triggerDist: 85,
        }),
        makeHazard('s10_saw', 1090, 280, 40, 40, 'sawblade', {
          moveAxis: 'x',
          moveRange: 60,
          moveSpeed: 2.45,
        }),
        makeHazard('s10_sp_ice', 1455, 308, 40, 22, 'spike', { dir: 'up' })
      );
      goal = makeDoor(1980, 300 - DOOR_H, {
        isRunaway: true,
        runawayTriggerDist: 105,
        runawayTargetX: 1850,
        runawayTargetY: 300 - DOOR_H,
      });
      break;
    }
  }

  return {
    stageNumber,
    title,
    subtitle,
    biome,
    worldWidth,
    worldHeight: VIRTUAL_HEIGHT,
    spawn: { x: 64, y: GROUND_Y - PLAYER_H },
    platforms,
    hazards,
    gravityZones,
    goal,
    fakeGoals,
    hasTrapPrank: true,
  };
}

type ChunkType =
  | 'trapdoor_gap'
  | 'ceiling_slam'
  | 'pop_spikes'
  | 'sawblade_corridor'
  | 'fake_floor_pit'
  | 'spring_gauntlet'
  | 'ice_slide_saw'
  | 'gravity_flip_tunnel'
  | 'moving_beam_trap'
  | 'crumble_steps'
  | 'stair_spike_hurdles'
  | 'twin_saw_bounce'
  | 'bridge_betrayal'
  | 'double_decker'
  | 'elevator_shaft'
  | 'ice_spring_combo'
  | 'collapsing_runway';

const ALL_CHUNKS: readonly ChunkType[] = [
  'trapdoor_gap',
  'ceiling_slam',
  'pop_spikes',
  'sawblade_corridor',
  'fake_floor_pit',
  'spring_gauntlet',
  'ice_slide_saw',
  'gravity_flip_tunnel',
  'moving_beam_trap',
  'crumble_steps',
  'stair_spike_hurdles',
  'twin_saw_bounce',
  'bridge_betrayal',
  'double_decker',
  'elevator_shaft',
  'ice_spring_combo',
  'collapsing_runway',
];

function appendChunk(
  type: ChunkType,
  idx: number,
  cursorX: number,
  cursorY: number,
  difficulty: number, // 0..1
  rng: Rng,
  platforms: Platform[],
  hazards: Hazard[],
  gravityZones: GravityZone[]
): { nextX: number; nextY: number } {
  const prefix = `c${idx}_${type}`;
  const speedScale = 1 + difficulty * 0.85;
  const gap = Math.round(78 + difficulty * 48); // max 126px (safely reachable)

  switch (type) {
    case 'trapdoor_gap': {
      const w1 = 115;
      const wTrap = 95;
      const w2 = 135;
      const nextY = rng.chance(0.55)
        ? cursorY
        : Math.max(250, Math.min(430, cursorY + rng.int(-35, 30)));
      platforms.push(
        makePlatform(`${prefix}_a`, cursorX, cursorY, w1, VIRTUAL_HEIGHT - cursorY, 'solid'),
        makePlatform(
          `${prefix}_t`,
          cursorX + w1,
          cursorY,
          wTrap,
          VIRTUAL_HEIGHT - cursorY,
          'trapdoor',
          {
            triggerOnStep: true,
            fallDelay: Math.max(0.08, 0.15 - difficulty * 0.06),
          }
        ),
        makePlatform(
          `${prefix}_b`,
          cursorX + w1 + wTrap,
          nextY,
          w2,
          VIRTUAL_HEIGHT - nextY,
          'solid'
        )
      );
      if (difficulty > 0.12) {
        hazards.push(
          makeHazard(`${prefix}_sp`, cursorX + w1 + wTrap + 52, nextY - 24, 38, 24, 'pop_spike', {
            dir: 'up',
            triggerDist: 75 + difficulty * 20,
          })
        );
      }
      return { nextX: cursorX + w1 + wTrap + w2, nextY };
    }

    case 'ceiling_slam': {
      const width = 275;
      const roofY = Math.max(85, cursorY - 235);
      platforms.push(
        makePlatform(`${prefix}_floor`, cursorX, cursorY, width, VIRTUAL_HEIGHT - cursorY, 'solid'),
        makePlatform(`${prefix}_roof`, cursorX + 55, roofY, 155, 28, 'solid')
      );
      hazards.push(
        makeHazard(`${prefix}_ceil`, cursorX + 70, roofY + 28, 125, 28, 'ceiling_spike', {
          dir: 'down',
          triggerDist: 90 + difficulty * 30,
        })
      );
      if (difficulty > 0.25) {
        platforms.push(
          makePlatform(`${prefix}_h`, cursorX + 215, cursorY - 42, 46, 42, 'solid')
        );
      }
      return { nextX: cursorX + width, nextY: cursorY };
    }

    case 'pop_spikes': {
      const width = 285;
      platforms.push(
        makePlatform(`${prefix}_floor`, cursorX, cursorY, width, VIRTUAL_HEIGHT - cursorY, 'solid')
      );
      hazards.push(
        makeHazard(`${prefix}_p1`, cursorX + 65, cursorY - 26, 46, 26, 'pop_spike', {
          dir: 'up',
          triggerDist: 80 + difficulty * 24,
        }),
        makeHazard(`${prefix}_p2`, cursorX + 150, cursorY - 26, 46, 26, 'pop_spike', {
          dir: 'up',
          triggerDist: 80 + difficulty * 24,
        })
      );
      if (difficulty > 0.45) {
        hazards.push(
          makeHazard(`${prefix}_p3`, cursorX + 225, cursorY - 24, 36, 24, 'spike', {
            dir: 'up',
          })
        );
      }
      return { nextX: cursorX + width, nextY: cursorY };
    }

    case 'sawblade_corridor': {
      const width = 310;
      platforms.push(
        makePlatform(`${prefix}_floor`, cursorX, cursorY, width, VIRTUAL_HEIGHT - cursorY, 'solid')
      );
      hazards.push(
        makeHazard(`${prefix}_saw`, cursorX + 110, cursorY - 20, 42, 42, 'sawblade', {
          moveAxis: 'x',
          moveRange: 72,
          moveSpeed: 1.9 * speedScale,
          phase: rng.range(0, Math.PI * 2),
        })
      );
      if (difficulty > 0.35) {
        hazards.push(
          makeHazard(`${prefix}_saw2`, cursorX + 235, cursorY - 22, 38, 38, 'sawblade', {
            moveAxis: 'y',
            moveRange: 44,
            moveSpeed: 2.1 * speedScale,
            phase: rng.range(0, Math.PI * 2),
          })
        );
      }
      return { nextX: cursorX + width, nextY: cursorY };
    }

    case 'fake_floor_pit': {
      const solid1 = 100;
      const fakeW = 110;
      const solid2 = 110;
      const nextY = Math.max(255, Math.min(430, cursorY + rng.int(-40, 25)));
      platforms.push(
        makePlatform(`${prefix}_s1`, cursorX, cursorY, solid1, VIRTUAL_HEIGHT - cursorY, 'solid'),
        makePlatform(`${prefix}_fake`, cursorX + solid1, cursorY, fakeW, 28, 'fake_floor'),
        makePlatform(
          `${prefix}_s2`,
          cursorX + solid1 + fakeW,
          nextY,
          solid2,
          VIRTUAL_HEIGHT - nextY,
          'solid'
        )
      );
      return { nextX: cursorX + solid1 + fakeW + solid2, nextY };
    }

    case 'spring_gauntlet': {
      const wStart = 90;
      const bounceW = 80;
      const highY = Math.max(210, cursorY - 130);
      const endW = 135;
      platforms.push(
        makePlatform(`${prefix}_s1`, cursorX, cursorY, wStart, VIRTUAL_HEIGHT - cursorY, 'solid'),
        makePlatform(
          `${prefix}_b`,
          cursorX + wStart,
          cursorY + 6,
          bounceW,
          VIRTUAL_HEIGHT - cursorY,
          'bounce',
          { bounceForce: -830 }
        ),
        makePlatform(
          `${prefix}_hi`,
          cursorX + wStart + bounceW + 65,
          highY,
          endW,
          VIRTUAL_HEIGHT - highY,
          'solid'
        )
      );
      if (difficulty > 0.25) {
        const ceilY = Math.max(55, highY - 155);
        platforms.push(
          makePlatform(`${prefix}_roof`, cursorX + wStart - 10, ceilY, 100, 26, 'solid')
        );
        hazards.push(
          makeHazard(`${prefix}_cs`, cursorX + wStart + 5, ceilY + 26, 70, 26, 'ceiling_spike', {
            dir: 'down',
            triggerDist: 145,
          })
        );
      }
      return { nextX: cursorX + wStart + bounceW + 65 + endW, nextY: highY };
    }

    case 'ice_slide_saw': {
      const iceW = 240;
      const landW = 115;
      platforms.push(
        makePlatform(`${prefix}_ice`, cursorX, cursorY, iceW, VIRTUAL_HEIGHT - cursorY, 'ice'),
        makePlatform(
          `${prefix}_land`,
          cursorX + iceW + gap,
          cursorY,
          landW,
          VIRTUAL_HEIGHT - cursorY,
          'solid'
        )
      );
      hazards.push(
        makeHazard(`${prefix}_saw`, cursorX + 120, cursorY - 22, 40, 40, 'sawblade', {
          moveAxis: 'y',
          moveRange: 48,
          moveSpeed: 2.2 * speedScale,
          phase: rng.range(0, Math.PI * 2),
        })
      );
      return { nextX: cursorX + iceW + gap + landW, nextY: cursorY };
    }

    case 'gravity_flip_tunnel': {
      const entryW = 100;
      const ceilW = 260;
      const exitW = 120;
      const ceilY = 105;
      const exitY = 405;
      platforms.push(
        makePlatform(`${prefix}_en`, cursorX, cursorY, entryW, VIRTUAL_HEIGHT - cursorY, 'solid'),
        makePlatform(`${prefix}_ceil`, cursorX + entryW - 10, ceilY, ceilW, 32, 'solid'),
        makePlatform(
          `${prefix}_ex`,
          cursorX + entryW + ceilW - 20,
          exitY,
          exitW,
          VIRTUAL_HEIGHT - exitY,
          'solid'
        )
      );
      if (difficulty > 0.35) {
        hazards.push(
          makeHazard(`${prefix}_cpop`, cursorX + entryW + 100, ceilY + 32, 48, 26, 'pop_spike', {
            dir: 'down',
            triggerDist: 85,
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

    case 'moving_beam_trap': {
      const startW = 90;
      const beamW = 95;
      const endW = 110;
      const nextY = Math.max(260, Math.min(430, cursorY + rng.int(-35, 30)));
      platforms.push(
        makePlatform(`${prefix}_s1`, cursorX, cursorY, startW, VIRTUAL_HEIGHT - cursorY, 'solid'),
        makePlatform(`${prefix}_mv`, cursorX + startW + 65, cursorY, beamW, 28, 'moving', {
          moveAxis: 'x',
          moveRange: 50,
          moveSpeed: 1.7 * speedScale,
          phase: rng.range(0, Math.PI),
        }),
        makePlatform(
          `${prefix}_s2`,
          cursorX + startW + 65 + beamW + 75,
          nextY,
          endW,
          VIRTUAL_HEIGHT - nextY,
          'solid'
        )
      );
      if (difficulty > 0.45) {
        hazards.push(
          makeHazard(
            `${prefix}_pop`,
            cursorX + startW + 65 + beamW + 105,
            nextY - 26,
            44,
            26,
            'pop_spike',
            { dir: 'up', triggerDist: 75 }
          )
        );
      }
      return { nextX: cursorX + startW + 65 + beamW + 75 + endW, nextY };
    }

    case 'stair_spike_hurdles': {
      const y1 = Math.max(250, cursorY - 40);
      const y2 = Math.max(220, y1 - 45);
      const y3 = Math.max(255, Math.min(420, y2 + 50));
      const stepGap = Math.min(92, gap);
      platforms.push(
        makePlatform(`${prefix}_s0`, cursorX, cursorY, 95, VIRTUAL_HEIGHT - cursorY, 'solid'),
        makePlatform(`${prefix}_h1`, cursorX + 95 + stepGap, y1, 85, VIRTUAL_HEIGHT - y1, 'solid'),
        makePlatform(
          `${prefix}_h2`,
          cursorX + 95 + stepGap + 85 + stepGap,
          y2,
          95,
          VIRTUAL_HEIGHT - y2,
          'solid'
        ),
        makePlatform(
          `${prefix}_h3`,
          cursorX + 95 + (stepGap + 85) * 2 + 10 + stepGap,
          y3,
          105,
          VIRTUAL_HEIGHT - y3,
          'solid'
        )
      );
      hazards.push(
        makeHazard(
          `${prefix}_sp1`,
          cursorX + 95 + stepGap + 24,
          y1 - 22,
          36,
          22,
          'spike',
          { dir: 'up' }
        )
      );
      if (difficulty > 0.2) {
        hazards.push(
          makeHazard(
            `${prefix}_pop2`,
            cursorX + 95 + stepGap + 85 + stepGap + 26,
            y2 - 26,
            42,
            26,
            'pop_spike',
            { dir: 'up', triggerDist: 80 }
          )
        );
      }
      return {
        nextX: cursorX + 95 + (stepGap + 85) * 2 + 10 + stepGap + 105,
        nextY: y3,
      };
    }

    case 'twin_saw_bounce': {
      const highY = Math.max(215, cursorY - 125);
      platforms.push(
        makePlatform(`${prefix}_s0`, cursorX, cursorY, 95, VIRTUAL_HEIGHT - cursorY, 'solid'),
        makePlatform(
          `${prefix}_b`,
          cursorX + 95,
          cursorY + 6,
          85,
          VIRTUAL_HEIGHT - cursorY,
          'bounce',
          { bounceForce: -830 }
        ),
        makePlatform(
          `${prefix}_hi`,
          cursorX + 245,
          highY,
          170,
          VIRTUAL_HEIGHT - highY,
          'solid'
        )
      );
      hazards.push(
        makeHazard(`${prefix}_saw1`, cursorX + 185, highY + 35, 38, 38, 'sawblade', {
          moveAxis: 'y',
          moveRange: 42,
          moveSpeed: 2.2 * speedScale,
          phase: rng.range(0, Math.PI * 2),
        }),
        makeHazard(`${prefix}_saw2`, cursorX + 325, highY - 18, 38, 38, 'sawblade', {
          moveAxis: 'x',
          moveRange: 48,
          moveSpeed: 2.0 * speedScale,
          phase: rng.range(0, Math.PI * 2),
        })
      );
      return { nextX: cursorX + 415, nextY: highY };
    }

    case 'bridge_betrayal': {
      const startW = 90;
      const segA = 80;
      const segB = 75;
      const segC = 80;
      const endW = 115;
      const deckY = Math.max(250, Math.min(410, cursorY - 15));
      platforms.push(
        makePlatform(`${prefix}_s0`, cursorX, cursorY, startW, VIRTUAL_HEIGHT - cursorY, 'solid'),
        makePlatform(`${prefix}_t1`, cursorX + startW + 30, deckY, segA, 28, 'trapdoor', {
          triggerOnStep: true,
          fallDelay: Math.max(0.09, 0.16 - difficulty * 0.06),
        }),
        makePlatform(`${prefix}_m1`, cursorX + startW + 30 + segA + 55, deckY, segB, 28, 'solid'),
        makePlatform(
          `${prefix}_c1`,
          cursorX + startW + 30 + segA + 55 + segB + 55,
          deckY - 20,
          segC,
          28,
          'crumble',
          { fallDelay: Math.max(0.24, 0.36 - difficulty * 0.1) }
        ),
        makePlatform(
          `${prefix}_s1`,
          cursorX + startW + 30 + segA + 55 + segB + 55 + segC + 60,
          deckY,
          endW,
          VIRTUAL_HEIGHT - deckY,
          'solid'
        )
      );
      hazards.push(
        makeHazard(
          `${prefix}_saw`,
          cursorX + startW + 30 + segA + 70,
          deckY - 62,
          38,
          38,
          'sawblade',
          {
            moveAxis: 'x',
            moveRange: 65,
            moveSpeed: 2.0 * speedScale,
            phase: rng.range(0, Math.PI * 2),
          }
        )
      );
      return {
        nextX: cursorX + startW + 30 + segA + 55 + segB + 55 + segC + 60 + endW,
        nextY: deckY,
      };
    }

    case 'double_decker': {
      const entryW = 100;
      const bW = 70;
      const laneW = 240;
      const exitW = 115;
      const highY = Math.max(210, cursorY - 135);
      platforms.push(
        makePlatform(`${prefix}_s0`, cursorX, cursorY, entryW, VIRTUAL_HEIGHT - cursorY, 'solid'),
        makePlatform(`${prefix}_b`, cursorX + entryW, cursorY + 4, bW, VIRTUAL_HEIGHT - cursorY, 'bounce', {
          bounceForce: -820,
        }),
        // Low risky lane
        makePlatform(
          `${prefix}_low`,
          cursorX + entryW + bW + 10,
          cursorY,
          laneW,
          VIRTUAL_HEIGHT - cursorY,
          'solid'
        ),
        // High fast lane
        makePlatform(
          `${prefix}_hi`,
          cursorX + entryW + bW + 40,
          highY,
          laneW - 35,
          26,
          'solid'
        ),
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
        makeHazard(
          `${prefix}_lpop1`,
          cursorX + entryW + bW + 75,
          cursorY - 26,
          44,
          26,
          'pop_spike',
          { dir: 'up', triggerDist: 80 }
        ),
        makeHazard(
          `${prefix}_lpop2`,
          cursorX + entryW + bW + 170,
          cursorY - 26,
          44,
          26,
          'pop_spike',
          { dir: 'up', triggerDist: 80 }
        ),
        makeHazard(
          `${prefix}_hsaw`,
          cursorX + entryW + bW + 135,
          highY - 22,
          36,
          36,
          'sawblade',
          {
            moveAxis: 'y',
            moveRange: 34,
            moveSpeed: 2.1 * speedScale,
            phase: rng.range(0, Math.PI * 2),
          }
        )
      );
      return { nextX: cursorX + entryW + bW + 10 + laneW + 65 + exitW, nextY: cursorY };
    }

    case 'elevator_shaft': {
      const startW = 95;
      const liftW = 90;
      const topY = Math.max(230, cursorY - 105);
      const endW = 140;
      platforms.push(
        makePlatform(`${prefix}_s0`, cursorX, cursorY, startW, VIRTUAL_HEIGHT - cursorY, 'solid'),
        makePlatform(`${prefix}_lift`, cursorX + startW + 60, cursorY - 45, liftW, 26, 'moving', {
          moveAxis: 'y',
          moveRange: 58,
          moveSpeed: 1.85 * speedScale,
          phase: rng.range(0, Math.PI),
        }),
        makePlatform(
          `${prefix}_top`,
          cursorX + startW + 60 + liftW + 65,
          topY,
          endW,
          VIRTUAL_HEIGHT - topY,
          'solid'
        )
      );
      hazards.push(
        makeHazard(
          `${prefix}_saw`,
          cursorX + startW + 60 + liftW + 14,
          topY - 42,
          38,
          38,
          'sawblade',
          {
            moveAxis: 'y',
            moveRange: 36,
            moveSpeed: 2.0 * speedScale,
            phase: rng.range(0, Math.PI * 2),
          }
        )
      );
      if (difficulty > 0.2) {
        hazards.push(
          makeHazard(
            `${prefix}_pop`,
            cursorX + startW + 60 + liftW + 115,
            topY - 24,
            40,
            24,
            'pop_spike',
            { dir: 'up', triggerDist: 75 }
          )
        );
      }
      return { nextX: cursorX + startW + 60 + liftW + 65 + endW, nextY: topY };
    }

    case 'ice_spring_combo': {
      const iceW = 190;
      const bW = 75;
      const highY = Math.max(225, cursorY - 110);
      const endW = 125;
      platforms.push(
        makePlatform(`${prefix}_ice`, cursorX, cursorY, iceW, VIRTUAL_HEIGHT - cursorY, 'ice'),
        makePlatform(
          `${prefix}_b`,
          cursorX + iceW,
          cursorY + 6,
          bW,
          VIRTUAL_HEIGHT - cursorY,
          'bounce',
          { bounceForce: -820 }
        ),
        makePlatform(
          `${prefix}_end`,
          cursorX + iceW + bW + 75,
          highY,
          endW,
          VIRTUAL_HEIGHT - highY,
          'solid'
        )
      );
      hazards.push(
        makeHazard(`${prefix}_sp`, cursorX + 85, cursorY - 22, 36, 22, 'spike', { dir: 'up' })
      );
      if (difficulty > 0.3) {
        hazards.push(
          makeHazard(
            `${prefix}_saw`,
            cursorX + iceW + bW + 30,
            highY + 12,
            36,
            36,
            'sawblade',
            {
              moveAxis: 'y',
              moveRange: 40,
              moveSpeed: 2.2 * speedScale,
              phase: rng.range(0, Math.PI * 2),
            }
          )
        );
      }
      return { nextX: cursorX + iceW + bW + 75 + endW, nextY: highY };
    }

    case 'collapsing_runway': {
      const entryW = 85;
      const slabW = 88;
      const slabCount = 4;
      const exitW = 115;
      const fallDelay = Math.max(0.11, 0.21 - difficulty * 0.08);
      platforms.push(
        makePlatform(`${prefix}_en`, cursorX, cursorY, entryW, VIRTUAL_HEIGHT - cursorY, 'solid')
      );
      for (let s = 0; s < slabCount; s++) {
        platforms.push(
          makePlatform(
            `${prefix}_t${s}`,
            cursorX + entryW + s * slabW,
            cursorY,
            slabW,
            VIRTUAL_HEIGHT - cursorY,
            'trapdoor',
            {
              triggerOnStep: true,
              fallDelay,
            }
          )
        );
      }
      const exitX = cursorX + entryW + slabCount * slabW;
      platforms.push(
        makePlatform(`${prefix}_ex`, exitX, cursorY, exitW, VIRTUAL_HEIGHT - cursorY, 'solid')
      );
      if (difficulty > 0.25) {
        hazards.push(
          makeHazard(`${prefix}_pop`, exitX + 45, cursorY - 24, 40, 24, 'pop_spike', {
            dir: 'up',
            triggerDist: 78 + difficulty * 22,
          })
        );
      }
      return { nextX: exitX + exitW, nextY: cursorY };
    }

    case 'crumble_steps':
    default: {
      const stepW = Math.max(66, Math.round(84 - difficulty * 16));
      const stepGap = Math.min(104, gap);
      const y1 = Math.max(260, Math.min(430, cursorY - 25));
      const y2 = Math.max(260, Math.min(430, y1 - 20));
      const endW = 115;
      const crumbleDelay = Math.max(0.22, 0.36 - difficulty * 0.12);
      platforms.push(
        makePlatform(`${prefix}_s0`, cursorX, cursorY, 85, VIRTUAL_HEIGHT - cursorY, 'solid'),
        makePlatform(`${prefix}_c1`, cursorX + 85 + stepGap, y1, stepW, 28, 'crumble', {
          fallDelay: crumbleDelay,
        }),
        makePlatform(
          `${prefix}_c2`,
          cursorX + 85 + stepGap + stepW + stepGap,
          y2,
          stepW,
          28,
          'crumble',
          { fallDelay: crumbleDelay }
        ),
        makePlatform(
          `${prefix}_s1`,
          cursorX + 85 + (stepGap + stepW) * 2 + stepGap,
          y2,
          endW,
          VIRTUAL_HEIGHT - y2,
          'solid'
        )
      );
      if (difficulty > 0.35) {
        hazards.push(
          makeHazard(
            `${prefix}_pop`,
            cursorX + 85 + (stepGap + stepW) * 2 + stepGap + 35,
            y2 - 24,
            40,
            24,
            'pop_spike',
            { dir: 'up', triggerDist: 75 }
          )
        );
      }
      return {
        nextX: cursorX + 85 + (stepGap + stepW) * 2 + stepGap + endW,
        nextY: y2,
      };
    }
  }
}

export function generateStage(stageNumber: number): StageData {
  const clamped = Math.max(1, Math.min(500, Math.floor(stageNumber)));
  if (clamped <= 10) {
    return buildTutorialStage(clamped);
  }

  const biome = getBiomeForStage(clamped);
  const seed = Math.imul(clamped, 2654435761) ^ 0x9e3779b9;
  const rng = createRng(seed);
  const difficulty = (clamped - 10) / 490; // 0..1

  // Longer multi-section stages scaling steadily from 5 up to 8 chunks
  const chunkCount =
    clamped <= 50 ? 5 : clamped <= 150 ? 6 : clamped <= 320 ? 7 : 8;
  const platforms: Platform[] = [];
  const hazards: Hazard[] = [];
  const gravityZones: GravityZone[] = [];
  const fakeGoals: GoalDoor[] = [];

  // Safe starting pad (>= 165px wide, zero hazards near spawn)
  const startY = GROUND_Y;
  const startPadW = 175;
  platforms.push(makePlatform('start_pad', 0, startY, startPadW, VIRTUAL_HEIGHT - startY, 'solid'));

  let cursorX = startPadW;
  let cursorY = startY;
  let lastType: ChunkType | null = null;

  for (let i = 0; i < chunkCount; i++) {
    const candidates = ALL_CHUNKS.filter((c) => c !== lastType);
    const chosen = rng.pick(candidates);
    lastType = chosen;

    // Small reachable gap before each chunk, scaling slightly with stage
    const entryGap = i === 0 ? 0 : rng.int(78, Math.round(108 + difficulty * 22));
    cursorX += entryGap;
    if (i > 0) {
      cursorY = Math.max(270, Math.min(430, cursorY + rng.int(-45, 35)));
    }

    const res = appendChunk(
      chosen,
      i,
      cursorX,
      cursorY,
      difficulty,
      rng,
      platforms,
      hazards,
      gravityZones
    );
    cursorX = res.nextX;
    cursorY = res.nextY;
  }

  // Final landing pad with Goal Door + falling front floor + guard hurdle/spikes at higher stages
  const endGap = rng.int(75, Math.round(105 + difficulty * 20));
  const endY = Math.max(260, Math.min(430, cursorY + rng.int(-40, 30)));
  const endPadX = cursorX + endGap;
  const endPadW = 280;
  const hasFallingFloor = platforms.some(
    (p) => p.kind === 'trapdoor' || p.kind === 'crumble'
  );
  const useEndTrap = !hasFallingFloor || (clamped >= 15 && rng.chance(0.45));
  if (useEndTrap) {
    const trapW = 75;
    platforms.push(
      makePlatform('end_trap', endPadX, endY, trapW, VIRTUAL_HEIGHT - endY, 'trapdoor', {
        triggerOnStep: true,
        fallDelay: Math.max(0.09, 0.15 - difficulty * 0.05),
      }),
      makePlatform(
        'end_pad',
        endPadX + trapW,
        endY,
        endPadW - trapW,
        VIRTUAL_HEIGHT - endY,
        'solid'
      )
    );
  } else {
    platforms.push(
      makePlatform('end_pad', endPadX, endY, endPadW, VIRTUAL_HEIGHT - endY, 'solid')
    );
  }

  if (clamped >= 20) {
    hazards.push(
      makeHazard('end_guard', endPadX + 95, endY - 24, 42, 24, 'pop_spike', {
        dir: 'up',
        triggerDist: 75 + difficulty * 25,
      })
    );
  }
  if (clamped >= 120) {
    platforms.push(
      makePlatform('end_hurdle', endPadX + 145, endY - 42, 40, 42, 'solid')
    );
  }

  // Prank door chance increases in later biomes, while remaining fair
  const isRunaway = rng.chance(0.32 + difficulty * 0.25);
  const doorX = endPadX + endPadW - 88;
  const doorY = endY - DOOR_H;
  const goal = makeDoor(doorX, doorY, {
    isRunaway,
    runawayTriggerDist: 105,
    runawayTargetX: endPadX + (useEndTrap ? 82 : 16),
    runawayTargetY: doorY,
  });

  // Occasional decoy fake door earlier on a solid platform
  if (rng.chance(0.35) && platforms.length > 4) {
    const decoyPlat = platforms[Math.floor(platforms.length * 0.55)];
    if (decoyPlat.kind === 'solid' && decoyPlat.w >= 110) {
      fakeGoals.push(
        makeDoor(decoyPlat.x + decoyPlat.w * 0.5 - DOOR_W * 0.5, decoyPlat.y - DOOR_H, {
          isFake: true,
          isRunaway: true,
          runawayTriggerDist: 80,
          runawayTargetX: Math.max(20, decoyPlat.x - 160),
          runawayTargetY: decoyPlat.y - DOOR_H,
        })
      );
    }
  }

  const worldWidth = Math.max(VIEW_WIDTH, endPadX + endPadW + 40);
  const title = PRANK_TITLES[(clamped - 11) % PRANK_TITLES.length];
  const subtitle = `${biome.name} · Sector ${((clamped - 1) % 100) + 1}`;

  return {
    stageNumber: clamped,
    title,
    subtitle,
    biome,
    worldWidth,
    worldHeight: VIRTUAL_HEIGHT,
    spawn: { x: 56, y: startY - PLAYER_H },
    platforms,
    hazards,
    gravityZones,
    goal,
    fakeGoals,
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

  // Ensure no active hazard overlaps spawn
  for (const h of stage.hazards) {
    const overlapX = stage.spawn.x < h.x + h.w && stage.spawn.x + PLAYER_W > h.x;
    const overlapY = stage.spawn.y < h.y + h.h && stage.spawn.y + PLAYER_H > h.y;
    if (overlapX && overlapY) {
      return { valid: false, reason: `Hazard ${h.id} overlaps spawn` };
    }
  }

  // Verify no NaN coordinates and goal rests inside world bounds
  if (
    Number.isNaN(stage.goal.x) ||
    Number.isNaN(stage.goal.y) ||
    stage.goal.x < 0 ||
    stage.goal.x + stage.goal.w > stage.worldWidth
  ) {
    return { valid: false, reason: 'Goal out of world bounds' };
  }

  // Check horizontal progression spans across solid/usable platforms
  const usable = [...stage.platforms]
    .filter((p) => p.kind !== 'fake_floor')
    .sort((a, b) => a.x - b.x);
  let maxReachX = usable[0].x + usable[0].w;
  for (let i = 1; i < usable.length; i++) {
    const p = usable[i];
    const extraSpan = p.moveAxis === 'x' && p.moveRange ? p.moveRange : 0;
    const gap = p.x - extraSpan - maxReachX;
    if (gap > 155) {
      return { valid: false, reason: `Unreachable horizontal gap ${gap}px at ${p.id}` };
    }
    maxReachX = Math.max(maxReachX, p.x + p.w + extraSpan);
  }

  return { valid: true };
}
