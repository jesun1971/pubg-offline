import type { CareerStats, Difficulty, MatchSummary } from './types';

const STORAGE_KEY = 'battleground_offline_career_v1';

const DEFAULT_STATS: CareerStats = {
  matches: 0,
  wins: 0,
  kills: 0,
  bestSurvivalSec: 0,
  lastDifficulty: 'veteran',
};

export function loadCareerStats(): CareerStats {
  if (typeof window === 'undefined') return { ...DEFAULT_STATS };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_STATS };
    const parsed = JSON.parse(raw) as Partial<CareerStats>;
    return {
      matches: typeof parsed.matches === 'number' ? parsed.matches : 0,
      wins: typeof parsed.wins === 'number' ? parsed.wins : 0,
      kills: typeof parsed.kills === 'number' ? parsed.kills : 0,
      bestSurvivalSec:
        typeof parsed.bestSurvivalSec === 'number' ? parsed.bestSurvivalSec : 0,
      lastDifficulty:
        parsed.lastDifficulty === 'recruit' ||
        parsed.lastDifficulty === 'veteran' ||
        parsed.lastDifficulty === 'ace'
          ? parsed.lastDifficulty
          : 'veteran',
    };
  } catch {
    return { ...DEFAULT_STATS };
  }
}

export function recordMatchResult(summary: MatchSummary): CareerStats {
  const current = loadCareerStats();
  const updated: CareerStats = {
    matches: current.matches + 1,
    wins: current.wins + (summary.victory ? 1 : 0),
    kills: current.kills + summary.kills,
    bestSurvivalSec: Math.max(current.bestSurvivalSec, summary.survivalSec),
    lastDifficulty: summary.difficulty,
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // Ignore storage quota errors
    }
  }
  return updated;
}

export function savePreferredDifficulty(difficulty: Difficulty): void {
  const current = loadCareerStats();
  const updated: CareerStats = { ...current, lastDifficulty: difficulty };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // Ignore storage quota errors
    }
  }
}
