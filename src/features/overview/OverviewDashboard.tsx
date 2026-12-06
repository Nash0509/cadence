import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { format, parseISO } from 'date-fns';
import { motion } from 'framer-motion';
import {
  Activity,
  ArrowRight,
  Award,
  Check,
  Compass,
  Dumbbell,
  Flame,
  Footprints,
  HeartPulse,
  Moon,
  Navigation,
  Play,
  Plus,
  Scale,
  Smartphone,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { db } from '../../db/database';
import type { FitnessGoal } from '../../db/types';
import { useApp } from '../../context/AppContext';
import {
  calculateEstimated1RM,
  calculateWeightTrend,
  calculateWorkoutVolume,
} from '../../lib/calculations';
import {
  calculateAdaptiveTdee,
  calculateGoalTrajectory,
  calculateMuscleVolumeAndRecovery,
  calculateReadiness,
  prescribeTodayWorkout,
} from '../../lib/coachingEngine';
import { launchWorkoutFromTemplate } from '../../lib/workoutLauncher';
import { formatShortDate, getOffsetDateKey, getRecentDateKeys, toDateKey } from '../../lib/date';
import { cn } from '../../lib/cn';
import { triggerHaptic } from '../../services/nativeBridge';
import { formatPace } from '../../services/sensorBridge';
import { BottomSheet } from '../../components/ui/BottomSheet';
import { GoalOnboardingSheet } from '../../components/ui/GoalOnboardingSheet';
import { LiquidHydrationCard } from '../../components/ui/LiquidHydrationCard';
import { MuscleVolumeMap } from '../../components/ui/MuscleVolumeMap';
import { WeekCadenceStrip } from '../../components/ui/WeekCadenceStrip';

type AnalyticsTab = 'strength' | 'weight' | 'volume';

const GOAL_LABELS: Record<FitnessGoal, string> = {
  cut: 'Cut',
  lean_bulk: 'Lean Bulk',
  recomp: 'Recomp',
  strength_peak: 'Strength',
};

export const OverviewDashboard: React.FC = () => {
  const { setActiveTab } = useApp();
  const todayKey = toDateKey();
  const recent7Keys = useMemo(() => getRecentDateKeys(7), []);

  const profile = useLiveQuery(() => db.profile.get('user'), []);
  const exercises = useLiveQuery(() => db.exercises.orderBy('name').toArray(), []);
  const templates = useLiveQuery(() => db.workoutTemplates.toArray(), []);
  const sessions = useLiveQuery(() => db.workoutSessions.orderBy('dateKey').toArray(), []);
  const habits = useLiveQuery(() => db.habits.orderBy('order').toArray(), []);
  const habitLogs = useLiveQuery(() => db.habitLogs.toArray(), []);
  const nutritionAll = useLiveQuery(() => db.nutritionLogs.toArray(), []);
  const metrics = useLiveQuery(() => db.dailyMetrics.orderBy('dateKey').toArray(), []);
  const supplements = useLiveQuery(() => db.supplements.toArray(), []);
  const suppLogsToday = useLiveQuery(
    () => db.supplementLogs.where('dateKey').equals(todayKey).toArray(),
    [todayKey]
  );

  const [analyticsTab, setAnalyticsTab] = useState<AnalyticsTab>('strength');
  const [selectedExerciseId, setSelectedExerciseId] = useState<string>('ex-bench');
  const [weightSheetOpen, setWeightSheetOpen] = useState(false);
  const [weightInput, setWeightInput] = useState('');
  const [goalSheetOpen, setGoalSheetOpen] = useState(false);
  const [launching, setLaunching] = useState(false);

  const todayMetric = useMemo(
    () => metrics?.find((m) => m.dateKey === todayKey),
    [metrics, todayKey]
  );

  const nutritionToday = useMemo(
    () => (nutritionAll ?? []).filter((n) => n.dateKey === todayKey),
    [nutritionAll, todayKey]
  );

  const activeHabits = useMemo(() => (habits ?? []).filter((h) => h.active), [habits]);
  const activeSupplements = useMemo(() => (supplements ?? []).filter((s) => s.active), [supplements]);

  const completedTodayHabitIds = useMemo(() => {
    const set = new Set<string>();
    for (const log of habitLogs ?? []) {
      if (log.dateKey === todayKey && log.completed) set.add(log.habitId);
    }
    return set;
  }, [habitLogs, todayKey]);

  const takenTodaySuppIds = useMemo(() => {
    const set = new Set<string>();
    for (const log of suppLogsToday ?? []) {
      if (log.taken) set.add(log.supplementId);
    }
    return set;
  }, [suppLogsToday]);

  const macroTotals = useMemo(() => {
    return nutritionToday.reduce(
      (acc, item) => ({
        calories: acc.calories + item.calories,
        proteinG: acc.proteinG + item.proteinG,
        carbsG: acc.carbsG + item.carbsG,
        fatG: acc.fatG + item.fatG,
      }),
      { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 }
    );
  }, [nutritionToday]);

  const proteinBolusCount = useMemo(
    () => nutritionToday.filter((n) => n.proteinG >= 25).length,
    [nutritionToday]
  );

  const completedSessions = useMemo(
    () => (sessions ?? []).filter((s) => s.status === 'completed'),
    [sessions]
  );
  const completedStrengthSessions = useMemo(
    () => completedSessions.filter((s) => s.sessionKind !== 'conditioning'),
    [completedSessions]
  );
  const latestConditioning = useMemo(() => {
    const runs = completedSessions
      .filter((s) => s.sessionKind === 'conditioning' && s.telemetry)
      .sort((a, b) => b.startedAt - a.startedAt);
    return runs[0] ?? null;
  }, [completedSessions]);

  const hasActiveWorkout = useMemo(
    () => (sessions ?? []).some((s) => s.status === 'active'),
    [sessions]
  );

  const readiness = useMemo(
    () => calculateReadiness(todayMetric, metrics ?? []),
    [todayMetric, metrics]
  );

  const muscleStats = useMemo(() => {
    if (!profile) return [];
    return calculateMuscleVolumeAndRecovery(
      completedSessions,
      exercises ?? [],
      profile,
      readiness.score
    );
  }, [completedSessions, exercises, profile, readiness.score]);

  const prescription = useMemo(() => {
    if (!profile) return null;
    return prescribeTodayWorkout({
      templates: templates ?? [],
      exercises: exercises ?? [],
      completedSessions,
      muscleStats,
      readiness,
      profile,
    });
  }, [profile, templates, exercises, completedSessions, muscleStats, readiness]);

  const trajectory = useMemo(() => {
    if (!profile) return null;
    return calculateGoalTrajectory(profile, metrics ?? [], todayKey);
  }, [profile, metrics, todayKey]);

  const adaptiveTdee = useMemo(() => {
    if (!profile) return null;
    return calculateAdaptiveTdee(
      profile,
      nutritionAll ?? [],
      metrics ?? [],
      completedSessions,
      todayKey
    );
  }, [profile, nutritionAll, metrics, completedSessions, todayKey]);

  const weekSummaries = useMemo(() => {
    const map = new Map<string, { dateKey: string; hasWorkout: boolean; habitsRatio: number }>();
    const totalHabits = Math.max(1, activeHabits.length);
    for (const dk of recent7Keys) {
      const hasWorkout = completedSessions.some((s) => s.dateKey === dk);
      const doneHabits = (habitLogs ?? []).filter((l) => l.dateKey === dk && l.completed).length;
      map.set(dk, { dateKey: dk, hasWorkout, habitsRatio: doneHabits / totalHabits });
    }
    return map;
  }, [recent7Keys, completedSessions, habitLogs, activeHabits.length]);

  const strengthSeries = useMemo(() => {
    const points: { dateLabel: string; est1rm: number }[] = [];
    for (const session of completedStrengthSessions) {
      const exLog = session.exercises.find((e) => e.exerciseId === selectedExerciseId);
      if (!exLog) continue;
      let best1rm = 0;
      for (const s of exLog.sets) {
        if (!s.completed || s.setType === 'warmup') continue;
        const e1rm = calculateEstimated1RM(s.weightKg, s.reps);
        if (e1rm > best1rm) best1rm = e1rm;
      }
      if (best1rm > 0) {
        points.push({ dateLabel: formatShortDate(session.dateKey), est1rm: best1rm });
      }
    }
    return points;
  }, [completedStrengthSessions, selectedExerciseId]);

  const volumeSeries = useMemo(() => {
    return completedStrengthSessions.slice(-7).map((s) => ({
      dateLabel: formatShortDate(s.dateKey),
      volumeKg: calculateWorkoutVolume(s.exercises),
    }));
  }, [completedStrengthSessions]);

  const weightTrendSeries = useMemo(() => {
    const entries = (metrics ?? [])
      .filter((m): m is typeof m & { weightKg: number } => typeof m.weightKg === 'number' && m.weightKg > 0)
      .map((m) => ({ dateKey: m.dateKey, weightKg: m.weightKg }));
    return calculateWeightTrend(entries).map((pt) => ({
      ...pt,
      dateLabel: formatShortDate(pt.dateKey),
    }));
  }, [metrics]);

  const latestWeight = weightTrendSeries.length > 0 ? weightTrendSeries[weightTrendSeries.length - 1] : null;
  const firstWeight = weightTrendSeries.length > 1 ? weightTrendSeries[0] : null;
  const weightDelta =
    latestWeight && firstWeight
      ? Math.round((latestWeight.weightKg - firstWeight.weightKg) * 10) / 10
      : null;

  const recentPR = useMemo(() => {
    for (const s of [...completedStrengthSessions].reverse()) {
      for (const ex of s.exercises) {
        for (const set of ex.sets) {
          if (set.isPR && set.completed && set.setType !== 'warmup') {
            return `${ex.exerciseName} ${set.weightKg}×${set.reps}`;
          }
        }
      }
    }
    return null;
  }, [completedStrengthSessions]);

  const handleLaunchPrescribed = async () => {
    if (!profile || launching) return;
    await triggerHaptic('medium');
    if (hasActiveWorkout) {
      setActiveTab('gym');
      return;
    }
    if (prescription?.mode === 'conditioning_recovery' && !prescription.template) {
      setActiveTab('sensors');
      return;
    }
    if (!prescription?.template) {
      setActiveTab('gym');
      return;
    }
    setLaunching(true);
    try {
      await launchWorkoutFromTemplate({
        template: prescription.template,
        exercises: exercises ?? [],
        completedSessions,
        profile,
        readiness,
        todayKey,
      });
      setActiveTab('gym');
    } finally {
      setLaunching(false);
    }
  };

  const handleAddWater = async (deltaMl: number) => {
    await triggerHaptic('light');
    const existing = await db.dailyMetrics.get(todayKey);
    const nextWater = Math.max(0, (existing?.waterMl ?? 0) + deltaMl);
    await db.dailyMetrics.put({
      ...(existing ?? { dateKey: todayKey, waterMl: 0 }),
      waterMl: nextWater,
    });
  };

  const handleToggleRestDay = async () => {
    await triggerHaptic('light');
    const existing = await db.dailyMetrics.get(todayKey);
    await db.dailyMetrics.put({
      ...(existing ?? { dateKey: todayKey, waterMl: 0 }),
      isRestDay: !existing?.isRestDay,
    });
  };

  const handleSaveWeight = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = parseFloat(weightInput);
    if (!Number.isFinite(val) || val <= 20 || val > 300) return;
    await triggerHaptic('success');
    const existing = await db.dailyMetrics.get(todayKey);
    await db.dailyMetrics.put({
      ...(existing ?? { dateKey: todayKey, waterMl: 0 }),
      weightKg: Math.round(val * 10) / 10,
    });
    setWeightInput('');
    setWeightSheetOpen(false);
  };

  const handleToggleHabitToday = async (habitId: string) => {
    await triggerHaptic('light');
    const id = `hl-${habitId}-${todayKey}`;
    const existing = await db.habitLogs.get(id);
    if (existing?.completed) {
      await db.habitLogs.delete(id);
    } else {
      await db.habitLogs.put({ id, habitId, dateKey: todayKey, completed: true });
    }
  };

  const handleToggleSupplement = async (supplementId: string) => {
    await triggerHaptic('light');
    const id = `sl-${supplementId}-${todayKey}`;
    const existing = await db.supplementLogs.get(id);
    if (existing?.taken) {
      await db.supplementLogs.delete(id);
    } else {
      await db.supplementLogs.put({ id, supplementId, dateKey: todayKey, taken: true });
    }
  };

  if (!profile) return null;

  const proteinPct = Math.min(100, Math.round((macroTotals.proteinG / profile.proteinTargetG) * 100));
  const carbsPct = Math.min(100, Math.round((macroTotals.carbsG / profile.carbsTargetG) * 100));
  const fatPct = Math.min(100, Math.round((macroTotals.fatG / profile.fatTargetG) * 100));

  const mainExercises = (exercises ?? []).filter((ex) =>
    ['ex-bench', 'ex-squat', 'ex-deadlift', 'ex-ohp', 'ex-incline-db'].includes(ex.id)
  );

  const weekStartKey = getOffsetDateKey(-7);
  const weeklySessionCount = completedSessions.filter((s) => s.dateKey >= weekStartKey).length;
  const goalLabel = GOAL_LABELS[profile.goal ?? 'cut'];
  const weeklyRatePct = profile.weeklyRatePct ?? -0.5;
  const todaySteps = todayMetric?.steps ?? 0;
  const stepsPct = Math.min(100, Math.round((todaySteps / 8000) * 100));

  const readyRadius = 42;
  const readyCirc = 2 * Math.PI * readyRadius;
  const readyRatio = Math.min(1, Math.max(0, readiness.score / 100));

  return (
    <div className="space-y-5">
      {/* Editorial Coach Header + Interactive Phase/Readiness/PR Pills + 7d Strip */}
      <div className="space-y-3.5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-[#2563EB]">
              {format(parseISO(todayKey), 'EEE, MMM d')} · Sports Science Command
            </div>
            <h1 className="mt-0.5 text-[26px] sm:text-3xl font-extrabold tracking-tight text-[#0B1220]">
              Athletic Coach
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setGoalSheetOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-[#0B1220] shadow-card border border-slate-900/[0.06] hover:border-[#2563EB]/30"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#2563EB]" />
              <span>
                {goalLabel} · {weeklyRatePct > 0 ? `+${weeklyRatePct}` : weeklyRatePct}%/wk
              </span>
            </button>

            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-mono text-xs font-bold shadow-card border border-slate-900/[0.05]',
                readiness.tier === 'high'
                  ? 'bg-[#ECFDF5] text-[#059669]'
                  : readiness.tier === 'moderate'
                    ? 'bg-white text-[#2563EB]'
                    : 'bg-[#FFF7ED] text-[#EA580C]'
              )}
            >
              <Activity className="h-3.5 w-3.5" />
              <span>{readiness.score}% Ready</span>
            </span>

            {recentPR && (
              <div className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-[#FEF3C7] px-3 py-1.5 text-xs font-semibold text-[#B45309]">
                <Award className="h-3.5 w-3.5 text-[#F59E0B]" />
                <span>PR · {recentPR}</span>
              </div>
            )}
          </div>
        </div>

        <WeekCadenceStrip summaries={weekSummaries} />
      </div>

      {/* Above-the-Fold Hero: Today's CSCS Workout Prescription (Left) + Readiness & Goal Trajectory (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Today's Coach Prescription Card */}
        <section className="lg:col-span-7 rounded-[24px] bg-white shadow-card border border-slate-900/[0.06] overflow-hidden flex flex-col justify-between">
          <div className="bg-gradient-to-r from-[#EFF6FF]/90 via-white to-[#ECFDF5]/80 px-5 pt-5 pb-4 border-b border-slate-900/[0.05]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#2563EB] px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white">
                <Dumbbell className="h-3 w-3" />
                Today&apos;s Coach Prescription
              </span>
              {prescription && (
                <span className="rounded-full bg-white px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#059669] border border-slate-900/[0.06]">
                  {prescription.avgMuscleRecoveryPct}% Target Recovery
                </span>
              )}
            </div>

            <h2 className="mt-2.5 text-xl sm:text-2xl font-extrabold tracking-tight text-[#0B1220]">
              {prescription?.headline ?? 'Upper Strength (Heavy)'}
            </h2>
            <p className="mt-1 text-xs font-medium text-[#475569]">
              {prescription?.rationale ?? 'Progressive double-progression targets calibrated to readiness.'}
            </p>
          </div>

          <div className="p-5 space-y-4 flex-1 flex flex-col justify-between">
            {prescription && prescription.exerciseTargets.length > 0 ? (
              <div className="space-y-2">
                {prescription.exerciseTargets.slice(0, 4).map((ex) => {
                  const badgeStyle =
                    ex.action === 'add_weight'
                      ? 'bg-[#ECFDF5] text-[#059669]'
                      : ex.action === 'add_reps'
                        ? 'bg-[#EFF6FF] text-[#2563EB]'
                        : ex.action === 'deload' || ex.action === 'autoregulate_deload' || ex.action === 'reduce_load'
                          ? 'bg-[#FFF7ED] text-[#EA580C]'
                          : 'bg-[#F1F5F9] text-[#475569]';

                  return (
                    <div
                      key={ex.exerciseId}
                      className="flex items-center justify-between gap-3 rounded-2xl bg-[#F4F6F9]/85 px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs sm:text-sm font-bold text-[#0B1220]">
                          {ex.exerciseName}
                        </div>
                        <div className="font-mono text-[11px] font-semibold text-[#64748B] tabular-nums">
                          {ex.targetSets} × {ex.targetReps} @{' '}
                          <span className="text-[#0B1220] font-bold">
                            {ex.targetWeightKg > 0 ? `${ex.targetWeightKg} kg` : 'Bodyweight'}
                          </span>
                        </div>
                      </div>

                      <span
                        className={cn(
                          'shrink-0 rounded-xl px-2.5 py-1 font-mono text-[11px] font-bold',
                          badgeStyle
                        )}
                      >
                        {ex.deltaLabel}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-2xl bg-[#F4F6F9] px-4 py-4 text-xs font-medium text-[#64748B]">
                Ready for Zone 2 conditioning or a freestyle gym session.
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                disabled={launching}
                onClick={handleLaunchPrescribed}
                className="flex-1 min-h-[46px] inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#2563EB] to-[#3B82F6] px-4 py-2.5 text-sm font-bold text-white shadow-[0_4px_14px_rgba(37,99,235,0.28)]"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>
                  {hasActiveWorkout
                    ? 'Resume Live Workout'
                    : prescription?.mode === 'conditioning_recovery'
                      ? 'Start Zone 2 Session'
                      : 'Launch Prescribed Session'}
                </span>
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={() => setActiveTab('sensors')}
                className="min-h-[46px] inline-flex items-center justify-center gap-1.5 rounded-2xl bg-[#ECFDF5] px-4 py-2.5 text-xs font-bold text-[#059669] hover:bg-emerald-100"
              >
                <Navigation className="h-3.5 w-3.5" />
                <span>GPS Run</span>
              </motion.button>

              <button
                type="button"
                onClick={handleToggleRestDay}
                className={cn(
                  'min-h-[46px] inline-flex items-center justify-center gap-1.5 rounded-2xl px-3.5 py-2.5 text-xs font-bold transition-colors',
                  todayMetric?.isRestDay
                    ? 'bg-[#FEF3C7] text-[#B45309]'
                    : 'bg-[#F4F6F9] text-[#475569] hover:bg-slate-200'
                )}
              >
                <Moon className="h-3.5 w-3.5" />
                <span>{todayMetric?.isRestDay ? 'Rest On' : 'Rest'}</span>
              </button>
            </div>
          </div>
        </section>

        {/* Right: Readiness & Transformation Trajectory Card */}
        <section className="lg:col-span-5 rounded-[24px] bg-white p-5 shadow-card border border-slate-900/[0.06] flex flex-col justify-between gap-4">
          {/* Readiness Gauge + Sleep / RHR / Energy */}
          <div className="flex items-center gap-4">
            <div className="relative flex h-24 w-24 shrink-0 items-center justify-center">
              <svg className="h-full w-full -rotate-90" viewBox="0 0 100 100">
                <circle cx="50" cy="50" r={readyRadius} fill="none" stroke="#F1F5F9" strokeWidth="9" />
                <motion.circle
                  cx="50"
                  cy="50"
                  r={readyRadius}
                  fill="none"
                  stroke={
                    readiness.tier === 'high'
                      ? '#10B981'
                      : readiness.tier === 'moderate'
                        ? '#2563EB'
                        : '#F97316'
                  }
                  strokeWidth="9"
                  strokeLinecap="round"
                  strokeDasharray={readyCirc}
                  initial={{ strokeDashoffset: readyCirc }}
                  animate={{ strokeDashoffset: readyCirc * (1 - readyRatio) }}
                  transition={{ type: 'spring', stiffness: 90, damping: 18 }}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-mono text-2xl font-extrabold text-[#0B1220] tabular-nums">
                  {readiness.score}
                </span>
                <span className="text-[9px] font-bold uppercase tracking-wider text-[#64748B]">
                  Ready
                </span>
              </div>
            </div>

            <div className="flex-1 grid grid-cols-3 gap-2">
              <div className="rounded-2xl bg-[#F4F6F9] p-2.5 text-center">
                <Moon className="mx-auto h-3.5 w-3.5 text-[#2563EB]" />
                <div className="mt-1 font-mono text-xs font-extrabold text-[#0B1220]">
                  {readiness.sleepHours ?? '—'}h
                </div>
                <div className="text-[10px] font-semibold text-[#64748B]">Sleep</div>
              </div>
              <div className="rounded-2xl bg-[#F4F6F9] p-2.5 text-center">
                <HeartPulse className="mx-auto h-3.5 w-3.5 text-[#F97316]" />
                <div className="mt-1 font-mono text-xs font-extrabold text-[#0B1220]">
                  {todayMetric?.restingHrBpm ?? '—'}
                </div>
                <div className="text-[10px] font-semibold text-[#64748B]">RHR</div>
              </div>
              <div className="rounded-2xl bg-[#F4F6F9] p-2.5 text-center">
                <Activity className="mx-auto h-3.5 w-3.5 text-[#10B981]" />
                <div className="mt-1 font-mono text-xs font-extrabold text-[#0B1220]">
                  {readiness.energyScore ?? 4}/5
                </div>
                <div className="text-[10px] font-semibold text-[#64748B]">Drive</div>
              </div>
            </div>
          </div>

          {/* Goal Weight Transformation Trajectory */}
          {trajectory && (
            <div className="rounded-[20px] bg-[#F4F6F9] p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#0B1220]">
                  <Scale className="h-3.5 w-3.5 text-[#2563EB]" />
                  <span>Body Transformation</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setWeightInput(todayMetric?.weightKg ? String(todayMetric.weightKg) : '');
                    setWeightSheetOpen(true);
                  }}
                  className="rounded-xl bg-white px-2.5 py-1 text-[11px] font-bold text-[#2563EB] shadow-sm"
                >
                  Log Weight
                </button>
              </div>

              <div className="flex items-baseline justify-between gap-2">
                <div className="flex items-baseline gap-2">
                  <span className="font-mono text-2xl font-extrabold text-[#0B1220] tabular-nums">
                    {trajectory.currentTrendKg} kg
                  </span>
                  <span className="font-mono text-xs font-semibold text-[#64748B]">
                    → {trajectory.targetWeightKg} kg
                  </span>
                </div>

                {weightDelta !== null && (
                  <span
                    className={cn(
                      'inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 font-mono text-[11px] font-bold',
                      weightDelta <= 0 ? 'bg-[#ECFDF5] text-[#059669]' : 'bg-[#FFF7ED] text-[#EA580C]'
                    )}
                  >
                    {weightDelta <= 0 ? (
                      <TrendingDown className="h-3 w-3" />
                    ) : (
                      <TrendingUp className="h-3 w-3" />
                    )}
                    {weightDelta > 0 ? `+${weightDelta}` : weightDelta} kg
                  </span>
                )}
              </div>

              <div className="h-2 overflow-hidden rounded-full bg-white">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${trajectory.progressPct}%` }}
                  transition={{ duration: 0.4 }}
                  className="h-full rounded-full bg-gradient-to-r from-[#2563EB] to-[#10B981]"
                />
              </div>

              <div className="flex items-center justify-between text-[11px] font-semibold text-[#64748B]">
                <span>
                  Est. Goal:{' '}
                  <span className="font-mono font-bold text-[#0B1220]">
                    {format(parseISO(trajectory.projectedDateKey), 'MMM d')}
                  </span>{' '}
                  (~{trajectory.estimatedWeeksLeft} wks)
                </span>
                <span className="font-mono text-[#059669]">{trajectory.progressPct}%</span>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Prominent Full-Width Anatomical Muscle Recovery & Volume Map (Visible Right Away!) */}
      <section className="rounded-[24px] bg-white p-5 sm:p-6 shadow-card border border-slate-900/[0.06] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB]">
              Neuromuscular Fatigue &amp; Mesocycle Load
            </div>
            <h2 className="text-[18px] font-extrabold tracking-tight text-[#0B1220]">
              Muscle Recovery &amp; Weekly Volume (MEV / MAV / MRV)
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('gym')}
            className="inline-flex items-center gap-1 rounded-xl bg-[#F4F6F9] px-3 py-1.5 text-xs font-bold text-[#0B1220] hover:bg-slate-200/70"
          >
            <span>Open Splits</span>
            <ArrowRight className="h-3.5 w-3.5 text-[#2563EB]" />
          </button>
        </div>

        <MuscleVolumeMap stats={muscleStats} />
      </section>

      {/* 3-Card Performance & Sensor Bento Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Card 1: Adaptive TDEE & Macro Pacing */}
        <div className="rounded-[24px] bg-white p-5 shadow-card border border-slate-900/[0.05] flex flex-col justify-between gap-3.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#10B981]">
                <Flame className="h-3.5 w-3.5" />
                <span>Fuel &amp; Adaptive TDEE</span>
              </div>
              <div className="mt-1.5 flex items-baseline gap-1.5">
                <span className="font-mono text-2xl font-extrabold text-[#0B1220] tabular-nums">
                  {macroTotals.calories}
                </span>
                <span className="font-mono text-xs font-semibold text-[#64748B]">
                  / {profile.calorieTarget} kcal
                </span>
              </div>
              {adaptiveTdee && (
                <div className="mt-1 text-[11px] font-semibold text-[#64748B]">
                  Est. TDEE{' '}
                  <span className="font-mono font-bold text-[#2563EB]">
                    {adaptiveTdee.estimatedTdeeKcal} kcal
                  </span>{' '}
                  · {profile.calorieTarget - adaptiveTdee.estimatedTdeeKcal} net
                </div>
              )}
            </div>

            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={() => setActiveTab('nutrition')}
              className="inline-flex items-center gap-1 rounded-xl bg-[#ECFDF5] px-3 py-1.5 text-xs font-bold text-[#059669]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Meal</span>
            </motion.button>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] font-semibold text-[#64748B]">
              <span>4× Protein Bolus (≥25g)</span>
              <div className="flex items-center gap-1">
                {[0, 1, 2, 3].map((i) => (
                  <span
                    key={i}
                    className={cn(
                      'h-2 w-2 rounded-full',
                      i < proteinBolusCount ? 'bg-[#10B981]' : 'bg-slate-200'
                    )}
                  />
                ))}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {[
                { label: 'P', val: macroTotals.proteinG, pct: proteinPct, color: 'bg-[#10B981]' },
                { label: 'C', val: macroTotals.carbsG, pct: carbsPct, color: 'bg-[#2563EB]' },
                { label: 'F', val: macroTotals.fatG, pct: fatPct, color: 'bg-[#F59E0B]' },
              ].map((bar) => (
                <div key={bar.label} className="rounded-xl bg-[#F4F6F9] px-2.5 py-1.5">
                  <div className="flex items-center justify-between font-mono text-[11px] font-bold text-[#0B1220]">
                    <span className="text-[#64748B]">{bar.label}</span>
                    <span>{bar.val}g</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white">
                    <div className={`h-full rounded-full ${bar.color}`} style={{ width: `${bar.pct}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Card 2: Live Sensor & Conditioning Summary */}
        <div className="rounded-[24px] bg-white p-5 shadow-card border border-slate-900/[0.05] flex flex-col justify-between gap-3.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#2563EB]">
                <Compass className="h-3.5 w-3.5" />
                <span>Sensors &amp; Roadwork</span>
              </div>
              <div className="mt-1.5 flex items-baseline gap-1.5">
                <span className="font-mono text-2xl font-extrabold text-[#0B1220] tabular-nums">
                  {todaySteps.toLocaleString()}
                </span>
                <span className="font-mono text-xs font-semibold text-[#64748B]">/ 8,000 steps</span>
              </div>
            </div>

            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold',
                profile.shakeToRestEnabled
                  ? 'bg-[#ECFDF5] text-[#059669]'
                  : 'bg-[#F1F5F9] text-[#64748B]'
              )}
            >
              <Smartphone className="h-3 w-3" />
              {profile.shakeToRestEnabled ? 'Shake Armed' : 'Sensors'}
            </span>
          </div>

          <div className="space-y-2.5">
            <div className="h-1.5 overflow-hidden rounded-full bg-[#F1F5F9]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#2563EB] to-[#10B981]"
                style={{ width: `${stepsPct}%` }}
              />
            </div>

            {latestConditioning?.telemetry ? (
              <div className="rounded-2xl bg-[#F4F6F9] px-3 py-2 text-[11px] font-semibold text-[#475569] flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 truncate text-[#0B1220] font-bold">
                  <Footprints className="h-3.5 w-3.5 shrink-0 text-[#10B981]" />
                  {latestConditioning.telemetry.distanceKm.toFixed(2)} km
                </span>
                <span className="font-mono shrink-0">
                  {formatPace(latestConditioning.telemetry.avgPaceSecPerKm)}/km ·{' '}
                  {latestConditioning.telemetry.avgCadenceSpm ?? 176} spm
                </span>
              </div>
            ) : null}

            <button
              type="button"
              onClick={() => setActiveTab('sensors')}
              className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-2xl bg-[#EFF6FF] px-3 py-2 text-xs font-bold text-[#2563EB] hover:bg-blue-100/70"
            >
              <span>Open Sensor Lab</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Card 3: Liquid Hydration Tank */}
        <LiquidHydrationCard
          waterMl={todayMetric?.waterMl ?? 0}
          targetMl={profile.waterTargetMl}
          onAddWater={handleAddWater}
        />
      </div>

      {/* Athletic Protocol & Supplement Stack Strip (Zero ERP clutter) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <section className="lg:col-span-7 rounded-[24px] bg-white p-5 shadow-card border border-slate-900/[0.05] space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[16px] font-bold text-[#0B1220]">Athletic Daily Protocol</h2>
            <button
              type="button"
              onClick={() => setActiveTab('vault')}
              className="text-xs font-bold text-[#2563EB] hover:underline"
            >
              View Roadmap
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {activeHabits.map((habit) => {
              const done = completedTodayHabitIds.has(habit.id);
              return (
                <motion.button
                  key={habit.id}
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  onClick={() => handleToggleHabitToday(habit.id)}
                  className={cn(
                    'inline-flex min-h-[38px] items-center gap-1.5 rounded-2xl px-3.5 py-1.5 text-xs font-semibold transition-colors',
                    done
                      ? 'bg-[#ECFDF5] text-[#059669] ring-1 ring-[#10B981]/30'
                      : 'bg-[#F4F6F9] text-[#475569] hover:bg-slate-200/70'
                  )}
                >
                  {done && <Check className="h-3.5 w-3.5" />}
                  <span>{habit.name}</span>
                </motion.button>
              );
            })}
          </div>
        </section>

        <section className="lg:col-span-5 rounded-[24px] bg-white p-5 shadow-card border border-slate-900/[0.05] space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[16px] font-bold text-[#0B1220]">Daily Stack</h2>
            <span className="font-mono text-xs font-bold text-[#059669] tabular-nums">
              {takenTodaySuppIds.size} / {activeSupplements.length}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {activeSupplements.map((supp) => {
              const taken = takenTodaySuppIds.has(supp.id);
              return (
                <motion.button
                  key={supp.id}
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  onClick={() => handleToggleSupplement(supp.id)}
                  className={cn(
                    'inline-flex min-h-[38px] items-center gap-1.5 rounded-2xl px-3 py-1.5 text-xs font-semibold transition-colors',
                    taken
                      ? 'bg-[#EFF6FF] text-[#2563EB] ring-1 ring-[#2563EB]/25'
                      : 'bg-[#F4F6F9] text-[#475569] hover:bg-slate-200/70'
                  )}
                >
                  {taken && <Check className="h-3.5 w-3.5" />}
                  <span>{supp.name}</span>
                </motion.button>
              );
            })}
          </div>
        </section>
      </div>

      {/* Analytics Card: Strength e1RM | Weight EMA | Session Tonnage */}
      <section className="rounded-[24px] bg-white p-5 shadow-card border border-slate-900/[0.05] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-[17px] font-bold tracking-tight text-[#0B1220]">
            Performance Analytics
          </h2>

          <div className="inline-flex rounded-2xl bg-[#F1F5F9] p-1 self-start">
            {(
              [
                { id: 'strength', label: 'Strength e1RM' },
                { id: 'weight', label: 'Weight EMA' },
                { id: 'volume', label: 'Session Volume' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setAnalyticsTab(tab.id)}
                className={cn(
                  'rounded-xl px-3 py-1.5 text-xs font-semibold transition-all',
                  analyticsTab === tab.id
                    ? 'bg-white text-[#0B1220] shadow-sm'
                    : 'text-[#64748B] hover:text-[#0B1220]'
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {analyticsTab === 'strength' && (
          <div className="space-y-3">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
              {(mainExercises.length > 0 ? mainExercises : exercises ?? []).map((ex) => (
                <button
                  key={ex.id}
                  type="button"
                  onClick={() => setSelectedExerciseId(ex.id)}
                  className={cn(
                    'shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors',
                    selectedExerciseId === ex.id
                      ? 'bg-[#EFF6FF] text-[#2563EB]'
                      : 'bg-[#F4F6F9] text-[#64748B] hover:text-[#0B1220]'
                  )}
                >
                  {ex.name}
                </button>
              ))}
            </div>

            {strengthSeries.length > 0 ? (
              <div className="h-56 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={strengthSeries} margin={{ top: 10, right: 10, left: -16, bottom: 0 }}>
                    <defs>
                      <linearGradient id="e1rmArea" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#2563EB" stopOpacity={0.22} />
                        <stop offset="95%" stopColor="#2563EB" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" vertical={false} />
                    <XAxis dataKey="dateLabel" tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                    <YAxis
                      domain={['dataMin - 4', 'dataMax + 4']}
                      tick={{ fontSize: 11, fill: '#94A3B8' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        border: 'none',
                        borderRadius: '14px',
                        boxShadow: '0 8px 24px rgba(15,23,42,0.1)',
                        fontSize: '12px',
                      }}
                      formatter={(val: number) => [`${val} kg`, 'Est. 1RM']}
                    />
                    <Area
                      type="monotone"
                      dataKey="est1rm"
                      stroke="#2563EB"
                      strokeWidth={2.5}
                      fill="url(#e1rmArea)"
                      dot={{ r: 4, fill: '#2563EB', strokeWidth: 2, stroke: '#FFFFFF' }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="flex h-56 items-center justify-center rounded-2xl bg-[#F4F6F9] text-xs font-medium text-[#64748B]">
                Log sets for this lift to chart estimated 1RM
              </div>
            )}
          </div>
        )}

        {analyticsTab === 'weight' && (
          <div className="h-56 w-full min-w-0">
            {weightTrendSeries.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={weightTrendSeries} margin={{ top: 10, right: 10, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" vertical={false} />
                  <XAxis dataKey="dateLabel" tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                  <YAxis
                    domain={['dataMin - 1', 'dataMax + 1']}
                    tick={{ fontSize: 11, fill: '#94A3B8' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: 'none',
                      borderRadius: '14px',
                      boxShadow: '0 8px 24px rgba(15,23,42,0.1)',
                      fontSize: '12px',
                    }}
                  />
                  <ReferenceLine y={profile.targetWeightKg} stroke="#10B981" strokeDasharray="4 4" />
                  <Line
                    type="monotone"
                    dataKey="weightKg"
                    name="Scale"
                    stroke="transparent"
                    dot={{ r: 3.5, fill: '#94A3B8', strokeWidth: 0 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="trendKg"
                    name="7d EMA"
                    stroke="#2563EB"
                    strokeWidth={2.5}
                    dot={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center rounded-2xl bg-[#F4F6F9] text-xs font-medium text-[#64748B]">
                No bodyweight entries logged yet
              </div>
            )}
          </div>
        )}

        {analyticsTab === 'volume' && (
          <div className="h-56 w-full min-w-0">
            {volumeSeries.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={volumeSeries} margin={{ top: 10, right: 10, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" vertical={false} />
                  <XAxis dataKey="dateLabel" tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: 'none',
                      borderRadius: '14px',
                      boxShadow: '0 8px 24px rgba(15,23,42,0.1)',
                      fontSize: '12px',
                    }}
                    formatter={(val: number) => [`${val.toLocaleString()} kg`, 'Volume']}
                  />
                  <Bar dataKey="volumeKg" fill="#F97316" radius={[8, 8, 4, 4]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center rounded-2xl bg-[#F4F6F9] text-xs font-medium text-[#64748B]">
                Complete a session to track volume
              </div>
            )}
          </div>
        )}
      </section>

      <GoalOnboardingSheet
        open={goalSheetOpen}
        onClose={() => setGoalSheetOpen(false)}
        profile={profile}
        currentWeightKg={latestWeight?.weightKg ?? profile.targetWeightKg}
        weeklySessions={weeklySessionCount}
      />

      <BottomSheet
        open={weightSheetOpen}
        onClose={() => setWeightSheetOpen(false)}
        title="Morning weight"
      >
        <form onSubmit={handleSaveWeight} className="space-y-4">
          <div className="flex items-center gap-2 rounded-2xl bg-[#F4F6F9] px-4 py-3">
            <input
              type="number"
              autoFocus
              step="0.1"
              min="25"
              max="250"
              placeholder={latestWeight ? String(latestWeight.weightKg) : '77.8'}
              value={weightInput}
              onChange={(e) => setWeightInput(e.target.value)}
              className="w-full bg-transparent font-mono text-2xl font-bold text-[#0B1220] focus:outline-none"
            />
            <span className="font-mono text-sm font-semibold text-[#64748B]">kg</span>
          </div>
          <button
            type="submit"
            className="w-full min-h-[46px] rounded-2xl bg-[#2563EB] text-sm font-semibold text-white hover:bg-[#1D4ED8]"
          >
            Save weight
          </button>
        </form>
      </BottomSheet>
    </div>
  );
};
