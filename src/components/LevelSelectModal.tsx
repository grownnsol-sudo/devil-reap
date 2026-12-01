import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Lock, Star, X } from 'lucide-react';
import { BIOMES } from '../game/biomes';
import { SaveData } from '../game/types';

interface LevelSelectModalProps {
  saveData: SaveData;
  currentStage: number;
  onSelectStage: (stageNumber: number) => void;
  onClose: () => void;
}

const STAGES_PER_PAGE = 50;
const TOTAL_PAGES = 10; // 10 * 50 = 500

export const LevelSelectModal: React.FC<LevelSelectModalProps> = ({
  saveData,
  currentStage,
  onSelectStage,
  onClose,
}) => {
  const initialPage = Math.floor((currentStage - 1) / STAGES_PER_PAGE);
  const [page, setPage] = useState(initialPage);

  const startStage = page * STAGES_PER_PAGE + 1;
  const endStage = startStage + STAGES_PER_PAGE - 1;
  const activeBiome = BIOMES[Math.floor((startStage - 1) / 100)] ?? BIOMES[0];

  const stages = useMemo(
    () => Array.from({ length: STAGES_PER_PAGE }, (_, i) => startStage + i),
    [startStage]
  );

  const totalStars = useMemo(() => {
    return Object.values(saveData.stageStats).reduce((acc, s) => acc + (s.stars || 0), 0);
  }, [saveData.stageStats]);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-4 bg-slate-950/85"
      role="dialog"
      aria-modal="true"
      aria-label="Stage Select 1 to 500"
    >
      <div className="w-full max-w-4xl max-h-[90dvh] flex flex-col rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-800">
          <div>
            <h2 className="font-display font-bold text-xl text-white">Stages 1–500</h2>
            <p className="text-xs text-slate-400 tabular-nums mt-0.5">
              Unlocked {saveData.highestUnlocked} / 500 · {totalStars} / 1500 Stars ·{' '}
              {saveData.totalDeaths} Total Deaths
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close stage select"
            className="flex items-center justify-center w-9 h-9 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Biome Tabs */}
        <div className="flex items-center gap-1.5 px-5 py-3 bg-slate-950/50 border-b border-slate-800 overflow-x-auto">
          {BIOMES.map((biome, bIdx) => {
            const biomeStartPage = bIdx * 2;
            const isSelected = page === biomeStartPage || page === biomeStartPage + 1;
            return (
              <button
                key={biome.id}
                type="button"
                onClick={() => setPage(biomeStartPage)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isSelected
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-slate-800/80 hover:bg-slate-800 text-slate-300'
                }`}
              >
                {biome.stageRange[0]}–{biome.stageRange[1]} · {biome.name}
              </button>
            );
          })}
        </div>

        {/* Stage Grid */}
        <div className="flex-1 overflow-y-auto p-5">
          <div className="flex items-center justify-between mb-3">
            <span className="text-sm font-semibold text-amber-300">
              {activeBiome.name} · Stages {startStage}–{endStage}
            </span>
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              Page {page + 1} / {TOTAL_PAGES}
            </span>
          </div>

          <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5 sm:gap-2">
            {stages.map((num) => {
              const unlocked = num <= saveData.highestUnlocked;
              const record = saveData.stageStats[num];
              const stars = record?.stars ?? 0;
              const deaths = record?.deaths ?? 0;
              const isCurrent = num === currentStage;

              return (
                <button
                  key={num}
                  type="button"
                  disabled={!unlocked}
                  onClick={() => onSelectStage(num)}
                  aria-label={`Stage ${num}${unlocked ? '' : ' locked'}`}
                  className={`relative flex flex-col items-center justify-center min-h-[48px] py-2 px-1 rounded-xl border transition-all tabular-nums ${
                    !unlocked
                      ? 'bg-slate-950/60 border-slate-800/80 text-slate-600 cursor-not-allowed'
                      : isCurrent
                      ? 'bg-amber-500/20 border-amber-400 text-white hover:bg-amber-500/30 cursor-pointer'
                      : 'bg-slate-800/70 border-slate-700 text-slate-100 hover:border-amber-400/70 hover:bg-slate-800 cursor-pointer'
                  }`}
                >
                  <span className="font-mono font-bold text-sm">{num}</span>

                  {!unlocked ? (
                    <Lock className="w-3 h-3 mt-1 text-slate-600" />
                  ) : (
                    <div className="flex items-center gap-0.5 mt-1">
                      {[1, 2, 3].map((sIdx) => (
                        <Star
                          key={sIdx}
                          className={`w-2.5 h-2.5 ${
                            sIdx <= stars
                              ? 'text-amber-400 fill-amber-400'
                              : 'text-slate-600'
                          }`}
                        />
                      ))}
                    </div>
                  )}

                  {unlocked && deaths > 0 && (
                    <span className="text-[10px] font-mono text-rose-400/90 mt-0.5">
                      {deaths}d
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Footer Pagination */}
        <div className="flex items-center justify-between px-5 py-3 border-t border-slate-800 bg-slate-950/60">
          <button
            type="button"
            disabled={page <= 0}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-semibold text-slate-100 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Previous 50</span>
          </button>

          <button
            type="button"
            disabled={page >= TOTAL_PAGES - 1}
            onClick={() => setPage((p) => Math.min(TOTAL_PAGES - 1, p + 1))}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-semibold text-slate-100 cursor-pointer"
          >
            <span>Next 50</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
