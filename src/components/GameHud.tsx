import React, { useEffect, useRef } from 'react';
import type { HudSnapshot } from '../game/types';

import type { CameraMode } from '../game/three/sceneController';

interface GameHudProps {
  hud: HudSnapshot;
  minimapRef: React.RefObject<HTMLCanvasElement | null>;
  compassHeadingRef: React.RefObject<HTMLSpanElement | null>;
  muted: boolean;
  cameraMode: CameraMode;
  isTouchMode: boolean;
  onToggleMute: () => void;
  onToggleCamera: () => void;
  onQuickTurn: () => void;
  onPause: () => void;
  onRestart: () => void;
  onSelectSlot: (slot: 0 | 1) => void;
  onTriggerHeal: () => void;
  onTriggerReload: () => void;
  onTriggerGrenade: () => void;
  onTouchMove: (mx: number, my: number) => void;
  onTouchAimFire: (dx: number, dy: number, firing: boolean) => void;
}

function formatSec(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  minimapRef,
  compassHeadingRef,
  muted,
  cameraMode,
  isTouchMode,
  onToggleMute,
  onToggleCamera,
  onQuickTurn,
  onPause,
  onRestart,
  onSelectSlot,
  onTriggerHeal,
  onTriggerReload,
  onTriggerGrenade,
  onTouchMove,
  onTouchAimFire,
}) => {
  // Trailing ghost damage bar (smoothly lags behind current HP)
  const ghostHpRef = useRef<number>(hud.hp);
  const ghostElRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (hud.hp > ghostHpRef.current) {
      ghostHpRef.current = hud.hp;
    } else {
      const id = window.setTimeout(() => {
        ghostHpRef.current = hud.hp;
        if (ghostElRef.current) {
          ghostElRef.current.style.width = `${Math.max(0, hud.hp)}%`;
        }
      }, 280);
      return () => window.clearTimeout(id);
    }
    if (ghostElRef.current) {
      ghostElRef.current.style.width = `${Math.max(0, ghostHpRef.current)}%`;
    }
  }, [hud.hp]);

  const movePadRef = useRef<HTMLDivElement | null>(null);
  const aimPadRef = useRef<HTMLDivElement | null>(null);

  const handlePadTouch = (
    e: React.TouchEvent<HTMLDivElement>,
    pad: HTMLDivElement | null,
    cb: (nx: number, ny: number, active: boolean) => void
  ) => {
    if (!pad) return;
    const touch = e.targetTouches[0];
    if (!touch) {
      cb(0, 0, false);
      return;
    }
    const rect = pad.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.42;
    const dx = (touch.clientX - cx) / maxR;
    const dy = (touch.clientY - cy) / maxR;
    const len = Math.hypot(dx, dy);
    if (len > 1) {
      cb(dx / len, dy / len, true);
    } else {
      cb(dx, dy, true);
    }
  };

  const showDangerVignette = hud.damageFlash > 0.04 || hud.hp <= 30;
  const vignetteColor = showDangerVignette
    ? `rgba(185, 28, 28, ${Math.max(hud.damageFlash * 0.5, hud.hp <= 30 ? 0.28 : 0)})`
    : hud.outsideZone
      ? 'rgba(37, 99, 235, 0.28)'
      : '';

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-3 sm:p-5">
      {vignetteColor && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            background: `radial-gradient(circle at center, rgba(0,0,0,0) 56%, ${vignetteColor} 100%)`,
          }}
        />
      )}
      {/* TOP ROW: Left Alive/KillFeed Cluster + Right Minimap & Utility Cluster */}
      <div className="flex items-start justify-between gap-4">
        {/* Cluster 1: Top-Left Combat Telemetry & Kill Feed */}
        <div className="flex flex-col gap-2 max-w-[260px] sm:max-w-xs">
          <div
            className="flex items-center gap-4 px-3.5 py-2 rounded border border-white/10"
            style={{ backgroundColor: 'rgba(15, 19, 17, 0.78)' }}
          >
            <div>
              <div className="text-[10px] font-semibold tracking-wider text-[#9ca397]">
                ALIVE
              </div>
              <div
                className="font-display text-3xl font-bold leading-none text-[#f2efe6] font-mono-num"
                aria-label={`Alive ${hud.aliveCount}`}
              >
                {hud.aliveCount}
              </div>
            </div>
            <div className="w-px h-7 bg-white/10" />
            <div>
              <div className="text-[10px] font-semibold tracking-wider text-[#9ca397]">
                KILLS
              </div>
              <div
                className="font-display text-3xl font-bold leading-none text-[#f59e0b] font-mono-num"
                aria-label={`Kills ${hud.kills}`}
              >
                {hud.kills}
              </div>
            </div>
          </div>

          {/* 4-Bot Roster Line (unboxed text with clear alive/KO state) */}
          <div
            className="px-3 py-1.5 rounded border border-white/10 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs"
            style={{ backgroundColor: 'rgba(15, 19, 17, 0.72)' }}
          >
            {hud.botsRoster.map((b) => (
              <span
                key={b.id}
                className={
                  b.alive
                    ? 'font-semibold text-[#e5e7eb]'
                    : 'line-through text-[#6b7280]'
                }
              >
                {b.name}
              </span>
            ))}
          </div>

          {/* Live Kill Feed */}
          {hud.killFeed.length > 0 && (
            <div className="flex flex-col gap-1 mt-0.5">
              {hud.killFeed.map((entry) => (
                <div
                  key={entry.id}
                  className="px-2.5 py-1 rounded text-xs hud-text-shadow truncate"
                  style={{ backgroundColor: 'rgba(15, 19, 17, 0.72)' }}
                >
                  <span
                    className={
                      entry.killerIsPlayer
                        ? 'font-bold text-[#4ade80]'
                        : 'font-semibold text-[#f59e0b]'
                    }
                  >
                    {entry.killerName}
                  </span>{' '}
                  <span className="text-[#9ca397]">[{entry.weaponName}]</span>{' '}
                  <span
                    className={
                      entry.victimIsPlayer
                        ? 'font-bold text-[#ef4444]'
                        : 'text-[#e5e7eb]'
                    }
                  >
                    {entry.victimName}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Top-Center 360° Tactical Heading Compass (Desktop/Tablet) */}
        <div
          className="hidden sm:flex items-center gap-2.5 px-3.5 py-1.5 rounded border border-white/10"
          style={{ backgroundColor: 'rgba(15, 19, 17, 0.78)' }}
        >
          <span className="text-[10px] font-semibold tracking-wider text-[#9ca397]">
            HDG
          </span>
          <span
            ref={compassHeadingRef}
            className="font-mono-num text-xs font-bold text-[#f59e0b] min-w-[64px] text-center"
          >
            099° E
          </span>
          <span className="text-[10px] text-[#9ca397]">
            [B] 180° · [Alt] Look
          </span>
        </div>

        {/* Cluster 2: Top-Right Minimap + Zone Countdown + Utility Controls */}
        <div className="flex flex-col items-end gap-2">
          <div className="flex items-center gap-1.5 pointer-events-auto">
            <button
              type="button"
              tabIndex={-1}
              aria-label="Turn 180 degrees behind [B]"
              title="Look Behind 180° [B]"
              onClick={(e) => {
                e.currentTarget.blur();
                onQuickTurn();
              }}
              className="h-9 px-2 rounded border border-white/15 flex items-center justify-center text-[11px] font-mono-num font-semibold text-[#e5e7eb] hover:text-white hover:border-[#f59e0b] transition-colors cursor-pointer"
              style={{ backgroundColor: 'rgba(15, 19, 17, 0.82)' }}
            >
              180°
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label={`Switch camera mode [V] (${
                cameraMode === 'tps'
                  ? '3rd Person'
                  : cameraMode === 'fpp'
                    ? '1st Person'
                    : 'Tactical'
              })`}
              title="Cycle Camera: TPS / FPP / TAC [V]"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleCamera();
              }}
              className="h-9 px-2.5 rounded border border-white/15 flex items-center justify-center text-[11px] font-mono-num font-semibold text-[#e5e7eb] hover:text-white hover:border-[#f59e0b] transition-colors cursor-pointer"
              style={{ backgroundColor: 'rgba(15, 19, 17, 0.82)' }}
            >
              {cameraMode === 'tps' ? 'TPS' : cameraMode === 'fpp' ? 'FPP' : 'TAC'}
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label={muted ? 'Unmute audio [M]' : 'Mute audio [M]'}
              title={muted ? 'Unmute [M]' : 'Mute [M]'}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              className="w-9 h-9 rounded border border-white/15 flex items-center justify-center text-[#e5e7eb] hover:text-white hover:border-[#f59e0b] transition-colors cursor-pointer"
              style={{ backgroundColor: 'rgba(15, 19, 17, 0.82)' }}
            >
              <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2">
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                {muted ? (
                  <line x1="23" y1="9" x2="17" y2="15" />
                ) : (
                  <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                )}
              </svg>
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Restart match [R]"
              title="Restart"
              onClick={(e) => {
                e.currentTarget.blur();
                onRestart();
              }}
              className="w-9 h-9 rounded border border-white/15 flex items-center justify-center text-[#e5e7eb] hover:text-white hover:border-[#f59e0b] transition-colors cursor-pointer"
              style={{ backgroundColor: 'rgba(15, 19, 17, 0.82)' }}
            >
              <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                <polyline points="3 3 3 8 8 8" />
              </svg>
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Pause game [P]"
              title="Pause [P / Esc]"
              onClick={(e) => {
                e.currentTarget.blur();
                onPause();
              }}
              className="w-9 h-9 rounded border border-white/15 flex items-center justify-center text-[#e5e7eb] hover:text-white hover:border-[#f59e0b] transition-colors cursor-pointer"
              style={{ backgroundColor: 'rgba(15, 19, 17, 0.82)' }}
            >
              <svg viewBox="0 0 24 24" className="w-4 h-4" fill="currentColor">
                <rect x="6" y="4" width="4" height="16" />
                <rect x="14" y="4" width="4" height="16" />
              </svg>
            </button>
          </div>

          <div
            className="p-1.5 rounded border border-white/15"
            style={{ backgroundColor: 'rgba(15, 19, 17, 0.82)' }}
          >
            <canvas
              ref={minimapRef}
              width={136}
              height={136}
              className="w-[104px] h-[104px] sm:w-[136px] sm:h-[136px] block rounded-sm"
            />
            <div className="mt-1 flex items-center justify-between text-[11px] font-mono-num px-0.5">
              <span className={hud.outsideZone ? 'text-[#60a5fa] font-bold' : 'text-[#9ca397]'}>
                {hud.outsideZone
                  ? 'OUTSIDE ZONE'
                  : hud.zoneIsShrinking
                    ? 'SHRINKING'
                    : `ZONE ${hud.zonePhase}`}
              </span>
              <span className="text-[#f2efe6] font-semibold">
                {formatSec(hud.zoneTimer)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* CENTER-BOTTOM INTERACT / STATUS PROMPT (Only when looting or healing/reloading) */}
      <div className="flex flex-col items-center gap-2 mt-auto mb-2">
        {hud.isHealing && (
          <div
            className="px-4 py-1.5 rounded border border-emerald-500/40 text-xs font-semibold text-emerald-300"
            style={{ backgroundColor: 'rgba(15, 19, 17, 0.85)' }}
          >
            Applying First Aid ({Math.round(hud.healProgress * 100)}%)
          </div>
        )}
        {!hud.isHealing && hud.isReloading && (
          <div
            className="px-4 py-1.5 rounded border border-amber-500/40 text-xs font-semibold text-amber-300"
            style={{ backgroundColor: 'rgba(15, 19, 17, 0.85)' }}
          >
            Reloading ({Math.round(hud.reloadProgress * 100)}%)
          </div>
        )}
        {hud.nearbyLootLabel && (
          <div
            className="px-4 py-1.5 rounded border border-amber-400/50 text-xs font-semibold text-[#fef3c7]"
            style={{ backgroundColor: 'rgba(15, 19, 17, 0.88)' }}
          >
            [F] Swap Weapon: {hud.nearbyLootLabel}
          </div>
        )}

        {/* Cluster 3: Bottom-Center Vitality + Weapons Dock */}
        <div className="w-full max-w-2xl flex flex-col sm:flex-row items-stretch sm:items-end justify-center gap-2.5">
          {/* Health, Armor, Boost */}
          <div
            className="px-3.5 py-2.5 rounded border border-white/12 flex-1 min-w-[230px]"
            style={{ backgroundColor: 'rgba(15, 19, 17, 0.82)' }}
          >
            <div className="flex items-baseline justify-between mb-1.5">
              <div className="flex items-baseline gap-2">
                <span className="text-[11px] font-semibold text-[#9ca397]">HP</span>
                <span
                  className={`font-display text-2xl font-bold leading-none font-mono-num ${
                    hud.hp <= 30 ? 'text-[#ef4444]' : 'text-[#f2efe6]'
                  }`}
                >
                  {hud.hp}
                </span>
              </div>
              <div className="flex items-center gap-2.5 text-xs font-mono-num text-[#93c5fd]">
                <span>VEST Lv.{hud.vestLevel}</span>
                <span aria-hidden="true">·</span>
                <span>HELM Lv.{hud.helmetLevel}</span>
              </div>
            </div>

            {/* HP Bar + Delayed Ghost Drain Bar */}
            <div className="relative h-3 w-full rounded-sm overflow-hidden bg-black/60 border border-white/10">
              <div
                ref={ghostElRef}
                className="absolute inset-y-0 left-0 bg-amber-300/60 transition-all duration-300"
                style={{ width: `${hud.hp}%` }}
              />
              <div
                className={`absolute inset-y-0 left-0 transition-all duration-100 ${
                  hud.hp <= 30
                    ? 'bg-[#ef4444]'
                    : hud.hp <= 60
                      ? 'bg-[#f59e0b]'
                      : 'bg-[#e5e7eb]'
                }`}
                style={{ width: `${hud.hp}%` }}
              />
            </div>

            {/* Armor + Boost thin bars */}
            <div className="grid grid-cols-2 gap-2 mt-1.5">
              <div className="h-1.5 rounded-sm bg-black/50 overflow-hidden">
                <div
                  className="h-full bg-[#38bdf8] transition-all duration-150"
                  style={{ width: `${hud.armorHp}%` }}
                />
              </div>
              <div className="h-1.5 rounded-sm bg-black/50 overflow-hidden">
                <div
                  className="h-full bg-[#f59e0b] transition-all duration-100"
                  style={{ width: `${hud.boost}%` }}
                />
              </div>
            </div>
          </div>

          {/* Weapons & Utility Tactical Slots */}
          <div className="flex items-stretch gap-1.5 sm:gap-2 pointer-events-auto">
            {([0, 1] as const).map((idx) => {
              const slot = hud.slots[idx];
              const active = hud.activeSlot === idx;
              return (
                <button
                  key={idx}
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onSelectSlot(idx);
                  }}
                  className={`px-2.5 sm:px-3 py-2 rounded border text-left transition-colors flex-1 min-w-0 sm:flex-none sm:min-w-[118px] cursor-pointer ${
                    active
                      ? 'border-[#f59e0b] text-[#f2efe6]'
                      : 'border-white/12 text-[#9ca397] hover:border-white/30'
                  }`}
                  style={{
                    backgroundColor: active
                      ? 'rgba(34, 38, 30, 0.92)'
                      : 'rgba(15, 19, 17, 0.78)',
                  }}
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-mono-num font-bold">[{idx + 1}]</span>
                    <span className="truncate ml-1">
                      {slot ? slot.shortRole : 'Empty'}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between mt-0.5 gap-1.5 sm:gap-2">
                    <span className="font-display text-lg font-bold leading-tight whitespace-nowrap">
                      {slot ? slot.name : '---'}
                    </span>
                    {slot && (
                      <span className="font-mono-num text-xs font-bold text-[#f59e0b] whitespace-nowrap">
                        {slot.ammoInMag}/{slot.reserve}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}

            {/* Medkit [H] & Frag Grenade [G] */}
            <button
              type="button"
              tabIndex={-1}
              aria-label={`Use Medkit [H] (${hud.medkits} remaining)`}
              onClick={(e) => {
                e.currentTarget.blur();
                onTriggerHeal();
              }}
              className="px-2 sm:px-2.5 py-2 rounded border border-white/12 hover:border-emerald-400 text-left cursor-pointer shrink-0 min-w-[50px] sm:min-w-[58px]"
              style={{ backgroundColor: 'rgba(15, 19, 17, 0.8)' }}
            >
              <div className="text-[10px] font-mono-num text-[#9ca397]">[H] MED</div>
              <div className="font-display text-xl font-bold leading-tight text-emerald-400 font-mono-num">
                {hud.medkits}
              </div>
            </button>

            <button
              type="button"
              tabIndex={-1}
              aria-label={`Throw Frag Grenade [G] (${hud.grenades} remaining)`}
              onClick={(e) => {
                e.currentTarget.blur();
                onTriggerGrenade();
              }}
              className="px-2 sm:px-2.5 py-2 rounded border border-white/12 hover:border-red-400 text-left cursor-pointer shrink-0 min-w-[50px] sm:min-w-[58px]"
              style={{ backgroundColor: 'rgba(15, 19, 17, 0.8)' }}
            >
              <div className="text-[10px] font-mono-num text-[#9ca397]">[G] FRAG</div>
              <div className="font-display text-xl font-bold leading-tight text-red-400 font-mono-num">
                {hud.grenades}
              </div>
            </button>
          </div>
        </div>
      </div>

      {/* Touch Twin-Stick Controls for Mobile / Touch Devices */}
      {isTouchMode && (
        <div className="fixed inset-x-0 bottom-28 px-4 flex items-center justify-between pointer-events-none z-30">
          <div
            ref={movePadRef}
            onTouchStart={(e) => handlePadTouch(e, movePadRef.current, onTouchMove)}
            onTouchMove={(e) => handlePadTouch(e, movePadRef.current, onTouchMove)}
            onTouchEnd={() => onTouchMove(0, 0)}
            onTouchCancel={() => onTouchMove(0, 0)}
            className="w-28 h-28 rounded-full border-2 border-white/25 flex items-center justify-center pointer-events-auto"
            style={{ backgroundColor: 'rgba(15, 19, 17, 0.5)' }}
          >
            <div className="w-10 h-10 rounded-full bg-white/30" />
          </div>

          <div className="flex items-center gap-3 pointer-events-auto">
            <button
              type="button"
              onClick={onTriggerReload}
              className="w-12 h-12 rounded-full border border-white/25 text-xs font-bold text-white"
              style={{ backgroundColor: 'rgba(15, 19, 17, 0.72)' }}
            >
              RLD
            </button>
            <div
              ref={aimPadRef}
              onTouchStart={(e) =>
                handlePadTouch(e, aimPadRef.current, (x, y, a) => onTouchAimFire(x, y, a))
              }
              onTouchMove={(e) =>
                handlePadTouch(e, aimPadRef.current, (x, y, a) => onTouchAimFire(x, y, a))
              }
              onTouchEnd={() => onTouchAimFire(0, 0, false)}
              onTouchCancel={() => onTouchAimFire(0, 0, false)}
              className="w-28 h-28 rounded-full border-2 border-amber-400/60 flex items-center justify-center text-xs font-bold text-amber-300"
              style={{ backgroundColor: 'rgba(245, 158, 11, 0.22)' }}
            >
              AIM / FIRE
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
