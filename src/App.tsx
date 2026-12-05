import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { LevelSelectModal } from './components/LevelSelectModal';
import { AdOverlay, PauseModal, StageClearModal } from './components/Modals';
import { TitleOverlay } from './components/TitleOverlay';
import { ActiveAdSession, AdManager } from './game/adManager';
import { SoundEngine } from './game/audio';
import { TOTAL_STAGES } from './game/biomes';
import { GameEngine } from './game/engine';
import {
  getNextChapterLockInfo,
  getTotalStars,
  loadSaveData,
  persistSaveData,
  recordStageClear,
  recordStageDeath,
  unlockNextViaSkip,
} from './game/storage';
import { GameState, HudSnapshot, SaveData } from './game/types';

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const [saveData, setSaveData] = useState<SaveData>(() => loadSaveData());
  const saveRef = useRef<SaveData>(saveData);
  saveRef.current = saveData;

  const totalStars = useMemo(() => getTotalStars(saveData), [saveData]);

  const [showLevelSelect, setShowLevelSelect] = useState(false);
  const [adSession, setAdSession] = useState<ActiveAdSession | null>(null);
  const [clearSummary, setClearSummary] = useState<{
    stageNumber: number;
    timeMs: number;
    deathsOnStage: number;
    stars: number;
    isNewBest: boolean;
  } | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(() => ({
    gameState: 'title',
    stageNumber: saveData.currentStage,
    chapterNumber: 1,
    stageInChapter: 1,
    stageCountInChapter: 10,
    stageTitle: 'First Drop',
    biomeName: 'Storm City',
    biomeId: 'city_rain',
    stageDeaths: 0,
    totalDeaths: saveData.totalDeaths,
    totalStars: getTotalStars(saveData),
    coinsCollected: 0,
    totalCoins: 0,
    score: 0,
    isSuper: false,
    elapsedMs: 0,
    trapRadarActive: false,
    skipHighlighted: false,
    inBonusRoom: false,
    bonusRoomTitle: null,
    onEntryPipe: false,
    checkpointReached: false,
    nextChapterRequiredStars: 12,
    lastClearStats: null,
  }));

  const gameStateRef = useRef<GameState>(hud.gameState);
  gameStateRef.current = hud.gameState;

  const showLevelSelectRef = useRef(showLevelSelect);
  showLevelSelectRef.current = showLevelSelect;

  const adSessionRef = useRef(adSession);
  adSessionRef.current = adSession;

  useEffect(() => {
    SoundEngine.setMusicEnabled(saveData.musicEnabled);
    SoundEngine.setSoundEnabled(saveData.soundEnabled);
  }, [saveData.musicEnabled, saveData.soundEnabled]);

  useEffect(() => {
    return AdManager.subscribe((session) => {
      setAdSession(session);
      if (session) {
        engineRef.current?.clearInputs();
      }
    });
  }, []);

  useEffect(() => {
    engineRef.current?.setModalOpen(showLevelSelect || adSession !== null);
  }, [showLevelSelect, adSession]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const initialSave = saveRef.current;
    const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const autostart = params?.get('autostart') === '1';
    const previewChapter = Number(params?.get('chapter') || 0);
    const startStageNum =
      previewChapter >= 1 && previewChapter <= 6
        ? (previewChapter - 1) * 10 + 1
        : initialSave.currentStage;

    const engine = new GameEngine(canvas, {
      onHudUpdate: (snapshot) => {
        setHud((prev) => ({
          ...snapshot,
          lastClearStats: prev.lastClearStats,
        }));
      },
      onStageDeath: (stageNumber) => {
        const nextSave = recordStageDeath(saveRef.current, stageNumber);
        setSaveData(nextSave);
      },
      onStageCleared: (stageNumber, deathsOnStage, timeMs) => {
        const result = recordStageClear(saveRef.current, stageNumber, deathsOnStage, timeMs);
        setSaveData(result.save);
        engineRef.current?.setProgressTotals(result.save.totalDeaths, getTotalStars(result.save));
        AdManager.markStageCompleted();
        AdManager.notifyGameplayStop();
        setClearSummary({
          stageNumber,
          timeMs,
          deathsOnStage,
          stars: result.stars,
          isNewBest: result.isNewBest,
        });
      },
    });

    engineRef.current = engine;
    engine.loadStage(startStageNum, initialSave.totalDeaths, getTotalStars(initialSave));
    engine.resize(window.innerWidth, window.innerHeight);

    if (autostart) {
      engine.setGameState('playing');
      AdManager.notifyGameplayStart();
    } else {
      engine.setGameState('title');
    }

    engine.startLoop();

    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      engine.resize(entry.contentRect.width, entry.contentRect.height);
    });
    ro.observe(document.documentElement);

    return () => {
      ro.disconnect();
      engine.stopLoop();
      engineRef.current = null;
    };
  }, []);

  const startStage = useCallback((stageNumber: number) => {
    const engine = engineRef.current;
    if (!engine) return;
    SoundEngine.unlock();
    SoundEngine.playClick();
    setClearSummary(null);
    setShowLevelSelect(false);
    const nextSave: SaveData = {
      ...saveRef.current,
      currentStage: stageNumber,
    };
    persistSaveData(nextSave);
    setSaveData(nextSave);

    engine.loadStage(stageNumber, nextSave.totalDeaths, getTotalStars(nextSave));
    engine.setGameState('playing');
    AdManager.notifyGameplayStart();
  }, []);

  const handleStartFromTitle = useCallback(() => {
    startStage(saveRef.current.currentStage);
  }, [startStage]);

  const handlePause = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (gameStateRef.current === 'playing') {
      SoundEngine.playClick();
      engine.setGameState('paused');
      AdManager.notifyGameplayStop();
    } else if (gameStateRef.current === 'paused') {
      SoundEngine.playClick();
      engine.setGameState('playing');
      AdManager.notifyGameplayStart();
    }
  }, []);

  const handleRestart = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    SoundEngine.playClick();
    setClearSummary(null);
    engine.restartStage();
    engine.setGameState('playing');
    AdManager.notifyGameplayStart();
  }, []);

  const handleToggleMusic = useCallback(() => {
    const nextMusic = !saveRef.current.musicEnabled;
    SoundEngine.unlock();
    SoundEngine.setMusicEnabled(nextMusic);
    SoundEngine.playClick();
    const nextSave: SaveData = {
      ...saveRef.current,
      musicEnabled: nextMusic,
      muted: !nextMusic && !saveRef.current.soundEnabled,
    };
    persistSaveData(nextSave);
    setSaveData(nextSave);
  }, []);

  const handleToggleSound = useCallback(() => {
    const nextSound = !saveRef.current.soundEnabled;
    SoundEngine.unlock();
    SoundEngine.setSoundEnabled(nextSound);
    if (nextSound) SoundEngine.playClick();
    const nextSave: SaveData = {
      ...saveRef.current,
      soundEnabled: nextSound,
      muted: !saveRef.current.musicEnabled && !nextSound,
    };
    persistSaveData(nextSave);
    setSaveData(nextSave);
  }, []);

  const handleNextStage = useCallback(() => {
    const current = clearSummary?.stageNumber ?? hud.stageNumber;
    const lockInfo = getNextChapterLockInfo(saveRef.current, current);
    if (lockInfo?.locked) {
      setShowLevelSelect(true);
      return;
    }
    const nextStageNum = Math.min(TOTAL_STAGES, current + 1);
    AdManager.showInterstitialIfDue(() => {
      startStage(nextStageNum);
    });
  }, [clearSummary, hud.stageNumber, startStage]);

  const handleWatchRadarAd = useCallback(() => {
    if (hud.trapRadarActive) return;
    SoundEngine.playClick();
    const engine = engineRef.current;
    const wasPlaying = gameStateRef.current === 'playing';
    if (wasPlaying) engine?.setGameState('paused');

    AdManager.showRewardedTrapRadar(() => {
      engine?.activateTrapRadar();
      if (wasPlaying) engine?.setGameState('playing');
    });
  }, [hud.trapRadarActive]);

  const handleWatchSkipAd = useCallback(() => {
    if (hud.stageNumber >= TOTAL_STAGES) return;
    SoundEngine.playClick();
    const engine = engineRef.current;
    const wasPlaying = gameStateRef.current === 'playing';
    if (wasPlaying) engine?.setGameState('paused');

    const currentStage = hud.stageNumber;
    AdManager.showRewardedSkipStage(() => {
      const updated = unlockNextViaSkip(saveRef.current, currentStage);
      setSaveData(updated);
      startStage(updated.currentStage);
    });
  }, [hud.stageNumber, startStage]);

  const handleFinishAd = useCallback((completed: boolean) => {
    AdManager.finishCurrentSimulatedAd(completed);
    if (!completed && gameStateRef.current === 'paused' && !showLevelSelectRef.current) {
      engineRef.current?.setGameState('playing');
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      SoundEngine.unlock();
      if (adSessionRef.current) return;

      if (showLevelSelectRef.current) {
        if (e.code === 'Escape') {
          setShowLevelSelect(false);
        }
        return;
      }

      const state = gameStateRef.current;
      if (state === 'title') {
        if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          handleStartFromTitle();
        }
        return;
      }

      if (state === 'gameover') {
        if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          handleNextStage();
        }
        return;
      }

      if (e.code === 'Escape' || e.code === 'KeyP') {
        e.preventDefault();
        handlePause();
        return;
      }

      if (e.code === 'KeyR' && state === 'playing') {
        e.preventDefault();
        handleRestart();
        return;
      }

      if (e.code === 'KeyM') {
        e.preventDefault();
        handleToggleMusic();
        return;
      }

      if (e.code === 'KeyN') {
        e.preventDefault();
        handleToggleSound();
        return;
      }

      if (state === 'playing') {
        if (
          e.code === 'Space' ||
          e.code === 'ArrowUp' ||
          e.code === 'ArrowDown' ||
          e.code === 'ArrowLeft' ||
          e.code === 'ArrowRight'
        ) {
          e.preventDefault();
        }
        engineRef.current?.handleKeyDown(e.code);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      engineRef.current?.handleKeyUp(e.code);
    };

    const onBlurOrHide = () => {
      engineRef.current?.clearInputs();
      if (document.hidden) {
        SoundEngine.setMusicActive(false);
      } else if (gameStateRef.current === 'playing' && !showLevelSelectRef.current && !adSessionRef.current) {
        SoundEngine.setMusicActive(true);
      }
    };

    const onUnlockGesture = () => {
      SoundEngine.unlock();
    };

    window.addEventListener('pointerdown', onUnlockGesture, { capture: true, passive: true });
    window.addEventListener('touchstart', onUnlockGesture, { capture: true, passive: true });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlurOrHide);
    document.addEventListener('visibilitychange', onBlurOrHide);

    return () => {
      window.removeEventListener('pointerdown', onUnlockGesture, { capture: true });
      window.removeEventListener('touchstart', onUnlockGesture, { capture: true });
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlurOrHide);
      document.removeEventListener('visibilitychange', onBlurOrHide);
    };
  }, [handleNextStage, handlePause, handleRestart, handleStartFromTitle, handleToggleMusic, handleToggleSound]);

  const nextChapterLock = clearSummary
    ? getNextChapterLockInfo(saveData, clearSummary.stageNumber)
    : null;

  return (
    <main className="relative w-full h-full overflow-hidden bg-slate-950">
      <canvas ref={canvasRef} data-testid="game-canvas" className="block w-full h-full" />

      {hud.gameState === 'title' && (
        <TitleOverlay
          currentStage={saveData.currentStage}
          totalStars={totalStars}
          totalDeaths={saveData.totalDeaths}
          musicEnabled={saveData.musicEnabled}
          soundEnabled={saveData.soundEnabled}
          onStart={handleStartFromTitle}
          onOpenChapters={() => {
            SoundEngine.playClick();
            setShowLevelSelect(true);
          }}
          onToggleMusic={handleToggleMusic}
          onToggleSound={handleToggleSound}
        />
      )}

      {hud.gameState === 'playing' && (
        <GameHud
          hud={hud}
          musicEnabled={saveData.musicEnabled}
          soundEnabled={saveData.soundEnabled}
          onRestart={handleRestart}
          onPause={handlePause}
          onToggleMusic={handleToggleMusic}
          onToggleSound={handleToggleSound}
          onOpenChapters={() => {
            SoundEngine.playClick();
            engineRef.current?.setGameState('paused');
            setShowLevelSelect(true);
          }}
          onWatchRadarAd={handleWatchRadarAd}
          onWatchSkipAd={handleWatchSkipAd}
          onEnterPipe={() => {
            SoundEngine.unlock();
            engineRef.current?.tryEnterPipe();
          }}
          onTouchControl={(ctrl, pressed) => {
            if (pressed) SoundEngine.unlock();
            engineRef.current?.setTouchInput(ctrl, pressed);
          }}
        />
      )}

      {hud.gameState === 'paused' && !showLevelSelect && !adSession && (
        <PauseModal
          chapterNumber={hud.chapterNumber}
          stageInChapter={hud.stageInChapter}
          stageCountInChapter={hud.stageCountInChapter}
          biomeName={hud.biomeName}
          musicEnabled={saveData.musicEnabled}
          soundEnabled={saveData.soundEnabled}
          onToggleMusic={handleToggleMusic}
          onToggleSound={handleToggleSound}
          onResume={handlePause}
          onRestart={handleRestart}
          onOpenChapters={() => {
            SoundEngine.playClick();
            setShowLevelSelect(true);
          }}
          onQuitToTitle={() => {
            SoundEngine.playClick();
            engineRef.current?.setGameState('title');
          }}
        />
      )}

      {hud.gameState === 'gameover' && clearSummary && !showLevelSelect && !adSession && (
        <StageClearModal
          stageNumber={clearSummary.stageNumber}
          timeMs={clearSummary.timeMs}
          deathsOnStage={clearSummary.deathsOnStage}
          stars={clearSummary.stars}
          isNewBest={clearSummary.isNewBest}
          nextChapterLock={nextChapterLock}
          onNextStage={handleNextStage}
          onReplay={handleRestart}
          onOpenChapters={() => {
            SoundEngine.playClick();
            setShowLevelSelect(true);
          }}
        />
      )}

      {showLevelSelect && (
        <LevelSelectModal
          saveData={saveData}
          currentStage={hud.stageNumber}
          onSelectStage={(stageNum) => startStage(stageNum)}
          onClose={() => {
            SoundEngine.playClick();
            setShowLevelSelect(false);
          }}
        />
      )}

      {adSession && (
        <AdOverlay
          key={`${adSession.kind}-${adSession.title}`}
          session={adSession}
          onFinish={handleFinishAd}
        />
      )}
    </main>
  );
}
