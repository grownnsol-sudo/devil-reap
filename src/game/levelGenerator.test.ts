import test from 'node:test';
import assert from 'node:assert/strict';
import { CHAPTERS, getChapterConfig, TOTAL_STAGES } from './biomes';
import { generateStage, validateStageReachability } from './levelGenerator';
import {
  calculateStarRating,
  createDefaultSaveData,
  getChapterProgressList,
  getNextChapterLockInfo,
  getTotalStars,
  isChapterUnlocked,
  isStageUnlocked,
  recordStageClear,
  recordStageDeath,
  unlockNextViaSkip,
} from './storage';

test('all 60 stages across 6 chapters generate deterministically and pass reachability checks', () => {
  assert.equal(CHAPTERS.length, 6);
  assert.equal(TOTAL_STAGES, 60);

  for (let s = 1; s <= TOTAL_STAGES; s++) {
    const stageA = generateStage(s);
    const stageB = generateStage(s);

    assert.equal(stageA.stageNumber, s);
    assert.equal(stageA.platforms.length, stageB.platforms.length);
    assert.equal(stageA.hazards.length, stageB.hazards.length);
    assert.equal(stageA.windZones.length, stageB.windZones.length);
    assert.equal(stageA.goal.x, stageB.goal.x);
    assert.equal(stageA.goal.y, stageB.goal.y);

    const check = validateStageReachability(stageA);
    assert.equal(check.valid, true, `Stage ${s} failed: ${check.reason ?? 'unknown'}`);
  }
});

test('every chapter has 10 stages with genuinely distinct concept & signature hurdles', () => {
  const ch1 = generateStage(1); // Storm City: buildings + rain + trapdoor
  assert.equal(ch1.biome.id, 'city_rain');
  assert.ok(ch1.platforms.some((p) => p.kind === 'trapdoor'));
  assert.equal(ch1.windZones.length, 0);

  const ch2 = generateStage(11); // Sunlit Peaks: mountains + sunlight + wind zones
  assert.equal(ch2.biome.id, 'alpine_wind');
  assert.ok(ch2.windZones.length >= 1, 'Chapter 2 should feature wind zones');

  const ch3 = generateStage(21); // Sunbaked Dunes: desert + quicksand
  assert.equal(ch3.biome.id, 'desert_sands');
  assert.ok(ch3.platforms.some((p) => p.kind === 'quicksand'), 'Chapter 3 should feature quicksand');

  const ch4 = generateStage(31); // Frozen Glacier: aurora + slippery ice + frost critters
  assert.equal(ch4.biome.id, 'glacier_ice');
  assert.ok(ch4.platforms.some((p) => p.kind === 'ice'), 'Chapter 4 should feature slippery ice ledges');

  for (let s = 1; s <= TOTAL_STAGES; s++) {
    const st = generateStage(s);
    const hasDropNails = st.hazards.some((h) => h.kind === 'ceiling_spike' || h.kind === 'icicle');
    assert.equal(hasDropNails, false, `Stage ${s} should contain zero drop-nail hazards`);
  }

  const ch5 = generateStage(41); // Molten Caldera: volcano + timed geysers
  assert.equal(ch5.biome.id, 'volcano_lava');
  assert.ok(ch5.hazards.some((h) => h.kind === 'geyser'), 'Chapter 5 should feature flame geysers');

  const ch6 = generateStage(51); // Orbital Station: space + reverse gravity
  assert.equal(ch6.biome.id, 'orbital_space');
  assert.ok(ch6.gravityZones.length >= 1, 'Chapter 6 should feature reverse gravity zones');
});

test('chapter-wise star gating unlocks next chapter only when required stars are earned', () => {
  let save = createDefaultSaveData();
  assert.equal(isChapterUnlocked(save, 1), true);
  assert.equal(isChapterUnlocked(save, 2), false);
  assert.equal(isStageUnlocked(save, 11), false);

  // Beat all 10 stages of Chapter 1 with 3+ deaths each -> 10 stars total (< 12 required for Ch 2)
  for (let s = 1; s <= 10; s++) {
    save = recordStageDeath(save, s);
    save = recordStageDeath(save, s);
    save = recordStageDeath(save, s);
    save = recordStageClear(save, s, 3, 5000).save;
  }
  assert.equal(getTotalStars(save), 10);
  assert.equal(isChapterUnlocked(save, 2), false);
  const lockInfo = getNextChapterLockInfo(save, 10);
  assert.ok(lockInfo);
  assert.equal(lockInfo.locked, true);
  assert.equal(lockInfo.requiredStars, getChapterConfig(2).requiredStars);

  // Replay Stage 1 with 0 deaths (improves 1★ -> 3★, total becomes 12★!) -> Chapter 2 unlocks!
  save = recordStageClear(save, 1, 0, 3100).save;
  assert.equal(getTotalStars(save), 12);
  assert.equal(isChapterUnlocked(save, 2), true);
  assert.equal(isStageUnlocked(save, 11), true);

  const progress = getChapterProgressList(save);
  assert.equal(progress[0].stagesCleared, 10);
  assert.equal(progress[1].unlocked, true);

  const skipped = unlockNextViaSkip(save, 11);
  assert.equal(isStageUnlocked(skipped, 12), true);
  assert.equal(calculateStarRating(0), 3);
  assert.equal(calculateStarRating(2), 2);
  assert.equal(calculateStarRating(3), 1);
});

