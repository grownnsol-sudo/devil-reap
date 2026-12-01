import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  FastForward,
  Grid3X3,
  Pause,
  Radar,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { HudSnapshot } from '../game/types';

interface GameHudProps {
  hud: HudSnapshot;
  muted: boolean;
  onRestart: () => void;
  onPause: () => void;
  onToggleMute: () => void;
  onOpenStages: () => void;
  onWatchRadarAd: () => void;
  onWatchSkipAd: () => void;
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
  muted,
  onRestart,
  onPause,
  onToggleMute,
  onOpenStages,
  onWatchRadarAd,
  onWatchSkipAd,
  onTouchControl,
}) => {
  const showSkip = hud.stageNumber < 500;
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
    window.addEventListener('resize', onResize);
    window.addEventListener('touchstart', update, { passive: true, once: true });
    return () => {
      window.removeEventListener('resize', onResize);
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
        {/* Top-left: Stage + Biome + Deaths */}
        <div className="flex items-center gap-2.5 sm:gap-3 px-2.5 py-1.5 sm:px-3.5 sm:py-2 rounded-xl bg-slate-950/80 border border-slate-700/70">
          <div>
            <div className="flex items-baseline gap-1.5 sm:gap-2">
              <span className="font-display font-extrabold text-base sm:text-2xl text-white tabular-nums leading-none whitespace-nowrap">
                Stage {hud.stageNumber}
              </span>
              <span className="text-[11px] sm:text-xs font-mono text-slate-400 tabular-nums">
                / 500
              </span>
            </div>
            <div className="hidden sm:block mt-0.5 text-xs text-amber-300/95 font-medium truncate max-w-[220px] md:max-w-none">
              {hud.biomeName} · {hud.stageTitle}
            </div>
          </div>

          <div className="h-6 sm:h-8 w-px bg-slate-700/70" aria-hidden="true" />

          <div className="text-right">
            <div className="text-[9px] sm:text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
              Deaths
            </div>
            <div
              className="font-mono font-bold text-sm sm:text-lg text-rose-400 tabular-nums leading-tight"
              data-testid="hud-deaths"
            >
              {hud.stageDeaths}
            </div>
          </div>
        </div>

        {/* Top-right: Ad Boosts & Compact Utility Controls */}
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
                : 'bg-slate-950/80 hover:bg-slate-900 border border-slate-700 text-slate-100'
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
                  ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 border border-amber-300 shadow-[0_0_16px_rgba(245,158,11,0.5)] animate-pulse'
                  : 'bg-slate-950/80 hover:bg-slate-900 border border-slate-700 text-slate-200'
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
              onOpenStages();
            }}
            aria-label="Stages 1 to 500"
            className="flex items-center gap-1.5 px-2.5 py-2 sm:px-3 rounded-lg bg-slate-950/80 hover:bg-slate-900 border border-slate-700 text-slate-100 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer min-h-[38px] sm:min-h-[36px]"
          >
            <Grid3X3 className="w-4 h-4 text-amber-400" />
            <span className="hidden sm:inline">Stages</span>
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
            className="flex items-center justify-center w-9 h-9 rounded-lg bg-slate-950/80 hover:bg-slate-900 border border-slate-700 text-slate-100 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            title="Mute (M)"
            className="flex items-center justify-center w-9 h-9 rounded-lg bg-slate-950/80 hover:bg-slate-900 border border-slate-700 text-slate-100 transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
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
            className="flex items-center justify-center w-9 h-9 rounded-lg bg-slate-950/80 hover:bg-slate-900 border border-slate-700 text-slate-100 transition-colors cursor-pointer"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Bottom: Mobile / Touch Responsive Controls (portrait, landscape & tablets) */}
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
                handleTouch('left', true);
              }}
              onPointerUp={() => handleTouch('left', false)}
              onPointerCancel={() => handleTouch('left', false)}
              onPointerLeave={() => handleTouch('left', false)}
              className={`flex items-center justify-center w-14 h-14 sm:w-16 sm:h-16 rounded-2xl border transition-transform touch-none ${
                pressedBtn.left
                  ? 'bg-amber-500 text-slate-950 border-amber-300 scale-95'
                  : 'bg-slate-950/80 border-slate-600/80 text-white'
              }`}
            >
              <ArrowLeft className="w-6 h-6 sm:w-7 sm:h-7" />
            </button>
            <button
              type="button"
              aria-label="Move Right"
              onPointerDown={(e) => {
                e.preventDefault();
                handleTouch('right', true);
              }}
              onPointerUp={() => handleTouch('right', false)}
              onPointerCancel={() => handleTouch('right', false)}
              onPointerLeave={() => handleTouch('right', false)}
              className={`flex items-center justify-center w-14 h-14 sm:w-16 sm:h-16 rounded-2xl border transition-transform touch-none ${
                pressedBtn.right
                  ? 'bg-amber-500 text-slate-950 border-amber-300 scale-95'
                  : 'bg-slate-950/80 border-slate-600/80 text-white'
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
              handleTouch('jump', true);
            }}
            onPointerUp={() => handleTouch('jump', false)}
            onPointerCancel={() => handleTouch('jump', false)}
            onPointerLeave={() => handleTouch('jump', false)}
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
