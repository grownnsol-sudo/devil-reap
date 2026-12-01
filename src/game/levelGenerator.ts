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

const GROUND_Y = 420;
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
  let worldWidth = 960;

  switch (stageNumber) {
    case 1: {
      title = 'First Step';
      subtitle = 'Jump the hidden drop and clear the steel hurdle.';
      platforms.push(
        makePlatform('s1_p1', 0, GROUND_Y, 340, 120, 'solid'),
        makePlatform('s1_trap', 340, GROUND_Y, 120, 32, 'trapdoor', {
          triggerDist: 85,
          fallDelay: 0.08,
        }),
        makePlatform('s1_p2', 460, GROUND_Y, 500, 120, 'solid'),
        makePlatform('s1_hurdle', 625, GROUND_Y - 46, 70, 46, 'solid')
      );
      hazards.push(
        makeHazard('s1_sp', 575, GROUND_Y - 22, 38, 22, 'spike', { dir: 'up' })
      );
      goal = makeDoor(830, GROUND_Y - DOOR_H);
      break;
    }
    case 2: {
      title = 'Ceiling Check';
      subtitle = 'Hurdle the beam, bait the ceiling, watch your step.';
      platforms.push(
        makePlatform('s2_p1', 0, GROUND_Y, 960, 120, 'solid'),
        makePlatform('s2_step', 215, GROUND_Y - 44, 64, 44, 'solid'),
        makePlatform('s2_roof', 350, 130, 190, 32, 'solid')
      );
      hazards.push(
        makeHazard('s2_ceil', 365, 162, 160, 30, 'ceiling_spike', {
          dir: 'down',
          triggerDist: 95,
        }),
        makeHazard('s2_pop', 640, GROUND_Y - 26, 48, 26, 'pop_spike', {
          dir: 'up',
          triggerDist: 80,
        })
      );
      goal = makeDoor(830, GROUND_Y - DOOR_H);
      break;
    }
    case 3: {
      title = 'Cold Feet';
      subtitle = 'The exit door has stage fright—and obstacles.';
      platforms.push(
        makePlatform('s3_p1', 0, GROUND_Y, 360, 120, 'solid'),
        makePlatform('s3_p2', 450, GROUND_Y, 510, 120, 'solid'),
        makePlatform('s3_hurdle', 575, GROUND_Y - 48, 65, 48, 'solid')
      );
      hazards.push(
        makeHazard('s3_sp1', 250, GROUND_Y - 22, 38, 22, 'spike', { dir: 'up' }),
        makeHazard('s3_sp2', 665, GROUND_Y - 22, 42, 22, 'spike', { dir: 'up' })
      );
      goal = makeDoor(820, GROUND_Y - DOOR_H, {
        isRunaway: true,
        runawayTriggerDist: 120,
        runawayTargetX: 160,
        runawayTargetY: GROUND_Y - DOOR_H,
      });
      break;
    }
    case 4: {
      title = 'Illusion Bridge';
      subtitle = 'Not every girder holds weight.';
      platforms.push(
        makePlatform('s4_p1', 0, GROUND_Y, 270, 120, 'solid'),
        makePlatform('s4_fake', 270, 355, 150, 26, 'fake_floor'),
        makePlatform('s4_low', 310, 455, 130, 85, 'bounce', { bounceForce: -780 }),
        makePlatform('s4_mid', 480, 355, 150, 26, 'solid'),
        makePlatform('s4_end', 700, GROUND_Y, 260, 120, 'solid')
      );
      hazards.push(
        makeHazard('s4_saw', 535, 333, 38, 38, 'sawblade', {
          moveAxis: 'x',
          moveRange: 45,
          moveSpeed: 2.0,
        })
      );
      goal = makeDoor(835, GROUND_Y - DOOR_H);
      break;
    }
    case 5: {
      title = 'Pop Quiz';
      subtitle = 'Hidden floor spikes love surprise guests.';
      platforms.push(
        makePlatform('s5_p1', 0, GROUND_Y, 285, 120, 'solid'),
        makePlatform('s5_p2', 375, GROUND_Y, 275, 120, 'solid'),
        makePlatform('s5_step', 650, GROUND_Y - 46, 70, 46, 'solid'),
        makePlatform('s5_p3', 720, GROUND_Y, 240, 120, 'solid')
      );
      hazards.push(
        makeHazard('s5_pop1', 415, GROUND_Y - 26, 48, 26, 'pop_spike', {
          dir: 'up',
          triggerDist: 85,
        }),
        makeHazard('s5_pop2', 505, GROUND_Y - 26, 48, 26, 'pop_spike', {
          dir: 'up',
          triggerDist: 85,
        }),
        makeHazard('s5_pop3', 590, GROUND_Y - 26, 44, 26, 'pop_spike', {
          dir: 'up',
          triggerDist: 80,
        })
      );
      goal = makeDoor(835, GROUND_Y - DOOR_H);
      break;
    }
    case 6: {
      title = 'Upside Down Day';
      subtitle = 'Gravity is just a suggestion.';
      platforms.push(
        makePlatform('s6_start', 0, GROUND_Y, 260, 120, 'solid'),
        makePlatform('s6_ceil', 260, 110, 410, 34, 'solid'),
        makePlatform('s6_ceil_trap', 430, 110, 90, 34, 'trapdoor', {
          triggerDist: 75,
          fallDelay: 0.1,
        }),
        makePlatform('s6_end', 690, GROUND_Y, 270, 120, 'solid')
      );
      hazards.push(
        makeHazard('s6_csp', 330, 144, 46, 24, 'spike', { dir: 'down' }),
        makeHazard('s6_pop', 735, GROUND_Y - 26, 44, 26, 'pop_spike', {
          dir: 'up',
          triggerDist: 75,
        })
      );
      gravityZones.push({
        id: 's6_gz',
        x: 250,
        y: 90,
        w: 420,
        h: 360,
        gravityScale: -1,
      });
      goal = makeDoor(840, GROUND_Y - DOOR_H);
      break;
    }
    case 7: {
      title = 'Black Ice';
      subtitle = 'Mind your momentum near spinning steel.';
      platforms.push(
        makePlatform('s7_p1', 0, GROUND_Y, 220, 120, 'solid'),
        makePlatform('s7_ice', 220, GROUND_Y, 450, 120, 'ice'),
        makePlatform('s7_end', 670, GROUND_Y, 290, 120, 'solid')
      );
      hazards.push(
        makeHazard('s7_sp', 285, GROUND_Y - 22, 40, 22, 'spike', { dir: 'up' }),
        makeHazard('s7_saw', 465, GROUND_Y - 22, 44, 44, 'sawblade', {
          moveAxis: 'x',
          moveRange: 105,
          moveSpeed: 2.35,
        })
      );
      goal = makeDoor(835, GROUND_Y - DOOR_H);
      break;
    }
    case 8: {
      title = 'Spring Loaded';
      subtitle = 'Look before you launch.';
      platforms.push(
        makePlatform('s8_p1', 0, GROUND_Y, 250, 120, 'solid'),
        makePlatform('s8_bounce', 250, GROUND_Y, 100, 120, 'bounce', {
          bounceForce: -830,
        }),
        makePlatform('s8_roof', 235, 100, 150, 28, 'solid'),
        makePlatform('s8_high', 430, 270, 220, 30, 'solid'),
        makePlatform('s8_end', 720, GROUND_Y, 240, 120, 'solid')
      );
      hazards.push(
        makeHazard('s8_ceil', 255, 128, 100, 28, 'ceiling_spike', {
          dir: 'down',
          triggerDist: 160,
        }),
        makeHazard('s8_sp', 515, 244, 46, 26, 'spike', { dir: 'up' }),
        makeHazard('s8_pop', 750, GROUND_Y - 26, 44, 26, 'pop_spike', {
          dir: 'up',
          triggerDist: 75,
        })
      );
      goal = makeDoor(845, GROUND_Y - DOOR_H);
      break;
    }
    case 9: {
      title = 'The Fakeout';
      subtitle = 'Look closely. One door is a decoy.';
      platforms.push(
        makePlatform('s9_p1', 0, GROUND_Y, 360, 120, 'solid'),
        makePlatform('s9_mid', 440, 355, 160, 28, 'solid'),
        makePlatform('s9_high', 660, 295, 290, 245, 'solid'),
        makePlatform('s9_trap', 500, 355, 65, 28, 'trapdoor', {
          triggerDist: 70,
          fallDelay: 0.08,
        })
      );
      hazards.push(
        makeHazard('s9_saw', 735, 275, 38, 38, 'sawblade', {
          moveAxis: 'x',
          moveRange: 48,
          moveSpeed: 2.1,
        })
      );
      fakeGoals.push(
        makeDoor(270, GROUND_Y - DOOR_H, {
          isFake: true,
          isRunaway: true,
          runawayTriggerDist: 85,
          runawayTargetX: 30,
          runawayTargetY: GROUND_Y - DOOR_H,
        })
      );
      goal = makeDoor(845, 295 - DOOR_H);
      break;
    }
    case 10:
    default: {
      title = "Devil's Diploma";
      subtitle = 'Everything you learned, all at once.';
      worldWidth = 1220;
      platforms.push(
        makePlatform('s10_p1', 0, GROUND_Y, 210, 120, 'solid'),
        makePlatform('s10_t1', 210, GROUND_Y, 90, 32, 'trapdoor', {
          triggerDist: 85,
          fallDelay: 0.07,
        }),
        makePlatform('s10_p2', 370, GROUND_Y, 210, 120, 'solid'),
        makePlatform('s10_c1', 640, 370, 75, 28, 'crumble', { fallDelay: 0.34 }),
        makePlatform('s10_b', 765, GROUND_Y + 10, 95, 110, 'bounce', {
          bounceForce: -810,
        }),
        makePlatform('s10_hi', 915, 300, 305, 240, 'solid')
      );
      hazards.push(
        makeHazard('s10_pop', 450, GROUND_Y - 26, 52, 26, 'pop_spike', {
          dir: 'up',
          triggerDist: 85,
        }),
        makeHazard('s10_saw', 990, 280, 40, 40, 'sawblade', {
          moveAxis: 'x',
          moveRange: 60,
          moveSpeed: 2.45,
        })
      );
      goal = makeDoor(1120, 300 - DOOR_H, {
        isRunaway: true,
        runawayTriggerDist: 105,
        runawayTargetX: 930,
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
  | 'twin_saw_bounce';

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
      const nextY = Math.max(250, Math.min(430, cursorY + rng.int(-45, 35)));
      platforms.push(
        makePlatform(`${prefix}_a`, cursorX, cursorY, w1, VIRTUAL_HEIGHT - cursorY, 'solid'),
        makePlatform(`${prefix}_t`, cursorX + w1, cursorY, wTrap, 34, 'trapdoor', {
          triggerDist: 80,
          fallDelay: Math.max(0.04, 0.11 - difficulty * 0.06),
        }),
        makePlatform(
          `${prefix}_b`,
          cursorX + w1 + wTrap + 32,
          nextY,
          w2,
          VIRTUAL_HEIGHT - nextY,
          'solid'
        )
      );
      if (difficulty > 0.12) {
        hazards.push(
          makeHazard(`${prefix}_sp`, cursorX + w1 + wTrap + 75, nextY - 24, 38, 24, 'pop_spike', {
            dir: 'up',
            triggerDist: 75 + difficulty * 20,
          })
        );
      }
      return { nextX: cursorX + w1 + wTrap + 32 + w2, nextY };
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

  const chunkCount =
    clamped <= 60 ? 3 : clamped <= 180 ? 4 : clamped <= 340 ? 5 : 6;
  const platforms: Platform[] = [];
  const hazards: Hazard[] = [];
  const gravityZones: GravityZone[] = [];
  const fakeGoals: GoalDoor[] = [];

  // Safe starting pad (>= 160px wide, zero hazards near spawn)
  const startY = GROUND_Y;
  const startPadW = 165;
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

  // Final landing pad with Goal Door + optional guard hurdle at higher stages
  const endGap = rng.int(75, Math.round(105 + difficulty * 20));
  const endY = Math.max(260, Math.min(430, cursorY + rng.int(-40, 30)));
  const endPadX = cursorX + endGap;
  const endPadW = 250;
  platforms.push(
    makePlatform('end_pad', endPadX, endY, endPadW, VIRTUAL_HEIGHT - endY, 'solid')
  );

  if (clamped >= 25) {
    hazards.push(
      makeHazard('end_guard', endPadX + 75, endY - 24, 42, 24, 'pop_spike', {
        dir: 'up',
        triggerDist: 75 + difficulty * 25,
      })
    );
  }

  // Prank door chance increases in later biomes, while remaining fair
  const isRunaway = rng.chance(0.32 + difficulty * 0.25);
  const doorX = endPadX + endPadW - 88;
  const doorY = endY - DOOR_H;
  const goal = makeDoor(doorX, doorY, {
    isRunaway,
    runawayTriggerDist: 105,
    runawayTargetX: endPadX + 16,
    runawayTargetY: doorY,
  });

  // Occasional decoy fake door earlier on a solid platform
  if (rng.chance(0.25) && platforms.length > 3) {
    const decoyPlat = platforms[Math.floor(platforms.length / 2)];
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
