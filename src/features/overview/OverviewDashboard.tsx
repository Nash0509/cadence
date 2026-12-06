import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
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
  Award,
  Check,
  CheckCircle2,
  Droplets,
  Dumbbell,
  Flame,
  Moon,
  Plus,
  Scale,
  Sparkles,
  Target,
} from 'lucide-react';
import { db } from '../../db/database';
import { clearDemoLogsKeepSetup } from '../../db/seed';
import type { TaskArea, TaskPriority } from '../../db/types';
import { useApp } from '../../context/AppContext';
import {
  calculateDailyScore,
  calculateEstimated1RM,
  calculateWeightTrend,
  calculateWorkoutVolume,
} from '../../lib/calculations';
import { formatShortDate, getRecentDateKeys, toDateKey } from '../../lib/date';
import { cn } from '../../lib/cn';
import { triggerHaptic } from '../../services/nativeBridge';
import { ScoreRing } from '../../components/ui/ScoreRing';
import { Modal } from '../../components/ui/Modal';

export const OverviewDashboard: React.FC = () => {
  const { setActiveTab } = useApp();
  const todayKey = toDateKey();
  const recent14Keys = useMemo(() => getRecentDateKeys(14), []);

  const profile = useLiveQuery(() => db.profile.get('user'), []);
  const exercises = useLiveQuery(() => db.exercises.orderBy('name').toArray(), []);
  const sessions = useLiveQuery(() => db.workoutSessions.orderBy('dateKey').toArray(), []);
  const tasks = useLiveQuery(() => db.tasks.toArray(), []);
  const habits = useLiveQuery(() => db.habits.orderBy('order').toArray(), []);
  const habitLogs = useLiveQuery(() => db.habitLogs.toArray(), []);
  const nutritionToday = useLiveQuery(
    () => db.nutritionLogs.where('dateKey').equals(todayKey).toArray(),
    [todayKey]
  );
  const metrics = useLiveQuery(() => db.dailyMetrics.orderBy('dateKey').toArray(), []);
  const supplements = useLiveQuery(() => db.supplements.toArray(), []);
  const suppLogsToday = useLiveQuery(
    () => db.supplementLogs.where('dateKey').equals(todayKey).toArray(),
    [todayKey]
  );

  const [selectedExerciseId, setSelectedExerciseId] = useState<string>('ex-bench');
  const [quickWeightInput, setQuickWeightInput] = useState<string>('');
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskArea, setNewTaskArea] = useState<TaskArea>('Work');
  const [newTaskPriority, setNewTaskPriority] = useState<TaskPriority>('medium');
  const [bannerDismissed, setBannerDismissed] = useState(false);

  const todayMetric = useMemo(
    () => metrics?.find((m) => m.dateKey === todayKey),
    [metrics, todayKey]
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
    return (nutritionToday ?? []).reduce(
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
  const hasCompletedWorkoutToday = useMemo(
    () => completedSessions.some((s) => s.dateKey === todayKey),
    [completedSessions, todayKey]
  );
  const hasActiveWorkout = useMemo(
    () => (sessions ?? []).some((s) => s.status === 'active'),
    [sessions]
  );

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
      mealsLogged: nutritionToday?.length ?? 0,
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
    nutritionToday?.length,
    takenTodaySuppIds.size,
    activeSupplements.length,
  ]);

  const strengthSeries = useMemo(() => {
    const points: { dateLabel: string; dateKey: string; est1rm: number; topSet: string }[] = [];
    for (const session of completedSessions) {
      const exLog = session.exercises.find((e) => e.exerciseId === selectedExerciseId);
      if (!exLog) continue;
      let best1rm = 0;
      let bestLabel = '';
      for (const s of exLog.sets) {
        if (!s.completed) continue;
        const e1rm = calculateEstimated1RM(s.weightKg, s.reps);
        if (e1rm > best1rm) {
          best1rm = e1rm;
          bestLabel = `${s.weightKg}kg × ${s.reps}`;
        }
      }
      if (best1rm > 0) {
        points.push({
          dateLabel: formatShortDate(session.dateKey),
          dateKey: session.dateKey,
          est1rm: best1rm,
          topSet: bestLabel,
        });
      }
    }
    return points;
  }, [completedSessions, selectedExerciseId]);

  const volumeSeries = useMemo(() => {
    return completedSessions.slice(-7).map((s) => ({
      dateLabel: formatShortDate(s.dateKey),
      name: s.name,
      volumeKg: calculateWorkoutVolume(s.exercises),
    }));
  }, [completedSessions]);

  const recentPRs = useMemo(() => {
    const items: { dateKey: string; exerciseName: string; weightKg: number; reps: number; est1rm: number }[] = [];
    for (const s of [...completedSessions].reverse()) {
      for (const ex of s.exercises) {
        for (const set of ex.sets) {
          if (set.isPR && set.completed) {
            items.push({
              dateKey: s.dateKey,
              exerciseName: ex.exerciseName,
              weightKg: set.weightKg,
              reps: set.reps,
              est1rm: calculateEstimated1RM(set.weightKg, set.reps),
            });
          }
        }
      }
    }
    return items.slice(0, 3);
  }, [completedSessions]);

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

  const habitLogLookup = useMemo(() => {
    const set = new Set<string>();
    for (const log of habitLogs ?? []) {
      if (log.completed) set.add(`${log.habitId}:${log.dateKey}`);
    }
    return set;
  }, [habitLogs]);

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

  const handleSaveQuickWeight = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = parseFloat(quickWeightInput);
    if (!Number.isFinite(val) || val <= 20 || val > 300) return;
    await triggerHaptic('success');
    const existing = await db.dailyMetrics.get(todayKey);
    await db.dailyMetrics.put({
      ...(existing ?? { dateKey: todayKey, waterMl: 0 }),
      weightKg: Math.round(val * 10) / 10,
    });
    setQuickWeightInput('');
  };

  const handleToggleTask = async (taskId: string, currentStatus: string) => {
    await triggerHaptic('light');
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
    setTaskModalOpen(false);
  };

  const handleClearDemo = async () => {
    await triggerHaptic('medium');
    await clearDemoLogsKeepSetup();
  };

  if (!profile) {
    return (
      <div className="rounded-xl border border-[#E2E8F0] bg-white p-8 text-center text-sm text-[#64748B]">
        Initializing local database...
      </div>
    );
  }

  const waterPct = Math.min(100, Math.round(((todayMetric?.waterMl ?? 0) / profile.waterTargetMl) * 100));
  const proteinPct = Math.min(100, Math.round((macroTotals.proteinG / profile.proteinTargetG) * 100));
  const caloriePct = Math.min(100, Math.round((macroTotals.calories / profile.calorieTarget) * 100));
  const carbsPct = Math.min(100, Math.round((macroTotals.carbsG / profile.carbsTargetG) * 100));
  const fatPct = Math.min(100, Math.round((macroTotals.fatG / profile.fatTargetG) * 100));

  const openTodayTasks = todayTasks.filter((t) => t.status !== 'done');

  return (
    <div className="space-y-6">
      {/* Subtle Demo Data Banner */}
      {profile.hasDemoData && !bannerDismissed && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] px-4 py-3 text-sm">
          <div className="flex items-start sm:items-center gap-2.5 text-[#1E3A8A]">
            <Sparkles className="h-4 w-4 shrink-0 text-[#2563EB] mt-0.5 sm:mt-0" />
            <span>
              Viewing 14 days of sample training, bodyweight, and execution logs so you can inspect every chart.
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleClearDemo}
              className="rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
            >
              Clear sample logs
            </button>
            <button
              type="button"
              onClick={() => setBannerDismissed(true)}
              className="rounded-lg border border-[#BFDBFE] bg-white px-2.5 py-1.5 text-xs font-medium text-[#475569] hover:bg-[#F8FAFC]"
            >
              Keep
            </button>
          </div>
        </div>
      )}

      {/* Hero: Today's Baseline */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex flex-col sm:flex-row sm:items-center gap-5">
            <ScoreRing score={dailyScore.total} />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0F172A]">
                  Today&apos;s baseline, {profile.name}
                </h1>
                <span className="rounded-md bg-[#F1F5F9] px-2.5 py-0.5 font-mono text-xs font-medium text-[#475569]">
                  {formatShortDate(todayKey)}
                </span>
              </div>
              <p className="mt-1 text-sm text-[#475569]">
                Daily execution combines tasks &amp; habits (35), training (30), nutrition (25), and hydration &amp; stack (10).
              </p>

              {/* Pillar breakdown */}
              <div className="mt-3.5 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2">
                  <div className="text-[11px] font-medium text-[#64748B]">Execution</div>
                  <div className="mt-0.5 font-mono text-sm font-semibold text-[#0F172A] tabular-nums">
                    {dailyScore.execution} <span className="text-xs font-normal text-[#64748B]">/ 35</span>
                  </div>
                </div>
                <div className="rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2">
                  <div className="text-[11px] font-medium text-[#64748B]">Training</div>
                  <div className="mt-0.5 font-mono text-sm font-semibold text-[#0F172A] tabular-nums">
                    {dailyScore.training} <span className="text-xs font-normal text-[#64748B]">/ 30</span>
                  </div>
                </div>
                <div className="rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2">
                  <div className="text-[11px] font-medium text-[#64748B]">Nutrition</div>
                  <div className="mt-0.5 font-mono text-sm font-semibold text-[#0F172A] tabular-nums">
                    {dailyScore.nutrition} <span className="text-xs font-normal text-[#64748B]">/ 25</span>
                  </div>
                </div>
                <div className="rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2">
                  <div className="text-[11px] font-medium text-[#64748B]">Hydration &amp; stack</div>
                  <div className="mt-0.5 font-mono text-sm font-semibold text-[#0F172A] tabular-nums">
                    {dailyScore.hydrationStack} <span className="text-xs font-normal text-[#64748B]">/ 10</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 1-tap quick actions */}
          <div className="flex flex-wrap lg:flex-col items-stretch sm:items-center lg:items-end gap-2 shrink-0">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('gym')}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1D4ED8]"
              >
                <Dumbbell className="h-4 w-4" />
                <span>{hasActiveWorkout ? 'Resume workout' : hasCompletedWorkoutToday ? 'Log another session' : 'Start workout'}</span>
              </button>
              <button
                type="button"
                onClick={() => setTaskModalOpen(true)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F1F5F9]"
              >
                <Plus className="h-4 w-4 text-[#2563EB]" />
                <span>Add task</span>
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleAddWater(250)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-[#EFF6FF] hover:border-[#BFDBFE]"
              >
                <Droplets className="h-3.5 w-3.5 text-[#2563EB]" />
                <span>+250 ml water</span>
              </button>
              <button
                type="button"
                onClick={handleToggleRestDay}
                className={cn(
                  'inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium',
                  todayMetric?.isRestDay
                    ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#059669]'
                    : 'border-[#E2E8F0] bg-[#F6F8FA] text-[#475569] hover:bg-[#F1F5F9]'
                )}
              >
                <Moon className="h-3.5 w-3.5" />
                <span>{todayMetric?.isRestDay ? 'Active recovery day' : 'Mark rest day'}</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Row 2: Strength Progression + Bodyweight 7d EMA */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Strength Progression & Volume */}
        <section className="lg:col-span-7 rounded-xl border border-[#E2E8F0] bg-white p-5 flex flex-col gap-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">Strength progression &amp; volume</h2>
              <p className="text-xs text-[#64748B]">Estimated 1RM trend (Epley) and recent session tonnage</p>
            </div>
            <select
              aria-label="Select exercise for 1RM chart"
              value={selectedExerciseId}
              onChange={(e) => setSelectedExerciseId(e.target.value)}
              className="rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2 text-xs font-medium text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
            >
              {(exercises ?? []).map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Estimated 1RM chart */}
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F6F8FA]/60 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-medium text-[#475569]">Estimated 1RM (kg)</span>
                {strengthSeries.length > 0 && (
                  <span className="font-mono text-xs font-semibold text-[#2563EB] tabular-nums">
                    Latest {strengthSeries[strengthSeries.length - 1].est1rm} kg
                  </span>
                )}
              </div>
              {strengthSeries.length > 0 ? (
                <div className="h-48 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={strengthSeries} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                      <defs>
                        <linearGradient id="e1rmGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#2563EB" stopOpacity={0.22} />
                          <stop offset="95%" stopColor="#2563EB" stopOpacity={0.0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                      <XAxis dataKey="dateLabel" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                      <YAxis
                        domain={['dataMin - 5', 'dataMax + 5']}
                        tick={{ fontSize: 11, fill: '#64748B' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#FFFFFF',
                          border: '1px solid #E2E8F0',
                          borderRadius: '8px',
                          fontSize: '12px',
                        }}
                        formatter={(value: number) => [`${value} kg`, 'Est. 1RM']}
                      />
                      <Area
                        type="monotone"
                        dataKey="est1rm"
                        stroke="#2563EB"
                        strokeWidth={2}
                        fill="url(#e1rmGrad)"
                        dot={{ r: 3.5, fill: '#2563EB', strokeWidth: 0 }}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="flex h-48 items-center justify-center text-xs text-[#64748B] text-center px-4">
                  Log sets for this lift in Gym to plot your estimated 1RM curve.
                </div>
              )}
            </div>

            {/* Session Tonnage chart */}
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F6F8FA]/60 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-medium text-[#475569]">Last 7 sessions volume (kg)</span>
                <span className="font-mono text-xs text-[#64748B] tabular-nums">
                  {completedSessions.length} total
                </span>
              </div>
              {volumeSeries.length > 0 ? (
                <div className="h-48 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={volumeSeries} margin={{ top: 8, right: 8, left: -14, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                      <XAxis dataKey="dateLabel" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#FFFFFF',
                          border: '1px solid #E2E8F0',
                          borderRadius: '8px',
                          fontSize: '12px',
                        }}
                        formatter={(value: number) => [`${value.toLocaleString()} kg`, 'Volume']}
                      />
                      <Bar dataKey="volumeKg" fill="#2563EB" radius={[4, 4, 0, 0]} maxBarSize={32} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="flex h-48 items-center justify-center text-xs text-[#64748B] text-center px-4">
                  Complete a workout session to track training volume.
                </div>
              )}
            </div>
          </div>

          {/* Recent PR callouts */}
          <div className="flex flex-wrap items-center gap-2 border-t border-[#E2E8F0] pt-3">
            <span className="inline-flex items-center gap-1 text-xs font-medium text-[#64748B]">
              <Award className="h-3.5 w-3.5 text-[#D97706]" />
              Recent PRs
            </span>
            {recentPRs.length > 0 ? (
              recentPRs.map((pr, idx) => (
                <span
                  key={`${pr.dateKey}-${pr.exerciseName}-${idx}`}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#FDE68A] bg-[#FEF3C7] px-2.5 py-1 text-xs font-medium text-[#92400E]"
                >
                  <span>{pr.exerciseName}</span>
                  <span className="font-mono font-semibold tabular-nums">
                    {pr.weightKg}kg × {pr.reps}
                  </span>
                </span>
              ))
            ) : (
              <span className="text-xs text-[#64748B]">No PR badges logged yet — beat a previous 1RM in Gym.</span>
            )}
          </div>
        </section>

        {/* Bodyweight & 7-Day EMA Trend */}
        <section className="lg:col-span-5 rounded-xl border border-[#E2E8F0] bg-white p-5 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">Bodyweight &amp; 7-day trend</h2>
              <p className="text-xs text-[#64748B]">Daily scale readings smoothed by 7-day EMA</p>
            </div>
            <form onSubmit={handleSaveQuickWeight} className="flex items-center gap-1.5">
              <div className="relative">
                <Scale className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#64748B]" />
                <input
                  type="number"
                  step="0.1"
                  min="25"
                  max="250"
                  placeholder={todayMetric?.weightKg ? `${todayMetric.weightKg}` : '77.8'}
                  value={quickWeightInput}
                  onChange={(e) => setQuickWeightInput(e.target.value)}
                  className="w-24 rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] py-1.5 pl-7 pr-2 font-mono text-xs text-[#0F172A] focus:border-[#2563EB] focus:bg-white focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg bg-[#0F172A] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1E293B]"
              >
                Save kg
              </button>
            </form>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2">
              <div className="text-[11px] text-[#64748B]">Latest scale</div>
              <div className="font-mono text-sm font-semibold text-[#0F172A] tabular-nums">
                {latestWeight ? `${latestWeight.weightKg} kg` : '—'}
              </div>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2">
              <div className="text-[11px] text-[#64748B]">7-day EMA</div>
              <div className="font-mono text-sm font-semibold text-[#2563EB] tabular-nums">
                {latestWeight ? `${latestWeight.trendKg} kg` : '—'}
              </div>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2">
              <div className="text-[11px] text-[#64748B]">Target</div>
              <div className="font-mono text-sm font-semibold text-[#059669] tabular-nums">
                {profile.targetWeightKg} kg
              </div>
            </div>
          </div>

          {weightTrendSeries.length > 0 ? (
            <div className="h-52 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={weightTrendSeries} margin={{ top: 10, right: 10, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="dateLabel" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis
                    domain={['dataMin - 1', 'dataMax + 1']}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E2E8F0',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <ReferenceLine
                    y={profile.targetWeightKg}
                    stroke="#059669"
                    strokeDasharray="4 4"
                    label={{ value: 'Target', position: 'insideTopRight', fill: '#059669', fontSize: 11 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="weightKg"
                    name="Scale (kg)"
                    stroke="#CBD5E1"
                    strokeWidth={1}
                    dot={{ r: 3.5, fill: '#94A3B8', strokeWidth: 0 }}
                    activeDot={{ r: 5, fill: '#475569' }}
                  />
                  <Line
                    type="monotone"
                    dataKey="trendKg"
                    name="7d EMA (kg)"
                    stroke="#2563EB"
                    strokeWidth={2.5}
                    dot={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="flex h-52 items-center justify-center rounded-lg border border-dashed border-[#CBD5E1] text-xs text-[#64748B]">
              Log your morning weight above to track your 7-day trend.
            </div>
          )}
        </section>
      </div>

      {/* Row 3: GTD Tasks + Habits & Fuel/Hydration/Stack */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Today's Execution & Habit Consistency */}
        <section className="lg:col-span-7 rounded-xl border border-[#E2E8F0] bg-white p-5 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">Today&apos;s execution &amp; habits</h2>
              <p className="text-xs text-[#64748B]">Next actions and 14-day consistency grid</p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('tasks')}
              className="rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-[#F1F5F9]"
            >
              Manage tasks
            </button>
          </div>

          {/* Open Today Tasks */}
          <div className="space-y-2">
            {openTodayTasks.length > 0 ? (
              openTodayTasks.slice(0, 5).map((task) => {
                const isOverdue = task.dueDateKey && task.dueDateKey < todayKey;
                return (
                  <div
                    key={task.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-[#E2E8F0] bg-[#F6F8FA]/70 px-3 py-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleTask(task.id, task.status)}
                      className="flex items-center gap-3 text-left min-w-0 flex-1"
                    >
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-[#CBD5E1] bg-white hover:border-[#2563EB]" />
                      <span className="truncate text-sm font-medium text-[#0F172A]">{task.title}</span>
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="rounded bg-white px-2 py-0.5 text-[11px] font-medium text-[#475569] border border-[#E2E8F0]">
                        {task.area}
                      </span>
                      {isOverdue && (
                        <span className="rounded bg-[#FEF2F2] px-2 py-0.5 text-[11px] font-medium text-[#DC2626]">
                          Overdue
                        </span>
                      )}
                      {task.priority === 'high' && (
                        <span className="rounded bg-[#FEF3C7] px-2 py-0.5 text-[11px] font-medium text-[#D97706]">
                          High
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="flex items-center justify-between rounded-lg border border-dashed border-[#CBD5E1] px-4 py-3 text-xs text-[#64748B]">
                <span>All scheduled Today tasks are complete.</span>
                <button
                  type="button"
                  onClick={() => setTaskModalOpen(true)}
                  className="font-semibold text-[#2563EB] hover:underline"
                >
                  Add task
                </button>
              </div>
            )}
          </div>

          {/* 14-day Habit Consistency Strip */}
          <div className="border-t border-[#E2E8F0] pt-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs text-[#64748B]">
              <span className="font-medium text-[#475569]">Daily non-negotiables (14-day streak grid)</span>
              <span className="font-mono">{completedTodayHabitIds.size}/{activeHabits.length} today</span>
            </div>
            <div className="space-y-2">
              {activeHabits.map((habit) => {
                const doneToday = completedTodayHabitIds.has(habit.id);
                return (
                  <div
                    key={habit.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border border-[#E2E8F0] px-3 py-2"
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleHabitToday(habit.id)}
                      className="flex items-center gap-2.5 text-left"
                    >
                      <span
                        className={cn(
                          'flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors',
                          doneToday
                            ? 'border-[#059669] bg-[#059669] text-white'
                            : 'border-[#CBD5E1] bg-white hover:border-[#2563EB]'
                        )}
                      >
                        {doneToday && <Check className="h-3.5 w-3.5" />}
                      </span>
                      <span className="text-sm font-medium text-[#0F172A]">{habit.name}</span>
                    </button>

                    <div className="flex items-center gap-1 pl-7 sm:pl-0">
                      {recent14Keys.map((dk) => {
                        const completed = habitLogLookup.has(`${habit.id}:${dk}`);
                        return (
                          <span
                            key={dk}
                            title={`${habit.name} — ${dk}`}
                            className={cn(
                              'h-3.5 w-2.5 rounded-[3px]',
                              completed ? 'bg-[#059669]' : 'bg-[#E2E8F0]'
                            )}
                          />
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Fuel, Hydration & Stack */}
        <section className="lg:col-span-5 rounded-xl border border-[#E2E8F0] bg-white p-5 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">Fuel, hydration &amp; stack</h2>
              <p className="text-xs text-[#64748B]">Macro adherence and daily essentials</p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('nutrition')}
              className="rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-[#F1F5F9]"
            >
              Log meal
            </button>
          </div>

          {/* Macro Bars */}
          <div className="space-y-3">
            <div>
              <div className="mb-1 flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-medium text-[#0F172A]">
                  <Flame className="h-3.5 w-3.5 text-[#D97706]" />
                  Calories
                </span>
                <span className="font-mono text-[#475569] tabular-nums">
                  {macroTotals.calories} / {profile.calorieTarget} kcal
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
                <div
                  className="h-full rounded-full bg-[#2563EB] transition-all"
                  style={{ width: `${caloriePct}%` }}
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <div className="mb-1 flex justify-between text-[11px]">
                  <span className="font-medium text-[#475569]">Protein</span>
                  <span className="font-mono text-[#059669] tabular-nums">
                    {macroTotals.proteinG}/{profile.proteinTargetG}g
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-[#F1F5F9]">
                  <div className="h-full rounded-full bg-[#059669]" style={{ width: `${proteinPct}%` }} />
                </div>
              </div>
              <div>
                <div className="mb-1 flex justify-between text-[11px]">
                  <span className="font-medium text-[#475569]">Carbs</span>
                  <span className="font-mono text-[#475569] tabular-nums">
                    {macroTotals.carbsG}/{profile.carbsTargetG}g
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-[#F1F5F9]">
                  <div className="h-full rounded-full bg-[#2563EB]" style={{ width: `${carbsPct}%` }} />
                </div>
              </div>
              <div>
                <div className="mb-1 flex justify-between text-[11px]">
                  <span className="font-medium text-[#475569]">Fat</span>
                  <span className="font-mono text-[#475569] tabular-nums">
                    {macroTotals.fatG}/{profile.fatTargetG}g
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-[#F1F5F9]">
                  <div className="h-full rounded-full bg-[#D97706]" style={{ width: `${fatPct}%` }} />
                </div>
              </div>
            </div>
          </div>

          {/* Water Bar */}
          <div className="rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 font-medium text-[#0F172A]">
                <Droplets className="h-3.5 w-3.5 text-[#2563EB]" />
                Hydration
              </span>
              <span className="font-mono text-[#0F172A] tabular-nums">
                {todayMetric?.waterMl ?? 0} / {profile.waterTargetMl} ml ({waterPct}%)
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-white border border-[#E2E8F0]">
              <div className="h-full rounded-full bg-[#2563EB] transition-all" style={{ width: `${waterPct}%` }} />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => handleAddWater(250)}
                className="flex-1 rounded-md border border-[#E2E8F0] bg-white py-1.5 font-mono text-xs font-medium text-[#0F172A] hover:border-[#2563EB]"
              >
                +250 ml
              </button>
              <button
                type="button"
                onClick={() => handleAddWater(500)}
                className="flex-1 rounded-md border border-[#E2E8F0] bg-white py-1.5 font-mono text-xs font-medium text-[#0F172A] hover:border-[#2563EB]"
              >
                +500 ml
              </button>
            </div>
          </div>

          {/* Supplements Stack */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 font-medium text-[#475569]">
                <Target className="h-3.5 w-3.5 text-[#059669]" />
                Supplement stack
              </span>
              <span className="font-mono text-[#64748B]">
                {takenTodaySuppIds.size}/{activeSupplements.length}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {activeSupplements.map((supp) => {
                const taken = takenTodaySuppIds.has(supp.id);
                return (
                  <button
                    key={supp.id}
                    type="button"
                    onClick={() => handleToggleSupplement(supp.id)}
                    className={cn(
                      'flex items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition-colors',
                      taken
                        ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]'
                        : 'border-[#E2E8F0] bg-white text-[#0F172A] hover:bg-[#F6F8FA]'
                    )}
                  >
                    <div className="min-w-0 pr-2">
                      <div className="truncate font-medium">{supp.name}</div>
                      <div className="text-[11px] opacity-75">{supp.dosage}</div>
                    </div>
                    <CheckCircle2
                      className={cn('h-4 w-4 shrink-0', taken ? 'text-[#059669]' : 'text-[#CBD5E1]')}
                    />
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      </div>

      {/* Quick Add Task Modal */}
      <Modal
        open={taskModalOpen}
        onClose={() => setTaskModalOpen(false)}
        title="Add today task"
        subtitle="Captures straight into Today's GTD execution queue."
      >
        <form onSubmit={handleAddQuickTask} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#475569]">Task title</label>
            <input
              type="text"
              autoFocus
              required
              placeholder="e.g. Finalize deployment script or hit 4x5 bench"
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              className="w-full rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2.5 text-sm text-[#0F172A] focus:border-[#2563EB] focus:bg-white focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#475569]">Area</label>
              <select
                value={newTaskArea}
                onChange={(e) => setNewTaskArea(e.target.value as TaskArea)}
                className="w-full rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2.5 text-sm text-[#0F172A]"
              >
                <option value="Work">Work</option>
                <option value="Build">Build</option>
                <option value="Health">Health</option>
                <option value="Personal">Personal</option>
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#475569]">Priority</label>
              <select
                value={newTaskPriority}
                onChange={(e) => setNewTaskPriority(e.target.value as TaskPriority)}
                className="w-full rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2.5 text-sm text-[#0F172A]"
              >
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setTaskModalOpen(false)}
              className="rounded-lg border border-[#E2E8F0] px-4 py-2 text-sm font-medium text-[#475569] hover:bg-[#F1F5F9]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1D4ED8]"
            >
              Save task
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
