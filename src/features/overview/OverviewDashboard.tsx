import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { format, parseISO } from 'date-fns';
import { AnimatePresence, motion } from 'framer-motion';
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
import {
  Activity,
  Award,
  Check,
  Dumbbell,
  Flame,
  Moon,
  Plus,
  Scale,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { db } from '../../db/database';
import type { FitnessGoal, TaskArea, TaskPriority } from '../../db/types';
import { useApp } from '../../context/AppContext';
import {
  calculateDailyScore,
  calculateEstimated1RM,
  calculateWeightTrend,
  calculateWorkoutVolume,
} from '../../lib/calculations';
import {
  calculateAdaptiveTdee,
  calculateMuscleVolumeAndRecovery,
  calculateReadiness,
} from '../../lib/coachingEngine';
import { formatShortDate, getOffsetDateKey, getRecentDateKeys, toDateKey } from '../../lib/date';
import { cn } from '../../lib/cn';
import { triggerHaptic } from '../../services/nativeBridge';
import { ActivityRingsHero } from '../../components/ui/ActivityRingsHero';
import { AnimatedCheck } from '../../components/ui/AnimatedCheck';
import { BottomSheet } from '../../components/ui/BottomSheet';
import { GoalOnboardingSheet } from '../../components/ui/GoalOnboardingSheet';
import { LiquidHydrationCard } from '../../components/ui/LiquidHydrationCard';
import { MuscleVolumeMap } from '../../components/ui/MuscleVolumeMap';
import { WeekCadenceStrip } from '../../components/ui/WeekCadenceStrip';

type InsightChartTab = 'strength' | 'muscles' | 'weight' | 'volume';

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
  const sessions = useLiveQuery(() => db.workoutSessions.orderBy('dateKey').toArray(), []);
  const tasks = useLiveQuery(() => db.tasks.toArray(), []);
  const habits = useLiveQuery(() => db.habits.orderBy('order').toArray(), []);
  const habitLogs = useLiveQuery(() => db.habitLogs.toArray(), []);
  const nutritionAll = useLiveQuery(() => db.nutritionLogs.toArray(), []);
  const metrics = useLiveQuery(() => db.dailyMetrics.orderBy('dateKey').toArray(), []);
  const supplements = useLiveQuery(() => db.supplements.toArray(), []);
  const suppLogsToday = useLiveQuery(
    () => db.supplementLogs.where('dateKey').equals(todayKey).toArray(),
    [todayKey]
  );

  const [insightTab, setInsightTab] = useState<InsightChartTab>('strength');
  const [selectedExerciseId, setSelectedExerciseId] = useState<string>('ex-bench');
  const [weightSheetOpen, setWeightSheetOpen] = useState(false);
  const [weightInput, setWeightInput] = useState('');
  const [taskSheetOpen, setTaskSheetOpen] = useState(false);
  const [goalSheetOpen, setGoalSheetOpen] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskArea, setNewTaskArea] = useState<TaskArea>('Work');
  const [newTaskPriority, setNewTaskPriority] = useState<TaskPriority>('medium');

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

  const todayTasks = useMemo(() => {
    return (tasks ?? []).filter(
      (t) =>
        t.status === 'today' ||
        (t.status !== 'done' && t.dueDateKey && t.dueDateKey <= todayKey)
    );
  }, [tasks, todayKey]);

  const todayDoneTasksCount = useMemo(() => {
    return (tasks ?? []).filter(
      (t) =>
        t.status === 'done' &&
        (t.dueDateKey === todayKey ||
          (t.completedAt && toDateKey(new Date(t.completedAt)) === todayKey))
    ).length;
  }, [tasks, todayKey]);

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

  const completedSessions = useMemo(
    () => (sessions ?? []).filter((s) => s.status === 'completed'),
    [sessions]
  );
  const completedStrengthSessions = useMemo(
    () => completedSessions.filter((s) => s.sessionKind !== 'conditioning'),
    [completedSessions]
  );
  const hasCompletedWorkoutToday = useMemo(
    () => completedSessions.some((s) => s.dateKey === todayKey),
    [completedSessions, todayKey]
  );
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

  const dailyScore = useMemo(() => {
    const p = profile ?? {
      calorieTarget: 2550,
      proteinTargetG: 175,
      waterTargetMl: 3500,
    };
    const openTodayCount = todayTasks.filter((t) => t.status !== 'done').length;
    return calculateDailyScore({
      todayTasksDone: todayDoneTasksCount,
      todayTasksTotal: todayDoneTasksCount + openTodayCount,
      habitsDone: completedTodayHabitIds.size,
      habitsTotal: activeHabits.length,
      hasCompletedWorkout: hasCompletedWorkoutToday,
      hasActiveWorkout,
      isRestDay: Boolean(todayMetric?.isRestDay),
      calories: macroTotals.calories,
      calorieTarget: p.calorieTarget,
      proteinG: macroTotals.proteinG,
      proteinTargetG: p.proteinTargetG,
      mealsLogged: nutritionToday.length,
      waterMl: todayMetric?.waterMl ?? 0,
      waterTargetMl: p.waterTargetMl,
      supplementsDone: takenTodaySuppIds.size,
      supplementsTotal: activeSupplements.length,
    });
  }, [
    profile,
    todayTasks,
    todayDoneTasksCount,
    completedTodayHabitIds,
    activeHabits.length,
    hasCompletedWorkoutToday,
    hasActiveWorkout,
    todayMetric,
    macroTotals,
    nutritionToday.length,
    takenTodaySuppIds.size,
    activeSupplements.length,
  ]);

  const weekSummaries = useMemo(() => {
    const map = new Map<string, { dateKey: string; hasWorkout: boolean; habitsRatio: number }>();
    const totalHabits = Math.max(1, activeHabits.length);
    for (const dk of recent7Keys) {
      const hasWorkout = completedSessions.some((s) => s.dateKey === dk);
      const doneHabits = (habitLogs ?? []).filter((l) => l.dateKey === dk && l.completed).length;
      map.set(dk, {
        dateKey: dk,
        hasWorkout,
        habitsRatio: doneHabits / totalHabits,
      });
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
        points.push({
          dateLabel: formatShortDate(session.dateKey),
          est1rm: best1rm,
        });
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

  const handleToggleTask = async (taskId: string, currentStatus: string) => {
    await triggerHaptic('medium');
    const nextDone = currentStatus !== 'done';
    await db.tasks.update(taskId, {
      status: nextDone ? 'done' : 'today',
      completedAt: nextDone ? Date.now() : undefined,
    });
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

  const handleAddQuickTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newTaskTitle.trim();
    if (!clean) return;
    await triggerHaptic('success');
    await db.tasks.add({
      id: `tsk-${Date.now()}`,
      title: clean,
      status: 'today',
      priority: newTaskPriority,
      area: newTaskArea,
      dueDateKey: todayKey,
      createdAt: Date.now(),
    });
    setNewTaskTitle('');
    setTaskSheetOpen(false);
  };

  if (!profile) return null;

  const openTodayTasks = todayTasks.filter((t) => t.status !== 'done');
  const focusDone = todayDoneTasksCount + completedTodayHabitIds.size;
  const focusTotal = todayDoneTasksCount + openTodayTasks.length + activeHabits.length;
  const focusRatio = focusTotal > 0 ? focusDone / focusTotal : 0;
  const trainingRatio = hasCompletedWorkoutToday || todayMetric?.isRestDay ? 1 : hasActiveWorkout ? 0.5 : 0;
  const nutritionRatio = (dailyScore.nutrition + dailyScore.hydrationStack) / 35;

  const proteinPct = Math.min(100, Math.round((macroTotals.proteinG / profile.proteinTargetG) * 100));
  const carbsPct = Math.min(100, Math.round((macroTotals.carbsG / profile.carbsTargetG) * 100));
  const fatPct = Math.min(100, Math.round((macroTotals.fatG / profile.fatTargetG) * 100));

  const mainExercises = (exercises ?? []).filter((ex) =>
    ['ex-bench', 'ex-squat', 'ex-deadlift', 'ex-ohp', 'ex-incline-db'].includes(ex.id)
  );

  const weekStartKey = getOffsetDateKey(-7);
  const weeklySessionCount = completedSessions.filter((s) => s.dateKey >= weekStartKey).length;
  const goalLabel = GOAL_LABELS[profile.goal ?? 'cut'];

  return (
    <div className="space-y-5">
      {/* Minimal Editorial Header + Goal/Readiness Pill + 7-Day Cadence Strip */}
      <div className="space-y-3.5">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
              {format(parseISO(todayKey), 'EEE, MMM d')}
            </div>
            <h1 className="mt-0.5 text-[26px] sm:text-3xl font-extrabold tracking-tight text-[#0B1220]">
              Hi, {profile.name}
            </h1>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setGoalSheetOpen(true)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold shadow-card border border-slate-900/[0.05] transition-colors',
                readiness.tier === 'high'
                  ? 'bg-[#ECFDF5] text-[#059669]'
                  : readiness.tier === 'moderate'
                    ? 'bg-white text-[#0B1220]'
                    : 'bg-[#FFF7ED] text-[#EA580C]'
              )}
            >
              <Activity className="h-3.5 w-3.5" />
              <span>
                {goalLabel} · {readiness.score}% Ready
              </span>
            </button>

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

      {/* Signature 3-Ring Hero Card */}
      <ActivityRingsHero
        totalScore={dailyScore.total}
        focusRatio={focusRatio}
        trainingRatio={trainingRatio}
        nutritionRatio={nutritionRatio}
        focusLabel={`${focusDone} / ${focusTotal} done`}
        trainingLabel={
          hasCompletedWorkoutToday
            ? 'Session logged'
            : hasActiveWorkout
              ? 'In progress'
              : todayMetric?.isRestDay
                ? 'Recovery day'
                : 'Ready to train'
        }
        nutritionLabel={`${macroTotals.proteinG}g / ${profile.proteinTargetG}g P`}
        actionSlot={
          <div className="flex sm:flex-col gap-2">
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={() => setActiveTab('gym')}
              className="flex-1 sm:flex-none inline-flex min-h-[44px] items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#2563EB] to-[#3B82F6] px-5 py-2.5 text-sm font-semibold text-white shadow-[0_4px_14px_rgba(37,99,235,0.3)]"
            >
              <Dumbbell className="h-4 w-4" />
              <span>{hasActiveWorkout ? 'Resume' : hasCompletedWorkoutToday ? 'Train again' : 'Start workout'}</span>
            </motion.button>
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={handleToggleRestDay}
              className={cn(
                'inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-2xl px-4 py-2 text-xs font-semibold transition-colors',
                todayMetric?.isRestDay
                  ? 'bg-[#ECFDF5] text-[#059669]'
                  : 'bg-[#F1F5F9] text-[#475569] hover:bg-slate-200'
              )}
            >
              <Moon className="h-3.5 w-3.5" />
              <span>{todayMetric?.isRestDay ? 'Rest day on' : 'Rest day'}</span>
            </motion.button>
          </div>
        }
      />

      {/* 2-Column Tactile Bento Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <LiquidHydrationCard
          waterMl={todayMetric?.waterMl ?? 0}
          targetMl={profile.waterTargetMl}
          onAddWater={handleAddWater}
        />

        {/* Bodyweight Sparkline Tile */}
        <div
          onClick={() => {
            setWeightInput(todayMetric?.weightKg ? String(todayMetric.weightKg) : '');
            setWeightSheetOpen(true);
          }}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter') setWeightSheetOpen(true);
          }}
          className="cursor-pointer rounded-[24px] bg-white p-5 shadow-card border border-slate-900/[0.05] flex flex-col justify-between gap-3 transition-transform active:scale-[0.99]"
        >
          <div className="flex items-start justify-between">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#64748B]">
                <Scale className="h-3.5 w-3.5 text-[#2563EB]" />
                <span>Bodyweight</span>
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="font-mono text-[26px] font-semibold tracking-tight text-[#0B1220] tabular-nums">
                  {latestWeight ? `${latestWeight.weightKg} kg` : '—'}
                </span>
                {weightDelta !== null && (
                  <span
                    className={cn(
                      'inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold',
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
            </div>

            <span className="rounded-xl bg-[#F1F5F9] px-2.5 py-1 text-[11px] font-semibold text-[#475569]">
              Log
            </span>
          </div>

          {weightTrendSeries.length > 0 ? (
            <div className="h-16 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={weightTrendSeries} margin={{ top: 4, right: 2, left: 2, bottom: 0 }}>
                  <defs>
                    <linearGradient id="sparkWeight" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#2563EB" stopOpacity={0.22} />
                      <stop offset="100%" stopColor="#2563EB" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <YAxis hide domain={['dataMin - 0.5', 'dataMax + 0.5']} />
                  <Area
                    type="monotone"
                    dataKey="trendKg"
                    stroke="#2563EB"
                    strokeWidth={2.5}
                    fill="url(#sparkWeight)"
                    dot={false}
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="flex h-16 items-center text-xs text-[#94A3B8]">Tap to log morning weight</div>
          )}
        </div>

        {/* Fuel & Macros Tile */}
        <div className="rounded-[24px] bg-white p-5 shadow-card border border-slate-900/[0.05] flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#10B981]">
                <Flame className="h-3.5 w-3.5" />
                <span>Fuel</span>
                {adaptiveTdee?.status === 'adjust_recommended' && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('nutrition')}
                    className="rounded-full bg-[#FEF3C7] px-2 py-0.5 font-mono text-[10px] font-bold text-[#B45309]"
                  >
                    Coach {adaptiveTdee.calorieDeltaFromCurrent > 0 ? '+' : ''}
                    {adaptiveTdee.calorieDeltaFromCurrent}
                  </button>
                )}
              </div>
              <div className="mt-1.5 flex items-baseline gap-1.5">
                <span className="font-mono text-[26px] font-semibold tracking-tight text-[#0B1220] tabular-nums">
                  {macroTotals.calories}
                </span>
                <span className="font-mono text-xs font-medium text-[#64748B] tabular-nums">
                  / {profile.calorieTarget} kcal
                </span>
              </div>
            </div>

            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={() => setActiveTab('nutrition')}
              className="inline-flex items-center gap-1 rounded-xl bg-[#ECFDF5] px-3 py-1.5 text-xs font-semibold text-[#059669] hover:bg-emerald-100"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Log meal</span>
            </motion.button>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            {[
              { label: 'Protein', val: macroTotals.proteinG, target: profile.proteinTargetG, pct: proteinPct, color: 'bg-[#10B981]' },
              { label: 'Carbs', val: macroTotals.carbsG, target: profile.carbsTargetG, pct: carbsPct, color: 'bg-[#2563EB]' },
              { label: 'Fat', val: macroTotals.fatG, target: profile.fatTargetG, pct: fatPct, color: 'bg-[#F59E0B]' },
            ].map((bar) => (
              <div key={bar.label} className="rounded-2xl bg-[#F4F6F9] px-3 py-2">
                <div className="flex items-center justify-between text-[11px] font-semibold text-[#64748B]">
                  <span>{bar.label}</span>
                  <span className="font-mono text-[#0B1220] tabular-nums">{bar.val}g</span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white">
                  <div className={`h-full rounded-full ${bar.color}`} style={{ width: `${bar.pct}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Supplements Chips Tile */}
        <div className="rounded-[24px] bg-white p-5 shadow-card border border-slate-900/[0.05] flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#64748B]">Daily stack</span>
            <span className="font-mono text-xs font-semibold text-[#0B1220] tabular-nums">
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
                      ? 'bg-[#ECFDF5] text-[#059669] ring-1 ring-[#10B981]/30'
                      : 'bg-[#F4F6F9] text-[#475569] hover:bg-slate-200/70'
                  )}
                >
                  {taken && <Check className="h-3.5 w-3.5" />}
                  <span>{supp.name}</span>
                </motion.button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Today's Focus */}
      <section className="rounded-[24px] bg-white p-5 shadow-card border border-slate-900/[0.05] space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-[17px] font-bold tracking-tight text-[#0B1220]">Today&apos;s focus</h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('tasks')}
              className="rounded-xl px-2.5 py-1.5 text-xs font-semibold text-[#64748B] hover:bg-[#F1F5F9]"
            >
              All
            </button>
            <motion.button
              type="button"
              whileTap={{ scale: 0.92 }}
              onClick={() => setTaskSheetOpen(true)}
              aria-label="Quick add task"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#EFF6FF] text-[#2563EB] hover:bg-blue-100"
            >
              <Plus className="h-4 w-4" />
            </motion.button>
          </div>
        </div>

        {openTodayTasks.length > 0 ? (
          <div className="space-y-1.5">
            <AnimatePresence initial={false}>
              {openTodayTasks.slice(0, 4).map((task) => (
                <motion.div
                  key={task.id}
                  layout
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, x: 12 }}
                  className="flex items-center justify-between gap-3 rounded-2xl bg-[#F4F6F9]/75 px-3.5 py-3"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <AnimatedCheck
                      checked={task.status === 'done'}
                      onChange={() => handleToggleTask(task.id, task.status)}
                      accent="cobalt"
                    />
                    <span className="truncate text-sm font-semibold text-[#0B1220]">{task.title}</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {task.priority === 'high' && <span className="h-2 w-2 rounded-full bg-[#F97316]" />}
                    <span className="rounded-lg bg-white px-2 py-0.5 text-[11px] font-semibold text-[#64748B]">
                      {task.area}
                    </span>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        ) : (
          <div className="rounded-2xl bg-[#F4F6F9] py-4 text-center text-xs font-medium text-[#64748B]">
            All today&apos;s actions complete
          </div>
        )}

        <div className="flex flex-wrap gap-2 pt-1">
          {activeHabits.map((habit) => {
            const done = completedTodayHabitIds.has(habit.id);
            return (
              <motion.button
                key={habit.id}
                type="button"
                whileTap={{ scale: 0.94 }}
                onClick={() => handleToggleHabitToday(habit.id)}
                className={cn(
                  'inline-flex min-h-[36px] items-center gap-1.5 rounded-2xl px-3 py-1.5 text-xs font-semibold transition-colors',
                  done
                    ? 'bg-[#0B1220] text-white'
                    : 'bg-[#F4F6F9] text-[#475569] hover:bg-slate-200/70'
                )}
              >
                {done && <Check className="h-3.5 w-3.5 text-[#34D399]" />}
                <span>{habit.name}</span>
              </motion.button>
            );
          })}
        </div>
      </section>

      {/* Progress & Muscle Recovery Card */}
      <section className="rounded-[24px] bg-white p-5 shadow-card border border-slate-900/[0.05] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-[17px] font-bold tracking-tight text-[#0B1220]">Progress</h2>

          <div className="inline-flex rounded-2xl bg-[#F1F5F9] p-1 self-start overflow-x-auto max-w-full">
            {(
              [
                { id: 'strength', label: 'Strength' },
                { id: 'muscles', label: 'Muscles' },
                { id: 'weight', label: 'Weight' },
                { id: 'volume', label: 'Volume' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setInsightTab(tab.id)}
                className={cn(
                  'rounded-xl px-3 py-1.5 text-xs font-semibold transition-all',
                  insightTab === tab.id
                    ? 'bg-white text-[#0B1220] shadow-sm'
                    : 'text-[#64748B] hover:text-[#0B1220]'
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {insightTab === 'strength' && (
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

        {insightTab === 'muscles' && <MuscleVolumeMap stats={muscleStats} />}

        {insightTab === 'weight' && (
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

        {insightTab === 'volume' && (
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

      <BottomSheet
        open={taskSheetOpen}
        onClose={() => setTaskSheetOpen(false)}
        title="New action"
      >
        <form onSubmit={handleAddQuickTask} className="space-y-4">
          <input
            type="text"
            autoFocus
            required
            placeholder="What needs to happen today?"
            value={newTaskTitle}
            onChange={(e) => setNewTaskTitle(e.target.value)}
            className="w-full rounded-2xl bg-[#F4F6F9] px-4 py-3 text-sm font-medium text-[#0B1220] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
          />
          <div className="grid grid-cols-2 gap-2.5">
            <select
              value={newTaskArea}
              onChange={(e) => setNewTaskArea(e.target.value as TaskArea)}
              className="rounded-2xl bg-[#F4F6F9] px-3.5 py-2.5 text-sm font-semibold text-[#0B1220]"
            >
              <option value="Work">Work</option>
              <option value="Build">Build</option>
              <option value="Health">Health</option>
              <option value="Personal">Personal</option>
            </select>
            <select
              value={newTaskPriority}
              onChange={(e) => setNewTaskPriority(e.target.value as TaskPriority)}
              className="rounded-2xl bg-[#F4F6F9] px-3.5 py-2.5 text-sm font-semibold text-[#0B1220]"
            >
              <option value="high">High priority</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </div>
          <button
            type="submit"
            className="w-full min-h-[46px] rounded-2xl bg-[#2563EB] text-sm font-semibold text-white hover:bg-[#1D4ED8]"
          >
            Add to Today
          </button>
        </form>
      </BottomSheet>
    </div>
  );
};
