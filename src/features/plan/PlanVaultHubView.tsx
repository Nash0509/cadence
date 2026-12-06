import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { format, parseISO } from 'date-fns';
import { motion } from 'framer-motion';
import {
  Calendar,
  Check,
  Flame,
  SlidersHorizontal,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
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
import { calculateGoalTrajectory } from '../../lib/coachingEngine';
import { getOffsetDateKey, getRecentDateKeys, toDateKey } from '../../lib/date';
import { cn } from '../../lib/cn';
import { triggerHaptic } from '../../services/nativeBridge';
import { GoalOnboardingSheet } from '../../components/ui/GoalOnboardingSheet';
import { GtdTasksView } from '../tasks/GtdTasksView';
import { VaultSettingsView } from '../vault/VaultSettingsView';

type PlanSubTab = 'roadmap' | 'tasks' | 'vault';

const GOAL_TITLES: Record<FitnessGoal, string> = {
  cut: 'Fat Loss (Cut)',
  lean_bulk: 'Lean Bulk',
  recomp: 'Body Recomposition',
  strength_peak: 'Strength Peak',
};

export const PlanVaultHubView: React.FC = () => {
  const todayKey = toDateKey();
  const recent7Keys = useMemo(() => getRecentDateKeys(7), []);

  const profile = useLiveQuery(() => db.profile.get('user'), []);
  const metrics = useLiveQuery(() => db.dailyMetrics.orderBy('dateKey').toArray(), []);
  const sessions = useLiveQuery(() => db.workoutSessions.toArray(), []);
  const habits = useLiveQuery(() => db.habits.orderBy('order').toArray(), []);
  const habitLogs = useLiveQuery(() => db.habitLogs.toArray(), []);

  const [subTab, setSubTab] = useState<PlanSubTab>('roadmap');
  const [goalSheetOpen, setGoalSheetOpen] = useState(false);

  const trajectory = useMemo(() => {
    if (!profile) return null;
    return calculateGoalTrajectory(profile, metrics ?? [], todayKey);
  }, [profile, metrics, todayKey]);

  const weeklySessions = useMemo(() => {
    const start = getOffsetDateKey(-7);
    return (sessions ?? []).filter((s) => s.status === 'completed' && s.dateKey >= start).length;
  }, [sessions]);

  const activeHabits = useMemo(() => (habits ?? []).filter((h) => h.active), [habits]);

  const habitLogSet = useMemo(() => {
    const set = new Set<string>();
    for (const log of habitLogs ?? []) {
      if (log.completed) set.add(`${log.habitId}|${log.dateKey}`);
    }
    return set;
  }, [habitLogs]);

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

  if (!profile) return null;

  const goalKey: FitnessGoal = profile.goal ?? 'cut';

  return (
    <div className="space-y-5">
      {/* Hub Header + Sub-Tab Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <div className="text-xs font-bold uppercase tracking-wider text-[#2563EB]">
            Body Transformation &amp; System Vault
          </div>
          <h1 className="mt-0.5 text-[26px] sm:text-3xl font-extrabold tracking-tight text-[#0B1220]">
            Plan &amp; Roadmap
          </h1>
        </div>

        <div className="inline-flex rounded-2xl bg-white p-1 shadow-card border border-slate-900/[0.05] self-start sm:self-auto">
          {(
            [
              { id: 'roadmap', label: 'Roadmap' },
              { id: 'tasks', label: 'Protocol & Tasks' },
              { id: 'vault', label: 'Vault & Settings' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={cn(
                'rounded-xl px-3.5 py-1.5 text-xs font-bold transition-colors',
                subTab === t.id
                  ? 'bg-[#2563EB] text-white shadow-sm'
                  : 'text-[#64748B] hover:text-[#0B1220]'
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {subTab === 'roadmap' && trajectory && (
        <div className="space-y-5">
          {/* Transformation Goal Card */}
          <section className="rounded-[24px] bg-white p-5 sm:p-6 shadow-card border border-slate-900/[0.05] space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#EFF6FF] text-[#2563EB]">
                  <Target className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[17px] font-extrabold text-[#0B1220]">
                      {GOAL_TITLES[goalKey]}
                    </span>
                    <span className="rounded-full bg-[#ECFDF5] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#059669]">
                      {trajectory.weeklyRatePct > 0 ? `+${trajectory.weeklyRatePct}` : trajectory.weeklyRatePct}%/wk
                    </span>
                  </div>
                  <div className="text-xs font-medium text-[#64748B]">
                    Est. TDEE {profile.estimatedTdeeKcal ?? 2950} kcal · {profile.experienceLevel ?? 'intermediate'} athlete
                  </div>
                </div>
              </div>

              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={() => setGoalSheetOpen(true)}
                className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-2xl bg-[#2563EB] px-4 py-2 text-xs font-bold text-white shadow-[0_4px_14px_rgba(37,99,235,0.28)]"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>Configure Goal &amp; Physiology</span>
              </motion.button>
            </div>

            {/* Start -> Current -> Target Progress Strip */}
            <div className="rounded-[20px] bg-gradient-to-br from-[#EFF6FF]/70 via-[#F8FAFC] to-[#ECFDF5]/70 border border-slate-900/[0.05] p-4 space-y-3">
              <div className="grid grid-cols-3 gap-3 text-center sm:text-left">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                    Start Trend
                  </div>
                  <div className="mt-0.5 font-mono text-lg font-extrabold text-[#0B1220] tabular-nums">
                    {trajectory.startWeightKg} kg
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#2563EB]">
                    Current EMA
                  </div>
                  <div className="mt-0.5 font-mono text-lg font-extrabold text-[#2563EB] tabular-nums">
                    {trajectory.currentTrendKg} kg
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#059669]">
                    Target Weight
                  </div>
                  <div className="mt-0.5 font-mono text-lg font-extrabold text-[#059669] tabular-nums">
                    {trajectory.targetWeightKg} kg
                  </div>
                </div>
              </div>

              <div className="h-2.5 overflow-hidden rounded-full bg-white">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${trajectory.progressPct}%` }}
                  transition={{ duration: 0.45 }}
                  className="h-full rounded-full bg-gradient-to-r from-[#2563EB] to-[#10B981]"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
                <span className="inline-flex items-center gap-1.5 text-[#0B1220]">
                  <Calendar className="h-3.5 w-3.5 text-[#2563EB]" />
                  Est. Goal Date:{' '}
                  <span className="font-mono font-bold text-[#2563EB]">
                    {format(parseISO(trajectory.projectedDateKey), 'MMM d, yyyy')}
                  </span>{' '}
                  ({trajectory.estimatedWeeksLeft} wks)
                </span>
                <span className="font-mono text-[#64748B]">
                  {trajectory.progressPct}% complete · {Math.abs(trajectory.remainingKg)} kg to go
                </span>
              </div>
            </div>

            {/* Macro Prescription Tiles */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-2xl bg-[#F4F6F9] px-3.5 py-2.5">
                <div className="flex items-center gap-1 text-[10px] font-semibold text-[#64748B]">
                  <Flame className="h-3 w-3 text-[#10B981]" />
                  <span>Daily Intake</span>
                </div>
                <div className="mt-0.5 font-mono text-base font-extrabold text-[#0B1220]">
                  {profile.calorieTarget} kcal
                </div>
              </div>
              <div className="rounded-2xl bg-[#F4F6F9] px-3.5 py-2.5">
                <div className="text-[10px] font-semibold text-[#64748B]">Protein Target</div>
                <div className="mt-0.5 font-mono text-base font-extrabold text-[#059669]">
                  {profile.proteinTargetG} g
                </div>
              </div>
              <div className="rounded-2xl bg-[#F4F6F9] px-3.5 py-2.5">
                <div className="text-[10px] font-semibold text-[#64748B]">Carbs Target</div>
                <div className="mt-0.5 font-mono text-base font-extrabold text-[#2563EB]">
                  {profile.carbsTargetG} g
                </div>
              </div>
              <div className="rounded-2xl bg-[#F4F6F9] px-3.5 py-2.5">
                <div className="text-[10px] font-semibold text-[#64748B]">Fat Target</div>
                <div className="mt-0.5 font-mono text-base font-extrabold text-[#D97706]">
                  {profile.fatTargetG} g
                </div>
              </div>
            </div>
          </section>

          {/* Weight Trajectory & Forward Projection Chart */}
          <section className="rounded-[24px] bg-white p-5 shadow-card border border-slate-900/[0.05] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {trajectory.remainingKg <= 0 ? (
                  <TrendingDown className="h-4.5 w-4.5 text-[#10B981]" />
                ) : (
                  <TrendingUp className="h-4.5 w-4.5 text-[#2563EB]" />
                )}
                <h2 className="text-[17px] font-bold text-[#0B1220]">
                  Weight EMA &amp; 5-Week Projection
                </h2>
              </div>
              <div className="flex items-center gap-3 text-[11px] font-semibold text-[#64748B]">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-[#2563EB]" /> Actual EMA
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-[#10B981]" /> Projected
                </span>
              </div>
            </div>

            <div className="h-56 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={trajectory.projectionSeries}>
                  <CartesianGrid stroke="#F1F5F9" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: '#94A3B8', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    domain={(() => {
                      const vals = trajectory.projectionSeries
                        .flatMap((pt) => [pt.actualTrendKg, pt.projectedKg])
                        .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
                      vals.push(trajectory.targetWeightKg);
                      const min = Math.floor((Math.min(...vals) - 0.8) * 10) / 10;
                      const max = Math.ceil((Math.max(...vals) + 0.8) * 10) / 10;
                      return [min, max] as [number, number];
                    })()}
                    tick={{ fill: '#94A3B8', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={42}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid rgba(15,23,42,0.08)',
                      borderRadius: '14px',
                      fontSize: '12px',
                    }}
                  />
                  <ReferenceLine
                    y={trajectory.targetWeightKg}
                    stroke="#059669"
                    strokeDasharray="4 4"
                    label={{
                      value: `Goal ${trajectory.targetWeightKg}kg`,
                      position: 'insideTopRight',
                      fill: '#059669',
                      fontSize: 11,
                      fontWeight: 700,
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="actualTrendKg"
                    name="EMA Trend (kg)"
                    stroke="#2563EB"
                    strokeWidth={3}
                    dot={{ r: 3, fill: '#2563EB' }}
                  />
                  <Line
                    type="monotone"
                    dataKey="projectedKg"
                    name="Projected (kg)"
                    stroke="#10B981"
                    strokeWidth={2.5}
                    strokeDasharray="6 4"
                    dot={{ r: 3, fill: '#10B981' }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Daily Athletic Habits with 7-Day Adherence Dots */}
          <section className="rounded-[24px] bg-white p-5 shadow-card border border-slate-900/[0.05] space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4.5 w-4.5 text-[#10B981]" />
                <h2 className="text-[17px] font-bold text-[#0B1220]">
                  Daily Athletic Non-Negotiables
                </h2>
              </div>
              <span className="text-xs font-semibold text-[#64748B]">7-day consistency</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {activeHabits.map((hab) => {
                const doneToday = habitLogSet.has(`${hab.id}|${todayKey}`);
                const streakCount = recent7Keys.filter((dk) =>
                  habitLogSet.has(`${hab.id}|${dk}`)
                ).length;

                return (
                  <button
                    key={hab.id}
                    type="button"
                    onClick={() => handleToggleHabitToday(hab.id)}
                    className={cn(
                      'flex items-center justify-between gap-3 rounded-2xl px-4 py-3 text-left transition-all',
                      doneToday
                        ? 'bg-[#ECFDF5] ring-1 ring-[#10B981]/30'
                        : 'bg-[#F4F6F9] hover:bg-slate-200/70'
                    )}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={cn(
                          'flex h-6 w-6 shrink-0 items-center justify-center rounded-full',
                          doneToday ? 'bg-[#10B981] text-white' : 'bg-white text-[#94A3B8]'
                        )}
                      >
                        <Check className="h-3.5 w-3.5" />
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-[#0B1220]">{hab.name}</div>
                        <div className="text-[10px] font-semibold text-[#64748B]">
                          {hab.category} · {streakCount}/7 days
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {recent7Keys.map((dk) => {
                        const hit = habitLogSet.has(`${hab.id}|${dk}`);
                        return (
                          <span
                            key={dk}
                            className={cn(
                              'h-2 w-2 rounded-full',
                              hit ? 'bg-[#10B981]' : 'bg-slate-300'
                            )}
                          />
                        );
                      })}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {subTab === 'tasks' && <GtdTasksView />}
      {subTab === 'vault' && <VaultSettingsView />}

      <GoalOnboardingSheet
        open={goalSheetOpen}
        onClose={() => setGoalSheetOpen(false)}
        profile={profile}
        currentWeightKg={trajectory?.currentTrendKg ?? profile.targetWeightKg}
        weeklySessions={weeklySessions}
      />
    </div>
  );
};
