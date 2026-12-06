import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Award, Calculator, Check, Flame, Minus, Plus, Search, Timer, Trash2 } from 'lucide-react';
import { db } from '../../db/database';
import type {
  EquipmentType,
  Exercise,
  ExerciseCategory,
  UserProfile,
  WorkoutSession,
  WorkoutSetLog,
  WorkoutTemplate,
} from '../../db/types';
import { useApp } from '../../context/AppContext';
import { calculateEstimated1RM, calculateWorkoutVolume } from '../../lib/calculations';
import {
  calculateExerciseProgression,
  calculateMuscleVolumeAndRecovery,
  calculateSessionDelta,
  generateWarmupRamp,
  type ReadinessResult,
} from '../../lib/coachingEngine';
import { cn } from '../../lib/cn';
import { triggerHaptic } from '../../services/nativeBridge';
import { startShakeListener } from '../../services/sensorBridge';
import { AnimatedCheck } from '../../components/ui/AnimatedCheck';
import { BottomSheet } from '../../components/ui/BottomSheet';
import { TempoMetronomeSheet } from '../../components/ui/TempoMetronomeSheet';
import { PlateCalculator } from './PlateCalculator';

interface ActiveWorkoutViewProps {
  session: WorkoutSession;
  exercises: Exercise[];
  templates: WorkoutTemplate[];
  completedSessions: WorkoutSession[];
  profile: UserProfile;
  readiness: ReadinessResult;
  onFinished: (summary: { name: string; volumeKg: number; setsCompleted: number; prsCount: number }) => void;
}

