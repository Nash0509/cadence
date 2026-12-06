import { triggerHaptic } from '../services/nativeBridge';

export type TempoPhase = 'eccentric' | 'pause_bottom' | 'concentric' | 'pause_top';

export interface TempoPreset {
  id: string;
  label: string;
  name: string;
  eccentricSec: number;
  bottomSec: number;
  concentricSec: number;
  topSec: number;
}

export const TEMPO_PRESETS: TempoPreset[] = [
  { id: '3-1-1-0', label: '3-1-1-0', name: 'Hypertrophy', eccentricSec: 3, bottomSec: 1, concentricSec: 1, topSec: 0 },
  { id: '4-0-1-0', label: '4-0-1-0', name: 'Slow Negative', eccentricSec: 4, bottomSec: 0, concentricSec: 1, topSec: 0 },
  { id: '2-2-1-0', label: '2-2-1-0', name: 'Paused Strength', eccentricSec: 2, bottomSec: 2, concentricSec: 1, topSec: 0 },
  { id: '2-0-1-0', label: '2-0-1-0', name: 'Athletic', eccentricSec: 2, bottomSec: 0, concentricSec: 1, topSec: 0 },
];

export interface TempoTickState {
  phase: TempoPhase;
  phaseLabel: string;
  remainingInPhase: number;
  repCount: number;
}

export class TempoMetronome {
  private ctx: AudioContext | null = null;
  private timerId: number | null = null;
  private running = false;
  private audioEnabled = true;
  private hapticsEnabled = true;

  private ensureAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx || this.ctx.state === 'closed') {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private playTone(freqHz: number, durationMs = 70, gainVal = 0.14): void {
    if (!this.audioEnabled) return;
    const ctx = this.ensureAudioContext();
    if (!ctx) return;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freqHz, ctx.currentTime);

    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(gainVal, ctx.currentTime + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationMs / 1000);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + durationMs / 1000 + 0.02);
  }

  public setPreferences(opts: { audioEnabled?: boolean; hapticsEnabled?: boolean }): void {
    if (opts.audioEnabled !== undefined) this.audioEnabled = opts.audioEnabled;
    if (opts.hapticsEnabled !== undefined) this.hapticsEnabled = opts.hapticsEnabled;
  }

  public start(preset: TempoPreset, onTick: (state: TempoTickState) => void): void {
    this.stop();
    this.running = true;

    const sequence: { phase: TempoPhase; label: string; sec: number; freq: number; haptic: 'light' | 'medium' }[] = [];
    if (preset.eccentricSec > 0) {
      sequence.push({ phase: 'eccentric', label: 'Lower', sec: preset.eccentricSec, freq: 520, haptic: 'light' });
    }
    if (preset.bottomSec > 0) {
      sequence.push({ phase: 'pause_bottom', label: 'Pause', sec: preset.bottomSec, freq: 740, haptic: 'light' });
    }
    if (preset.concentricSec > 0) {
      sequence.push({ phase: 'concentric', label: 'Drive', sec: preset.concentricSec, freq: 980, haptic: 'medium' });
    }
    if (preset.topSec > 0) {
      sequence.push({ phase: 'pause_top', label: 'Lockout', sec: preset.topSec, freq: 620, haptic: 'light' });
    }

    if (sequence.length === 0) return;

    let stepIdx = 0;
    let remaining = sequence[0].sec;
    let repCount = 1;
    let nextTickAt = performance.now();

    const emitCurrent = () => {
      if (!this.running) return;
      const curr = sequence[stepIdx];
      this.playTone(curr.freq, curr.phase === 'concentric' ? 110 : 65);
      if (this.hapticsEnabled) {
        void triggerHaptic(curr.haptic);
      }
      onTick({
        phase: curr.phase,
        phaseLabel: curr.label,
        remainingInPhase: remaining,
        repCount,
      });

      remaining -= 1;
      if (remaining <= 0) {
        stepIdx += 1;
        if (stepIdx >= sequence.length) {
          stepIdx = 0;
          repCount += 1;
        }
        remaining = sequence[stepIdx].sec;
      }

      nextTickAt += 1000;
      const delay = Math.max(50, nextTickAt - performance.now());
      this.timerId = window.setTimeout(emitCurrent, delay);
    };

    emitCurrent();
  }

  public stop(): void {
    this.running = false;
    if (this.timerId !== null) {
      window.clearTimeout(this.timerId);
      this.timerId = null;
    }
    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
