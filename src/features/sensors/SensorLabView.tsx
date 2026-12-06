import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  Check,
  CheckCircle2,
  Compass,
  Flame,
  Footprints,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Timer,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { db } from '../../db/database';
import { formatDurationMinutes, formatShortDate, toDateKey } from '../../lib/date';
import { cn } from '../../lib/cn';
import { TEMPO_PRESETS, TempoMetronome, type TempoPreset, type TempoTickState } from '../../lib/tempoAudio';
import { isNativeApp, triggerHaptic } from '../../services/nativeBridge';
import {
  formatPace,
  projectRouteToSvg,
  startCadenceMonitor,
} from '../../services/sensorBridge';
import { ConditioningTrackerView } from '../gym/ConditioningTrackerView';

type SensorModuleTab = 'gps' | 'cadence' | 'tempo';

interface IntervalPreset {
  id: string;
  name: string;
  workSec: number;
  restSec: number;
  rounds: number;
  tag: string;
}

const INTERVAL_PRESETS: IntervalPreset[] = [
  { id: 'wrestling', name: 'Wrestling 3:00 / 1:00', workSec: 180, restSec: 60, rounds: 3, tag: '3×3m' },
  { id: 'tabata', name: 'Tabata 0:20 / 0:10', workSec: 20, restSec: 10, rounds: 8, tag: '8×20s' },
  { id: 'emom', name: 'EMOM 1:00 × 10', workSec: 60, restSec: 0, rounds: 10, tag: '10m' },
  { id: 'zone2surge', name: 'Zone 2 Surge 1:30 / 0:30', workSec: 90, restSec: 30, rounds: 6, tag: '6×90s' },
];

function getStrideZone(spm: number): { label: string; bg: string; text: string } {
  if (spm <= 0) return { label: 'Idle', bg: 'bg-[#F1F5F9]', text: 'text-[#64748B]' };
  if (spm < 135) return { label: 'Walk / Warm-up', bg: 'bg-[#EFF6FF]', text: 'text-[#2563EB]' };
  if (spm < 165) return { label: 'Aerobic Jog', bg: 'bg-[#FEF3C7]', text: 'text-[#B45309]' };
  if (spm <= 185) return { label: 'Optimal Tempo (165–185)', bg: 'bg-[#ECFDF5]', text: 'text-[#059669]' };
  return { label: 'High-Output Sprint', bg: 'bg-[#FFF7ED]', text: 'text-[#EA580C]' };
}

function playIntervalBeep(freq = 880, durationMs = 120): void {
  if (typeof window === 'undefined') return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;
  try {
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.14, ctx.currentTime + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationMs / 1000);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + durationMs / 1000 + 0.03);
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, durationMs + 100);
  } catch {
    // Audio optional
  }
}

