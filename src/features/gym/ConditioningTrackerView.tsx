import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Activity, Check, Flame, Footprints, Navigation, Play, Square, Zap } from 'lucide-react';
import { db } from '../../db/database';
import type { RoutePoint, SplitMetric, WorkoutSession } from '../../db/types';
import { formatDurationMinutes, toDateKey } from '../../lib/date';
import { cn } from '../../lib/cn';
import { triggerHaptic } from '../../services/nativeBridge';
import {
  acquireScreenWakeLock,
  buildSimulatedRunPoint,
  calculateRollingPaceSecPerKm,
  estimateRunCalories,
  formatPace,
  projectRouteToSvg,
  releaseScreenWakeLock,
  shouldAcceptGpsPoint,
  startCadenceMonitor,
  startGpsWatch,
} from '../../services/sensorBridge';

interface ConditioningTrackerViewProps {
  weightKg: number;
  onSaved: (summary: { distanceKm: number; durationSec: number }) => void;
  onClose?: () => void;
}

export const ConditioningTrackerView: React.FC<ConditioningTrackerViewProps> = ({
  weightKg,
  onSaved,
  onClose,
}) => {
  const [activityType, setActivityType] = useState<'run' | 'walk' | 'conditioning'>('run');
  const [tracking, setTracking] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [distanceM, setDistanceM] = useState(0);
  const [route, setRoute] = useState<RoutePoint[]>([]);
  const [steps, setSteps] = useState(0);
  const [cadenceSpm, setCadenceSpm] = useState(0);
  const [gpsError, setGpsError] = useState<string | null>(null);

  const stopGpsRef = useRef<(() => Promise<void>) | null>(null);
  const stopMotionRef = useRef<(() => Promise<void>) | null>(null);
  const simTimerRef = useRef<number | null>(null);
  const routeRef = useRef<RoutePoint[]>([]);
  const distanceRef = useRef(0);
  const splitsRef = useRef<SplitMetric[]>([]);
  const lastSplitSecRef = useRef(0);

  useEffect(() => {
    if (!tracking || !startedAt) return;
    const id = window.setInterval(() => {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - startedAt) / 1000)));
    }, 1000);
    return () => window.clearInterval(id);
  }, [tracking, startedAt]);

  useEffect(() => {
    return () => {
      void stopGpsRef.current?.();
      void stopMotionRef.current?.();
      void releaseScreenWakeLock();
      if (simTimerRef.current !== null) window.clearInterval(simTimerRef.current);
    };
  }, []);

  const ingestPoint = (pt: RoutePoint, simulated = false) => {
    const prev = routeRef.current[routeRef.current.length - 1];
    const check = simulated
      ? { accept: true, segmentMeters: prev ? 38 : 0 }
      : shouldAcceptGpsPoint(prev, pt);

    if (!check.accept) return;

    const nextRoute = [...routeRef.current, pt];
    routeRef.current = nextRoute;
    setRoute(nextRoute);

    const nextDist = distanceRef.current + check.segmentMeters;
    distanceRef.current = nextDist;
    setDistanceM(nextDist);

    const completedKm = Math.floor(nextDist / 1000);
    if (completedKm > splitsRef.current.length && startedAt) {
      const totalSec = Math.max(1, Math.floor((pt.ts - startedAt) / 1000));
      const splitSec = totalSec - lastSplitSecRef.current;
      lastSplitSecRef.current = totalSec;
      splitsRef.current = [
        ...splitsRef.current,
        { kmIndex: completedKm, paceSecPerKm: splitSec },
      ];
    }
  };

  const startLiveGps = async () => {
    await triggerHaptic('medium');
    setGpsError(null);
    const now = Date.now();
    setStartedAt(now);
    setElapsedSec(0);
    setDistanceM(0);
    setRoute([]);
    setSteps(0);
    setCadenceSpm(0);
    routeRef.current = [];
    distanceRef.current = 0;
    splitsRef.current = [];
    lastSplitSecRef.current = 0;
    setSimulating(false);
    setTracking(true);

    await acquireScreenWakeLock();
    stopGpsRef.current = await startGpsWatch(
      (pt) => ingestPoint(pt, false),
      (msg) => setGpsError(msg)
    );
    stopMotionRef.current = await startCadenceMonitor((stats) => {
      setSteps(stats.steps);
      setCadenceSpm(stats.cadenceSpm);
    });
  };

  const startSimulatedRun = async () => {
    await triggerHaptic('medium');
    setGpsError(null);
    const now = Date.now();
    setStartedAt(now);
    setElapsedSec(0);
    setDistanceM(0);
    setRoute([]);
    routeRef.current = [];
    distanceRef.current = 0;
    splitsRef.current = [];
    lastSplitSecRef.current = 0;
    setTracking(true);
    setSimulating(true);

    let stepIdx = 0;
    const seedPt = buildSimulatedRunPoint(0, now);
    ingestPoint(seedPt, true);

    simTimerRef.current = window.setInterval(() => {
      stepIdx += 1;
      const pt = buildSimulatedRunPoint(stepIdx, Date.now());
      ingestPoint(pt, true);
      setSteps((s) => s + 9);
      setCadenceSpm(174 + (stepIdx % 5));
    }, 900);
  };

  const stopAndSave = async () => {
    await triggerHaptic('success');
    await stopGpsRef.current?.();
    await stopMotionRef.current?.();
    await releaseScreenWakeLock();
    if (simTimerRef.current !== null) {
      window.clearInterval(simTimerRef.current);
      simTimerRef.current = null;
    }

    const durationSec = Math.max(1, elapsedSec);
    const distanceKm = Math.round((distanceM / 1000) * 100) / 100;
    const avgPaceSecPerKm =
      distanceKm >= 0.05 ? Math.round(durationSec / distanceKm) : null;
    const caloriesEst = estimateRunCalories(weightKg, distanceKm);

    const session: WorkoutSession = {
      id: `ws-cond-${Date.now()}`,
      dateKey: toDateKey(),
      name:
        activityType === 'run'
          ? `Outdoor Run (${distanceKm.toFixed(2)} km)`
          : activityType === 'walk'
            ? `Zone 2 Walk (${distanceKm.toFixed(2)} km)`
            : 'Conditioning Session',
      sessionKind: 'conditioning',
      status: 'completed',
      startedAt: startedAt ?? Date.now() - durationSec * 1000,
      endedAt: Date.now(),
      exercises: [],
      telemetry: {
        activityType,
        distanceKm,
        durationSec,
        avgPaceSecPerKm,
        caloriesEst,
        steps: steps > 0 ? steps : undefined,
        avgCadenceSpm: cadenceSpm > 0 ? cadenceSpm : undefined,
        route: routeRef.current,
        splits: splitsRef.current,
      },
    };

    await db.workoutSessions.add(session);
    if (steps > 0) {
      const dk = toDateKey();
      const existing = await db.dailyMetrics.get(dk);
      await db.dailyMetrics.put({
        ...(existing ?? { dateKey: dk, waterMl: 0 }),
        steps: (existing?.steps ?? 0) + steps,
      });
    }
    setTracking(false);
    setSimulating(false);
    onSaved({ distanceKm, durationSec });
  };

  const distanceKm = distanceM / 1000;
  const rollingPace = useMemo(
    () =>
      simulating && distanceKm > 0.03
        ? Math.round(Math.max(240, elapsedSec / Math.max(0.05, distanceKm)))
        : calculateRollingPaceSecPerKm(route),
    [route, simulating, distanceKm, elapsedSec]
  );
  const calories = estimateRunCalories(weightKg, distanceKm);
  const projected = useMemo(() => projectRouteToSvg(route, 320, 160, 18), [route]);

  return (
    <div className="rounded-[24px] bg-white p-5 shadow-card border border-slate-900/[0.05] space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[#ECFDF5] text-[#10B981]">
            <Navigation className="h-4.5 w-4.5" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-[#0B1220]">GPS Conditioning</h2>
            <div className="text-[11px] font-semibold text-[#64748B]">
              {tracking ? (simulating ? 'Simulated GPS stream' : 'Live GPS + Motion') : 'Offline route & cadence'}
            </div>
          </div>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-[#F4F6F9] px-3 py-1.5 text-xs font-bold text-[#64748B] hover:text-[#0B1220]"
          >
            Back
          </button>
        )}
      </div>

      {/* Activity Mode */}
      {!tracking && (
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              { id: 'run', label: 'Run' },
              { id: 'walk', label: 'Zone 2 Walk' },
              { id: 'conditioning', label: 'Conditioning' },
            ] as const
          ).map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => setActivityType(mode.id)}
              className={cn(
                'rounded-2xl py-2 text-xs font-bold transition-colors',
                activityType === mode.id
                  ? 'bg-[#0B1220] text-white'
                  : 'bg-[#F4F6F9] text-[#64748B]'
              )}
            >
              {mode.label}
            </button>
          ))}
        </div>
      )}

      {/* Offline SVG Route Polyline Canvas */}
      <div className="relative overflow-hidden rounded-[20px] bg-[#F4F6F9] h-40 flex items-center justify-center">
        {projected.coords.length >= 2 ? (
          <svg viewBox="0 0 320 160" className="h-full w-full">
            <polyline
              fill="none"
              stroke="#2563EB"
              strokeWidth="4"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={projected.pointsAttr}
            />
            <circle
              cx={projected.coords[0].x}
              cy={projected.coords[0].y}
              r="5"
              fill="#10B981"
              stroke="#FFFFFF"
              strokeWidth="2"
            />
            <circle
              cx={projected.coords[projected.coords.length - 1].x}
              cy={projected.coords[projected.coords.length - 1].y}
              r="6"
              fill="#2563EB"
              stroke="#FFFFFF"
              strokeWidth="2"
            />
          </svg>
        ) : (
          <div className="text-xs font-semibold text-[#94A3B8]">
            {tracking ? 'Acquiring GPS route points...' : 'Start GPS or Simulate run to trace route'}
          </div>
        )}
      </div>

      {gpsError && (
        <div className="rounded-2xl bg-[#FFF7ED] px-3.5 py-2 text-xs font-semibold text-[#EA580C]">
          {gpsError}
        </div>
      )}

      {/* Live Telemetry Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="rounded-2xl bg-[#F4F6F9] p-3">
          <div className="text-[10px] font-semibold text-[#64748B]">Distance</div>
          <div className="mt-0.5 font-mono text-lg font-extrabold text-[#0B1220] tabular-nums">
            {distanceKm.toFixed(2)} km
          </div>
        </div>
        <div className="rounded-2xl bg-[#F4F6F9] p-3">
          <div className="text-[10px] font-semibold text-[#64748B]">Time</div>
          <div className="mt-0.5 font-mono text-lg font-extrabold text-[#0B1220] tabular-nums">
            {formatDurationMinutes(elapsedSec)}
          </div>
        </div>
        <div className="rounded-2xl bg-[#F4F6F9] p-3">
          <div className="flex items-center gap-1 text-[10px] font-semibold text-[#64748B]">
            <Activity className="h-3 w-3 text-[#2563EB]" />
            Pace
          </div>
          <div className="mt-0.5 font-mono text-lg font-extrabold text-[#2563EB] tabular-nums">
            {formatPace(rollingPace)} /km
          </div>
        </div>
        <div className="rounded-2xl bg-[#F4F6F9] p-3">
          <div className="flex items-center gap-1 text-[10px] font-semibold text-[#64748B]">
            <Footprints className="h-3 w-3 text-[#10B981]" />
            Cadence
          </div>
          <div className="mt-0.5 font-mono text-lg font-extrabold text-[#10B981] tabular-nums">
            {cadenceSpm > 0 ? `${cadenceSpm} spm` : `${steps} steps`}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between text-xs font-semibold text-[#64748B] px-1">
        <span className="inline-flex items-center gap-1">
          <Flame className="h-3.5 w-3.5 text-[#F97316]" />
          Est. {calories} kcal
        </span>
        <span>{route.length} GPS pts</span>
      </div>

      {/* Controls */}
      {!tracking ? (
        <div className="flex flex-wrap gap-2">
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            onClick={startLiveGps}
            className="flex-1 min-h-[46px] inline-flex items-center justify-center gap-2 rounded-2xl bg-[#10B981] px-4 text-sm font-bold text-white shadow-[0_4px_14px_rgba(16,185,129,0.28)]"
          >
            <Play className="h-4 w-4 fill-current" />
            <span>Start GPS</span>
          </motion.button>
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            onClick={startSimulatedRun}
            className="min-h-[46px] inline-flex items-center justify-center gap-1.5 rounded-2xl bg-[#EFF6FF] px-4 text-xs font-bold text-[#2563EB]"
          >
            <Zap className="h-3.5 w-3.5" />
            <span>Simulate run</span>
          </motion.button>
        </div>
      ) : (
        <motion.button
          type="button"
          whileTap={{ scale: 0.96 }}
          onClick={stopAndSave}
          className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-2xl bg-[#0B1220] text-sm font-bold text-white"
        >
          {simulating ? <Check className="h-4 w-4 text-[#34D399]" /> : <Square className="h-3.5 w-3.5 fill-current" />}
          <span>Finish &amp; save session</span>
        </motion.button>
      )}
    </div>
  );
};
