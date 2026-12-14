import React, { useCallback, useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { StatusModal } from './components/StatusModal';
import { TitleScreen } from './components/TitleScreen';
import { TacticalAudio } from './game/audio';
import { GameSimulation } from './game/engine';
import { clamp } from './game/physics';
import { renderMinimap } from './game/renderer';
import {
  loadCareerStats,
  recordMatchResult,
  savePreferredDifficulty,
} from './game/storage';
import {
  type CameraMode,
  ThreeBattlegroundController,
} from './game/three/sceneController';
import type {
  CareerStats,
  Difficulty,
  GamePhase,
  HudSnapshot,
  PlayerInput,
} from './game/types';

const COMPASS_LABELS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

function formatCompassHeading(yawRad: number): string {
  const deg = (((yawRad * 180) / Math.PI + 90) % 360 + 360) % 360;
  const rounded = Math.round(deg) % 360;
  const dir = COMPASS_LABELS[Math.round(deg / 45) % 8];
  return `${rounded.toString().padStart(3, '0')}° ${dir}`;
}

export default function App() {
  const initialCareer = useRef<CareerStats>(loadCareerStats());
  const simRef = useRef<GameSimulation>(new GameSimulation());
  const audioRef = useRef<TacticalAudio>(new TacticalAudio());

  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const ctrlRef = useRef<ThreeBattlegroundController | null>(null);
  const minimapRef = useRef<HTMLCanvasElement | null>(null);
  const compassHeadingRef = useRef<HTMLSpanElement | null>(null);
  const crosshairRef = useRef<HTMLDivElement | null>(null);

  const [phase, setPhase] = useState<GamePhase>('title');
  const [difficulty, setDifficulty] = useState<Difficulty>(
    initialCareer.current.lastDifficulty
  );
  const [career, setCareer] = useState<CareerStats>(initialCareer.current);
  const [muted, setMuted] = useState<boolean>(false);
  const [cameraMode, setCameraMode] = useState<CameraMode>('tps');
  const [isTouchMode, setIsTouchMode] = useState<boolean>(false);
  const [hud, setHud] = useState<HudSnapshot>(() => simRef.current.getHudSnapshot());

  // Mutable 360° camera & input refs read directly by the animation loop (zero React re-renders)
  const camYawRef = useRef<number>(simRef.current.getPlayer().angle);
  const camPitchRef = useRef<number>(0.26);
  const camZoomRef = useRef<number>(1.0);
  const freeLookRef = useRef({ yawOffset: 0, pitchOffset: 0 });
  const camModeRef = useRef<CameraMode>('tps');
  const keysHeldRef = useRef<Set<string>>(new Set());
  const mouseStateRef = useRef({
    screenX: 720,
    screenY: 400,
    down: false,
    justPressed: false,
    rightDown: false,
    lastClientX: 0,
    lastClientY: 0,
    hasMoved: false,
  });
  const pendingOneShotsRef = useRef({
    reload: false,
    interact: false,
    heal: false,
    grenade: false,
    switchSlot: null as 0 | 1 | null,
  });
  const touchInputRef = useRef({
    moveX: 0,
    moveY: 0,
    aimX: 1,
    aimY: 0,
    aimActive: false,
  });
  const viewportSizeRef = useRef({ width: 1440, height: 900 });
  const recordedSummaryRef = useRef<boolean>(false);
  const forceRenderOnceRef = useRef<boolean>(true);
  const lastCompassTextRef = useRef<string>('');

  const exitPointerLockSafe = useCallback(() => {
    try {
      if (document.pointerLockElement) {
        document.exitPointerLock?.();
      }
    } catch {
      // Ignore browser/iframe restrictions
    }
  }, []);

  const syncBodyState = useCallback((nextPhase: GamePhase) => {
    document.body.dataset.state = nextPhase;
    setPhase(nextPhase);
    ctrlRef.current?.setCursorVisible(nextPhase !== 'playing');
    forceRenderOnceRef.current = true;
  }, []);

  const clearInputs = useCallback(() => {
    keysHeldRef.current.clear();
    mouseStateRef.current.down = false;
    mouseStateRef.current.justPressed = false;
    mouseStateRef.current.rightDown = false;
    freeLookRef.current.yawOffset = 0;
    freeLookRef.current.pitchOffset = 0;
    touchInputRef.current.moveX = 0;
    touchInputRef.current.moveY = 0;
    touchInputRef.current.aimActive = false;
    pendingOneShotsRef.current = {
      reload: false,
      interact: false,
      heal: false,
      grenade: false,
      switchSlot: null,
    };
  }, []);

  const startMatch = useCallback(
    (selectedDiff?: Difficulty, fromUserGesture = true) => {
      const diff = selectedDiff ?? difficulty;
      if (fromUserGesture) {
        audioRef.current.unlock();
      }
      simRef.current.startMatch(diff);
      camYawRef.current = simRef.current.getPlayer().angle;
      camPitchRef.current = camModeRef.current === 'fpp' ? 0.04 : 0.26;
      camZoomRef.current = 1.0;
      recordedSummaryRef.current = false;
      clearInputs();
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      ctrlRef.current?.snapCameraToPlayer(
        simRef.current,
        camYawRef.current,
        camModeRef.current,
        camPitchRef.current,
        camZoomRef.current
      );
      ctrlRef.current?.renderer.domElement.focus();
      syncBodyState('playing');
      setHud(simRef.current.getHudSnapshot());
    },
    [clearInputs, difficulty, syncBodyState]
  );

  const pauseMatch = useCallback(() => {
    if (simRef.current.phase !== 'playing') return;
    simRef.current.phase = 'paused';
    exitPointerLockSafe();
    clearInputs();
    syncBodyState('paused');
    setHud(simRef.current.getHudSnapshot());
  }, [clearInputs, exitPointerLockSafe, syncBodyState]);

  const resumeMatch = useCallback(() => {
    if (simRef.current.phase !== 'paused') return;
    simRef.current.phase = 'playing';
    clearInputs();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    ctrlRef.current?.renderer.domElement.focus();
    syncBodyState('playing');
    setHud(simRef.current.getHudSnapshot());
  }, [clearInputs, syncBodyState]);

  const returnToTitle = useCallback(() => {
    simRef.current.setupWorld(difficulty);
    simRef.current.phase = 'title';
    exitPointerLockSafe();
    camYawRef.current = simRef.current.getPlayer().angle;
    clearInputs();
    syncBodyState('title');
    setHud(simRef.current.getHudSnapshot());
  }, [clearInputs, difficulty, exitPointerLockSafe, syncBodyState]);

  const toggleMute = useCallback(() => {
    const next = !audioRef.current.muted;
    audioRef.current.muted = next;
    setMuted(next);
  }, []);

  const toggleCameraMode = useCallback(() => {
    const prev = camModeRef.current;
    const next: CameraMode =
      prev === 'tps' ? 'fpp' : prev === 'fpp' ? 'tactical' : 'tps';
    camModeRef.current = next;
    if (next === 'fpp') {
      camPitchRef.current = clamp(camPitchRef.current, -0.35, 0.35);
    } else if (prev === 'fpp') {
      camPitchRef.current = 0.26;
    }
    setCameraMode(next);
    forceRenderOnceRef.current = true;
  }, []);

  const quickTurn180 = useCallback(() => {
    if (simRef.current.phase !== 'playing') return;
    camYawRef.current += Math.PI;
    forceRenderOnceRef.current = true;
  }, []);

  const handleSelectDifficulty = useCallback((nextDiff: Difficulty) => {
    setDifficulty(nextDiff);
    savePreferredDifficulty(nextDiff);
  }, []);

  const handlersRef = useRef({
    startMatch,
    pauseMatch,
    resumeMatch,
    toggleMute,
    toggleCameraMode,
    quickTurn180,
    exitPointerLockSafe,
  });
  handlersRef.current = {
    startMatch,
    pauseMatch,
    resumeMatch,
    toggleMute,
    toggleCameraMode,
    quickTurn180,
    exitPointerLockSafe,
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const coarse = window.matchMedia?.('(pointer: coarse)').matches;
    if (coarse || ('ontouchstart' in window && window.innerWidth < 900)) {
      setIsTouchMode(true);
    }

    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      handlersRef.current.startMatch(undefined, false);
    } else {
      document.body.dataset.state = 'title';
    }
  }, []);

  // Mount Three.js WebGLRenderer once in dedicated empty container
  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    const ctrl = new ThreeBattlegroundController(mountEl, simRef.current);
    ctrlRef.current = ctrl;
    ctrl.setCursorVisible(simRef.current.phase !== 'playing');

    let disposed = false;
    let frameId = 0;
    let lastRenderedPhase: GamePhase = simRef.current.phase;

    const updateSize = () => {
      const rect = mountEl.getBoundingClientRect();
      const w = Math.max(320, Math.round(rect.width || window.innerWidth));
      const h = Math.max(240, Math.round(rect.height || window.innerHeight));
      viewportSizeRef.current = { width: w, height: h };
      ctrl.setSize(w, h);
      forceRenderOnceRef.current = true;
      if (!mouseStateRef.current.hasMoved) {
        mouseStateRef.current.screenX = w * 0.5;
        mouseStateRef.current.screenY = h * 0.44;
      }
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(mountEl);

    const updateScreenPos = (clientX: number, clientY: number) => {
      const rect = mountEl.getBoundingClientRect();
      mouseStateRef.current.screenX = Math.max(0, Math.min(rect.width, clientX - rect.left));
      mouseStateRef.current.screenY = Math.max(0, Math.min(rect.height, clientY - rect.top));
      mouseStateRef.current.hasMoved = true;
    };

    const isPointerLocked = () =>
      document.pointerLockElement === ctrl.renderer.domElement;

    const onKeyDown = (e: KeyboardEvent) => {
      const code = e.code;
      const sim = simRef.current;

      if (sim.phase === 'title') {
        if (code === 'Enter' || code === 'Space') {
          e.preventDefault();
          handlersRef.current.startMatch();
        }
        return;
      }

      if (code === 'Escape' || code === 'KeyP') {
        e.preventDefault();
        if (sim.phase === 'playing') {
          handlersRef.current.pauseMatch();
        } else if (sim.phase === 'paused') {
          handlersRef.current.resumeMatch();
        }
        return;
      }

      if (code === 'KeyM') {
        handlersRef.current.toggleMute();
        return;
      }

      if (sim.phase !== 'playing') return;

      if (
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight' ||
        code === 'Space' ||
        code === 'AltLeft' ||
        code === 'AltRight'
      ) {
        e.preventDefault();
      }

      keysHeldRef.current.add(code);

      if (!e.repeat) {
        if (code === 'KeyR') pendingOneShotsRef.current.reload = true;
        else if (code === 'KeyF') pendingOneShotsRef.current.interact = true;
        else if (code === 'KeyH') pendingOneShotsRef.current.heal = true;
        else if (code === 'KeyG') pendingOneShotsRef.current.grenade = true;
        else if (code === 'KeyV') handlersRef.current.toggleCameraMode();
        else if (code === 'KeyB' || code === 'KeyX') handlersRef.current.quickTurn180();
        else if (code === 'Digit1') pendingOneShotsRef.current.switchSlot = 0;
        else if (code === 'Digit2') pendingOneShotsRef.current.switchSlot = 1;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysHeldRef.current.delete(e.code);
    };

    const onMouseMove = (e: MouseEvent) => {
      if (simRef.current.phase !== 'playing') return;

      const altHeld =
        e.altKey ||
        keysHeldRef.current.has('AltLeft') ||
        keysHeldRef.current.has('AltRight');

      if (isPointerLocked()) {
        const dx = e.movementX || 0;
        const dy = e.movementY || 0;
        if (altHeld) {
          freeLookRef.current.yawOffset += dx * 0.0032;
          freeLookRef.current.pitchOffset = clamp(
            freeLookRef.current.pitchOffset + dy * 0.0026,
            -0.5,
            0.55
          );
        } else {
          camYawRef.current += dx * 0.0032;
          camPitchRef.current = clamp(
            camPitchRef.current + dy * 0.0026,
            -0.42,
            0.82
          );
        }
        const vp = viewportSizeRef.current;
        mouseStateRef.current.screenX = vp.width * 0.5;
        mouseStateRef.current.screenY = vp.height * 0.5;
        mouseStateRef.current.hasMoved = true;
        return;
      }

      if (mouseStateRef.current.rightDown) {
        const dx =
          typeof e.movementX === 'number' && e.movementX !== 0
            ? e.movementX
            : e.clientX - mouseStateRef.current.lastClientX;
        const dy =
          typeof e.movementY === 'number' && e.movementY !== 0
            ? e.movementY
            : e.clientY - mouseStateRef.current.lastClientY;
        if (altHeld) {
          freeLookRef.current.yawOffset += dx * 0.006;
          freeLookRef.current.pitchOffset = clamp(
            freeLookRef.current.pitchOffset + dy * 0.0045,
            -0.5,
            0.55
          );
        } else {
          camYawRef.current += dx * 0.006;
          camPitchRef.current = clamp(
            camPitchRef.current + dy * 0.0045,
            -0.42,
            0.82
          );
        }
      }
      mouseStateRef.current.lastClientX = e.clientX;
      mouseStateRef.current.lastClientY = e.clientY;
      updateScreenPos(e.clientX, e.clientY);
    };

    const onMouseDown = (e: MouseEvent) => {
      if (simRef.current.phase !== 'playing') return;
      const target = e.target as HTMLElement | null;
      if (target && target.closest('button')) return;

      audioRef.current.unlock();
      mouseStateRef.current.lastClientX = e.clientX;
      mouseStateRef.current.lastClientY = e.clientY;

      if (isPointerLocked()) {
        const vp = viewportSizeRef.current;
        mouseStateRef.current.screenX = vp.width * 0.5;
        mouseStateRef.current.screenY = vp.height * 0.5;
      } else {
        updateScreenPos(e.clientX, e.clientY);
      }

      if (e.button === 0) {
        mouseStateRef.current.down = true;
        mouseStateRef.current.justPressed = true;
        // Request 360° PointerLock Mouse-Look when clicking the 3D playfield (silently fallback if iframe blocks)
        if (!isPointerLocked() && target === ctrl.renderer.domElement) {
          try {
            const req = (
              ctrl.renderer.domElement.requestPointerLock as unknown as () => Promise<void> | void
            )?.();
            if (req && typeof (req as Promise<void>).catch === 'function') {
              (req as Promise<void>).catch(() => {});
            }
          } catch {
            // Iframe or headless fallback stays in cursor/drag/edge mode
          }
        }
      } else if (e.button === 2) {
        mouseStateRef.current.rightDown = true;
      }
    };

    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 0) {
        mouseStateRef.current.down = false;
      } else if (e.button === 2) {
        mouseStateRef.current.rightDown = false;
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (simRef.current.phase !== 'playing') return;
      camZoomRef.current = clamp(camZoomRef.current + e.deltaY * 0.0008, 0.58, 1.58);
    };

    const onContextMenu = (e: MouseEvent) => {
      if (simRef.current.phase === 'playing') {
        e.preventDefault();
      }
    };

    // Touch-swipe look anywhere on the 3D viewport (for mobile 360° camera rotation)
    let lookTouchId: number | null = null;
    let lookTouchX = 0;
    let lookTouchY = 0;
    const onCanvasTouchStart = (e: TouchEvent) => {
      if (simRef.current.phase !== 'playing') return;
      const t = e.changedTouches[0];
      if (!t) return;
      lookTouchId = t.identifier;
      lookTouchX = t.clientX;
      lookTouchY = t.clientY;
    };
    const onCanvasTouchMove = (e: TouchEvent) => {
      if (simRef.current.phase !== 'playing' || lookTouchId === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === lookTouchId) {
          const dx = t.clientX - lookTouchX;
          const dy = t.clientY - lookTouchY;
          lookTouchX = t.clientX;
          lookTouchY = t.clientY;
          camYawRef.current += dx * 0.007;
          camPitchRef.current = clamp(camPitchRef.current + dy * 0.005, -0.42, 0.82);
          break;
        }
      }
    };
    const onCanvasTouchEnd = (e: TouchEvent) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === lookTouchId) {
          lookTouchId = null;
          break;
        }
      }
    };

    const onBlurOrHide = () => {
      keysHeldRef.current.clear();
      mouseStateRef.current.down = false;
      mouseStateRef.current.justPressed = false;
      mouseStateRef.current.rightDown = false;
    };

    const onFirstTouch = () => {
      setIsTouchMode(true);
    };

    const dom = ctrl.renderer.domElement;
    dom.addEventListener('touchstart', onCanvasTouchStart, { passive: true });
    dom.addEventListener('touchmove', onCanvasTouchMove, { passive: true });
    dom.addEventListener('touchend', onCanvasTouchEnd, { passive: true });
    dom.addEventListener('touchcancel', onCanvasTouchEnd, { passive: true });

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('blur', onBlurOrHide);
    window.addEventListener('touchstart', onFirstTouch, { passive: true, once: true });
    document.addEventListener('visibilitychange', onBlurOrHide);

    let lastTime = performance.now();
    let hudTimer = 0;
    let lastSig = '';

    const tick = () => {
      if (disposed) return;

      const now = performance.now();
      const rawDt = Math.max(0, Math.min(0.08, (now - lastTime) / 1000));
      lastTime = now;

      const sim = simRef.current;
      let shouldDrawMinimap = false;
      if (sim.phase !== lastRenderedPhase) {
        lastRenderedPhase = sim.phase;
        forceRenderOnceRef.current = true;
        shouldDrawMinimap = true;
      }

      if (sim.phase === 'title') {
        sim.stepTitleCamera(rawDt);
      } else if (sim.phase === 'playing') {
        const held = keysHeldRef.current;
        const touch = touchInputRef.current;
        const altHeld = held.has('AltLeft') || held.has('AltRight');
        const locked = isPointerLocked();

        // 1. Continuous 360° Yaw & Pitch controls (Q/E, Z/C, Screen-Edge Turn when unlocked)
        let yawDelta = 0;
        if (held.has('KeyQ')) yawDelta -= 2.4 * rawDt;
        if (held.has('KeyE')) yawDelta += 2.4 * rawDt;

        // Smooth Screen-Edge 360° turn when unlocked so user can look behind with mouse alone
        if (!locked && !isTouchMode && mouseStateRef.current.hasMoved && !mouseStateRef.current.rightDown) {
          const vpW = viewportSizeRef.current.width;
          const sx = mouseStateRef.current.screenX;
          if (sx < vpW * 0.11) {
            const strength = 1 - sx / (vpW * 0.11);
            yawDelta -= (0.9 + strength * 1.8) * rawDt;
          } else if (sx > vpW * 0.89) {
            const strength = (sx - vpW * 0.89) / (vpW * 0.11);
            yawDelta += (0.9 + strength * 1.8) * rawDt;
          }
        }

        if (altHeld) {
          freeLookRef.current.yawOffset += yawDelta;
        } else {
          camYawRef.current += yawDelta;
          // Spring Free-Look offset smoothly back to zero on release
          const kSpring = 1 - Math.exp(-14 * rawDt);
          freeLookRef.current.yawOffset *= 1 - kSpring;
          freeLookRef.current.pitchOffset *= 1 - kSpring;
        }

        if (held.has('KeyZ')) {
          camPitchRef.current = clamp(camPitchRef.current - 1.3 * rawDt, -0.42, 0.82);
        }
        if (held.has('KeyC')) {
          camPitchRef.current = clamp(camPitchRef.current + 1.3 * rawDt, -0.42, 0.82);
        }

        // 2. Camera-relative WASD movement (always relative to body aim heading camYawRef)
        let fwdInput = 0;
        let strafeInput = 0;
        if (held.has('KeyW') || held.has('ArrowUp')) fwdInput += 1;
        if (held.has('KeyS') || held.has('ArrowDown')) fwdInput -= 1;
        if (held.has('KeyD') || held.has('ArrowRight')) strafeInput += 1;
        if (held.has('KeyA') || held.has('ArrowLeft')) strafeInput -= 1;

        fwdInput -= touch.moveY;
        strafeInput += touch.moveX;

        const yaw = camYawRef.current;
        const fwdX = Math.cos(yaw);
        const fwdY = Math.sin(yaw);
        const rightX = -Math.sin(yaw);
        const rightY = Math.cos(yaw);

        const moveX = fwdX * fwdInput + rightX * strafeInput;
        const moveY = fwdY * fwdInput + rightY * strafeInput;

        const player = sim.getPlayer();
        const vp = viewportSizeRef.current;
        let aimWorldX: number;
        let aimWorldY: number;

        if (touch.aimActive) {
          const tFwd = -touch.aimY;
          const tRight = touch.aimX;
          aimWorldX = player.x + (fwdX * tFwd + rightX * tRight) * 260;
          aimWorldY = player.y + (fwdY * tFwd + rightY * tRight) * 260;
        } else if (locked) {
          const aim = ctrl.getAimWorld(0, 0, sim);
          aimWorldX = aim.x;
          aimWorldY = aim.y;
        } else if (mouseStateRef.current.hasMoved && !altHeld) {
          const ndcX = (mouseStateRef.current.screenX / vp.width) * 2 - 1;
          const ndcY = -(mouseStateRef.current.screenY / vp.height) * 2 + 1;
          const aim = ctrl.getAimWorld(ndcX, ndcY, sim);
          aimWorldX = aim.x;
          aimWorldY = aim.y;
        } else {
          aimWorldX = player.x + fwdX * 280;
          aimWorldY = player.y + fwdY * 280;
        }

        const input: PlayerInput = {
          moveX,
          moveY,
          aimWorldX,
          aimWorldY,
          fireHeld: mouseStateRef.current.down || touch.aimActive,
          fireJustPressed: mouseStateRef.current.justPressed || touch.aimActive,
          reloadJustPressed: pendingOneShotsRef.current.reload,
          interactJustPressed: pendingOneShotsRef.current.interact,
          healJustPressed: pendingOneShotsRef.current.heal,
          grenadeJustPressed: pendingOneShotsRef.current.grenade,
          sprintHeld: held.has('ShiftLeft') || held.has('ShiftRight'),
          switchSlot: pendingOneShotsRef.current.switchSlot,
        };

        mouseStateRef.current.justPressed = false;
        pendingOneShotsRef.current.reload = false;
        pendingOneShotsRef.current.interact = false;
        pendingOneShotsRef.current.heal = false;
        pendingOneShotsRef.current.grenade = false;
        pendingOneShotsRef.current.switchSlot = null;

        sim.step(rawDt, input);
        audioRef.current.playBatch(sim.consumeSoundQueue());

        // Update tactical crosshair DOM position directly
        if (crosshairRef.current) {
          const cx = locked ? vp.width * 0.5 : mouseStateRef.current.screenX;
          const cy = locked ? vp.height * 0.5 : mouseStateRef.current.screenY;
          const scale = 1 + Math.min(0.6, player.recoilKick * 0.08);
          crosshairRef.current.style.transform = `translate3d(${cx}px, ${cy}px, 0) translate(-50%, -50%) scale(${scale})`;
        }

        // Update 360° Compass DOM heading directly
        if (compassHeadingRef.current) {
          const viewYaw = camYawRef.current + freeLookRef.current.yawOffset;
          const hdg = formatCompassHeading(viewYaw);
          if (hdg !== lastCompassTextRef.current) {
            lastCompassTextRef.current = hdg;
            compassHeadingRef.current.textContent = hdg;
          }
        }

        if ((sim.phase as GamePhase) === 'gameover' && !recordedSummaryRef.current) {
          recordedSummaryRef.current = true;
          forceRenderOnceRef.current = true;
          shouldDrawMinimap = true;
          handlersRef.current.exitPointerLockSafe();
          ctrl.setCursorVisible(true);
          if (sim.summary) {
            const updatedCareer = recordMatchResult(sim.summary);
            setCareer(updatedCareer);
          }
          document.body.dataset.state = 'gameover';
          setPhase('gameover');
          setHud(sim.getHudSnapshot());
        }
      }

      // Throttled HUD sync (~15Hz or on discrete state change)
      hudTimer += rawDt;
      if (sim.phase === 'playing' && hudTimer >= 0.065) {
        hudTimer = 0;
        shouldDrawMinimap = true;
        const snap = sim.getHudSnapshot();
        const sig = `${snap.hp}|${snap.armorHp}|${snap.aliveCount}|${snap.kills}|${snap.activeSlot}|${snap.slots[0]?.ammoInMag ?? -1}|${snap.slots[1]?.ammoInMag ?? -1}|${snap.medkits}|${snap.grenades}|${snap.zoneTimer}|${snap.isHealing}|${snap.isReloading}|${snap.nearbyLootLabel ?? ''}|${snap.killFeed.length}`;
        if (sig !== lastSig) {
          lastSig = sig;
          setHud(snap);
        }
      }

      // Render 3D scene
      const isLivePhase = sim.phase === 'title' || sim.phase === 'playing';
      if (isLivePhase || forceRenderOnceRef.current) {
        if (forceRenderOnceRef.current) shouldDrawMinimap = true;
        forceRenderOnceRef.current = false;

        ctrl.update(
          rawDt,
          sim,
          camYawRef.current + freeLookRef.current.yawOffset,
          camModeRef.current,
          camPitchRef.current + freeLookRef.current.pitchOffset,
          camZoomRef.current
        );
        ctrl.render();

        if (
          shouldDrawMinimap &&
          minimapRef.current &&
          (sim.phase === 'playing' || sim.phase === 'paused')
        ) {
          const mCtx = minimapRef.current.getContext('2d');
          if (mCtx) {
            renderMinimap(mCtx, sim, minimapRef.current.width);
          }
        }
      }

      if (ctrl.isSoftwareGl) {
        ctrl.afterDraw(tick);
      } else {
        frameId = window.requestAnimationFrame(tick);
      }
    };

    if (ctrl.isSoftwareGl) {
      ctrl.render();
      ctrl.afterDraw(tick);
    } else {
      frameId = window.requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      ro.disconnect();
      dom.removeEventListener('touchstart', onCanvasTouchStart);
      dom.removeEventListener('touchmove', onCanvasTouchMove);
      dom.removeEventListener('touchend', onCanvasTouchEnd);
      dom.removeEventListener('touchcancel', onCanvasTouchEnd);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('blur', onBlurOrHide);
      document.removeEventListener('visibilitychange', onBlurOrHide);
      ctrl.dispose();
      ctrlRef.current = null;
    };
  }, []);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#0f1311]">
      {/* Isolated WebGL Canvas Mount */}
      <div
        ref={canvasMountRef}
        className="fixed inset-0 z-10 w-full h-full"
      />

      {/* Screen-Space Tactical Aim Crosshair (3D Raycast Reticle) */}
      {phase === 'playing' && !isTouchMode && (
        <div
          ref={crosshairRef}
          aria-hidden="true"
          className="fixed top-0 left-0 z-25 pointer-events-none"
          style={{ transform: 'translate3d(50vw, 44vh, 0) translate(-50%, -50%)' }}
        >
          <svg width="28" height="28" viewBox="0 0 28 28">
            <line x1="14" y1="2" x2="14" y2="9" stroke="#f8fafc" strokeWidth="2" />
            <line x1="14" y1="19" x2="14" y2="26" stroke="#f8fafc" strokeWidth="2" />
            <line x1="2" y1="14" x2="9" y2="14" stroke="#f8fafc" strokeWidth="2" />
            <line x1="19" y1="14" x2="26" y2="14" stroke="#f8fafc" strokeWidth="2" />
            <circle cx="14" cy="14" r="2.2" fill="#f59e0b" />
          </svg>
        </div>
      )}

      {/* Screen 1: Title Screen */}
      {phase === 'title' && (
        <TitleScreen
          difficulty={difficulty}
          onSelectDifficulty={handleSelectDifficulty}
          onStart={() => startMatch()}
          career={career}
        />
      )}

      {/* Screen 2: Active Playing HUD */}
      {(phase === 'playing' || phase === 'paused') && (
        <GameHud
          hud={hud}
          minimapRef={minimapRef}
          compassHeadingRef={compassHeadingRef}
          muted={muted}
          cameraMode={cameraMode}
          isTouchMode={isTouchMode}
          onToggleMute={toggleMute}
          onToggleCamera={toggleCameraMode}
          onQuickTurn={quickTurn180}
          onPause={pauseMatch}
          onRestart={() => startMatch()}
          onSelectSlot={(slot) => {
            pendingOneShotsRef.current.switchSlot = slot;
          }}
          onTriggerHeal={() => {
            pendingOneShotsRef.current.heal = true;
          }}
          onTriggerReload={() => {
            pendingOneShotsRef.current.reload = true;
          }}
          onTriggerGrenade={() => {
            pendingOneShotsRef.current.grenade = true;
          }}
          onTouchMove={(mx, my) => {
            touchInputRef.current.moveX = mx;
            touchInputRef.current.moveY = my;
          }}
          onTouchAimFire={(dx, dy, firing) => {
            touchInputRef.current.aimX = dx;
            touchInputRef.current.aimY = dy;
            touchInputRef.current.aimActive = firing;
          }}
        />
      )}

      {/* Screen 3: Pause / Victory / Defeat Modal */}
      {(phase === 'paused' || phase === 'gameover') && (
        <StatusModal
          mode={phase}
          summary={hud.summary}
          onResume={resumeMatch}
          onRestart={() => startMatch()}
          onTitle={returnToTitle}
        />
      )}
    </main>
  );
}
