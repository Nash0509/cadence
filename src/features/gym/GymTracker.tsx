import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Award, Calculator, CheckCircle2, Dumbbell, History, Layers, Play, Plus, Search, Trash2 } from 'lucide-react';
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
import { Modal } from '../../components/ui/Modal';
import { ActiveWorkoutView } from './ActiveWorkoutView';
import { PlateCalculator } from './PlateCalculator';

type GymSubTab = 'logger' | 'history' | 'library';

export const GymTracker: React.FC = () => {
  const profile = useLiveQuery(() => db.profile.get('user'), []);
  const exercises = useLiveQuery(() => db.exercises.orderBy('name').toArray(), []);
  const templates = useLiveQuery(() => db.workoutTemplates.toArray(), []);
  const sessions = useLiveQuery(() => db.workoutSessions.toArray(), []);

  const [subTab, setSubTab] = useState<GymSubTab>('logger');
  const [completionBanner, setCompletionBanner] = useState<{
    name: string;
    volumeKg: number;
    setsCompleted: number;
    prsCount: number;
  } | null>(null);

  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [newTplName, setNewTplName] = useState('');
  const [newTplDesc, setNewTplDesc] = useState('');
  const [selectedTplExIds, setSelectedTplExIds] = useState<string[]>(['ex-bench', 'ex-row']);

  const [libSearch, setLibSearch] = useState('');
  const [libCategory, setLibCategory] = useState<string>('All');
  const [plateModalOpen, setPlateModalOpen] = useState(false);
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
      { exerciseName: string; best1RM: number; heaviestKg: number; repsAtBest: number; dateKey: string }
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
              repsAtBest: set.reps,
              dateKey: s.dateKey,
            });
          } else if (set.weightKg > current.heaviestKg) {
            map.set(ex.exerciseId, {
              ...current,
              heaviestKg: set.weightKg,
            });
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
      // Pre-populate working weight/reps from most recent completed session if available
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
    setSubTab('logger');
  };

  const startEmptySession = async () => {
    await triggerHaptic('medium');
    setCompletionBanner(null);
    const newSession: WorkoutSession = {
      id: `ws-${Date.now()}`,
      dateKey: toDateKey(),
      name: 'Freestyle Strength Session',
      status: 'active',
      startedAt: Date.now(),
      exercises: [],
    };
    await db.workoutSessions.add(newSession);
    setSubTab('logger');
  };

  const handleCreateTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newTplName.trim();
    if (!clean || selectedTplExIds.length === 0) return;

    const exMap = new Map((exercises ?? []).map((ex) => [ex.id, ex]));
    const template: WorkoutTemplate = {
      id: `tpl-${Date.now()}`,
      name: clean,
      description: newTplDesc.trim() || 'Custom training split',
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
    };

    await db.workoutTemplates.add(template);
    setNewTplName('');
    setNewTplDesc('');
    setTemplateModalOpen(false);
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
    <div className="space-y-6">
      {/* Page Header & Sub-Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0F172A]">Gym &amp; strength</h1>
          <p className="text-sm text-[#475569]">
            Split templates, live set logger with PR detection, and Olympic plate math.
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-[#E2E8F0] bg-white p-1 self-start">
          {[
            { id: 'logger', label: activeSession ? 'Active session' : 'Start & splits', icon: Dumbbell },
            { id: 'history', label: 'History & PRs', icon: History },
            { id: 'library', label: 'Exercises & calc', icon: Layers },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id as GymSubTab)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors',
                  active
                    ? 'bg-[#EFF6FF] text-[#2563EB]'
                    : 'text-[#475569] hover:text-[#0F172A]'
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Completion Summary Toast */}
      {completionBanner && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-4 text-sm text-[#065F46]">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-[#059669]" />
            <div>
              <strong>{completionBanner.name}</strong> logged —{' '}
              <span className="font-mono font-semibold">{completionBanner.setsCompleted}</span> sets,{' '}
              <span className="font-mono font-semibold">{completionBanner.volumeKg.toLocaleString()} kg</span> total volume
              {completionBanner.prsCount > 0 ? `, ${completionBanner.prsCount} new PR(s)!` : '.'}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setCompletionBanner(null)}
            className="self-start sm:self-auto rounded-lg border border-[#A7F3D0] bg-white px-3 py-1 text-xs font-medium text-[#065F46]"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Sub-Tab 1: Active Logger or Templates */}
      {subTab === 'logger' && (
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
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-white p-5">
                <div>
                  <h2 className="text-base font-semibold text-[#0F172A]">Quick start</h2>
                  <p className="text-xs text-[#64748B]">
                    Launch a structured split (auto-fills your last working weights) or start blank.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setPlateModalOpen(true)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3.5 py-2 text-xs font-medium text-[#0F172A] hover:bg-[#F1F5F9]"
                  >
                    <Calculator className="h-4 w-4 text-[#2563EB]" />
                    <span>Plate calculator</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTemplateModalOpen(true)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] hover:bg-[#F1F5F9]"
                  >
                    <Plus className="h-4 w-4 text-[#2563EB]" />
                    <span>New template</span>
                  </button>
                  <button
                    type="button"
                    onClick={startEmptySession}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
                  >
                    <Play className="h-3.5 w-3.5" />
                    <span>Start empty session</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(templates ?? []).map((tpl) => (
                  <div
                    key={tpl.id}
                    className="flex flex-col justify-between rounded-xl border border-[#E2E8F0] bg-white p-5 gap-4"
                  >
                    <div>
                      <h3 className="text-base font-semibold text-[#0F172A]">{tpl.name}</h3>
                      <p className="mt-1 text-xs text-[#64748B]">{tpl.description}</p>
                      <ul className="mt-3 space-y-1.5">
                        {tpl.exercises.map((ex) => (
                          <li
                            key={ex.exerciseId}
                            className="flex items-center justify-between rounded-md bg-[#F6F8FA] px-2.5 py-1.5 text-xs"
                          >
                            <span className="font-medium text-[#0F172A]">{ex.exerciseName}</span>
                            <span className="font-mono text-[#64748B] tabular-nums">
                              {ex.targetSets} × {ex.targetReps}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <button
                      type="button"
                      onClick={() => startFromTemplate(tpl)}
                      className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1D4ED8]"
                    >
                      <Play className="h-4 w-4" />
                      <span>Start session</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* Sub-Tab 2: History & Personal Records */}
      {subTab === 'history' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-5 rounded-xl border border-[#E2E8F0] bg-white p-5 space-y-3 self-start">
            <div className="flex items-center gap-2">
              <Award className="h-4 w-4 text-[#D97706]" />
              <h2 className="text-base font-semibold text-[#0F172A]">Personal records leaderboard</h2>
            </div>
            {personalRecords.length > 0 ? (
              <div className="space-y-2">
                {personalRecords.map((pr) => (
                  <div
                    key={pr.exerciseName}
                    className="flex items-center justify-between rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2.5"
                  >
                    <div>
                      <div className="text-sm font-medium text-[#0F172A]">{pr.exerciseName}</div>
                      <div className="text-[11px] text-[#64748B]">
                        Heaviest: <span className="font-mono">{pr.heaviestKg} kg</span> · {formatShortDate(pr.dateKey)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-mono text-sm font-semibold text-[#2563EB] tabular-nums">
                        {pr.best1RM} kg
                      </div>
                      <div className="text-[10px] text-[#64748B]">Est. 1RM</div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#64748B]">Complete a workout to populate your PR leaderboard.</p>
            )}
          </section>

          <section className="lg:col-span-7 space-y-3">
            {completedSessions.length > 0 ? (
              completedSessions.map((s) => {
                const vol = calculateWorkoutVolume(s.exercises);
                const durationMin = s.endedAt
                  ? Math.max(1, Math.round((s.endedAt - s.startedAt) / 60000))
                  : null;
                return (
                  <div
                    key={s.id}
                    className="rounded-xl border border-[#E2E8F0] bg-white p-5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-semibold text-[#0F172A]">{s.name}</h3>
                          <span className="rounded bg-[#F1F5F9] px-2 py-0.5 font-mono text-xs text-[#475569]">
                            {formatShortDate(s.dateKey)}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap gap-3 font-mono text-xs text-[#64748B] tabular-nums">
                          <span>Volume: {vol.toLocaleString()} kg</span>
                          {durationMin !== null && <span>Duration: {durationMin} min</span>}
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label="Delete workout session"
                        onClick={() => handleDeleteSession(s.id)}
                        className="rounded-lg p-2 text-[#94A3B8] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="space-y-1.5 border-t border-[#E2E8F0] pt-3">
                      {s.exercises.map((ex, i) => {
                        const doneSets = ex.sets.filter((st) => st.completed);
                        const hasPr = doneSets.some((st) => st.isPR);
                        return (
                          <div key={`${ex.exerciseId}-${i}`} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-medium text-[#0F172A] flex items-center gap-1.5">
                              {ex.exerciseName}
                              {hasPr && (
                                <span className="rounded bg-[#FEF3C7] px-1.5 py-0.5 text-[10px] font-bold text-[#D97706]">
                                  PR
                                </span>
                              )}
                            </span>
                            <span className="font-mono text-[#475569] tabular-nums">
                              {doneSets.map((st) => `${st.weightKg}×${st.reps}`).join(' · ') || 'No sets completed'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-white p-8 text-center text-sm text-[#64748B]">
                No completed sessions yet. Launch a split from &ldquo;Start &amp; splits&rdquo; to log your first workout.
              </div>
            )}
          </section>
        </div>
      )}

      {/* Sub-Tab 3: Exercises Library & Plate Calc */}
      {subTab === 'library' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-7 rounded-xl border border-[#E2E8F0] bg-white p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-[#0F172A]">Exercise library</h2>
              <div className="flex items-center gap-2">
                <div className="relative flex-1 sm:w-48">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#64748B]" />
                  <input
                    type="text"
                    placeholder="Filter lifts..."
                    value={libSearch}
                    onChange={(e) => setLibSearch(e.target.value)}
                    className="w-full rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] py-1.5 pl-8 pr-2.5 text-xs focus:border-[#2563EB] focus:bg-white focus:outline-none"
                  />
                </div>
                <select
                  value={libCategory}
                  onChange={(e) => setLibCategory(e.target.value)}
                  className="rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-2.5 py-1.5 text-xs"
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
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-96 overflow-y-auto pr-1">
              {filteredExercises.map((ex) => (
                <div
                  key={ex.id}
                  className="flex items-center justify-between rounded-lg border border-[#E2E8F0] bg-[#F6F8FA]/60 px-3 py-2.5"
                >
                  <div>
                    <div className="text-sm font-medium text-[#0F172A]">{ex.name}</div>
                    <div className="text-xs text-[#64748B]">
                      {ex.category} · {ex.equipment}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <form onSubmit={handleAddExercise} className="border-t border-[#E2E8F0] pt-4 grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                type="text"
                required
                placeholder="New exercise name..."
                value={newExName}
                onChange={(e) => setNewExName(e.target.value)}
                className="sm:col-span-5 rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2 text-xs"
              />
              <select
                value={newExCat}
                onChange={(e) => setNewExCat(e.target.value as ExerciseCategory)}
                className="sm:col-span-3 rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-2.5 py-2 text-xs"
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
                className="sm:col-span-2 rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-2 py-2 text-xs"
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
                className="sm:col-span-2 rounded-lg bg-[#2563EB] px-3 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
              >
                Add
              </button>
            </form>
          </section>

          <section className="lg:col-span-5 rounded-xl border border-[#E2E8F0] bg-white p-5 space-y-3 self-start">
            <h2 className="text-base font-semibold text-[#0F172A]">Barbell plate calculator</h2>
            <p className="text-xs text-[#64748B]">Compute exact plate loading per side before your working sets.</p>
            <PlateCalculator initialWeightKg={100} barWeightKg={profile?.barWeightKg ?? 20} />
          </section>
        </div>
      )}

      {/* Create Template Modal */}
      <Modal
        open={templateModalOpen}
        onClose={() => setTemplateModalOpen(false)}
        title="Create workout template"
        subtitle="Build a reusable training split."
      >
        <form onSubmit={handleCreateTemplate} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#475569]">Template name</label>
            <input
              type="text"
              required
              placeholder="e.g. Heavy Pull + Grip"
              value={newTplName}
              onChange={(e) => setNewTplName(e.target.value)}
              className="w-full rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#475569]">Description</label>
            <input
              type="text"
              placeholder="Short focus description"
              value={newTplDesc}
              onChange={(e) => setNewTplDesc(e.target.value)}
              className="w-full rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#475569]">Select movements</label>
            <div className="max-h-48 space-y-1.5 overflow-y-auto rounded-lg border border-[#E2E8F0] p-2">
              {(exercises ?? []).map((ex) => {
                const checked = selectedTplExIds.includes(ex.id);
                return (
                  <label
                    key={ex.id}
                    className="flex cursor-pointer items-center justify-between rounded-md px-2.5 py-1.5 text-xs hover:bg-[#F6F8FA]"
                  >
                    <span className="font-medium text-[#0F172A]">{ex.name}</span>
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
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setTemplateModalOpen(false)}
              className="rounded-lg border border-[#E2E8F0] px-4 py-2 text-xs font-medium text-[#475569]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
            >
              Save template
            </button>
          </div>
        </form>
      </Modal>

      {/* Standalone Plate Calculator Modal */}
      <Modal
        open={plateModalOpen}
        onClose={() => setPlateModalOpen(false)}
        title="Olympic plate calculator"
        subtitle="Quick barbell breakdown per side."
      >
        <PlateCalculator initialWeightKg={100} barWeightKg={profile?.barWeightKg ?? 20} />
      </Modal>
    </div>
  );
};
