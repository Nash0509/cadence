import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { motion } from 'framer-motion';
import { Award, Calculator, CheckCircle2, Navigation, Play, Plus, Search, Trash2 } from 'lucide-react';
import { db } from '../../db/database';
import type {
  EquipmentType,
  Exercise,
  ExerciseCategory,
  WorkoutTemplate,
} from '../../db/types';
import { calculateEstimated1RM, calculateWorkoutVolume } from '../../lib/calculations';
import {
  calculateExerciseProgression,
  calculateMuscleVolumeAndRecovery,
  calculateReadiness,
  calculateSessionDelta,
} from '../../lib/coachingEngine';
import { formatDurationMinutes, formatShortDate, toDateKey } from '../../lib/date';
import { cn } from '../../lib/cn';
import { triggerHaptic } from '../../services/nativeBridge';
import { formatPace, projectRouteToSvg } from '../../services/sensorBridge';
import { BottomSheet } from '../../components/ui/BottomSheet';
import { ActiveWorkoutView } from './ActiveWorkoutView';
import { ConditioningTrackerView } from './ConditioningTrackerView';
import { PlateCalculator } from './PlateCalculator';

type GymSubTab = 'train' | 'history' | 'prs' | 'moves';

export const GymTracker: React.FC = () => {
  const todayKey = toDateKey();
  const profile = useLiveQuery(() => db.profile.get('user'), []);
  const exercises = useLiveQuery(() => db.exercises.orderBy('name').toArray(), []);
  const templates = useLiveQuery(() => db.workoutTemplates.toArray(), []);
  const sessions = useLiveQuery(() => db.workoutSessions.toArray(), []);
  const metrics = useLiveQuery(() => db.dailyMetrics.toArray(), []);

  const [subTab, setSubTab] = useState<GymSubTab>('train');
  const [conditioningMode, setConditioningMode] = useState(false);
  const [completionBanner, setCompletionBanner] = useState<string | null>(null);

  const [templateSheetOpen, setTemplateSheetOpen] = useState(false);
  const [newTplName, setNewTplName] = useState('');
  const [newTplDesc, setNewTplDesc] = useState('');
  const [selectedTplExIds, setSelectedTplExIds] = useState<string[]>(['ex-bench', 'ex-row']);

  const [plateSheetOpen, setPlateSheetOpen] = useState(false);
  const [libSearch, setLibSearch] = useState('');
  const [libCategory, setLibCategory] = useState<string>('All');
  const [newExName, setNewExName] = useState('');
  const [newExCat, setNewExCat] = useState<ExerciseCategory>('Back');
  const [newExEquip, setNewExEquip] = useState<EquipmentType>('Barbell');

  const activeSession = useMemo(
    () => (sessions ?? []).find((s) => s.status === 'active'),
    [sessions]
  );

  const completedSessions = useMemo(
    () =>
      (sessions ?? [])
        .filter((s) => s.status === 'completed')
        .sort((a, b) => b.startedAt - a.startedAt),
    [sessions]
  );

  const todayMetric = useMemo(
    () => (metrics ?? []).find((m) => m.dateKey === todayKey),
    [metrics, todayKey]
  );

  const readiness = useMemo(
    () => calculateReadiness(todayMetric, metrics ?? []),
    [todayMetric, metrics]
  );

  const latestWeightKg = useMemo(() => {
    const withW = (metrics ?? [])
      .filter((m) => typeof m.weightKg === 'number' && m.weightKg > 0)
      .sort((a, b) => b.dateKey.localeCompare(a.dateKey));
    return withW[0]?.weightKg ?? profile?.targetWeightKg ?? 77;
  }, [metrics, profile]);

  const personalRecords = useMemo(() => {
    const map = new Map<
      string,
      { exerciseName: string; best1RM: number; heaviestKg: number; dateKey: string }
    >();
    for (const s of completedSessions) {
      if (s.sessionKind === 'conditioning') continue;
      for (const ex of s.exercises) {
        for (const set of ex.sets) {
          if (!set.completed || set.setType === 'warmup' || set.weightKg <= 0 || set.reps <= 0) {
            continue;
          }
          const e1rm = calculateEstimated1RM(set.weightKg, set.reps);
          const current = map.get(ex.exerciseId);
          if (!current || e1rm > current.best1RM) {
            map.set(ex.exerciseId, {
              exerciseName: ex.exerciseName,
              best1RM: e1rm,
              heaviestKg: Math.max(current?.heaviestKg ?? 0, set.weightKg),
              dateKey: s.dateKey,
            });
          } else if (set.weightKg > current.heaviestKg) {
            map.set(ex.exerciseId, { ...current, heaviestKg: set.weightKg });
          }
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => b.best1RM - a.best1RM);
  }, [completedSessions]);

  const startFromTemplate = async (template: WorkoutTemplate) => {
    if (!profile) return;
    await triggerHaptic('medium');
    setCompletionBanner(null);
    setConditioningMode(false);

    const exMap = new Map((exercises ?? []).map((e) => [e.id, e]));
    const muscleStats = calculateMuscleVolumeAndRecovery(
      completedSessions,
      exercises ?? [],
      profile,
      readiness.score
    );
    const muscleZoneMap = new Map(muscleStats.map((m) => [m.muscle, m.zone]));

    const mappedExercises = template.exercises.map((tEx) => {
      const def = exMap.get(tEx.exerciseId);
      const muscleZone =
        def && def.category !== 'Conditioning' ? muscleZoneMap.get(def.category) : undefined;

      const target = def
        ? calculateExerciseProgression(
            def,
            tEx.targetReps,
            completedSessions,
            readiness,
            profile,
            muscleZone,
            tEx.targetSets,
            tEx.defaultWeightKg ?? 20
          )
        : null;

      const weight = target?.targetWeightKg ?? tEx.defaultWeightKg ?? 20;
      const reps = target?.targetReps ?? (parseInt(tEx.targetReps, 10) || 8);
      const setsCount = target?.targetSets ?? tEx.targetSets;

      return {
        exerciseId: tEx.exerciseId,
        exerciseName: tEx.exerciseName,
        sets: Array.from({ length: setsCount }, (_, idx) => ({
          id: `set-${Date.now()}-${tEx.exerciseId}-${idx}`,
          weightKg: weight,
          reps,
          setType: 'working' as const,
          completed: false,
        })),
      };
    });

    await db.workoutSessions.add({
      id: `ws-${Date.now()}`,
      dateKey: todayKey,
      templateId: template.id,
      name: template.name,
      sessionKind: 'strength',
      status: 'active',
      startedAt: Date.now(),
      exercises: mappedExercises,
    });
    setSubTab('train');
  };

  const startEmptySession = async () => {
    await triggerHaptic('medium');
    setCompletionBanner(null);
    setConditioningMode(false);
    await db.workoutSessions.add({
      id: `ws-${Date.now()}`,
      dateKey: todayKey,
      name: 'Freestyle Session',
      sessionKind: 'strength',
      status: 'active',
      startedAt: Date.now(),
      exercises: [],
    });
    setSubTab('train');
  };

  const handleCreateTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newTplName.trim();
    if (!clean || selectedTplExIds.length === 0) return;

    const exMap = new Map((exercises ?? []).map((ex) => [ex.id, ex]));
    await db.workoutTemplates.add({
      id: `tpl-${Date.now()}`,
      name: clean,
      description: newTplDesc.trim() || 'Custom split',
      exercises: selectedTplExIds
        .map((id) => exMap.get(id))
        .filter((ex): ex is Exercise => Boolean(ex))
        .map((ex) => ({
          exerciseId: ex.id,
          exerciseName: ex.name,
          targetSets: 3,
          targetReps: '8',
          defaultWeightKg: ex.equipment === 'Barbell' ? 60 : 15,
        })),
    });

    setNewTplName('');
    setNewTplDesc('');
    setTemplateSheetOpen(false);
  };

  const handleAddExercise = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newExName.trim();
    if (!clean) return;
    await db.exercises.add({
      id: `ex-${Date.now()}`,
      name: clean,
      category: newExCat,
      equipment: newExEquip,
    });
    setNewExName('');
  };

  const handleDeleteSession = async (sessionId: string) => {
    await db.workoutSessions.delete(sessionId);
  };

  const filteredExercises = useMemo(() => {
    const q = libSearch.trim().toLowerCase();
    return (exercises ?? []).filter((ex) => {
      const catOk = libCategory === 'All' || ex.category === libCategory;
      const qOk = !q || ex.name.toLowerCase().includes(q) || ex.equipment.toLowerCase().includes(q);
      return catOk && qOk;
    });
  }, [exercises, libSearch, libCategory]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center justify-between">
          <h1 className="text-[26px] sm:text-3xl font-extrabold tracking-tight text-[#0B1220]">Gym</h1>
          <button
            type="button"
            onClick={() => setPlateSheetOpen(true)}
            aria-label="Open plate calculator"
            className="sm:hidden inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-white text-[#2563EB] shadow-card border border-slate-900/[0.05]"
          >
            <Calculator className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-2xl bg-white p-1 shadow-card border border-slate-900/[0.05]">
            {(
              [
                { id: 'train', label: activeSession ? 'Live' : 'Train' },
                { id: 'history', label: 'History' },
                { id: 'prs', label: 'PRs' },
                { id: 'moves', label: 'Moves' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={cn(
                  'rounded-xl px-3.5 py-1.5 text-xs font-bold transition-colors',
                  subTab === tab.id ? 'bg-[#0B1220] text-white' : 'text-[#64748B] hover:text-[#0B1220]'
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setPlateSheetOpen(true)}
            aria-label="Open plate calculator"
            className="hidden sm:inline-flex h-10 items-center gap-1.5 rounded-2xl bg-white px-3.5 text-xs font-bold text-[#0B1220] shadow-card border border-slate-900/[0.05] hover:bg-slate-50"
          >
            <Calculator className="h-4 w-4 text-[#2563EB]" />
            <span>Plates</span>
          </button>
        </div>
      </div>

      {completionBanner && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex items-center justify-between gap-3 rounded-[20px] bg-[#ECFDF5] px-4 py-3.5 text-sm font-semibold text-[#065F46]"
        >
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-[#10B981]" />
            <span>{completionBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setCompletionBanner(null)}
            className="rounded-xl bg-white/80 px-2.5 py-1 text-xs font-semibold text-[#065F46]"
          >
            Done
          </button>
        </motion.div>
      )}

      {/* Tab: Train */}
      {subTab === 'train' && (
        <>
          {activeSession && profile ? (
            <ActiveWorkoutView
              session={activeSession}
              exercises={exercises ?? []}
              templates={templates ?? []}
              completedSessions={completedSessions}
              profile={profile}
              readiness={readiness}
              onFinished={(summary) =>
                setCompletionBanner(
                  `${summary.name} · ${summary.setsCompleted} sets · ${summary.volumeKg.toLocaleString()} kg${
                    summary.prsCount > 0 ? ` · ${summary.prsCount} PR!` : ''
                  }`
                )
              }
            />
          ) : conditioningMode ? (
            <ConditioningTrackerView
              weightKg={latestWeightKg}
              onSaved={({ distanceKm, durationSec }) => {
                setConditioningMode(false);
                setCompletionBanner(
                  `Outdoor Conditioning saved · ${distanceKm.toFixed(2)} km · ${formatDurationMinutes(durationSec)}`
                );
              }}
              onClose={() => setConditioningMode(false)}
            />
          ) : (
            <div className="space-y-4">
              {/* Top Launchers: Freestyle Strength + GPS Conditioning */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-[24px] bg-gradient-to-r from-[#2563EB] to-[#3B82F6] p-5 text-white shadow-[0_10px_28px_rgba(37,99,235,0.28)]">
                  <div>
                    <div className="text-xs font-semibold text-blue-100">Readiness {readiness.score}%</div>
                    <div className="text-lg font-extrabold tracking-tight">Freestyle Strength</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setTemplateSheetOpen(true)}
                      className="inline-flex min-h-[40px] items-center gap-1 rounded-2xl bg-white/15 px-3 py-2 text-xs font-bold text-white hover:bg-white/25"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Split</span>
                    </button>
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.95 }}
                      onClick={startEmptySession}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-2xl bg-white px-4 py-2 text-xs font-bold text-[#2563EB] shadow-sm"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      <span>Start</span>
                    </motion.button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-[24px] bg-gradient-to-r from-[#10B981] to-[#059669] p-5 text-white shadow-[0_10px_28px_rgba(16,185,129,0.26)]">
                  <div>
                    <div className="text-xs font-semibold text-emerald-100">GPS + Motion Cadence</div>
                    <div className="text-lg font-extrabold tracking-tight">Outdoor Run &amp; Cardio</div>
                  </div>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.95 }}
                    onClick={() => setConditioningMode(true)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-2xl bg-white px-4 py-2 text-xs font-bold text-[#059669] shadow-sm"
                  >
                    <Navigation className="h-3.5 w-3.5" />
                    <span>Open GPS</span>
                  </motion.button>
                </div>
              </div>

              {/* Splits Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(templates ?? []).map((tpl) => {
                  const totalTargetSets = tpl.exercises.reduce((s, e) => s + e.targetSets, 0);
                  return (
                    <div
                      key={tpl.id}
                      className="rounded-[24px] bg-white p-5 shadow-card border border-slate-900/[0.05] flex flex-col justify-between gap-4"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-base font-bold text-[#0B1220]">{tpl.name}</h3>
                          <span className="rounded-full bg-[#F4F6F9] px-2.5 py-1 font-mono text-[11px] font-semibold text-[#64748B]">
                            {tpl.exercises.length} lifts · {totalTargetSets} sets
                          </span>
                        </div>

                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {tpl.exercises.map((ex) => (
                            <span
                              key={ex.exerciseId}
                              className="rounded-xl bg-[#F4F6F9] px-2.5 py-1 text-xs font-semibold text-[#475569]"
                            >
                              {ex.exerciseName}
                            </span>
                          ))}
                        </div>
                      </div>

                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.97 }}
                        onClick={() => startFromTemplate(tpl)}
                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl bg-[#0B1220] px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-800"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                        <span>Start</span>
                      </motion.button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}

      {/* Tab: History */}
      {subTab === 'history' && (
        <div className="space-y-3">
          {completedSessions.length > 0 ? (
            completedSessions.map((s) => {
              if (s.sessionKind === 'conditioning' && s.telemetry) {
                const svg = projectRouteToSvg(s.telemetry.route, 120, 64, 8);
                return (
                  <div
                    key={s.id}
                    className="rounded-[24px] bg-white p-5 shadow-card border border-slate-900/[0.05] flex flex-wrap items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-bold text-[#0B1220]">{s.name}</h3>
                        <span className="rounded-full bg-[#ECFDF5] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#059669]">
                          {formatShortDate(s.dateKey)}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-3 font-mono text-xs font-semibold text-[#64748B]">
                        <span className="text-[#059669]">{s.telemetry.distanceKm.toFixed(2)} km</span>
                        <span>{formatDurationMinutes(s.telemetry.durationSec)}</span>
                        <span>{formatPace(s.telemetry.avgPaceSecPerKm)} /km</span>
                        {s.telemetry.avgCadenceSpm && <span>{s.telemetry.avgCadenceSpm} spm</span>}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {svg.coords.length >= 2 && (
                        <div className="rounded-2xl bg-[#F4F6F9] p-1.5">
                          <svg viewBox="0 0 120 64" className="h-12 w-24">
                            <polyline
                              fill="none"
                              stroke="#10B981"
                              strokeWidth="3"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              points={svg.pointsAttr}
                            />
                          </svg>
                        </div>
                      )}
                      <button
                        type="button"
                        aria-label="Delete session"
                        onClick={() => handleDeleteSession(s.id)}
                        className="rounded-full p-2 text-[#94A3B8] hover:bg-[#FEF2F2] hover:text-[#EF4444]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              }

              const vol = calculateWorkoutVolume(s.exercises, false);
              const delta = calculateSessionDelta(s, completedSessions);
              const durationMin = s.endedAt
                ? Math.max(1, Math.round((s.endedAt - s.startedAt) / 60000))
                : null;
              return (
                <div
                  key={s.id}
                  className="rounded-[24px] bg-white p-5 shadow-card border border-slate-900/[0.05] space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold text-[#0B1220]">{s.name}</h3>
                        <span className="rounded-full bg-[#F4F6F9] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#64748B]">
                          {formatShortDate(s.dateKey)}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2.5 font-mono text-xs font-semibold text-[#64748B]">
                        <span className="text-[#2563EB]">{vol.toLocaleString()} kg</span>
                        {durationMin !== null && <span>{durationMin} min</span>}
                        {delta?.volumeDeltaPct !== null && delta?.volumeDeltaPct !== undefined && (
                          <span
                            className={cn(
                              'rounded-full px-2 py-0.5 text-[10px] font-bold',
                              delta.volumeDeltaPct >= 0
                                ? 'bg-[#ECFDF5] text-[#059669]'
                                : 'bg-[#FFF7ED] text-[#EA580C]'
                            )}
                          >
                            {delta.volumeDeltaPct > 0 ? `+${delta.volumeDeltaPct}` : delta.volumeDeltaPct}% vol
                          </span>
                        )}
                        {delta?.strengthDeltaPct !== null && delta?.strengthDeltaPct !== undefined && (
                          <span
                            className={cn(
                              'rounded-full px-2 py-0.5 text-[10px] font-bold',
                              delta.strengthDeltaPct >= 0
                                ? 'bg-[#EFF6FF] text-[#2563EB]'
                                : 'bg-[#FFF7ED] text-[#EA580C]'
                            )}
                          >
                            {delta.strengthDeltaPct > 0 ? `+${delta.strengthDeltaPct}` : delta.strengthDeltaPct}% e1RM
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label="Delete session"
                      onClick={() => handleDeleteSession(s.id)}
                      className="rounded-full p-2 text-[#94A3B8] hover:bg-[#FEF2F2] hover:text-[#EF4444]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {s.exercises.map((ex, i) => {
                      const doneSets = ex.sets.filter((st) => st.completed && st.setType !== 'warmup');
                      const hasPr = doneSets.some((st) => st.isPR);
                      const top = doneSets[0];
                      return (
                        <span
                          key={`${ex.exerciseId}-${i}`}
                          className={cn(
                            'inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1 text-xs font-semibold',
                            hasPr ? 'bg-[#FEF3C7] text-[#B45309]' : 'bg-[#F4F6F9] text-[#475569]'
                          )}
                        >
                          <span>{ex.exerciseName}</span>
                          {top && (
                            <span className="font-mono text-[11px] opacity-80">
                              {doneSets.length}×{top.weightKg}kg
                            </span>
                          )}
                        </span>
                      );
                    })}
                  </div>
                </div>
              );
            })
          ) : (
            <div className="rounded-[24px] bg-white p-10 text-center text-sm font-medium text-[#64748B] shadow-card">
              No workouts logged yet
            </div>
          )}
        </div>
      )}

      {/* Tab: PRs */}
      {subTab === 'prs' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {personalRecords.length > 0 ? (
            personalRecords.map((pr) => (
              <div
                key={pr.exerciseName}
                className="flex items-center justify-between rounded-[22px] bg-white p-4 shadow-card border border-slate-900/[0.05]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#FEF3C7] text-[#F59E0B]">
                    <Award className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-bold text-[#0B1220]">{pr.exerciseName}</div>
                    <div className="font-mono text-[11px] text-[#64748B]">
                      Peak {pr.heaviestKg} kg · {formatShortDate(pr.dateKey)}
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0 pl-2">
                  <div className="font-mono text-base font-extrabold text-[#2563EB] tabular-nums">
                    {pr.best1RM} kg
                  </div>
                  <div className="text-[10px] font-semibold text-[#94A3B8]">e1RM</div>
                </div>
              </div>
            ))
          ) : (
            <div className="col-span-full rounded-[24px] bg-white p-10 text-center text-sm font-medium text-[#64748B] shadow-card">
              Log sets to calculate estimated 1RM records
            </div>
          )}
        </div>
      )}

      {/* Tab: Moves */}
      {subTab === 'moves' && (
        <div className="rounded-[24px] bg-white p-5 shadow-card border border-slate-900/[0.05] space-y-4">
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#94A3B8]" />
              <input
                type="text"
                placeholder="Search movements..."
                value={libSearch}
                onChange={(e) => setLibSearch(e.target.value)}
                className="w-full rounded-2xl bg-[#F4F6F9] py-2.5 pl-10 pr-4 text-sm font-medium focus:outline-none"
              />
            </div>
            <select
              value={libCategory}
              onChange={(e) => setLibCategory(e.target.value)}
              className="rounded-2xl bg-[#F4F6F9] px-3.5 py-2.5 text-xs font-bold text-[#0B1220]"
            >
              <option value="All">All muscles</option>
              <option value="Chest">Chest</option>
              <option value="Back">Back</option>
              <option value="Legs">Legs</option>
              <option value="Shoulders">Shoulders</option>
              <option value="Arms">Arms</option>
              <option value="Core">Core</option>
              <option value="Conditioning">Conditioning</option>
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-80 overflow-y-auto">
            {filteredExercises.map((ex) => (
              <div
                key={ex.id}
                className="flex items-center justify-between rounded-2xl bg-[#F4F6F9] px-3.5 py-2.5"
              >
                <div>
                  <div className="text-sm font-semibold text-[#0B1220]">{ex.name}</div>
                  {ex.secondaryMuscles && ex.secondaryMuscles.length > 0 && (
                    <div className="text-[10px] font-medium text-[#94A3B8]">
                      + {ex.secondaryMuscles.join(', ')}
                    </div>
                  )}
                </div>
                <span className="text-[11px] font-semibold text-[#64748B]">
                  {ex.category} · {ex.equipment}
                </span>
              </div>
            ))}
          </div>

          <form onSubmit={handleAddExercise} className="border-t border-slate-100 pt-3 grid grid-cols-1 sm:grid-cols-12 gap-2">
            <input
              type="text"
              required
              placeholder="New movement name..."
              value={newExName}
              onChange={(e) => setNewExName(e.target.value)}
              className="sm:col-span-5 rounded-2xl bg-[#F4F6F9] px-3.5 py-2.5 text-xs font-medium"
            />
            <select
              value={newExCat}
              onChange={(e) => setNewExCat(e.target.value as ExerciseCategory)}
              className="sm:col-span-3 rounded-2xl bg-[#F4F6F9] px-3 py-2.5 text-xs font-semibold"
            >
              <option value="Chest">Chest</option>
              <option value="Back">Back</option>
              <option value="Legs">Legs</option>
              <option value="Shoulders">Shoulders</option>
              <option value="Arms">Arms</option>
              <option value="Core">Core</option>
              <option value="Conditioning">Conditioning</option>
            </select>
            <select
              value={newExEquip}
              onChange={(e) => setNewExEquip(e.target.value as EquipmentType)}
              className="sm:col-span-2 rounded-2xl bg-[#F4F6F9] px-2.5 py-2.5 text-xs font-semibold"
            >
              <option value="Barbell">Barbell</option>
              <option value="Dumbbell">Dumbbell</option>
              <option value="Bodyweight">Bodyweight</option>
              <option value="Machine">Machine</option>
              <option value="Cable">Cable</option>
              <option value="Cardio">Cardio</option>
            </select>
            <button type="submit" className="sm:col-span-2 rounded-2xl bg-[#2563EB] py-2.5 text-xs font-bold text-white">
              Add
            </button>
          </form>
        </div>
      )}

      <BottomSheet open={templateSheetOpen} onClose={() => setTemplateSheetOpen(false)} title="New split">
        <form onSubmit={handleCreateTemplate} className="space-y-4">
          <input
            type="text"
            required
            placeholder="Split name (e.g. Heavy Pull)"
            value={newTplName}
            onChange={(e) => setNewTplName(e.target.value)}
            className="w-full rounded-2xl bg-[#F4F6F9] px-4 py-3 text-sm font-medium"
          />
          <div className="max-h-52 space-y-1.5 overflow-y-auto rounded-2xl bg-[#F4F6F9] p-2">
            {(exercises ?? []).map((ex) => {
              const checked = selectedTplExIds.includes(ex.id);
              return (
                <label
                  key={ex.id}
                  className="flex cursor-pointer items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold hover:bg-white"
                >
                  <span>{ex.name}</span>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setSelectedTplExIds((prev) =>
                        prev.includes(ex.id) ? prev.filter((id) => id !== ex.id) : [...prev, ex.id]
                      )
                    }
                    className="h-4 w-4 accent-[#2563EB]"
                  />
                </label>
              );
            })}
          </div>
          <button type="submit" className="w-full min-h-[46px] rounded-2xl bg-[#2563EB] text-sm font-bold text-white">
            Save split
          </button>
        </form>
      </BottomSheet>

      <BottomSheet open={plateSheetOpen} onClose={() => setPlateSheetOpen(false)} title="Plate calculator">
        <PlateCalculator initialWeightKg={100} barWeightKg={profile?.barWeightKg ?? 20} />
      </BottomSheet>
    </div>
  );
};
