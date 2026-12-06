import React, { useMemo, useState } from 'react';
import { Award, Calculator, Check, Minus, Plus, Search, Trash2 } from 'lucide-react';
import { db } from '../../db/database';
import type {
  EquipmentType,
  Exercise,
  ExerciseCategory,
  WorkoutSession,
  WorkoutSetLog,
} from '../../db/types';
import { useApp } from '../../context/AppContext';
import { calculateEstimated1RM, calculateWorkoutVolume } from '../../lib/calculations';
import { cn } from '../../lib/cn';
import { triggerHaptic } from '../../services/nativeBridge';
import { Modal } from '../../components/ui/Modal';
import { PlateCalculator } from './PlateCalculator';

interface ActiveWorkoutViewProps {
  session: WorkoutSession;
  exercises: Exercise[];
  completedSessions: WorkoutSession[];
  barWeightKg: number;
  defaultRestSec: number;
  onFinished: (summary: { name: string; volumeKg: number; setsCompleted: number; prsCount: number }) => void;
}

export const ActiveWorkoutView: React.FC<ActiveWorkoutViewProps> = ({
  session,
  exercises,
  completedSessions,
  barWeightKg,
  defaultRestSec,
  onFinished,
}) => {
  const { startRestTimer, skipRestTimer } = useApp();
  const [addExerciseOpen, setAddExerciseOpen] = useState(false);
  const [plateCalcWeight, setPlateCalcWeight] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [newExName, setNewExName] = useState('');
  const [newExCat, setNewExCat] = useState<ExerciseCategory>('Chest');
  const [newExEquip, setNewExEquip] = useState<EquipmentType>('Barbell');

  // Historical best Epley 1RM and last session sets per exerciseId
  const historyMetaByExercise = useMemo(() => {
    const map = new Map<string, { best1RM: number; lastPerformance: string }>();
    const sortedAsc = [...completedSessions].sort((a, b) => a.startedAt - b.startedAt);
    for (const s of sortedAsc) {
      for (const ex of s.exercises) {
        let best1RM = map.get(ex.exerciseId)?.best1RM ?? 0;
        let topSetStr = map.get(ex.exerciseId)?.lastPerformance ?? '';
        const completedSets = ex.sets.filter((st) => st.completed && st.reps > 0);
        if (completedSets.length > 0) {
          topSetStr = completedSets
            .map((st) => `${st.weightKg}kg×${st.reps}`)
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

  const totalVolume = useMemo(() => calculateWorkoutVolume(session.exercises), [session.exercises]);
  const completedSetsCount = useMemo(
    () => session.exercises.reduce((sum, ex) => sum + ex.sets.filter((s) => s.completed).length, 0),
    [session.exercises]
  );

  const updateExercises = async (nextExercises: WorkoutSession['exercises']) => {
    await db.workoutSessions.update(session.id, { exercises: nextExercises });
  };

  const handleSetChange = async (
    exIdx: number,
    setIdx: number,
    patch: Partial<WorkoutSetLog>
  ) => {
    const next = session.exercises.map((ex, i) => {
      if (i !== exIdx) return ex;
      return {
        ...ex,
        sets: ex.sets.map((s, j) => (j === setIdx ? { ...s, ...patch } : s)),
      };
    });
    await updateExercises(next);
  };

  const handleToggleSetComplete = async (exIdx: number, setIdx: number) => {
    const targetEx = session.exercises[exIdx];
    const targetSet = targetEx.sets[setIdx];
    const nextCompleted = !targetSet.completed;

    let isPR = false;
    if (nextCompleted && targetSet.weightKg > 0 && targetSet.reps > 0) {
      const e1rm = calculateEstimated1RM(targetSet.weightKg, targetSet.reps);
      const histBest = historyMetaByExercise.get(targetEx.exerciseId)?.best1RM ?? 0;
      const inSessionEarlierBest = targetEx.sets
        .filter((s, idx) => idx !== setIdx && s.completed)
        .reduce((max, s) => Math.max(max, calculateEstimated1RM(s.weightKg, s.reps)), 0);

      if (e1rm > Math.max(histBest, inSessionEarlierBest)) {
        isPR = true;
      }
    }

    await handleSetChange(exIdx, setIdx, { completed: nextCompleted, isPR });

    if (nextCompleted) {
      await triggerHaptic(isPR ? 'success' : 'medium');
      startRestTimer(defaultRestSec);
    } else {
      await triggerHaptic('light');
    }
  };

  const handleAddSet = async (exIdx: number) => {
    await triggerHaptic('light');
    const targetEx = session.exercises[exIdx];
    const lastSet = targetEx.sets[targetEx.sets.length - 1];
    const newSet: WorkoutSetLog = {
      id: `set-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      weightKg: lastSet ? lastSet.weightKg : 20,
      reps: lastSet ? lastSet.reps : 8,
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
    const lastMeta = historyMetaByExercise.get(ex.id);
    // Try to grab weight from most recent completed session for this exercise
    let defaultWeight = ex.equipment === 'Barbell' ? 60 : ex.equipment === 'Bodyweight' ? 0 : 15;
    let defaultReps = 8;
    const sortedDesc = [...completedSessions].sort((a, b) => b.startedAt - a.startedAt);
    for (const s of sortedDesc) {
      const found = s.exercises.find((e) => e.exerciseId === ex.id);
      const firstSet = found?.sets.find((st) => st.completed);
      if (firstSet) {
        defaultWeight = firstSet.weightKg;
        defaultReps = firstSet.reps;
        break;
      }
    }

    const next = [
      ...session.exercises,
      {
        exerciseId: ex.id,
        exerciseName: ex.name,
        sets: [
          {
            id: `set-${Date.now()}-1`,
            weightKg: defaultWeight,
            reps: defaultReps,
            completed: false,
          },
          {
            id: `set-${Date.now()}-2`,
            weightKg: defaultWeight,
            reps: defaultReps,
            completed: false,
          },
          {
            id: `set-${Date.now()}-3`,
            weightKg: defaultWeight,
            reps: defaultReps,
            completed: false,
          },
        ],
      },
    ];
    await updateExercises(next);
    if (lastMeta) {
      // no-op, referenced cleanly
    }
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
      (sum, ex) => sum + ex.sets.filter((s) => s.completed && s.isPR).length,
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
    <div className="space-y-5">
      {/* Session Header */}
      <div className="rounded-xl border border-[#BFDBFE] bg-white p-4 sm:p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex h-2.5 w-2.5 rounded-full bg-[#059669]" />
              <h2 className="text-lg font-bold text-[#0F172A]">{session.name}</h2>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-[#475569]">
              <span className="font-mono tabular-nums">
                Completed sets: <strong className="text-[#0F172A]">{completedSetsCount}</strong>
              </span>
              <span className="font-mono tabular-nums">
                Volume: <strong className="text-[#2563EB]">{totalVolume.toLocaleString()} kg</strong>
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setPlateCalcWeight(100)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2 text-xs font-medium text-[#0F172A] hover:bg-[#F1F5F9]"
            >
              <Calculator className="h-4 w-4 text-[#2563EB]" />
              <span>Plate calc</span>
            </button>
            <button
              type="button"
              onClick={handleDiscardSession}
              className="inline-flex min-h-[40px] items-center rounded-lg border border-[#E2E8F0] px-3 py-2 text-xs font-medium text-[#DC2626] hover:bg-[#FEF2F2]"
            >
              Discard
            </button>
            <button
              type="button"
              onClick={handleFinishSession}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#059669] px-4 py-2 text-sm font-semibold text-white hover:bg-[#047857]"
            >
              <Check className="h-4 w-4" />
              <span>Finish session</span>
            </button>
          </div>
        </div>
      </div>

      {/* Exercise Cards */}
      {session.exercises.map((ex, exIdx) => {
        const meta = historyMetaByExercise.get(ex.exerciseId);
        return (
          <div key={`${ex.exerciseId}-${exIdx}`} className="rounded-xl border border-[#E2E8F0] bg-white p-4 sm:p-5 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-[#0F172A]">{ex.exerciseName}</h3>
                <p className="text-xs text-[#64748B]">
                  {meta?.lastPerformance
                    ? `Previous: ${meta.lastPerformance} (Best e1RM: ${meta.best1RM} kg)`
                    : 'First logged session for this movement'}
                </p>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setPlateCalcWeight(ex.sets[0]?.weightKg || 60)}
                  title="Open plate calculator"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#2563EB]"
                >
                  <Calculator className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleRemoveExercise(exIdx)}
                  title="Remove exercise from session"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#64748B] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Set Table Header */}
            <div className="grid grid-cols-12 gap-2 px-1 text-[11px] font-medium text-[#64748B]">
              <div className="col-span-1">Set</div>
              <div className="col-span-5">Weight (kg)</div>
              <div className="col-span-2">Reps</div>
              <div className="col-span-2">RPE</div>
              <div className="col-span-2 text-right">Done</div>
            </div>

            <div className="space-y-2">
              {ex.sets.map((set, setIdx) => (
                <div
                  key={set.id}
                  className={cn(
                    'grid grid-cols-12 items-center gap-2 rounded-lg border px-2 py-1.5 transition-colors',
                    set.completed
                      ? 'border-[#A7F3D0] bg-[#ECFDF5]/60'
                      : 'border-[#E2E8F0] bg-[#F6F8FA]/60'
                  )}
                >
                  {/* Set # & PR */}
                  <div className="col-span-1 flex flex-col items-start">
                    <span className="font-mono text-xs font-semibold text-[#475569]">{setIdx + 1}</span>
                    {set.isPR && (
                      <span className="inline-flex items-center gap-0.5 rounded bg-[#FEF3C7] px-1 py-0.5 text-[9px] font-bold text-[#D97706]">
                        <Award className="h-2.5 w-2.5" />
                        PR
                      </span>
                    )}
                  </div>

                  {/* Weight Stepper */}
                  <div className="col-span-5 flex items-center gap-1">
                    <button
                      type="button"
                      aria-label="Decrease weight 2.5kg"
                      onClick={() =>
                        handleSetChange(exIdx, setIdx, {
                          weightKg: Math.max(0, Math.round((set.weightKg - 2.5) * 10) / 10),
                        })
                      }
                      className="flex h-10 w-8 shrink-0 items-center justify-center rounded-md border border-[#E2E8F0] bg-white text-[#475569] hover:bg-[#F1F5F9]"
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
                      className="h-10 w-full min-w-0 rounded-md border border-[#E2E8F0] bg-white px-1.5 text-center font-mono text-sm font-semibold text-[#0F172A] focus:border-[#2563EB] focus:outline-none tabular-nums"
                    />
                    <button
                      type="button"
                      aria-label="Increase weight 2.5kg"
                      onClick={() =>
                        handleSetChange(exIdx, setIdx, {
                          weightKg: Math.round((set.weightKg + 2.5) * 10) / 10,
                        })
                      }
                      className="flex h-10 w-8 shrink-0 items-center justify-center rounded-md border border-[#E2E8F0] bg-white text-[#475569] hover:bg-[#F1F5F9]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {/* Reps */}
                  <div className="col-span-2">
                    <input
                      type="number"
                      min="0"
                      value={set.reps}
                      onChange={(e) =>
                        handleSetChange(exIdx, setIdx, {
                          reps: Math.max(0, parseInt(e.target.value, 10) || 0),
                        })
                      }
                      className="h-10 w-full rounded-md border border-[#E2E8F0] bg-white px-1 text-center font-mono text-sm font-semibold text-[#0F172A] focus:border-[#2563EB] focus:outline-none tabular-nums"
                    />
                  </div>

                  {/* RPE */}
                  <div className="col-span-2">
                    <select
                      aria-label="RPE"
                      value={set.rpe ?? ''}
                      onChange={(e) =>
                        handleSetChange(exIdx, setIdx, {
                          rpe: e.target.value ? Number(e.target.value) : undefined,
                        })
                      }
                      className="h-10 w-full rounded-md border border-[#E2E8F0] bg-white px-1 text-center font-mono text-xs text-[#475569]"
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

                  {/* Done + Delete */}
                  <div className="col-span-2 flex items-center justify-end gap-1">
                    <button
                      type="button"
                      aria-label={set.completed ? 'Mark set incomplete' : 'Complete set'}
                      onClick={() => handleToggleSetComplete(exIdx, setIdx)}
                      className={cn(
                        'flex h-11 w-11 items-center justify-center rounded-lg border transition-colors',
                        set.completed
                          ? 'border-[#059669] bg-[#059669] text-white'
                          : 'border-[#CBD5E1] bg-white text-[#64748B] hover:border-[#2563EB] hover:text-[#2563EB]'
                      )}
                    >
                      <Check className="h-4 w-4" />
                    </button>
                    {ex.sets.length > 1 && (
                      <button
                        type="button"
                        aria-label="Delete set"
                        onClick={() => handleDeleteSet(exIdx, setIdx)}
                        className="hidden sm:flex h-9 w-7 items-center justify-center rounded text-[#94A3B8] hover:text-[#DC2626]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={() => handleAddSet(exIdx)}
              className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-[#CBD5E1] bg-[#F6F8FA] py-2 text-xs font-medium text-[#475569] hover:border-[#2563EB] hover:text-[#2563EB]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add set</span>
            </button>
          </div>
        );
      })}

      {/* Add Exercise Trigger */}
      <button
        type="button"
        onClick={() => setAddExerciseOpen(true)}
        className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-[#CBD5E1] bg-white py-3 text-sm font-semibold text-[#2563EB] hover:bg-[#EFF6FF]"
      >
        <Plus className="h-4 w-4" />
        <span>Add exercise to session</span>
      </button>

      {/* Add Exercise Modal */}
      <Modal
        open={addExerciseOpen}
        onClose={() => setAddExerciseOpen(false)}
        title="Add exercise"
        subtitle="Select from your library or create a custom movement."
      >
        <div className="space-y-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#64748B]" />
            <input
              type="text"
              placeholder="Search movement, muscle, or equipment..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] py-2.5 pl-9 pr-3 text-sm text-[#0F172A] focus:border-[#2563EB] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
            {filteredLibrary.map((ex) => (
              <button
                key={ex.id}
                type="button"
                onClick={() => handleAddExerciseToSession(ex)}
                className="flex w-full items-center justify-between rounded-lg border border-[#E2E8F0] px-3 py-2.5 text-left hover:border-[#2563EB] hover:bg-[#EFF6FF]"
              >
                <div>
                  <div className="text-sm font-medium text-[#0F172A]">{ex.name}</div>
                  <div className="text-xs text-[#64748B]">
                    {ex.category} · {ex.equipment}
                  </div>
                </div>
                <Plus className="h-4 w-4 text-[#2563EB]" />
              </button>
            ))}
          </div>

          <form onSubmit={handleCreateAndAddExercise} className="border-t border-[#E2E8F0] pt-4 space-y-3">
            <div className="text-xs font-semibold text-[#0F172A]">Create custom movement</div>
            <input
              type="text"
              placeholder="e.g. Pendlay Row"
              value={newExName}
              onChange={(e) => setNewExName(e.target.value)}
              className="w-full rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2 text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={newExCat}
                onChange={(e) => setNewExCat(e.target.value as ExerciseCategory)}
                className="rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2 text-xs"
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
                className="rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2 text-xs"
              >
                <option value="Barbell">Barbell</option>
                <option value="Dumbbell">Dumbbell</option>
                <option value="Bodyweight">Bodyweight</option>
                <option value="Machine">Machine</option>
                <option value="Cable">Cable</option>
                <option value="Cardio">Cardio</option>
              </select>
            </div>
            <button
              type="submit"
              className="w-full rounded-lg bg-[#0F172A] py-2 text-xs font-semibold text-white hover:bg-[#1E293B]"
            >
              Create &amp; add to session
            </button>
          </form>
        </div>
      </Modal>

      {/* Plate Calculator Modal */}
      <Modal
        open={plateCalcWeight !== null}
        onClose={() => setPlateCalcWeight(null)}
        title="Olympic plate calculator"
        subtitle="Breakdown per side for your target barbell load."
      >
        {plateCalcWeight !== null && (
          <PlateCalculator initialWeightKg={plateCalcWeight} barWeightKg={barWeightKg} />
        )}
      </Modal>
    </div>
  );
};
