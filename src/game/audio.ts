import type { SoundEvent, WeaponId } from './types';

export class TacticalAudio {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.noiseBuffer && this.ctx) {
      const len = this.ctx.sampleRate * 0.6;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }
    return this.ctx;
  }

  unlock(): void {
    this.ensureContext();
  }

  playBatch(events: SoundEvent[]): void {
    if (this.muted || events.length === 0) return;
    for (let i = 0; i < events.length; i++) {
      this.play(events[i]);
    }
  }

  play(ev: SoundEvent): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const vol = Math.max(0.03, Math.min(1, ev.distanceFactor ?? 1));
    const now = ctx.currentTime;
    const pitchVar = 0.93 + Math.random() * 0.14;

    switch (ev.type) {
      case 'shoot':
        this.playGunshot(ctx, now, ev.weaponId ?? 'p92', vol, pitchVar);
        break;
      case 'reload':
        this.playTone(ctx, now, 520, 740, 0.06, 'triangle', 0.08 * vol);
        this.playTone(ctx, now + 0.09, 680, 920, 0.05, 'sine', 0.07 * vol);
        break;
      case 'empty':
        this.playTone(ctx, now, 340, 220, 0.04, 'square', 0.08);
        break;
      case 'hit':
        this.playTone(ctx, now, 920 * pitchVar, 420, 0.055, 'triangle', 0.14 * vol);
        break;
      case 'armor_hit':
        this.playTone(ctx, now, 1380 * pitchVar, 720, 0.075, 'sawtooth', 0.12 * vol);
        break;
      case 'hurt':
        this.playTone(ctx, now, 190, 85, 0.11, 'sawtooth', 0.16);
        break;
      case 'pickup':
        this.playTone(ctx, now, 540, 880, 0.08, 'sine', 0.12);
        break;
      case 'heal':
        this.playTone(ctx, now, 440, 660, 0.14, 'sine', 0.12);
        this.playTone(ctx, now + 0.1, 660, 990, 0.18, 'sine', 0.12);
        break;
      case 'throw':
        this.playNoise(ctx, now, 0.09, 950, 'bandpass', 0.1 * vol);
        break;
      case 'explosion':
        this.playNoise(ctx, now, 0.52, 240, 'lowpass', 0.42 * vol);
        this.playTone(ctx, now, 115, 32, 0.45, 'sawtooth', 0.34 * vol);
        break;
      case 'kill':
        this.playTone(ctx, now, 620, 980, 0.1, 'triangle', 0.16 * vol);
        break;
      case 'victory':
        this.playTone(ctx, now, 523.25, 523.25, 0.14, 'triangle', 0.18);
        this.playTone(ctx, now + 0.14, 659.25, 659.25, 0.14, 'triangle', 0.18);
        this.playTone(ctx, now + 0.28, 783.99, 783.99, 0.16, 'triangle', 0.18);
        this.playTone(ctx, now + 0.44, 1046.5, 1046.5, 0.36, 'triangle', 0.22);
        break;
      case 'defeat':
        this.playTone(ctx, now, 320, 220, 0.18, 'sawtooth', 0.16);
        this.playTone(ctx, now + 0.18, 220, 130, 0.32, 'sawtooth', 0.18);
        break;
    }
  }

  private playGunshot(
    ctx: AudioContext,
    now: number,
    weaponId: WeaponId,
    vol: number,
    pitchVar: number
  ): void {
    const profile: Record<
      WeaponId,
      { dur: number; filterHz: number; toneStart: number; toneEnd: number; gain: number }
    > = {
      p92: { dur: 0.09, filterHz: 1800, toneStart: 240, toneEnd: 75, gain: 0.18 },
      ump45: { dur: 0.08, filterHz: 2100, toneStart: 280, toneEnd: 90, gain: 0.17 },
      m416: { dur: 0.11, filterHz: 1600, toneStart: 220, toneEnd: 65, gain: 0.22 },
      akm: { dur: 0.13, filterHz: 1200, toneStart: 185, toneEnd: 55, gain: 0.25 },
      s12k: { dur: 0.22, filterHz: 950, toneStart: 155, toneEnd: 42, gain: 0.32 },
      awm: { dur: 0.28, filterHz: 1100, toneStart: 260, toneEnd: 40, gain: 0.35 },
    };
    const p = profile[weaponId];
    this.playNoise(ctx, now, p.dur, p.filterHz * pitchVar, 'lowpass', p.gain * vol);
    this.playTone(
      ctx,
      now,
      p.toneStart * pitchVar,
      p.toneEnd,
      p.dur * 0.85,
      'triangle',
      p.gain * 0.7 * vol
    );
  }

  private playTone(
    ctx: AudioContext,
    startTime: number,
    f1: number,
    f2: number,
    dur: number,
    type: OscillatorType,
    gainPeak: number
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f1, startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f2), startTime + dur);

    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(gainPeak, startTime + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + dur);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.01);
  }

  private playNoise(
    ctx: AudioContext,
    startTime: number,
    dur: number,
    freqHz: number,
    filterType: BiquadFilterType,
    gainPeak: number
  ): void {
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freqHz, startTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainPeak, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(startTime);
    src.stop(startTime + dur + 0.01);
  }
}
