import React from 'react';
import type { MatchSummary } from '../game/types';

interface StatusModalProps {
  mode: 'paused' | 'gameover';
  summary: MatchSummary | null;
  onResume: () => void;
  onRestart: () => void;
  onTitle: () => void;
}

function formatSec(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export const StatusModal: React.FC<StatusModalProps> = ({
  mode,
  summary,
  onResume,
  onRestart,
  onTitle,
}) => {
  const isVictory = mode === 'gameover' && Boolean(summary?.victory);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4 pointer-events-auto"
      style={{ backgroundColor: 'rgba(9, 12, 10, 0.82)' }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-heading"
        className="w-full max-w-md rounded-lg border border-white/15 p-6 sm:p-8 shadow-2xl"
        style={{ backgroundColor: '#151a16' }}
      >
        {mode === 'paused' ? (
          <>
            <h2
              id="modal-heading"
              className="font-display text-4xl font-bold text-[#f2efe6] tracking-wide"
            >
              MATCH PAUSED
            </h2>
            <p className="text-sm text-[#a6a898] mt-1 mb-6">
              Press Esc or P to return to the battleground.
            </p>
            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={onResume}
                className="w-full py-3 rounded bg-[#f59e0b] hover:bg-[#fbbf24] text-[#111512] font-display text-xl font-bold tracking-wide cursor-pointer min-h-[44px]"
              >
                RESUME MATCH
              </button>
              <button
                type="button"
                data-start="true"
                onClick={onRestart}
                className="w-full py-2.5 rounded border border-white/15 hover:border-white/35 text-[#e5e7eb] font-semibold text-sm cursor-pointer min-h-[44px]"
              >
                Restart Match
              </button>
              <button
                type="button"
                onClick={onTitle}
                className="w-full py-2.5 rounded text-[#9ca397] hover:text-white font-semibold text-sm cursor-pointer min-h-[44px]"
              >
                Return to Lobby
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="text-xs font-mono-num font-bold tracking-wider text-[#f59e0b] mb-1">
              RANK #{summary?.placement ?? 1} / {summary?.totalCombatants ?? 5}
            </div>
            <h2
              id="modal-heading"
              className={`font-display text-4xl sm:text-5xl font-bold leading-none tracking-tight ${
                isVictory ? 'text-[#f59e0b]' : 'text-[#ef4444]'
              }`}
            >
              {isVictory ? 'CHICKEN DINNER!' : 'ELIMINATED'}
            </h2>
            <p className="text-sm text-[#a6a898] mt-2 mb-6">
              {isVictory
                ? 'All 4 hostile bots neutralized. You control the final zone.'
                : `Taken out by ${summary?.eliminatedBy ?? 'hostile fire'}.`}
            </p>

            {/* 3 Tabular Stat Tiles */}
            <div className="grid grid-cols-3 gap-3 mb-7 p-3.5 rounded border border-white/10 bg-black/30">
              <div>
                <div className="text-[11px] text-[#9ca397]">KILLS</div>
                <div className="font-display text-3xl font-bold text-[#f2efe6] font-mono-num">
                  {summary?.kills ?? 0}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#9ca397]">DAMAGE</div>
                <div className="font-display text-3xl font-bold text-[#f2efe6] font-mono-num">
                  {summary?.damageDealt ?? 0}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#9ca397]">SURVIVED</div>
                <div className="font-display text-3xl font-bold text-[#f2efe6] font-mono-num">
                  {formatSec(summary?.survivalSec ?? 0)}
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                data-start="true"
                onClick={onRestart}
                className="w-full py-3 rounded bg-[#f59e0b] hover:bg-[#fbbf24] text-[#111512] font-display text-2xl font-bold tracking-wide cursor-pointer min-h-[48px]"
              >
                PLAY AGAIN
              </button>
              <button
                type="button"
                onClick={onTitle}
                className="w-full py-2.5 rounded border border-white/15 hover:border-white/35 text-[#d4d4c6] font-semibold text-sm cursor-pointer min-h-[44px]"
              >
                Main Menu
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