test('stages scale progressively from easy Stage 1 to harder Stage 10 with Mario coins, ? blocks, and critters', () => {
  const easy = generateStage(1);
  const mid = generateStage(5);
  const hard = generateStage(10);

  assert.ok(easy.worldWidth < mid.worldWidth && mid.worldWidth <= hard.worldWidth);
  assert.ok(easy.coins.length >= 6, 'Stage 1 should feature guiding coin arcs');
  assert.ok(
    easy.platforms.some((p) => p.kind === 'mystery'),
    'Stage 1 should include Mario-style ? mystery block'
  );
  assert.ok(
    easy.platforms.some((p) => p.kind === 'brick'),
    'Stage 1 should include Mario-style breakable brick blocks'
  );
  assert.ok(
    easy.platforms.some((p) => p.kind === 'mystery' && p.mysteryReward === 'mushroom'),
    'Stage 1 should include a Super Mushroom ? block'
  );
  assert.ok(
    easy.critters.some((c) => c.critterKind === 'shell'),
    'Stage 1 should include a kickable shell trooper'
  );
  assert.ok(easy.critters.length >= 1, 'Early stage should include stompable critter');
  assert.equal(easy.goal.isRunaway, false, 'Stage 1 should not ambush player with runaway door');
});

test('stages 1 to 10 in each chapter have distinct layouts and reachable vertical steps', () => {
  const ch1Stages = Array.from({ length: 10 }, (_, idx) => generateStage(idx + 1));

  // Verify Stage 2 climbs skyward, Stage 3 has floating islands, Stage 4 splits high/low routes,
  // Stage 5 drops to deep valley + bounce tower, Stage 6 & 9 vary start elevations
  const minY = (st: ReturnType<typeof generateStage>) =>
    Math.min(...st.platforms.filter((p) => p.kind !== 'mystery' && p.kind !== 'brick').map((p) => p.y));

  assert.ok(minY(ch1Stages[1]) <= 260, 'Stage 2 should climb to a high sky staircase');
  assert.ok(
    ch1Stages[2].platforms.some((p) => p.h <= 30 && p.kind !== 'moving' && p.kind !== 'mystery' && p.kind !== 'brick'),
    'Stage 3 should feature open-abyss floating sky islands'
  );
  assert.ok(
    ch1Stages[3].platforms.filter((p) => p.kind === 'mystery').length >= 2,
    'Stage 4 should feature dual-route mystery blocks'
  );
  assert.ok(
    ch1Stages[4].platforms.some((p) => p.kind === 'bounce' && p.y >= 440),
    'Stage 5 should feature a deep valley bounce tower'
  );
  assert.ok(
    ch1Stages.some((st) => st.spawn.y < ch1Stages[0].spawn.y),
    'Chapter 1 should vary start elevations across stages'
  );
  assert.ok(
    ch1Stages[6].platforms.filter((p) => p.kind === 'moving').length >= 2,
    'Stage 7 should feature suspended moving skyway decks'
  );

  // Verify big stages, warp pipes, midway checkpoints, and bonus rooms on all 60 stages
  for (let s = 1; s <= TOTAL_STAGES; s++) {
    const st = generateStage(s);
    assert.ok(st.worldWidth >= 1900, `Stage ${s} should be a big stage (>= 1900px), got ${st.worldWidth}`);
    assert.ok(st.checkpoint, `Stage ${s} should include a midway checkpoint`);
    const entryPipe = st.pipes.find((p) => p.kind === 'entry');
    assert.ok(entryPipe && entryPipe.destX !== undefined && entryPipe.destY !== undefined, `Stage ${s} needs entry pipe`);
    assert.ok(st.bonusRoom && st.bonusRoom.coins.length >= 10, `Stage ${s} needs coin-packed bonus room`);
    assert.ok(st.bonusRoom.pipes.some((p) => p.kind === 'exit'), `Stage ${s} bonus room needs exit pipe`);

    // Check vertical step reachability on platforms
    const usable = [...st.platforms]
      .filter((p) => p.kind !== 'fake_floor' && p.kind !== 'mystery' && p.kind !== 'brick')
      .sort((a, b) => a.x - b.x);
    let lowestYSoFar = usable[0].y;
    for (let i = 1; i < usable.length; i++) {
      const p = usable[i];
      const vertRange = p.moveAxis === 'y' && p.moveRange ? p.moveRange : 0;
      const effectiveTopY = p.y + vertRange;
      const rise = lowestYSoFar - effectiveTopY;
      const assisted =
        st.gravityZones.some((g) => g.x <= p.x + p.w && g.x + g.w >= p.x - 160) ||
        st.windZones.some((w) => w.forceY < -80 && w.x <= p.x && w.x + w.w >= p.x - 120) ||
        usable.some((u) => u.kind === 'bounce' && u.x <= p.x && p.x - (u.x + u.w) <= 180) ||
        usable.some((u) => u.id.startsWith('arch_s') && u.y < p.y + 92 && u.x <= p.x && p.x - (u.x + u.w) <= 155);
      // Normal jump peak is ~104px; any unassisted upward climb should remain <= 92px
      assert.ok(
        assisted || rise <= 92,
        `Stage ${s} platform ${p.id} rises ${rise}px from ${lowestYSoFar} to ${effectiveTopY} without bounce/wind/gravity`
      );
      lowestYSoFar = p.y - vertRange;
    }
  }
});
