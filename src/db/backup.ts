import { db } from './database';
import type {
  DailyMetric,
  Exercise,
  Habit,
  HabitLog,
  NutritionLog,
  QuickFood,
  Supplement,
  SupplementLog,
  TaskItem,
  UserProfile,
  WorkoutSession,
  WorkoutTemplate,
} from './types';
import { calculateWorkoutVolume } from '../lib/calculations';

export interface CadenceBackupPayload {
  app: 'cadence-health';
  schemaVersion: 1 | 2;
  exportedAt: string;
  tables: {
    profile: UserProfile[];
    exercises: Exercise[];
    workoutTemplates: WorkoutTemplate[];
    workoutSessions: WorkoutSession[];
    tasks: TaskItem[];
    habits: Habit[];
    habitLogs: HabitLog[];
    nutritionLogs: NutritionLog[];
    quickFoods: QuickFood[];
    dailyMetrics: DailyMetric[];
    supplements: Supplement[];
    supplementLogs: SupplementLog[];
  };
}

export async function createFullJsonBackup(): Promise<string> {
  const [
    profile,
    exercises,
    workoutTemplates,
    workoutSessions,
    tasks,
    habits,
    habitLogs,
    nutritionLogs,
    quickFoods,
    dailyMetrics,
    supplements,
    supplementLogs,
  ] = await Promise.all([
    db.profile.toArray(),
    db.exercises.toArray(),
    db.workoutTemplates.toArray(),
    db.workoutSessions.toArray(),
    db.tasks.toArray(),
    db.habits.toArray(),
    db.habitLogs.toArray(),
    db.nutritionLogs.toArray(),
    db.quickFoods.toArray(),
    db.dailyMetrics.toArray(),
    db.supplements.toArray(),
    db.supplementLogs.toArray(),
  ]);

  const payload: CadenceBackupPayload = {
    app: 'cadence-health',
    schemaVersion: 2,
    exportedAt: new Date().toISOString(),
    tables: {
      profile,
      exercises,
      workoutTemplates,
      workoutSessions,
      tasks,
      habits,
      habitLogs,
      nutritionLogs,
      quickFoods,
      dailyMetrics,
      supplements,
      supplementLogs,
    },
  };

  return JSON.stringify(payload, null, 2);
}

export async function restoreFromJsonBackup(rawJson: string): Promise<{ restoredRecords: number }> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Selected file is not valid JSON.');
  }

  const candidate = parsed as Partial<CadenceBackupPayload> | null;
  if (
    !candidate ||
    typeof candidate !== 'object' ||
    candidate.app !== 'cadence-health' ||
    (candidate.schemaVersion !== 1 && candidate.schemaVersion !== 2) ||
    !candidate.tables
  ) {
    throw new Error('Invalid Cadence backup schema. Expected schemaVersion 1 or 2.');
  }

  const t = candidate.tables;
  const requiredArrays: (keyof CadenceBackupPayload['tables'])[] = [
    'profile',
    'exercises',
    'workoutTemplates',
    'workoutSessions',
    'tasks',
    'habits',
    'habitLogs',
    'nutritionLogs',
    'quickFoods',
    'dailyMetrics',
    'supplements',
    'supplementLogs',
  ];

  for (const key of requiredArrays) {
    if (!Array.isArray(t[key])) {
      throw new Error(`Backup is missing table array "${key}".`);
    }
  }

  let restoredRecords = 0;

  await db.transaction(
    'rw',
    [
      db.profile,
      db.exercises,
      db.workoutTemplates,
      db.workoutSessions,
      db.tasks,
      db.habits,
      db.habitLogs,
      db.nutritionLogs,
      db.quickFoods,
      db.dailyMetrics,
      db.supplements,
      db.supplementLogs,
    ],
    async () => {
      await Promise.all([
        db.profile.clear(),
        db.exercises.clear(),
        db.workoutTemplates.clear(),
        db.workoutSessions.clear(),
        db.tasks.clear(),
        db.habits.clear(),
        db.habitLogs.clear(),
        db.nutritionLogs.clear(),
        db.quickFoods.clear(),
        db.dailyMetrics.clear(),
        db.supplements.clear(),
        db.supplementLogs.clear(),
      ]);

      await Promise.all([
        db.profile.bulkPut(t.profile),
        db.exercises.bulkPut(t.exercises),
        db.workoutTemplates.bulkPut(t.workoutTemplates),
        db.workoutSessions.bulkPut(t.workoutSessions),
        db.tasks.bulkPut(t.tasks),
        db.habits.bulkPut(t.habits),
        db.habitLogs.bulkPut(t.habitLogs),
        db.nutritionLogs.bulkPut(t.nutritionLogs),
        db.quickFoods.bulkPut(t.quickFoods),
        db.dailyMetrics.bulkPut(t.dailyMetrics),
        db.supplements.bulkPut(t.supplements),
        db.supplementLogs.bulkPut(t.supplementLogs),
      ]);

      restoredRecords = requiredArrays.reduce((sum, key) => sum + t[key].length, 0);
    }
  );

  return { restoredRecords };
}

