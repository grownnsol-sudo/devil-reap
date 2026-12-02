import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { LevelSelectModal } from './components/LevelSelectModal';
import { AdOverlay, PauseModal, StageClearModal } from './components/Modals';
import { TitleOverlay } from './components/TitleOverlay';
import { ActiveAdSession, AdManager } from './game/adManager';
import { SoundEngine } from './game/audio';
import { GameEngine } from './game/engine';
import {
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
    stageTitle: 'First Step',
    biomeName: 'Sunset Construction',
    biomeId: 'construction',
    stageDeaths: 0,
    totalDeaths: saveData.totalDeaths,
    elapsedMs: 0,
    trapRadarActive: false,
    skipHighlighted: false,
    highestUnlocked: saveData.highestUnlocked,
    lastClearStats: null,
  }));

  const gameStateRef = useRef<GameState>(hud.gameState);
  gameStateRef.current = hud.gameState;

  const showLevelSelectRef = useRef(showLevelSelect);
  showLevelSelectRef.current = showLevelSelect;

  const adSessionRef = useRef(adSession);
  adSessionRef.current = adSession;

  // Sync mute state on mount
  useEffect(() => {
    SoundEngine.setMuted(saveData.muted);
  }, [saveData.muted]);

  // Subscribe to AdManager simulated ad overlay
  useEffect(() => {
    return AdManager.subscribe((session) => {
      setAdSession(session);
      if (session) {
        engineRef.current?.clearInputs();
      }
    });
  }, []);

  // Initialize Canvas & GameEngine once
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const initialSave = saveRef.current;
    const autostart =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('autostart') === '1';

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
    engine.loadStage(initialSave.currentStage, initialSave.totalDeaths, initialSave.highestUnlocked);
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

    engine.loadStage(stageNumber, nextSave.totalDeaths, nextSave.highestUnlocked);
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

  const handleToggleMute = useCallback(() => {
    const nextMuted = !saveRef.current.muted;
    SoundEngine.setMuted(nextMuted);
    if (!nextMuted) SoundEngine.playClick();
    const nextSave: SaveData = { ...saveRef.current, muted: nextMuted };
    persistSaveData(nextSave);
    setSaveData(nextSave);
  }, []);

  const handleNextStage = useCallback(() => {
    const current = clearSummary?.stageNumber ?? hud.stageNumber;
    const nextStageNum = Math.min(500, current + 1);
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
    if (hud.stageNumber >= 500) return;
    SoundEngine.playClick();
    const engine = engineRef.current;
    const wasPlaying = gameStateRef.current === 'playing';
    if (wasPlaying) engine?.setGameState('paused');

    const currentStage = hud.stageNumber;
    AdManager.showRewardedSkipStage(() => {
      const updated = unlockNextViaSkip(saveRef.current, currentStage);
      setSaveData(updated);
      startStage(Math.min(500, currentStage + 1));
    });
  }, [hud.stageNumber, startStage]);

  const handleFinishAd = useCallback(
    (completed: boolean) => {
      AdManager.finishCurrentSimulatedAd(completed);
      if (!completed && gameStateRef.current === 'paused' && !showLevelSelectRef.current) {
        engineRef.current?.setGameState('playing');
      }
    },
    []
  );

  // Unified keyboard + focus-loss hygiene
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
        handleToggleMute();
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
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlurOrHide);
    document.addEventListener('visibilitychange', onBlurOrHide);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlurOrHide);
      document.removeEventListener('visibilitychange', onBlurOrHide);
    };
  }, [handleNextStage, handlePause, handleRestart, handleStartFromTitle, handleToggleMute]);

  return (
    <main className="relative w-full h-full overflow-hidden bg-slate-950">
      {/* Isolated Full-Viewport 2.5D Canvas */}
      <canvas
        ref={canvasRef}
        data-testid="game-canvas"
        className="block w-full h-full"
      />

      {/* Title Screen */}
      {hud.gameState === 'title' && (
        <TitleOverlay
          currentStage={saveData.currentStage}
          highestUnlocked={saveData.highestUnlocked}
          totalDeaths={saveData.totalDeaths}
          muted={saveData.muted}
          onStart={handleStartFromTitle}
          onOpenStages={() => {
            SoundEngine.playClick();
            setShowLevelSelect(true);
          }}
          onToggleMute={handleToggleMute}
        />
      )}

      {/* Active Gameplay HUD */}
      {hud.gameState === 'playing' && (
        <GameHud
          hud={hud}
          muted={saveData.muted}
          onRestart={handleRestart}
          onPause={handlePause}
          onToggleMute={handleToggleMute}
          onOpenStages={() => {
            SoundEngine.playClick();
            engineRef.current?.setGameState('paused');
            setShowLevelSelect(true);
          }}
          onWatchRadarAd={handleWatchRadarAd}
          onWatchSkipAd={handleWatchSkipAd}
          onTouchControl={(ctrl, pressed) => {
            if (pressed) SoundEngine.unlock();
            engineRef.current?.setTouchInput(ctrl, pressed);
          }}
        />
      )}

      {/* Pause Modal */}
      {hud.gameState === 'paused' && !showLevelSelect && !adSession && (
        <PauseModal
          stageNumber={hud.stageNumber}
          biomeName={hud.biomeName}
          onResume={handlePause}
          onRestart={handleRestart}
          onOpenStages={() => {
            SoundEngine.playClick();
            setShowLevelSelect(true);
          }}
          onQuitToTitle={() => {
            SoundEngine.playClick();
            engineRef.current?.setGameState('title');
          }}
        />
      )}

      {/* Stage Clear Modal */}
      {hud.gameState === 'gameover' && clearSummary && !showLevelSelect && !adSession && (
        <StageClearModal
          stageNumber={clearSummary.stageNumber}
          timeMs={clearSummary.timeMs}
          deathsOnStage={clearSummary.deathsOnStage}
          stars={clearSummary.stars}
          isNewBest={clearSummary.isNewBest}
          onNextStage={handleNextStage}
          onReplay={handleRestart}
          onOpenStages={() => {
            SoundEngine.playClick();
            setShowLevelSelect(true);
          }}
        />
      )}

      {/* Paginated 1–500 Level Select Modal */}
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

      {/* Simulated AdSense H5 / Portal Ad Overlay */}
      {adSession && <AdOverlay session={adSession} onFinish={handleFinishAd} />}
    </main>
  );
}