export const SensorLabView: React.FC = () => {
  const todayKey = toDateKey();
  const profile = useLiveQuery(() => db.profile.get('user'), []);
  const metrics = useLiveQuery(() => db.dailyMetrics.toArray(), []);
  const sessions = useLiveQuery(() => db.workoutSessions.toArray(), []);

  const [moduleTab, setModuleTab] = useState<SensorModuleTab>('gps');
  const [savedBanner, setSavedBanner] = useState<string | null>(null);

  // Live Accelerometer Pedometer & Cadence State
  const [cadenceListening, setCadenceListening] = useState(false);
  const [cadenceSimulating, setCadenceSimulating] = useState(false);
  const [liveSteps, setLiveSteps] = useState(0);
  const [liveCadenceSpm, setLiveCadenceSpm] = useState(0);
  const stopCadenceRef = useRef<(() => Promise<void>) | null>(null);
  const simCadenceTimerRef = useRef<number | null>(null);

  // Tempo Metronome State
  const [tempoPreset, setTempoPreset] = useState<TempoPreset>(TEMPO_PRESETS[0]);
  const [tempoRunning, setTempoRunning] = useState(false);
  const [tempoAudioOn, setTempoAudioOn] = useState(true);
  const [tempoTick, setTempoTick] = useState<TempoTickState | null>(null);
  const tempoEngineRef = useRef<TempoMetronome | null>(null);

  // Conditioning Interval Timer State
  const [intervalPreset, setIntervalPreset] = useState<IntervalPreset>(INTERVAL_PRESETS[0]);
  const [intervalRunning, setIntervalRunning] = useState(false);
  const [intervalPhase, setIntervalPhase] = useState<'work' | 'rest' | 'done'>('work');
  const [intervalRound, setIntervalRound] = useState(1);
  const [intervalSecLeft, setIntervalSecLeft] = useState(INTERVAL_PRESETS[0].workSec);

  useEffect(() => {
    tempoEngineRef.current = new TempoMetronome();
    return () => {
      tempoEngineRef.current?.stop();
      void stopCadenceRef.current?.();
      if (simCadenceTimerRef.current !== null) window.clearInterval(simCadenceTimerRef.current);
    };
  }, []);

  useEffect(() => {
    tempoEngineRef.current?.setPreferences({ audioEnabled: tempoAudioOn, hapticsEnabled: true });
  }, [tempoAudioOn]);

  useEffect(() => {
    if (!intervalRunning) return;
    const id = window.setInterval(() => {
      setIntervalSecLeft((prev) => {
        if (prev > 1) return prev - 1;

        if (intervalPhase === 'work') {
          if (intervalPreset.restSec > 0) {
            playIntervalBeep(620, 140);
            void triggerHaptic('medium');
            setIntervalPhase('rest');
            return intervalPreset.restSec;
          }
          if (intervalRound < intervalPreset.rounds) {
            playIntervalBeep(920, 140);
            void triggerHaptic('medium');
            setIntervalRound((r) => r + 1);
            return intervalPreset.workSec;
          }
          playIntervalBeep(1040, 220);
          void triggerHaptic('success');
          setIntervalRunning(false);
          setIntervalPhase('done');
          return 0;
        }

        if (intervalPhase === 'rest') {
          if (intervalRound < intervalPreset.rounds) {
            playIntervalBeep(920, 160);
            void triggerHaptic('medium');
            setIntervalRound((r) => r + 1);
            setIntervalPhase('work');
            return intervalPreset.workSec;
          }
          playIntervalBeep(1040, 220);
          void triggerHaptic('success');
          setIntervalRunning(false);
          setIntervalPhase('done');
          return 0;
        }

        return 0;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [intervalRunning, intervalPhase, intervalRound, intervalPreset]);

  const todayMetric = useMemo(
    () => (metrics ?? []).find((m) => m.dateKey === todayKey),
    [metrics, todayKey]
  );

  const latestWeightKg = useMemo(() => {
    const withW = (metrics ?? [])
      .filter((m) => typeof m.weightKg === 'number' && m.weightKg > 0)
      .sort((a, b) => b.dateKey.localeCompare(a.dateKey));
    return withW[0]?.weightKg ?? profile?.targetWeightKg ?? 77;
  }, [metrics, profile]);

  const conditioningSessions = useMemo(
    () =>
      (sessions ?? [])
        .filter((s) => s.status === 'completed' && s.sessionKind === 'conditioning' && s.telemetry)
        .sort((a, b) => b.startedAt - a.startedAt),
    [sessions]
  );

  const hasGeo = typeof navigator !== 'undefined' && 'geolocation' in navigator;
  const hasMotion =
    isNativeApp() || (typeof window !== 'undefined' && 'DeviceMotionEvent' in window);
  const hasWakeLock = typeof navigator !== 'undefined' && 'wakeLock' in navigator;

  const handleToggleShake = async () => {
    if (!profile) return;
    await triggerHaptic('light');
    const nextVal = !profile.shakeToRestEnabled;
    await db.profile.update('user', { shakeToRestEnabled: nextVal });
    setSavedBanner(nextVal ? 'Shake-to-Rest enabled during active sets' : 'Shake-to-Rest turned off');
    window.setTimeout(() => setSavedBanner(null), 2600);
  };

  const stopAllCadence = async () => {
    await stopCadenceRef.current?.();
    stopCadenceRef.current = null;
    if (simCadenceTimerRef.current !== null) {
      window.clearInterval(simCadenceTimerRef.current);
      simCadenceTimerRef.current = null;
    }
    setCadenceListening(false);
    setCadenceSimulating(false);
  };

  const handleToggleLiveCadence = async () => {
    await triggerHaptic('medium');
    if (cadenceListening) {
      await stopAllCadence();
      return;
    }
    await stopAllCadence();
    setLiveSteps(0);
    setLiveCadenceSpm(0);
    setCadenceListening(true);
    stopCadenceRef.current = await startCadenceMonitor((stats) => {
      setLiveSteps(stats.steps);
      setLiveCadenceSpm(stats.cadenceSpm);
    });
  };

  const handleToggleSimulatedCadence = async () => {
    await triggerHaptic('medium');
    if (cadenceSimulating) {
      await stopAllCadence();
      return;
    }
    await stopAllCadence();
    setLiveSteps(0);
    setLiveCadenceSpm(176);
    setCadenceSimulating(true);
    let tickIdx = 0;
    simCadenceTimerRef.current = window.setInterval(() => {
      tickIdx += 1;
      setLiveSteps((s) => s + 3);
      setLiveCadenceSpm(173 + (tickIdx % 7));
    }, 1000);
  };

  const handleSyncStepsToToday = async () => {
    if (liveSteps <= 0) return;
    await triggerHaptic('success');
    const existing = await db.dailyMetrics.get(todayKey);
    const nextTotal = (existing?.steps ?? 0) + liveSteps;
    await db.dailyMetrics.put({
      ...(existing ?? { dateKey: todayKey, waterMl: 0 }),
      steps: nextTotal,
    });
    setSavedBanner(`Synced +${liveSteps} steps (${nextTotal.toLocaleString()} today)`);
    setLiveSteps(0);
    window.setTimeout(() => setSavedBanner(null), 2600);
  };

  const handleToggleTempo = () => {
    if (!tempoEngineRef.current) return;
    if (tempoRunning) {
      tempoEngineRef.current.stop();
      setTempoRunning(false);
      setTempoTick(null);
    } else {
      setTempoRunning(true);
      tempoEngineRef.current.start(tempoPreset, (state) => setTempoTick(state));
    }
  };

  const handleSelectTempoPreset = (next: TempoPreset) => {
    setTempoPreset(next);
    if (tempoRunning && tempoEngineRef.current) {
      tempoEngineRef.current.start(next, (state) => setTempoTick(state));
    }
  };

  const handleSelectIntervalPreset = (next: IntervalPreset) => {
    setIntervalPreset(next);
    setIntervalRunning(false);
    setIntervalPhase('work');
    setIntervalRound(1);
    setIntervalSecLeft(next.workSec);
  };

  const handleResetInterval = () => {
    setIntervalRunning(false);
    setIntervalPhase('work');
    setIntervalRound(1);
    setIntervalSecLeft(intervalPreset.workSec);
  };

  const todaySteps = todayMetric?.steps ?? 0;
  const stepPct = Math.min(100, Math.round((todaySteps / 8000) * 100));
  const strideZone = getStrideZone(liveCadenceSpm);

  // Radial cadence gauge math (0..200 spm)
  const cadenceRadius = 58;
  const cadenceCirc = 2 * Math.PI * cadenceRadius;
  const cadenceRatio = Math.min(1, Math.max(0, liveCadenceSpm / 200));

  // Interval ring math
  const phaseTotalSec =
    intervalPhase === 'rest'
      ? Math.max(1, intervalPreset.restSec)
      : Math.max(1, intervalPreset.workSec);
  const intervalPct = intervalPhase === 'done' ? 1 : intervalSecLeft / phaseTotalSec;
  const intRadius = 52;
  const intCirc = 2 * Math.PI * intRadius;

  return (
    <div className="space-y-5">
      {/* Editorial Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <div className="text-xs font-bold uppercase tracking-wider text-[#2563EB]">
            Phone Telemetry &amp; Conditioning
          </div>
          <h1 className="mt-0.5 text-[26px] sm:text-3xl font-extrabold tracking-tight text-[#0B1220]">
            Sensor Lab
          </h1>
        </div>

        {/* Module Switcher */}
        <div className="inline-flex rounded-2xl bg-white p-1 shadow-card border border-slate-900/[0.05] self-start sm:self-auto">
          {(
            [
              { id: 'gps', label: 'GPS Track' },
              { id: 'cadence', label: 'Step & Cadence' },
              { id: 'tempo', label: 'Tempo & HIIT' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setModuleTab(t.id)}
              className={cn(
                'rounded-xl px-3.5 py-1.5 text-xs font-bold transition-colors',
                moduleTab === t.id
                  ? 'bg-[#2563EB] text-white shadow-sm'
                  : 'text-[#64748B] hover:text-[#0B1220]'
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Hardware Sensor Status Strip + Interactive Shake-to-Rest Switch */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="rounded-[20px] bg-white px-3.5 py-3 shadow-card border border-slate-900/[0.05] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[10px] font-semibold text-[#64748B]">GPS Route Engine</div>
            <div className="mt-0.5 text-xs font-bold text-[#0B1220] truncate">
              {isNativeApp() ? 'Native Fused' : hasGeo ? 'Geolocation Ready' : 'Sim Mode'}
            </div>
          </div>
          <span
            className={cn(
              'h-2.5 w-2.5 shrink-0 rounded-full',
              hasGeo ? 'bg-[#10B981]' : 'bg-[#F59E0B]'
            )}
          />
        </div>

        <div className="rounded-[20px] bg-white px-3.5 py-3 shadow-card border border-slate-900/[0.05] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[10px] font-semibold text-[#64748B]">3-Axis Motion</div>
            <div className="mt-0.5 text-xs font-bold text-[#0B1220] truncate">
              {hasMotion ? 'Accelerometer Ready' : 'Simulator Ready'}
            </div>
          </div>
          <span
            className={cn(
              'h-2.5 w-2.5 shrink-0 rounded-full',
              hasMotion ? 'bg-[#10B981]' : 'bg-[#2563EB]'
            )}
          />
        </div>

        <div className="rounded-[20px] bg-white px-3.5 py-3 shadow-card border border-slate-900/[0.05] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[10px] font-semibold text-[#64748B]">Screen WakeLock</div>
            <div className="mt-0.5 text-xs font-bold text-[#0B1220] truncate">
              {hasWakeLock ? 'Supported' : 'Auto-Sleep'}
            </div>
          </div>
          <ShieldCheck
            className={cn('h-4 w-4 shrink-0', hasWakeLock ? 'text-[#10B981]' : 'text-[#94A3B8]')}
          />
        </div>

        <div className="rounded-[20px] bg-white px-3.5 py-3 shadow-card border border-slate-900/[0.05] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Smartphone className="h-4 w-4 shrink-0 text-[#2563EB]" />
            <div className="min-w-0">
              <div className="text-[10px] font-semibold text-[#64748B]">Shake-to-Rest</div>
              <div className="text-xs font-bold text-[#0B1220]">
                {profile?.shakeToRestEnabled ? 'Armed' : 'Off'}
              </div>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-label="Toggle Shake-to-Rest"
            aria-checked={Boolean(profile?.shakeToRestEnabled)}
            onClick={handleToggleShake}
            className={cn(
              'relative h-6 w-11 shrink-0 rounded-full transition-colors',
              profile?.shakeToRestEnabled ? 'bg-[#10B981]' : 'bg-slate-300'
            )}
          >
            <span
              className={cn(
                'block h-5 w-5 rounded-full bg-white shadow transition-transform',
                profile?.shakeToRestEnabled ? 'translate-x-5.5' : 'translate-x-0.5'
              )}
            />
          </button>
        </div>
      </div>

      <AnimatePresence>
        {savedBanner && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="flex items-center gap-2 rounded-[20px] bg-[#ECFDF5] px-4 py-3 text-xs font-bold text-[#065F46]"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
            <span>{savedBanner}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Module 1: GPS Conditioning Tracker + Recent GPS Route Cards */}
      {moduleTab === 'gps' && (
        <div className="space-y-5">
          <ConditioningTrackerView
            weightKg={latestWeightKg}
            onSaved={({ distanceKm, durationSec }) =>
              setSavedBanner(
                `Saved ${distanceKm.toFixed(2)} km route in ${formatDurationMinutes(durationSec)}`
              )
            }
          />

          {/* Saved Conditioning Route Cards */}
          <section className="rounded-[24px] bg-white p-5 shadow-card border border-slate-900/[0.05] space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Compass className="h-4.5 w-4.5 text-[#2563EB]" />
                <h2 className="text-[17px] font-bold text-[#0B1220]">Saved GPS Routes</h2>
              </div>
              <span className="rounded-full bg-[#F4F6F9] px-2.5 py-1 font-mono text-[11px] font-semibold text-[#64748B]">
                {conditioningSessions.length} logged
              </span>
            </div>

            {conditioningSessions.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {conditioningSessions.map((s) => {
                  const tel = s.telemetry!;
                  const proj = projectRouteToSvg(tel.route, 240, 110, 14);
                  return (
                    <div
                      key={s.id}
                      className="rounded-[20px] bg-[#F4F6F9]/75 border border-slate-900/[0.05] p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-extrabold text-[#0B1220]">{s.name}</div>
                          <div className="text-[11px] font-semibold text-[#64748B]">
                            {formatShortDate(s.dateKey)} · {formatDurationMinutes(tel.durationSec)}
                          </div>
                        </div>
                        <span className="rounded-full bg-[#ECFDF5] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#059669]">
                          {tel.distanceKm.toFixed(2)} km
                        </span>
                      </div>

                      {proj.coords.length >= 2 && (
                        <div className="h-28 rounded-2xl bg-white p-2 border border-slate-900/[0.04]">
                          <svg viewBox="0 0 240 110" className="h-full w-full">
                            <polyline
                              fill="none"
                              stroke="#2563EB"
                              strokeWidth="3.5"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              points={proj.pointsAttr}
                            />
                            <circle
                              cx={proj.coords[0].x}
                              cy={proj.coords[0].y}
                              r="4"
                              fill="#10B981"
                              stroke="#FFFFFF"
                              strokeWidth="1.5"
                            />
                            <circle
                              cx={proj.coords[proj.coords.length - 1].x}
                              cy={proj.coords[proj.coords.length - 1].y}
                              r="4.5"
                              fill="#2563EB"
                              stroke="#FFFFFF"
                              strokeWidth="1.5"
                            />
                          </svg>
                        </div>
                      )}

                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="rounded-xl bg-white py-1.5">
                          <div className="text-[10px] font-semibold text-[#64748B]">Avg Pace</div>
                          <div className="font-mono text-xs font-bold text-[#2563EB]">
                            {formatPace(tel.avgPaceSecPerKm)} /km
                          </div>
                        </div>
                        <div className="rounded-xl bg-white py-1.5">
                          <div className="text-[10px] font-semibold text-[#64748B]">Cadence</div>
                          <div className="font-mono text-xs font-bold text-[#10B981]">
                            {tel.avgCadenceSpm ? `${tel.avgCadenceSpm} spm` : `${tel.steps ?? 0} st`}
                          </div>
                        </div>
                        <div className="rounded-xl bg-white py-1.5">
                          <div className="text-[10px] font-semibold text-[#64748B]">Energy</div>
                          <div className="font-mono text-xs font-bold text-[#F97316]">
                            {tel.caloriesEst} kcal
                          </div>
                        </div>
                      </div>

                      {tel.splits.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {tel.splits.map((sp) => (
                            <span
                              key={sp.kmIndex}
                              className="rounded-lg bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-[#475569]"
                            >
                              Km {sp.kmIndex}: {formatPace(sp.paceSecPerKm)}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-2xl bg-[#F4F6F9] py-6 text-center text-xs font-medium text-[#64748B]">
                No GPS conditioning sessions recorded yet — press Start GPS or Simulate run above.
              </div>
            )}
          </section>
        </div>
      )}

      {/* Module 2: Live Accelerometer Step & Cadence Gauge */}
      {moduleTab === 'cadence' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <section className="lg:col-span-7 rounded-[24px] bg-white p-5 sm:p-6 shadow-card border border-slate-900/[0.05] space-y-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[#EFF6FF] text-[#2563EB]">
                  <Footprints className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h2 className="text-[17px] font-bold text-[#0B1220]">Live Stride &amp; Cadence</h2>
                  <div className="text-[11px] font-semibold text-[#64748B]">
                    High-pass gravity filter · 260ms step lock
                  </div>
                </div>
              </div>
              <span
                className={cn(
                  'rounded-full px-3 py-1 text-[11px] font-bold',
                  strideZone.bg,
                  strideZone.text
                )}
              >
                {strideZone.label}
              </span>
            </div>

            {/* Radial Cadence Gauge */}
            <div className="flex flex-col sm:flex-row items-center gap-6 rounded-[20px] bg-[#F4F6F9] p-5">
              <div className="relative flex h-36 w-36 shrink-0 items-center justify-center">
                <svg className="h-full w-full -rotate-90" viewBox="0 0 140 140">
                  <circle
                    cx="70"
                    cy="70"
                    r={cadenceRadius}
                    fill="none"
                    stroke="#E2E8F0"
                    strokeWidth="12"
                  />
                  <motion.circle
                    cx="70"
                    cy="70"
                    r={cadenceRadius}
                    fill="none"
                    stroke={liveCadenceSpm >= 165 ? '#10B981' : '#2563EB'}
                    strokeWidth="12"
                    strokeLinecap="round"
                    strokeDasharray={cadenceCirc}
                    animate={{ strokeDashoffset: cadenceCirc * (1 - cadenceRatio) }}
                    transition={{ type: 'spring', stiffness: 120, damping: 20 }}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-mono text-3xl font-extrabold text-[#0B1220] tabular-nums">
                    {liveCadenceSpm}
                  </span>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                    spm
                  </span>
                </div>
              </div>

              <div className="flex-1 w-full space-y-3">
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-2xl bg-white p-3">
                    <div className="text-[10px] font-semibold text-[#64748B]">Live Steps</div>
                    <div className="mt-0.5 font-mono text-xl font-extrabold text-[#0B1220] tabular-nums">
                      {liveSteps}
                    </div>
                  </div>
                  <div className="rounded-2xl bg-white p-3">
                    <div className="text-[10px] font-semibold text-[#64748B]">Target Zone</div>
                    <div className="mt-0.5 font-mono text-sm font-extrabold text-[#10B981]">
                      170–185 spm
                    </div>
                  </div>
                </div>
                <p className="text-xs font-medium text-[#475569]">
                  Keeping running cadence between 170–185 spm lowers tibial ground impact and boosts elastic efficiency.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={handleToggleLiveCadence}
                className={cn(
                  'flex-1 min-h-[46px] inline-flex items-center justify-center gap-2 rounded-2xl px-4 text-xs font-bold text-white',
                  cadenceListening ? 'bg-[#0B1220]' : 'bg-[#2563EB]'
                )}
              >
                {cadenceListening ? <Pause className="h-4 w-4" /> : <Activity className="h-4 w-4" />}
                <span>{cadenceListening ? 'Stop Accelerometer' : 'Start Accelerometer'}</span>
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={handleToggleSimulatedCadence}
                className={cn(
                  'min-h-[46px] inline-flex items-center justify-center gap-1.5 rounded-2xl px-4 text-xs font-bold',
                  cadenceSimulating
                    ? 'bg-[#059669] text-white'
                    : 'bg-[#ECFDF5] text-[#059669]'
                )}
              >
                <Zap className="h-3.5 w-3.5" />
                <span>{cadenceSimulating ? 'Stop 176 spm Sim' : 'Simulate 176 spm Stride'}</span>
              </motion.button>

              {liveSteps > 0 && (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  onClick={handleSyncStepsToToday}
                  className="min-h-[46px] inline-flex items-center justify-center gap-1.5 rounded-2xl bg-[#10B981] px-4 text-xs font-bold text-white"
                >
                  <Check className="h-4 w-4" />
                  <span>Sync +{liveSteps} Steps</span>
                </motion.button>
              )}
            </div>
          </section>

          {/* Daily Step Volume Card */}
          <section className="lg:col-span-5 rounded-[24px] bg-white p-5 sm:p-6 shadow-card border border-slate-900/[0.05] flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
                  Today&apos;s NEAT Step Volume
                </span>
                <Flame className="h-4 w-4 text-[#F97316]" />
              </div>

              <div className="flex items-baseline gap-2">
                <span className="font-mono text-4xl font-extrabold text-[#0B1220] tabular-nums">
                  {todaySteps.toLocaleString()}
                </span>
                <span className="font-mono text-xs font-semibold text-[#64748B]">/ 8,000 target</span>
              </div>

              <div className="h-2.5 overflow-hidden rounded-full bg-[#F1F5F9]">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${stepPct}%` }}
                  className="h-full rounded-full bg-gradient-to-r from-[#2563EB] to-[#10B981]"
                />
              </div>
              <div className="text-xs font-semibold text-[#64748B]">
                {stepPct}% of daily NEAT baseline · Estimated +
                {Math.round(todaySteps * 0.04)} kcal expenditure
              </div>
            </div>

            <div className="rounded-2xl bg-[#F4F6F9] p-4 space-y-2 text-xs text-[#475569]">
              <div className="font-bold text-[#0B1220]">Why Cadence Tracks NEAT</div>
              <p>
                Adaptive TDEE stability depends on consistent non-exercise activity. Syncing runs and daily walks keeps your cut deficit predictable.
              </p>
            </div>
          </section>
        </div>
      )}

      {/* Module 3: Tempo Metronome + Conditioning Interval Timer */}
      {moduleTab === 'tempo' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Inline Tempo Metronome Studio */}
          <section className="rounded-[24px] bg-white p-5 sm:p-6 shadow-card border border-slate-900/[0.05] space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[#EFF6FF] text-[#2563EB]">
                  <Timer className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h2 className="text-[17px] font-bold text-[#0B1220]">Lifting Tempo Studio</h2>
                  <div className="text-[11px] font-semibold text-[#64748B]">
                    Eccentric · Pause · Explosive Drive
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTempoAudioOn((v) => !v)}
                aria-label="Toggle tempo audio"
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F4F6F9] text-[#0B1220]"
              >
                {tempoAudioOn ? (
                  <Volume2 className="h-4 w-4 text-[#2563EB]" />
                ) : (
                  <VolumeX className="h-4 w-4 text-[#94A3B8]" />
                )}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {TEMPO_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleSelectTempoPreset(p)}
                  className={cn(
                    'rounded-2xl p-3 text-left transition-all',
                    tempoPreset.id === p.id
                      ? 'bg-[#EFF6FF] ring-2 ring-[#2563EB]'
                      : 'bg-[#F4F6F9] hover:bg-slate-200/70'
                  )}
                >
                  <div className="font-mono text-sm font-extrabold text-[#0B1220]">{p.label}</div>
                  <div className="text-[11px] font-semibold text-[#64748B]">{p.name}</div>
                </button>
              ))}
            </div>

            <div className="flex flex-col items-center justify-center rounded-[20px] bg-[#F4F6F9] py-6">
              <motion.div
                key={tempoTick ? `${tempoTick.phase}-${tempoTick.remainingInPhase}` : 'idle'}
                initial={{ scale: 0.94 }}
                animate={{ scale: 1 }}
                className={cn(
                  'flex h-28 w-28 flex-col items-center justify-center rounded-full shadow-md transition-colors',
                  tempoTick?.phase === 'concentric'
                    ? 'bg-[#10B981] text-white'
                    : tempoTick?.phase === 'pause_bottom'
                      ? 'bg-[#F59E0B] text-white'
                      : tempoTick
                        ? 'bg-[#2563EB] text-white'
                        : 'bg-white text-[#0B1220]'
                )}
              >
                <span className="text-[11px] font-bold uppercase tracking-wider">
                  {tempoTick ? tempoTick.phaseLabel : 'Ready'}
                </span>
                <span className="font-mono text-3xl font-extrabold tabular-nums">
                  {tempoTick ? tempoTick.remainingInPhase : tempoPreset.label.split('-')[0]}
                </span>
                {tempoTick && (
                  <span className="font-mono text-[10px] font-semibold opacity-90">
                    Rep {tempoTick.repCount}
                  </span>
                )}
              </motion.div>
            </div>

            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={handleToggleTempo}
              className={cn(
                'w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-2xl text-sm font-bold text-white',
                tempoRunning ? 'bg-[#0B1220]' : 'bg-[#2563EB]'
              )}
            >
              {tempoRunning ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 fill-current" />}
              <span>{tempoRunning ? 'Stop Tempo' : 'Start Tempo'}</span>
            </motion.button>
          </section>

          {/* Conditioning Interval / Wrestling / Tabata Timer */}
          <section className="rounded-[24px] bg-white p-5 sm:p-6 shadow-card border border-slate-900/[0.05] space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[#ECFDF5] text-[#10B981]">
                  <Flame className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h2 className="text-[17px] font-bold text-[#0B1220]">Conditioning Intervals</h2>
                  <div className="text-[11px] font-semibold text-[#64748B]">
                    Wrestling rounds, Tabata &amp; Zone 2 surges
                  </div>
                </div>
              </div>
              <span className="rounded-full bg-[#F4F6F9] px-2.5 py-1 font-mono text-[11px] font-bold text-[#0B1220]">
                Rnd {intervalRound}/{intervalPreset.rounds}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {INTERVAL_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleSelectIntervalPreset(p)}
                  className={cn(
                    'rounded-2xl p-3 text-left transition-all',
                    intervalPreset.id === p.id
                      ? 'bg-[#ECFDF5] ring-2 ring-[#10B981]'
                      : 'bg-[#F4F6F9] hover:bg-slate-200/70'
                  )}
                >
                  <div className="font-mono text-xs font-extrabold text-[#0B1220]">{p.tag}</div>
                  <div className="text-[11px] font-semibold text-[#64748B] truncate">{p.name}</div>
                </button>
              ))}
            </div>

            <div className="flex flex-col items-center justify-center rounded-[20px] bg-[#F4F6F9] py-5">
              <div className="relative flex h-32 w-32 items-center justify-center">
                <svg className="h-full w-full -rotate-90" viewBox="0 0 124 124">
                  <circle cx="62" cy="62" r={intRadius} fill="none" stroke="#E2E8F0" strokeWidth="10" />
                  <circle
                    cx="62"
                    cy="62"
                    r={intRadius}
                    fill="none"
                    stroke={
                      intervalPhase === 'work'
                        ? '#10B981'
                        : intervalPhase === 'rest'
                          ? '#F59E0B'
                          : '#2563EB'
                    }
                    strokeWidth="10"
                    strokeLinecap="round"
                    strokeDasharray={intCirc}
                    strokeDashoffset={intCirc * (1 - intervalPct)}
                    style={{ transition: 'stroke-dashoffset 0.35s ease' }}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span
                    className={cn(
                      'rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase',
                      intervalPhase === 'work'
                        ? 'bg-[#ECFDF5] text-[#059669]'
                        : intervalPhase === 'rest'
                          ? 'bg-[#FEF3C7] text-[#B45309]'
                          : 'bg-[#EFF6FF] text-[#2563EB]'
                    )}
                  >
                    {intervalPhase}
                  </span>
                  <span className="mt-1 font-mono text-2xl font-extrabold text-[#0B1220] tabular-nums">
                    {formatDurationMinutes(intervalSecLeft)}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex gap-2">
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={() => {
                  if (intervalPhase === 'done') handleResetInterval();
                  setIntervalRunning((r) => !r);
                }}
                className={cn(
                  'flex-1 min-h-[46px] inline-flex items-center justify-center gap-2 rounded-2xl text-sm font-bold text-white',
                  intervalRunning ? 'bg-[#0B1220]' : 'bg-[#10B981]'
                )}
              >
                {intervalRunning ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 fill-current" />}
                <span>{intervalRunning ? 'Pause' : intervalPhase === 'done' ? 'Restart' : 'Start Intervals'}</span>
              </motion.button>
              <button
                type="button"
                onClick={handleResetInterval}
                aria-label="Reset interval timer"
                className="flex h-[46px] w-12 items-center justify-center rounded-2xl bg-[#F4F6F9] text-[#475569] hover:text-[#0B1220]"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