function escapeCsvCell(value: string | number | boolean | undefined): string {
  if (value === undefined || value === null) return '';
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function createWorkoutsCsv(): Promise<string> {
  const sessions = await db.workoutSessions.orderBy('dateKey').toArray();
  const rows: string[] = [
    [
      'Date',
      'Session Name',
      'Kind',
      'Status',
      'Exercise',
      'Set #',
      'Set Type',
      'Weight (kg)',
      'Reps',
      'RPE',
      'Completed',
      'PR',
      'Session Volume (kg)',
    ].join(','),
  ];

  for (const session of sessions) {
    if (session.sessionKind === 'conditioning' && session.telemetry) {
      rows.push(
        [
          escapeCsvCell(session.dateKey),
          escapeCsvCell(session.name),
          escapeCsvCell('conditioning'),
          escapeCsvCell(session.status),
          escapeCsvCell(`${session.telemetry.distanceKm.toFixed(2)} km`),
          escapeCsvCell(1),
          escapeCsvCell('conditioning'),
          escapeCsvCell(0),
          escapeCsvCell(session.telemetry.durationSec),
          escapeCsvCell(''),
          escapeCsvCell(true),
          escapeCsvCell(false),
          escapeCsvCell(0),
        ].join(',')
      );
      continue;
    }

    const vol = calculateWorkoutVolume(session.exercises);
    for (const ex of session.exercises) {
      ex.sets.forEach((set, idx) => {
        rows.push(
          [
            escapeCsvCell(session.dateKey),
            escapeCsvCell(session.name),
            escapeCsvCell(session.sessionKind ?? 'strength'),
            escapeCsvCell(session.status),
            escapeCsvCell(ex.exerciseName),
            escapeCsvCell(idx + 1),
            escapeCsvCell(set.setType ?? 'working'),
            escapeCsvCell(set.weightKg),
            escapeCsvCell(set.reps),
            escapeCsvCell(set.rpe),
            escapeCsvCell(set.completed),
            escapeCsvCell(Boolean(set.isPR)),
            escapeCsvCell(vol),
          ].join(',')
        );
      });
    }
  }

  return rows.join('\n');
}

export async function createMetricsCsv(): Promise<string> {
  const metrics = await db.dailyMetrics.orderBy('dateKey').toArray();
  const nutrition = await db.nutritionLogs.toArray();
  const nutritionByDay = new Map<string, { calories: number; proteinG: number }>();

  for (const item of nutrition) {
    const prev = nutritionByDay.get(item.dateKey) ?? { calories: 0, proteinG: 0 };
    nutritionByDay.set(item.dateKey, {
      calories: prev.calories + item.calories,
      proteinG: prev.proteinG + item.proteinG,
    });
  }

  const rows: string[] = [
    ['Date', 'Weight (kg)', 'Water (ml)', 'Sleep (hrs)', 'Readiness (1-5)', 'RHR (bpm)', 'Rest Day', 'Calories', 'Protein (g)', 'Note'].join(','),
  ];

  for (const m of metrics) {
    const nut = nutritionByDay.get(m.dateKey) ?? { calories: 0, proteinG: 0 };
    rows.push(
      [
        escapeCsvCell(m.dateKey),
        escapeCsvCell(m.weightKg),
        escapeCsvCell(m.waterMl),
        escapeCsvCell(m.sleepHours),
        escapeCsvCell(m.energyScore),
        escapeCsvCell(m.restingHrBpm),
        escapeCsvCell(Boolean(m.isRestDay)),
        escapeCsvCell(nut.calories),
        escapeCsvCell(nut.proteinG),
        escapeCsvCell(m.dailyNote),
      ].join(',')
    );
  }

  return rows.join('\n');
}
