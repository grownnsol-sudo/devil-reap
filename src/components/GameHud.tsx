import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Coins,
  FastForward,
  Layers,
  Music,
  Pause,
  Radar,
  RotateCcw,
  Sparkles,
  Star,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { TOTAL_STAGES } from '../game/biomes';
import { HudSnapshot } from '../game/types';

interface GameHudProps {
  hud: HudSnapshot;
  musicEnabled: boolean;
  soundEnabled: boolean;
  onRestart: () => void;
  onPause: () => void;
  onToggleMusic: () => void;
  onToggleSound: () => void;
  onOpenChapters: () => void;
  onWatchRadarAd: () => void;
  onWatchSkipAd: () => void;
  onEnterPipe: () => void;
  onTouchControl: (control: 'left' | 'right' | 'jump', pressed: boolean) => void;
}

function detectTouchOrMobile(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.innerWidth < 768 ||
    window.matchMedia?.('(pointer: coarse)')?.matches ||
    'ontouchstart' in window
  );
}

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  musicEnabled,
  soundEnabled,
  onRestart,
  onPause,
  onToggleMusic,
  onToggleSound,
  onOpenChapters,
  onWatchRadarAd,
  onWatchSkipAd,
  onEnterPipe,
  onTouchControl,
}) => {
  const showSkip = hud.stageNumber < TOTAL_STAGES && hud.stageInChapter < hud.stageCountInChapter;
  const [showTouchPad, setShowTouchPad] = useState<boolean>(() => detectTouchOrMobile());
  const [pressedBtn, setPressedBtn] = useState<{ left: boolean; right: boolean; jump: boolean }>({
    left: false,
    right: false,
    jump: false,
  });

  useEffect(() => {
    const update = () => {
      setShowTouchPad((prev) => prev || detectTouchOrMobile());
    };
    const onResize = () => {
      setShowTouchPad(detectTouchOrMobile());
    };
    const onBlur = () => {
      setPressedBtn({ left: false, right: false, jump: false });
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('blur', onBlur);
    window.addEventListener('touchstart', update, { passive: true, once: true });
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('touchstart', update);
    };
  }, []);

  const handleTouch = (ctrl: 'left' | 'right' | 'jump', pressed: boolean) => {
    setPressedBtn((prev) => (prev[ctrl] === pressed ? prev : { ...prev, [ctrl]: pressed }));
    onTouchControl(ctrl, pressed);
  };

  return (
    <div
      className="fixed inset-0 z-10 flex flex-col justify-between px-3 pt-[max(0.65rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-5 pointer-events-none"
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Top Perimeter Bar */}
      <div className="flex flex-wrap items-start justify-between gap-2 sm:gap-3">
        {/* Top-left: Chapter + Stage + Stars + Deaths */}
        <div className="flex items-center gap-2.5 sm:gap-3.5 px-2.5 py-1.5 sm:px-3.5 sm:py-2 rounded-xl bg-slate-950/82 border border-slate-700/70">
          <div>
            <div className="flex items-baseline gap-1.5 sm:gap-2">
              <span className="font-display font-extrabold text-sm sm:text-xl text-white tabular-nums leading-none whitespace-nowrap">
                Ch {hud.chapterNumber} · {hud.stageInChapter}/{hud.stageCountInChapter}
              </span>
              {hud.inBonusRoom ? (
                <span
                  data-testid="bonus-room-badge"
                  className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-mono font-bold text-amber-300"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                  {hud.bonusRoomTitle ?? 'Bonus Vault'}
                </span>
              ) : (
                <span className="hidden sm:inline text-xs font-mono text-amber-300/95 tabular-nums">
                  {hud.biomeName}
                </span>
              )}
            </div>
            <div className="hidden sm:block mt-0.5 text-xs text-slate-300 font-medium truncate max-w-[230px] md:max-w-none">
              {hud.inBonusRoom ? 'Collect coins & hit the gold EXIT pipe' : hud.stageTitle}
            </div>
          </div>

          <div className="h-6 sm:h-8 w-px bg-slate-700/70" aria-hidden="true" />

          <div className="text-right">
            <div className="text-[9px] sm:text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
              Stars
            </div>
            <div className="flex items-center gap-1 font-mono font-bold text-xs sm:text-base text-amber-400 tabular-nums leading-tight">
              <Star className="w-3 h-3 sm:w-3.5 sm:h-3.5 fill-amber-400 text-amber-400" />
              <span>{hud.totalStars}</span>
            </div>
          </div>

          <div className="h-6 sm:h-8 w-px bg-slate-700/70" aria-hidden="true" />

          <div className="text-right">
            <div className="text-[9px] sm:text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
              Coins
            </div>
            <div className="flex items-center gap-1 font-mono font-bold text-xs sm:text-base text-yellow-300 tabular-nums leading-tight">
              <Coins className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-yellow-400" />
              <span>{hud.coinsCollected}</span>
            </div>
          </div>

          <div className="hidden md:block h-8 w-px bg-slate-700/70" aria-hidden="true" />

          <div className="hidden md:block text-right">
            <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
              Score
            </div>
            <div className="font-mono font-bold text-base text-sky-300 tabular-nums leading-tight">
              {hud.score.toString().padStart(4, '0')}
            </div>
          </div>

          {hud.isSuper && (
            <>
              <div className="h-6 sm:h-8 w-px bg-slate-700/70" aria-hidden="true" />
              <div
                data-testid="super-badge"
                className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/60 text-[10px] sm:text-xs font-mono font-extrabold text-emerald-300 leading-tight"
              >
                <Sparkles className="w-3 h-3 text-emerald-300" />
                <span>SUPER</span>
              </div>
            </>
          )}

          <div className="h-6 sm:h-8 w-px bg-slate-700/70" aria-hidden="true" />

          <div className="text-right">
            <div className="text-[9px] sm:text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
              Deaths
            </div>
            <div
              className="font-mono font-bold text-xs sm:text-base text-rose-400 tabular-nums leading-tight"
              data-testid="hud-deaths"
            >
              {hud.stageDeaths}
            </div>
          </div>
        </div>

        {/* Top-right: Utility Controls */}
        <div className="flex flex-wrap items-center justify-end gap-1.5 sm:gap-2 pointer-events-auto">
          <button
            type="button"
            disabled={hud.trapRadarActive}
            onClick={(e) => {
              e.currentTarget.blur();
              onWatchRadarAd();
            }}
            aria-label="Trap Radar"
            className={`flex items-center gap-1.5 px-2.5 py-2 sm:px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[38px] sm:min-h-[36px] ${
              hud.trapRadarActive
                ? 'bg-rose-950/85 border border-rose-500/70 text-rose-200 cursor-default'
                : 'bg-slate-950/82 hover:bg-slate-900 border border-slate-700 text-slate-100'
            }`}
          >
            <Radar className={`w-4 h-4 ${hud.trapRadarActive ? 'text-rose-400' : 'text-amber-400'}`} />
            <span className="hidden sm:inline">
              {hud.trapRadarActive ? 'Radar Active' : 'Trap Radar'}
            </span>
            <span className="sm:hidden">{hud.trapRadarActive ? 'Active' : 'Radar'}</span>
          </button>

          {showSkip && (
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onWatchSkipAd();
              }}
              aria-label="Skip Stage"
              className={`flex items-center gap-1.5 px-2.5 py-2 sm:px-3 rounded-lg text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer min-h-[38px] sm:min-h-[36px] ${
                hud.skipHighlighted
                  ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 border border-amber-300 shadow-[0_0_14px_rgba(245,158,11,0.45)]'
                  : 'bg-slate-950/82 hover:bg-slate-900 border border-slate-700 text-slate-200'
              }`}
            >
              <FastForward className="w-4 h-4" />
              <span className="hidden sm:inline">
                {hud.skipHighlighted ? 'Skip Stage (Free)' : 'Skip'}
              </span>
              <span className="sm:hidden">Skip</span>
            </button>
          )}

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenChapters();
            }}
            aria-label="Chapters and Stages"
            className="flex items-center gap-1.5 px-2.5 py-2 sm:px-3 rounded-lg bg-slate-950/82 hover:bg-slate-900 border border-slate-700 text-slate-100 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer min-h-[38px] sm:min-h-[36px]"
          >
            <Layers className="w-4 h-4 text-amber-400" />
            <span className="hidden sm:inline">Chapters</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onRestart();
            }}
            aria-label="Restart stage"
            title="Restart (R)"
            className="flex items-center justify-center w-9 h-9 rounded-lg bg-slate-950/82 hover:bg-slate-900 border border-slate-700 text-slate-100 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMusic();
            }}
            aria-label={musicEnabled ? 'Turn music off' : 'Turn music on'}
            aria-pressed={musicEnabled}
            title={`Music ${musicEnabled ? 'ON' : 'OFF'} (M)`}
            className={`relative flex items-center justify-center gap-1.5 h-9 w-9 lg:w-auto lg:px-2.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              musicEnabled
                ? 'bg-slate-950/82 hover:bg-slate-900 border-amber-400/40 text-amber-100'
                : 'bg-slate-950/70 hover:bg-slate-900 border-slate-700 text-slate-400'
            }`}
          >
            <Music className={`w-4 h-4 ${musicEnabled ? 'text-amber-400' : 'text-slate-500'}`} />
            {!musicEnabled && (
              <span
                aria-hidden="true"
                className="lg:hidden absolute w-5 h-[2px] bg-rose-400 rotate-45 rounded-full"
              />
            )}
            <span className="hidden lg:inline">Music {musicEnabled ? 'On' : 'Off'}</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleSound();
            }}
            aria-label={soundEnabled ? 'Turn sound off' : 'Turn sound on'}
            aria-pressed={soundEnabled}
            title={`Sound ${soundEnabled ? 'ON' : 'OFF'} (N)`}
            className={`flex items-center justify-center gap-1.5 h-9 w-9 lg:w-auto lg:px-2.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              soundEnabled
                ? 'bg-slate-950/82 hover:bg-slate-900 border-emerald-400/40 text-emerald-100'
                : 'bg-slate-950/70 hover:bg-slate-900 border-slate-700 text-slate-400'
            }`}
          >
            {soundEnabled ? (
              <Volume2 className="w-4 h-4 text-emerald-400" />
            ) : (
              <VolumeX className="w-4 h-4 text-rose-400" />
            )}
            <span className="hidden lg:inline">Sound {soundEnabled ? 'On' : 'Off'}</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            aria-label="Pause game"
            title="Pause (Esc / P)"
            className="flex items-center justify-center w-9 h-9 rounded-lg bg-slate-950/82 hover:bg-slate-900 border border-slate-700 text-slate-100 transition-colors cursor-pointer"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Interactive Warp Pipe Prompt when standing on a green Bonus Pipe */}
      {hud.onEntryPipe && !hud.inBonusRoom && (
        <div className="flex justify-center pb-2 pointer-events-auto">
          <button
            type="button"
            data-testid="enter-pipe-btn"
            onClick={(e) => {
              e.currentTarget.blur();
              onEnterPipe();
            }}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-95 text-slate-950 font-display font-extrabold text-sm shadow-[0_6px_22px_rgba(16,185,129,0.45)] border-2 border-emerald-200 transition-transform cursor-pointer"
          >
            <ArrowDown className="w-4 h-4 stroke-[2.75]" />
            <span>Enter Bonus Pipe</span>
          </button>
        </div>
      )}

      {/* Bottom Touch Controls */}
      {showTouchPad && (
        <div
          className="flex items-end justify-between gap-4 pb-1 pointer-events-auto"
          data-testid="mobile-touch-controls"
        >
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Move Left"
              onPointerDown={(e) => {
                e.preventDefault();
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // ignore synthetic pointer events
                }
                handleTouch('left', true);
              }}
              onPointerUp={() => handleTouch('left', false)}
              onPointerCancel={() => handleTouch('left', false)}
              onLostPointerCapture={() => handleTouch('left', false)}
              className={`flex items-center justify-center w-14 h-14 sm:w-16 sm:h-16 rounded-2xl border transition-transform touch-none ${
                pressedBtn.left
                  ? 'bg-amber-500 text-slate-950 border-amber-300 scale-95'
                  : 'bg-slate-950/82 border-slate-600/80 text-white'
              }`}
            >
              <ArrowLeft className="w-6 h-6 sm:w-7 sm:h-7" />
            </button>
            <button
              type="button"
              aria-label="Move Right"
              onPointerDown={(e) => {
                e.preventDefault();
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // ignore synthetic pointer events
                }
                handleTouch('right', true);
              }}
              onPointerUp={() => handleTouch('right', false)}
              onPointerCancel={() => handleTouch('right', false)}
              onLostPointerCapture={() => handleTouch('right', false)}
              className={`flex items-center justify-center w-14 h-14 sm:w-16 sm:h-16 rounded-2xl border transition-transform touch-none ${
                pressedBtn.right
                  ? 'bg-amber-500 text-slate-950 border-amber-300 scale-95'
                  : 'bg-slate-950/82 border-slate-600/80 text-white'
              }`}
            >
              <ArrowRight className="w-6 h-6 sm:w-7 sm:h-7" />
            </button>
          </div>

          <button
            type="button"
            aria-label="Jump"
            onPointerDown={(e) => {
              e.preventDefault();
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // ignore synthetic pointer events
              }
              handleTouch('jump', true);
            }}
            onPointerUp={() => handleTouch('jump', false)}
            onPointerCancel={() => handleTouch('jump', false)}
            onLostPointerCapture={() => handleTouch('jump', false)}
            className={`flex items-center justify-center w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-2xl border font-bold transition-transform touch-none ${
              pressedBtn.jump
                ? 'bg-amber-300 border-white text-slate-950 scale-95'
                : 'bg-amber-500/90 border-amber-300 text-slate-950'
            }`}
          >
            <ArrowUp className="w-7 h-7 sm:w-8 sm:h-8 stroke-[2.5]" />
          </button>
        </div>
      )}
    </div>
  );
};
