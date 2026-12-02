import test from 'node:test';
import assert from 'node:assert/strict';
import { getBiomeForStage } from './biomes';
import { generateStage, validateStageReachability } from './levelGenerator';
import {
  calculateStarRating,
  createDefaultSaveData,
  recordStageClear,
  recordStageDeath,
  unlockNextViaSkip,
} from './storage';

test('all 500 stages generate deterministically and pass reachability checks', () => {
  for (let s = 1; s <= 500; s++) {
    const stageA = generateStage(s);
    const stageB = generateStage(s);

    assert.equal(stageA.stageNumber, s);
    assert.equal(stageA.platforms.length, stageB.platforms.length);
    assert.equal(stageA.hazards.length, stageB.hazards.length);
    assert.equal(stageA.goal.x, stageB.goal.x);
    assert.equal(stageA.goal.y, stageB.goal.y);

    const check = validateStageReachability(stageA);
    assert.equal(check.valid, true, `Stage ${s} failed: ${check.reason ?? 'unknown'}`);
  }
});

test('biomes partition cleanly across 500 stages (100 each)', () => {
  assert.equal(getBiomeForStage(1).id, 'construction');
  assert.equal(getBiomeForStage(100).id, 'construction');
  assert.equal(getBiomeForStage(101).id, 'factory');
  assert.equal(getBiomeForStage(200).id, 'factory');
  assert.equal(getBiomeForStage(201).id, 'cryo');
  assert.equal(getBiomeForStage(300).id, 'cryo');
  assert.equal(getBiomeForStage(301).id, 'foundry');
  assert.equal(getBiomeForStage(400).id, 'foundry');
  assert.equal(getBiomeForStage(401).id, 'orbital');
  assert.equal(getBiomeForStage(500).id, 'orbital');
});

test('star rating and save progression update cleanly', () => {
  assert.equal(calculateStarRating(0), 3);
  assert.equal(calculateStarRating(1), 2);
  assert.equal(calculateStarRating(2), 2);
  assert.equal(calculateStarRating(3), 1);
  assert.equal(calculateStarRating(12), 1);

  let save = createDefaultSaveData();
  save = recordStageDeath(save, 1);
  save = recordStageDeath(save, 1);
  assert.equal(save.totalDeaths, 2);
  assert.equal(save.stageStats[1].deaths, 2);

  const cleared = recordStageClear(save, 1, 2, 4200);
  assert.equal(cleared.stars, 2);
  assert.equal(cleared.isNewBest, true);
  assert.equal(cleared.save.highestUnlocked, 2);

  const skipped = unlockNextViaSkip(cleared.save, 2);
  assert.equal(skipped.highestUnlocked, 3);
});

test('hurdles, stage length, and hazard density scale progressively stage by stage', () => {
  for (let s = 1; s <= 10; s++) {
    const st = generateStage(s);
    assert.ok(st.worldWidth >= 1600, `Expected tutorial stage ${s} worldWidth >= 1600, got ${st.worldWidth}`);
  }
  for (let s = 51; s <= 500; s += 50) {
    const st = generateStage(s);
    assert.ok(st.worldWidth >= 2100, `Expected stage ${s} worldWidth >= 2100, got ${st.worldWidth}`);
  }

  const avgComplexity = (from: number, to: number) => {
    let sum = 0;
    for (let s = from; s <= to; s++) {
      const st = generateStage(s);
      sum += st.platforms.length + st.hazards.length * 2;
    }
    return sum / (to - from + 1);
  };

  const b1 = avgComplexity(1, 10);
  const b2 = avgComplexity(11, 50);
  const b3 = avgComplexity(51, 150);
  const b4 = avgComplexity(151, 320);
  const b5 = avgComplexity(321, 500);

  assert.ok(b1 < b2, `Expected 1-10 (${b1}) < 11-50 (${b2})`);
  assert.ok(b2 < b3, `Expected 11-50 (${b2}) < 51-150 (${b3})`);
  assert.ok(b3 < b4, `Expected 51-150 (${b3}) < 151-320 (${b4})`);
  assert.ok(b4 < b5, `Expected 151-320 (${b4}) < 321-500 (${b5})`);
});

test('computeViewportLayout adapts cleanly to portrait, landscape mobile, and desktop', async () => {
  const { computeViewportLayout } = await import('./renderer');
  const portrait = computeViewportLayout(390, 844);
  assert.ok(portrait.visibleWorldW >= 500 && portrait.visibleWorldW <= 540);
  assert.ok(portrait.scale >= 0.7);
  assert.equal(portrait.offsetX, 0);

  const landscapeMobile = computeViewportLayout(844, 390);
  assert.equal(landscapeMobile.visibleWorldW, 960);
  assert.ok(landscapeMobile.scale > 0.7);

  const desktop = computeViewportLayout(1440, 900);
  assert.equal(desktop.scale, 1.5);
  assert.equal(desktop.visibleWorldW, 960);
});

test('all stages include falling floor sections with step triggers on ground traps', () => {
  const stage1 = generateStage(1);
  const groundTrap = stage1.platforms.find((p) => p.kind === 'trapdoor');
  assert.ok(groundTrap, 'Stage 1 should include a falling floor trapdoor');
  assert.equal(groundTrap.triggerOnStep, true);
  assert.equal(groundTrap.h, 120);

  for (let s = 1; s <= 500; s++) {
    const st = generateStage(s);
    const hasFalling = st.platforms.some(
      (p) => p.kind === 'trapdoor' || p.kind === 'crumble'
    );
    assert.equal(hasFalling, true, `Stage ${s} should include at least one falling floor`);
  }
});

