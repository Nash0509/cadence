import { db } from '../db/database';
import type { Exercise, UserProfile, WorkoutSession, WorkoutTemplate } from '../db/types';
import {
  calculateExerciseProgression,
  calculateMuscleVolumeAndRecovery,
  type ReadinessResult,
} from './coachingEngine';

export async function launchWorkoutFromTemplate(params: {
  template: WorkoutTemplate;
  exercises: Exercise[];
  completedSessions: WorkoutSession[];
  profile: UserProfile;
  readiness: ReadinessResult;
  todayKey: string;
}): Promise<string> {
  const { template, exercises, completedSessions, profile, readiness, todayKey } = params;

  const existingActive = (await db.workoutSessions.toArray()).find(
    (s) => s.status === 'active'
  );
  if (existingActive) {
    return existingActive.id;
  }

  const exMap = new Map(exercises.map((e) => [e.id, e]));
  const muscleStats = calculateMuscleVolumeAndRecovery(
    completedSessions,
    exercises,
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

  const newId = `ws-${Date.now()}`;
  await db.workoutSessions.add({
    id: newId,
    dateKey: todayKey,
    templateId: template.id,
    name: template.name,
    sessionKind: 'strength',
    status: 'active',
    startedAt: Date.now(),
    exercises: mappedExercises,
  });

  return newId;
}
