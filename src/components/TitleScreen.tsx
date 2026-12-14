import React from 'react';
import type { CareerStats, Difficulty } from '../game/types';

interface TitleScreenProps {
  difficulty: Difficulty;
  onSelectDifficulty: (diff: Difficulty) => void;
  onStart: () => void;
  career: CareerStats;
}

const DIFFICULTIES: Array<{ id: Difficulty; label: string; hint: string }> = [
  { id: 'recruit', label: 'Recruit', hint: 'Relaxed bot aim' },
  { id: 'veteran', label: 'Veteran', hint: 'Balanced 4-bot fight' },
  { id: 'ace', label: 'Ace', hint: 'Lethal tactical bots' },
];

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  difficulty,
  onSelectDifficulty,
  onStart,
  career,
}) => {
  return (
    <div
      className="fixed inset-0 z-30 flex flex-col justify-between pointer-events-auto"
      style={{
        background:
          'linear-gradient(90deg, rgba(11,14,12,0.94) 0%, rgba(11,14,12,0.78) 42%, rgba(11,14,12,0.22) 100%)',
      }}
    >
      {/* Top Safe Margin: Subtle unboxed career summary */}
      <div className="px-6 pt-5 sm:px-12 sm:pt-8 flex items-center justify-between">
        <div className="flex items-center gap-3 text-xs sm:text-sm text-[#b9baa8] font-mono-num">
          <span>OFFLINE SOLO</span>
          <span aria-hidden="true">·</span>
          <span>1 PLAYER VS 4 BOTS</span>
          {career.matches > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span>
                WINS {career.wins}/{career.matches}
              </span>
              <span aria-hidden="true">·</span>
              <span>KILLS {career.kills}</span>
              <span aria-hidden="true">·</span>
              <span>BEST {formatDuration(career.bestSurvivalSec)}</span>
            </>
          )}
        </div>
      </div>

      {/* Main Asymmetric Left-Third Focus */}
      <div className="px-6 sm:px-12 max-w-3xl my-auto">
        {/* Bespoke Inline SVG Tactical Emblem & Lockup */}
        <div className="flex items-center gap-4 mb-4">
          <svg
            viewBox="0 0 64 64"
            className="w-14 h-14 shrink-0"
            aria-hidden="true"
          >
            <polygon
              points="32,4 58,18 58,46 32,60 6,46 6,18"
              fill="#1b211c"
              stroke="#f59e0b"
              strokeWidth="2.5"
            />
            <circle
              cx="32"
              cy="32"
              r="14"
              fill="none"
              stroke="#f2efe6"
              strokeWidth="2"
            />
            <line x1="32" y1="12" x2="32" y2="23" stroke="#f59e0b" strokeWidth="2.5" />
            <line x1="32" y1="41" x2="32" y2="52" stroke="#f59e0b" strokeWidth="2.5" />
            <line x1="12" y1="32" x2="23" y2="32" stroke="#f59e0b" strokeWidth="2.5" />
            <line x1="41" y1="32" x2="52" y2="32" stroke="#f59e0b" strokeWidth="2.5" />
            <circle cx="32" cy="32" r="3.5" fill="#f59e0b" />
          </svg>
          <div>
            <h1 className="font-display text-5xl sm:text-6xl font-bold tracking-tight text-[#f2efe6] leading-none">
              BATTLEGROUND
            </h1>
            <p className="text-sm sm:text-base text-[#b9baa8] mt-1">
              3D Tactical Battle Royale · Last Operator Standing
            </p>
          </div>
        </div>

        {/* Bot Roster Preview (Unboxed inline typography) */}
        <div className="mb-7 text-xs sm:text-sm text-[#c8c8b8] flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="text-[#f59e0b] font-semibold">Hostile Squad:</span>
          <span className="whitespace-nowrap">Viper (Rusher) ·</span>
          <span className="whitespace-nowrap">Ghost (Marksman) ·</span>
          <span className="whitespace-nowrap">Tank (Breacher) ·</span>
          <span className="whitespace-nowrap">Kestrel (Tactician)</span>
        </div>

        {/* Difficulty Selector */}
        <div className="mb-7">
          <div className="text-xs text-[#9ca397] mb-2 font-semibold tracking-wide">
            Bot Difficulty
          </div>
          <div
            className="inline-flex p-1 rounded-md border border-[#323a33]"
            style={{ backgroundColor: 'rgba(20, 25, 21, 0.9)' }}
            role="group"
            aria-label="Bot difficulty"
          >
            {DIFFICULTIES.map((d) => {
              const active = difficulty === d.id;
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => onSelectDifficulty(d.id)}
                  className={`px-4 py-2 text-sm font-semibold rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px] ${
                    active
                      ? 'bg-[#f59e0b] text-[#111512]'
                      : 'text-[#d4d4c6] hover:text-white'
                  }`}
                >
                  {d.label}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-[#9ca397] mt-2">
            {DIFFICULTIES.find((d) => d.id === difficulty)?.hint}
          </p>
        </div>

        {/* Primary CTA */}
        <button
          type="button"
          data-start="true"
          onClick={onStart}
          className="px-8 py-3.5 rounded-md bg-[#f59e0b] hover:bg-[#fbbf24] active:scale-[0.99] text-[#111512] font-display text-2xl font-bold tracking-wide transition-transform cursor-pointer whitespace-nowrap min-h-[48px] shadow-lg"
        >
          DROP IN
        </button>
      </div>

      {/* Bottom Safe Margin: Flat Single-Line Control Hint */}
      <div className="px-6 pb-5 sm:px-12 sm:pb-7">
        <p className="text-xs sm:text-sm text-[#a6a898] truncate">
          WASD Move · Mouse Look &amp; Fire · Q/E or Right-Drag 360° · B 180° Rear · Alt Free-Look · V TPS/FPP/TAC · F Loot · H Medkit · G Frag
        </p>
      </div>
    </div>
  );
};
