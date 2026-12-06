import Dexie, { type Table } from 'dexie';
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

export class CadenceDB extends Dexie {
  profile!: Table<UserProfile, string>;
  exercises!: Table<Exercise, string>;
  workoutTemplates!: Table<WorkoutTemplate, string>;
  workoutSessions!: Table<WorkoutSession, string>;
  tasks!: Table<TaskItem, string>;
  habits!: Table<Habit, string>;
  habitLogs!: Table<HabitLog, string>;
  nutritionLogs!: Table<NutritionLog, string>;
  quickFoods!: Table<QuickFood, string>;
  dailyMetrics!: Table<DailyMetric, string>;
  supplements!: Table<Supplement, string>;
  supplementLogs!: Table<SupplementLog, string>;

  constructor() {
    super('cadence_health_db');

    const schemaV1 = {
      profile: 'id',
      exercises: 'id, name, category, equipment',
      workoutTemplates: 'id, name',
      workoutSessions: 'id, dateKey, status, startedAt',
      tasks: 'id, status, priority, area, dueDateKey, createdAt',
      habits: 'id, category, active, order',
      habitLogs: 'id, habitId, dateKey, [habitId+dateKey]',
      nutritionLogs: 'id, dateKey, mealType, createdAt',
      quickFoods: 'id, name',
      dailyMetrics: 'dateKey',
      supplements: 'id, timing, active',
      supplementLogs: 'id, supplementId, dateKey, [supplementId+dateKey]',
    };

    this.version(1).stores(schemaV1);
    this.version(2).stores(schemaV1);
  }
}

export const db = new CadenceDB();
