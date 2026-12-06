import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { motion } from 'framer-motion';
import { Award, Calculator, CheckCircle2, Play, Plus, Search, Trash2 } from 'lucide-react';
import { db } from '../../db/database';
import type {
  EquipmentType,
  Exercise,
  ExerciseCategory,
  WorkoutSession,
  WorkoutTemplate,
} from '../../db/types';
import { calculateEstimated1RM, calculateWorkoutVolume } from '../../lib/calculations';
import { formatShortDate, toDateKey } from '../../lib/date';
import { cn } from '../../lib/cn';
import { triggerHaptic } from '../../services/nativeBridge';
import { BottomSheet } from '../../components/ui/BottomSheet';
import { ActiveWorkoutView } from './ActiveWorkoutView';
import { PlateCalculator } from './PlateCalculator';

type GymSubTab = 'train' | 'history' | 'prs' | 'moves';

export const GymTracker: React.FC = () => {
  const profile = useLiveQuery(() => db.profile.get('user'), []);
  const exercises = useLiveQuery(() => db.exercises.orderBy('name').toArray(), []);
  const templates = useLiveQuery(() => db.workoutTemplates.toArray(), []);
  const sessions = useLiveQuery(() => db.workoutSessions.toArray(), []);

  const [subTab, setSubTab] = useState<GymSubTab>('train');
  const [completionBanner, setCompletionBanner] = useState<{
    name: string;
    volumeKg: number;
    setsCompleted: number;
    prsCount: number;
  } | null>(null);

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

  const personalRecords = useMemo(() => {
    const map = new Map<
      string,
      { exerciseName: string; best1RM: number; heaviestKg: number; dateKey: string }
    >();
    for (const s of completedSessions) {
      for (const ex of s.exercises) {
        for (const set of ex.sets) {
          if (!set.completed || set.weightKg <= 0 || set.reps <= 0) continue;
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
    await triggerHaptic('medium');
    setCompletionBanner(null);

    const mappedExercises = template.exercises.map((tEx) => {
      let recentSets: { weightKg: number; reps: number }[] = [];
      for (const s of completedSessions) {
        const match = s.exercises.find((e) => e.exerciseId === tEx.exerciseId);
        if (match && match.sets.some((st) => st.completed)) {
          recentSets = match.sets
            .filter((st) => st.completed)
            .map((st) => ({ weightKg: st.weightKg, reps: st.reps }));
          break;
        }
      }

      const fallbackWeight = tEx.defaultWeightKg ?? 20;
      const fallbackReps = parseInt(tEx.targetReps, 10) || 8;
      const setsCount = Math.max(tEx.targetSets, recentSets.length || tEx.targetSets);

      return {
        exerciseId: tEx.exerciseId,
        exerciseName: tEx.exerciseName,
        sets: Array.from({ length: setsCount }, (_, idx) => ({
          id: `set-${Date.now()}-${tEx.exerciseId}-${idx}`,
          weightKg: recentSets[idx]?.weightKg ?? recentSets[0]?.weightKg ?? fallbackWeight,
          reps: recentSets[idx]?.reps ?? recentSets[0]?.reps ?? fallbackReps,
          completed: false,
        })),
      };
    });

    const newSession: WorkoutSession = {
      id: `ws-${Date.now()}`,
      dateKey: toDateKey(),
      templateId: template.id,
      name: template.name,
      status: 'active',
      startedAt: Date.now(),
      exercises: mappedExercises,
    };

    await db.workoutSessions.add(newSession);
    setSubTab('train');
  };

  const startEmptySession = async () => {
    await triggerHaptic('medium');
    setCompletionBanner(null);
    await db.workoutSessions.add({
      id: `ws-${Date.now()}`,
      dateKey: toDateKey(),
      name: 'Freestyle Session',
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
                  subTab === tab.id
                    ? 'bg-[#0B1220] text-white'
                    : 'text-[#64748B] hover:text-[#0B1220]'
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

      {/* Completion Banner */}
      {completionBanner && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex items-center justify-between gap-3 rounded-[20px] bg-[#ECFDF5] px-4 py-3.5 text-sm font-semibold text-[#065F46]"
        >
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-[#10B981]" />
            <span>
              {completionBanner.name} · {completionBanner.setsCompleted} sets ·{' '}
              {completionBanner.volumeKg.toLocaleString()} kg
              {completionBanner.prsCount > 0 ? ` · ${completionBanner.prsCount} PR!` : ''}
            </span>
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
          {activeSession ? (
            <ActiveWorkoutView
              session={activeSession}
              exercises={exercises ?? []}
              completedSessions={completedSessions}
              barWeightKg={profile?.barWeightKg ?? 20}
              defaultRestSec={profile?.defaultRestSec ?? 120}
              onFinished={(summary) => setCompletionBanner(summary)}
            />
          ) : (
            <div className="space-y-4">
              {/* Quick Empty Workout Banner */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[24px] bg-gradient-to-r from-[#2563EB] to-[#3B82F6] p-5 text-white shadow-[0_10px_28px_rgba(37,99,235,0.28)]">
                <div>
                  <div className="text-xs font-semibold text-blue-100">Ready when you are</div>
                  <div className="text-lg font-extrabold tracking-tight">Freestyle workout</div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setTemplateSheetOpen(true)}
                    className="inline-flex min-h-[40px] items-center gap-1 rounded-2xl bg-white/15 px-3.5 py-2 text-xs font-bold text-white backdrop-blur-sm hover:bg-white/25"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>New split</span>
                  </button>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.95 }}
                    onClick={startEmptySession}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-2xl bg-white px-4 py-2 text-xs font-bold text-[#2563EB] shadow-sm"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span>Start empty</span>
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
              const vol = calculateWorkoutVolume(s.exercises);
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
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-bold text-[#0B1220]">{s.name}</h3>
                        <span className="rounded-full bg-[#F4F6F9] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#64748B]">
                          {formatShortDate(s.dateKey)}
                        </span>
                      </div>
                      <div className="mt-1 flex gap-3 font-mono text-xs font-semibold text-[#64748B]">
                        <span className="text-[#2563EB]">{vol.toLocaleString()} kg</span>
                        {durationMin !== null && <span>{durationMin} min</span>}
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
                      const doneSets = ex.sets.filter((st) => st.completed);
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

      {/* Tab: Moves Library */}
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
                <span className="text-sm font-semibold text-[#0B1220]">{ex.name}</span>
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
            <button
              type="submit"
              className="sm:col-span-2 rounded-2xl bg-[#2563EB] py-2.5 text-xs font-bold text-white"
            >
              Add
            </button>
          </form>
        </div>
      )}

      {/* New Split BottomSheet */}
      <BottomSheet
        open={templateSheetOpen}
        onClose={() => setTemplateSheetOpen(false)}
        title="New split"
      >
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
          <button
            type="submit"
            className="w-full min-h-[46px] rounded-2xl bg-[#2563EB] text-sm font-bold text-white"
          >
            Save split
          </button>
        </form>
      </BottomSheet>

      <BottomSheet
        open={plateSheetOpen}
        onClose={() => setPlateSheetOpen(false)}
        title="Plate calculator"
      >
        <PlateCalculator initialWeightKg={100} barWeightKg={profile?.barWeightKg ?? 20} />
      </BottomSheet>
    </div>
  );
};