export const ActiveWorkoutView: React.FC<ActiveWorkoutViewProps> = ({
  session,
  exercises,
  templates,
  completedSessions,
  profile,
  readiness,
  onFinished,
}) => {
  const { startRestTimer, skipRestTimer, isResting } = useApp();
  const [addExerciseOpen, setAddExerciseOpen] = useState(false);
  const [tempoOpen, setTempoOpen] = useState(false);
  const [plateCalcWeight, setPlateCalcWeight] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [newExName, setNewExName] = useState('');
  const [newExCat, setNewExCat] = useState<ExerciseCategory>('Chest');
  const [newExEquip, setNewExEquip] = useState<EquipmentType>('Barbell');

  const barWeightKg = profile.barWeightKg;
  const defaultRestSec = profile.defaultRestSec;

  // Opt-in Shake-to-Start-Rest-Timer
  useEffect(() => {
    if (!profile.shakeToRestEnabled || isResting) return;
    let stop: (() => Promise<void>) | null = null;
    void startShakeListener(() => {
      startRestTimer(defaultRestSec);
    }).then((fn) => {
      stop = fn;
    });
    return () => {
      void stop?.();
    };
  }, [profile.shakeToRestEnabled, isResting, startRestTimer, defaultRestSec]);

  const exerciseMap = useMemo(() => new Map(exercises.map((e) => [e.id, e])), [exercises]);
  const activeTemplate = useMemo(
    () => templates.find((t) => t.id === session.templateId),
    [templates, session.templateId]
  );

  const muscleStatsMap = useMemo(() => {
    const list = calculateMuscleVolumeAndRecovery(
      completedSessions,
      exercises,
      profile,
      readiness.score
    );
    return new Map(list.map((m) => [m.muscle, m]));
  }, [completedSessions, exercises, profile, readiness.score]);

  const historyMetaByExercise = useMemo(() => {
    const map = new Map<string, { best1RM: number; lastPerformance: string }>();
    const sortedAsc = [...completedSessions]
      .filter((s) => s.sessionKind !== 'conditioning')
      .sort((a, b) => a.startedAt - b.startedAt);
    for (const s of sortedAsc) {
      for (const ex of s.exercises) {
        let best1RM = map.get(ex.exerciseId)?.best1RM ?? 0;
        let topSetStr = map.get(ex.exerciseId)?.lastPerformance ?? '';
        const completedSets = ex.sets.filter((st) => st.completed && st.setType !== 'warmup' && st.reps > 0);
        if (completedSets.length > 0) {
          topSetStr = completedSets
            .map((st) => `${st.weightKg}×${st.reps}`)
            .slice(0, 3)
            .join(', ');
        }
        for (const st of completedSets) {
          const e1rm = calculateEstimated1RM(st.weightKg, st.reps);
          if (e1rm > best1RM) best1RM = e1rm;
        }
        map.set(ex.exerciseId, { best1RM, lastPerformance: topSetStr });
      }
    }
    return map;
  }, [completedSessions]);

  const totalVolume = useMemo(() => calculateWorkoutVolume(session.exercises, false), [session.exercises]);
  const completedSetsCount = useMemo(
    () =>
      session.exercises.reduce(
        (sum, ex) => sum + ex.sets.filter((s) => s.completed && s.setType !== 'warmup').length,
        0
      ),
    [session.exercises]
  );

  const sessionDelta = useMemo(
    () => calculateSessionDelta(session, completedSessions),
    [session, completedSessions]
  );

  const updateExercises = async (nextExercises: WorkoutSession['exercises']) => {
    await db.workoutSessions.update(session.id, { exercises: nextExercises });
  };

  const handleSetChange = async (exIdx: number, setIdx: number, patch: Partial<WorkoutSetLog>) => {
    const next = session.exercises.map((ex, i) => {
      if (i !== exIdx) return ex;
      return {
        ...ex,
        sets: ex.sets.map((s, j) => (j === setIdx ? { ...s, ...patch } : s)),
      };
    });
    await updateExercises(next);
  };

  const handleToggleSetType = async (exIdx: number, setIdx: number) => {
    await triggerHaptic('light');
    const curr = session.exercises[exIdx].sets[setIdx];
    const nextType = curr.setType === 'warmup' ? 'working' : 'warmup';
    await handleSetChange(exIdx, setIdx, { setType: nextType, isPR: false });
  };

  const handleToggleSetComplete = async (exIdx: number, setIdx: number) => {
    const targetEx = session.exercises[exIdx];
    const targetSet = targetEx.sets[setIdx];
    const nextCompleted = !targetSet.completed;
    const isWarmup = targetSet.setType === 'warmup';

    let isPR = false;
    if (nextCompleted && !isWarmup && targetSet.weightKg > 0 && targetSet.reps > 0) {
      const e1rm = calculateEstimated1RM(targetSet.weightKg, targetSet.reps);
      const histBest = historyMetaByExercise.get(targetEx.exerciseId)?.best1RM ?? 0;
      const inSessionEarlierBest = targetEx.sets
        .filter((s, idx) => idx !== setIdx && s.completed && s.setType !== 'warmup')
        .reduce((max, s) => Math.max(max, calculateEstimated1RM(s.weightKg, s.reps)), 0);

      if (e1rm > Math.max(histBest, inSessionEarlierBest)) {
        isPR = true;
      }
    }

    await handleSetChange(exIdx, setIdx, { completed: nextCompleted, isPR });

    if (nextCompleted) {
      await triggerHaptic(isPR ? 'success' : isWarmup ? 'light' : 'medium');
      startRestTimer(isWarmup ? 60 : defaultRestSec);
    } else {
      await triggerHaptic('light');
    }
  };

  const handleInjectWarmups = async (exIdx: number) => {
    await triggerHaptic('light');
    const exLog = session.exercises[exIdx];
    if (exLog.sets.some((s) => s.setType === 'warmup')) return;
    const firstWorking = exLog.sets.find((s) => s.setType !== 'warmup') ?? exLog.sets[0];
    const def = exerciseMap.get(exLog.exerciseId);
    const ramp = generateWarmupRamp(
      firstWorking?.weightKg ?? 60,
      def?.equipment ?? 'Barbell',
      barWeightKg,
      firstWorking?.reps ?? 8
    );

    const warmupSets: WorkoutSetLog[] = ramp.map((step, i) => ({
      id: `wu-${Date.now()}-${i}`,
      weightKg: step.weightKg,
      reps: step.reps,
      setType: 'warmup',
      completed: false,
    }));

    const next = session.exercises.map((ex, i) =>
      i === exIdx ? { ...ex, sets: [...warmupSets, ...ex.sets] } : ex
    );
    await updateExercises(next);
  };

  const handleApplyCoachTarget = async (
    exIdx: number,
    targetWeightKg: number,
    targetReps: number
  ) => {
    await triggerHaptic('light');
    const next = session.exercises.map((ex, i) => {
      if (i !== exIdx) return ex;
      return {
        ...ex,
        sets: ex.sets.map((s) =>
          s.completed || s.setType === 'warmup'
            ? s
            : { ...s, weightKg: targetWeightKg, reps: targetReps }
        ),
      };
    });
    await updateExercises(next);
  };

  const handleAddSet = async (exIdx: number) => {
    await triggerHaptic('light');
    const targetEx = session.exercises[exIdx];
    const lastSet = targetEx.sets[targetEx.sets.length - 1];
    const newSet: WorkoutSetLog = {
      id: `set-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      weightKg: lastSet ? lastSet.weightKg : 20,
      reps: lastSet ? lastSet.reps : 8,
      setType: 'working',
      completed: false,
    };
    const next = session.exercises.map((ex, i) =>
      i === exIdx ? { ...ex, sets: [...ex.sets, newSet] } : ex
    );
    await updateExercises(next);
  };

  const handleDeleteSet = async (exIdx: number, setIdx: number) => {
    const next = session.exercises.map((ex, i) => {
      if (i !== exIdx) return ex;
      return { ...ex, sets: ex.sets.filter((_, j) => j !== setIdx) };
    });
    await updateExercises(next);
  };

  const handleRemoveExercise = async (exIdx: number) => {
    const next = session.exercises.filter((_, i) => i !== exIdx);
    await updateExercises(next);
  };

  const handleAddExerciseToSession = async (ex: Exercise) => {
    await triggerHaptic('light');
    const fallbackWeight = ex.equipment === 'Barbell' ? 60 : ex.equipment === 'Bodyweight' ? 0 : 15;
    const muscleZone =
      ex.category !== 'Conditioning' ? muscleStatsMap.get(ex.category)?.zone : undefined;
    const target = calculateExerciseProgression(
      ex,
      '8-10',
      completedSessions,
      readiness,
      profile,
      muscleZone,
      3,
      fallbackWeight
    );

    const next = [
      ...session.exercises,
      {
        exerciseId: ex.id,
        exerciseName: ex.name,
        sets: Array.from({ length: target.targetSets }, (_, idx) => ({
          id: `set-${Date.now()}-${idx}`,
          weightKg: target.targetWeightKg,
          reps: target.targetReps,
          setType: 'working' as const,
          completed: false,
        })),
      },
    ];
    await updateExercises(next);
    setAddExerciseOpen(false);
    setSearchQuery('');
  };

  const handleCreateAndAddExercise = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newExName.trim();
    if (!clean) return;
    const created: Exercise = {
      id: `ex-${Date.now()}`,
      name: clean,
      category: newExCat,
      equipment: newExEquip,
    };
    await db.exercises.add(created);
    setNewExName('');
    await handleAddExerciseToSession(created);
  };

  const handleFinishSession = async () => {
    await triggerHaptic('success');
    skipRestTimer();
    const prsCount = session.exercises.reduce(
      (sum, ex) => sum + ex.sets.filter((s) => s.completed && s.setType !== 'warmup' && s.isPR).length,
      0
    );
    await db.workoutSessions.update(session.id, {
      status: 'completed',
      endedAt: Date.now(),
    });
    onFinished({
      name: session.name,
      volumeKg: totalVolume,
      setsCompleted: completedSetsCount,
      prsCount,
    });
  };

  const handleDiscardSession = async () => {
    skipRestTimer();
    await db.workoutSessions.delete(session.id);
  };

  const filteredLibrary = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return exercises;
    return exercises.filter(
      (ex) =>
        ex.name.toLowerCase().includes(q) ||
        ex.category.toLowerCase().includes(q) ||
        ex.equipment.toLowerCase().includes(q)
    );
  }, [exercises, searchQuery]);

  return (
    <div className="space-y-4">
      {/* Live Session Action Card */}
      <div className="rounded-[24px] bg-white p-4 sm:p-5 shadow-card border border-slate-900/[0.05] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-extrabold tracking-tight text-[#0B1220]">{session.name}</h2>
          <div className="mt-1 flex flex-wrap items-center gap-2.5 font-mono text-xs font-semibold text-[#64748B] tabular-nums">
            <span>{completedSetsCount} working sets</span>
            <span className="text-[#2563EB]">{totalVolume.toLocaleString()} kg</span>
            {sessionDelta && sessionDelta.volumeDeltaPct !== null && totalVolume > 0 && (
              <span
                className={cn(
                  'rounded-full px-2 py-0.5 text-[10px] font-bold',
                  sessionDelta.volumeDeltaPct >= 0
                    ? 'bg-[#ECFDF5] text-[#059669]'
                    : 'bg-[#FFF7ED] text-[#EA580C]'
                )}
              >
                {sessionDelta.volumeDeltaPct > 0 ? `+${sessionDelta.volumeDeltaPct}` : sessionDelta.volumeDeltaPct}% vs prev
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTempoOpen(true)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-2xl bg-[#EFF6FF] px-3.5 py-2 text-xs font-semibold text-[#2563EB] hover:bg-blue-100/70"
          >
            <Timer className="h-4 w-4" />
            <span>Tempo</span>
          </button>
          <button
            type="button"
            onClick={() => setPlateCalcWeight(100)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-2xl bg-[#F4F6F9] px-3.5 py-2 text-xs font-semibold text-[#0B1220] hover:bg-slate-200/70"
          >
            <Calculator className="h-4 w-4 text-[#2563EB]" />
            <span>Plates</span>
          </button>
          <button
            type="button"
            onClick={handleDiscardSession}
            className="inline-flex min-h-[40px] items-center rounded-2xl bg-[#FEF2F2] px-3.5 py-2 text-xs font-semibold text-[#EF4444] hover:bg-red-100"
          >
            Discard
          </button>
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            onClick={handleFinishSession}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-2xl bg-gradient-to-r from-[#10B981] to-[#059669] px-5 py-2 text-xs font-bold text-white shadow-[0_4px_14px_rgba(16,185,129,0.3)]"
          >
            <Check className="h-4 w-4" />
            <span>Finish</span>
          </motion.button>
        </div>
      </div>

      {/* Exercise Cards */}
      {session.exercises.map((ex, exIdx) => {
        const meta = historyMetaByExercise.get(ex.exerciseId);
        const def = exerciseMap.get(ex.exerciseId);
        const tplEx = activeTemplate?.exercises.find((t) => t.exerciseId === ex.exerciseId);
        const muscleZone =
          def && def.category !== 'Conditioning' ? muscleStatsMap.get(def.category)?.zone : undefined;

        const target = def
          ? calculateExerciseProgression(
              def,
              tplEx?.targetReps ?? '8',
              completedSessions,
              readiness,
              profile,
              muscleZone,
              tplEx?.targetSets ?? 3,
              ex.sets[0]?.weightKg ?? 20
            )
          : null;

        const hasWarmups = ex.sets.some((s) => s.setType === 'warmup');
        let workingCounter = 0;
        let warmupCounter = 0;

        return (
          <div
            key={`${ex.exerciseId}-${exIdx}`}
            className="rounded-[24px] bg-white p-4 sm:p-5 shadow-card border border-slate-900/[0.05] space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-[#0B1220]">{ex.exerciseName}</h3>
                {meta?.lastPerformance && (
                  <p className="mt-0.5 font-mono text-[11px] font-medium text-[#64748B]">
                    Prev {meta.lastPerformance} · e1RM {meta.best1RM}kg
                  </p>
                )}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {!hasWarmups && (
                  <button
                    type="button"
                    onClick={() => handleInjectWarmups(exIdx)}
                    title="Add PAP warm-up ramp"
                    className="inline-flex h-8 items-center gap-1 rounded-full bg-[#FEF3C7] px-2.5 text-[11px] font-bold text-[#B45309] hover:bg-amber-200/70"
                  >
                    <Flame className="h-3 w-3 text-[#F59E0B]" />
                    <span>Warm-up</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPlateCalcWeight(ex.sets.find((s) => s.setType !== 'warmup')?.weightKg || 60)}
                  aria-label="Plate calculator"
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F4F6F9] text-[#64748B] hover:text-[#2563EB]"
                >
                  <Calculator className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleRemoveExercise(exIdx)}
                  aria-label="Remove exercise"
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F4F6F9] text-[#64748B] hover:bg-[#FEF2F2] hover:text-[#EF4444]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Coach Progression Target Strip */}
            {target && target.action !== 'baseline' && (
              <div className="flex items-center justify-between gap-2 rounded-2xl bg-[#EFF6FF] px-3 py-2 text-xs">
                <div className="min-w-0">
                  <span className="font-bold text-[#2563EB]">{target.deltaLabel}</span>
                  <span className="mx-1.5 text-slate-300">·</span>
                  <span className="font-mono font-semibold text-[#0B1220]">
                    {target.targetWeightKg}kg × {target.targetReps}
                  </span>
                  <span className="hidden sm:inline text-[#64748B] ml-2">
                    ({target.reason})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    handleApplyCoachTarget(exIdx, target.targetWeightKg, target.targetReps)
                  }
                  className="shrink-0 rounded-xl bg-white px-2.5 py-1 text-[11px] font-bold text-[#2563EB] shadow-sm hover:bg-blue-50"
                >
                  Apply
                </button>
              </div>
            )}

            <div className="grid grid-cols-[22px_minmax(0,1.65fr)_minmax(0,0.7fr)_minmax(0,0.65fr)_46px] sm:grid-cols-[26px_minmax(0,1.7fr)_minmax(0,0.7fr)_minmax(0,0.65fr)_76px] gap-1.5 sm:gap-2 px-1 text-[11px] font-semibold text-[#94A3B8]">
              <div>#</div>
              <div>Weight (kg)</div>
              <div className="text-center">Reps</div>
              <div className="text-center">RPE</div>
              <div className="text-right">Set</div>
            </div>

            <div className="space-y-2">
              {ex.sets.map((set, setIdx) => {
                const isWarmup = set.setType === 'warmup';
                const label = isWarmup ? `W${++warmupCounter}` : String(++workingCounter);

                return (
                  <div
                    key={set.id}
                    className={cn(
                      'grid grid-cols-[22px_minmax(0,1.65fr)_minmax(0,0.7fr)_minmax(0,0.65fr)_46px] sm:grid-cols-[26px_minmax(0,1.7fr)_minmax(0,0.7fr)_minmax(0,0.65fr)_76px] items-center gap-1.5 sm:gap-2 rounded-2xl px-2 py-2 transition-colors',
                      set.completed
                        ? 'bg-[#ECFDF5]/80'
                        : isWarmup
                          ? 'bg-[#FEF3C7]/45'
                          : 'bg-[#F4F6F9]'
                    )}
                  >
                    <div className="flex flex-col items-start">
                      <button
                        type="button"
                        onClick={() => handleToggleSetType(exIdx, setIdx)}
                        title="Tap to toggle Warm-up / Working set"
                        className={cn(
                          'rounded-md px-1 py-0.5 font-mono text-[11px] font-bold',
                          isWarmup ? 'bg-[#FEF3C7] text-[#B45309]' : 'text-[#64748B]'
                        )}
                      >
                        {label}
                      </button>
                      {set.isPR && (
                        <motion.span
                          initial={{ scale: 0.7 }}
                          animate={{ scale: 1 }}
                          className="mt-0.5 inline-flex items-center gap-0.5 rounded-md bg-[#FEF3C7] px-1 py-0.5 text-[9px] font-bold text-[#B45309]"
                        >
                          <Award className="h-2.5 w-2.5 text-[#F59E0B]" />
                          PR
                        </motion.span>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="Decrease weight 2.5kg"
                        onClick={() =>
                          handleSetChange(exIdx, setIdx, {
                            weightKg: Math.max(0, Math.round((set.weightKg - 2.5) * 10) / 10),
                          })
                        }
                        className="flex h-10 w-7 sm:w-8 shrink-0 items-center justify-center rounded-xl bg-white text-[#64748B] shadow-sm hover:text-[#0B1220]"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        value={set.weightKg}
                        onChange={(e) =>
                          handleSetChange(exIdx, setIdx, {
                            weightKg: Math.max(0, parseFloat(e.target.value) || 0),
                          })
                        }
                        className="h-10 w-full min-w-0 rounded-xl bg-white px-1 text-center font-mono text-[13px] sm:text-sm font-bold text-[#0B1220] shadow-sm focus:outline-none tabular-nums"
                      />
                      <button
                        type="button"
                        aria-label="Increase weight 2.5kg"
                        onClick={() =>
                          handleSetChange(exIdx, setIdx, {
                            weightKg: Math.round((set.weightKg + 2.5) * 10) / 10,
                          })
                        }
                        className="flex h-10 w-7 sm:w-8 shrink-0 items-center justify-center rounded-xl bg-white text-[#64748B] shadow-sm hover:text-[#0B1220]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div>
                      <input
                        type="number"
                        min="0"
                        value={set.reps}
                        onChange={(e) =>
                          handleSetChange(exIdx, setIdx, {
                            reps: Math.max(0, parseInt(e.target.value, 10) || 0),
                          })
                        }
                        className="h-10 w-full rounded-xl bg-white px-1 text-center font-mono text-[13px] sm:text-sm font-bold text-[#0B1220] shadow-sm focus:outline-none tabular-nums"
                      />
                    </div>

                    <div>
                      <select
                        aria-label="RPE"
                        value={set.rpe ?? ''}
                        onChange={(e) =>
                          handleSetChange(exIdx, setIdx, {
                            rpe: e.target.value ? Number(e.target.value) : undefined,
                          })
                        }
                        className="h-10 w-full rounded-xl bg-white px-0.5 text-center font-mono text-xs font-semibold text-[#64748B] shadow-sm focus:outline-none"
                      >
                        <option value="">—</option>
                        <option value="7">7</option>
                        <option value="7.5">7.5</option>
                        <option value="8">8</option>
                        <option value="8.5">8.5</option>
                        <option value="9">9</option>
                        <option value="9.5">9.5</option>
                        <option value="10">10</option>
                      </select>
                    </div>

                    <div className="flex items-center justify-end gap-1">
                      <AnimatedCheck
                        checked={set.completed}
                        onChange={() => handleToggleSetComplete(exIdx, setIdx)}
                        ariaLabel={set.completed ? 'Mark set incomplete' : 'Complete set'}
                        accent={isWarmup ? 'cobalt' : 'emerald'}
                        size="lg"
                      />
                      {ex.sets.length > 1 && (
                        <button
                          type="button"
                          aria-label="Delete set"
                          onClick={() => handleDeleteSet(exIdx, setIdx)}
                          className="hidden sm:flex h-8 w-6 items-center justify-center rounded text-[#94A3B8] hover:text-[#EF4444]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => handleAddSet(exIdx)}
              className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-2xl bg-[#F4F6F9] py-2 text-xs font-semibold text-[#64748B] hover:bg-slate-200/70 hover:text-[#0B1220]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add set</span>
            </button>
          </div>
        );
      })}

      <motion.button
        type="button"
        whileTap={{ scale: 0.98 }}
        onClick={() => setAddExerciseOpen(true)}
        className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[22px] bg-white py-3 text-sm font-bold text-[#2563EB] shadow-card border border-slate-900/[0.05]"
      >
        <Plus className="h-4 w-4" />
        <span>Add movement</span>
      </motion.button>

      <BottomSheet open={addExerciseOpen} onClose={() => setAddExerciseOpen(false)} title="Add movement">
        <div className="space-y-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#94A3B8]" />
            <input
              type="text"
              placeholder="Search exercises..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-2xl bg-[#F4F6F9] py-2.5 pl-10 pr-4 text-sm font-medium text-[#0B1220] focus:outline-none"
            />
          </div>

          <div className="max-h-56 space-y-1.5 overflow-y-auto">
            {filteredLibrary.map((ex) => (
              <button
                key={ex.id}
                type="button"
                onClick={() => handleAddExerciseToSession(ex)}
                className="flex w-full items-center justify-between rounded-2xl bg-[#F4F6F9] px-3.5 py-2.5 text-left hover:bg-[#EFF6FF]"
              >
                <div>
                  <div className="text-sm font-semibold text-[#0B1220]">{ex.name}</div>
                  <div className="text-[11px] font-medium text-[#64748B]">
                    {ex.category} · {ex.equipment}
                  </div>
                </div>
                <Plus className="h-4 w-4 text-[#2563EB]" />
              </button>
            ))}
          </div>

          <form onSubmit={handleCreateAndAddExercise} className="border-t border-slate-100 pt-3 space-y-2.5">
            <div className="text-xs font-bold text-[#0B1220]">Create custom movement</div>
            <input
              type="text"
              placeholder="Movement name"
              value={newExName}
              onChange={(e) => setNewExName(e.target.value)}
              className="w-full rounded-2xl bg-[#F4F6F9] px-3.5 py-2.5 text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={newExCat}
                onChange={(e) => setNewExCat(e.target.value as ExerciseCategory)}
                className="rounded-2xl bg-[#F4F6F9] px-3 py-2 text-xs font-semibold"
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
                className="rounded-2xl bg-[#F4F6F9] px-3 py-2 text-xs font-semibold"
              >
                <option value="Barbell">Barbell</option>
                <option value="Dumbbell">Dumbbell</option>
                <option value="Bodyweight">Bodyweight</option>
                <option value="Machine">Machine</option>
                <option value="Cable">Cable</option>
                <option value="Cardio">Cardio</option>
              </select>
            </div>
            <button type="submit" className="w-full rounded-2xl bg-[#0B1220] py-2.5 text-xs font-bold text-white">
              Create &amp; add
            </button>
          </form>
        </div>
      </BottomSheet>

      <TempoMetronomeSheet open={tempoOpen} onClose={() => setTempoOpen(false)} />

      <BottomSheet open={plateCalcWeight !== null} onClose={() => setPlateCalcWeight(null)} title="Plate calculator">
        {plateCalcWeight !== null && (
          <PlateCalculator initialWeightKg={plateCalcWeight} barWeightKg={barWeightKg} />
        )}
      </BottomSheet>
    </div>
  );
};
