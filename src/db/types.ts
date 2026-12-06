export type ExerciseCategory =
  | 'Chest'
  | 'Back'
  | 'Legs'
  | 'Shoulders'
  | 'Arms'
  | 'Core'
  | 'Conditioning';

export type EquipmentType = 'Barbell' | 'Dumbbell' | 'Bodyweight' | 'Machine' | 'Cable' | 'Cardio';

export interface UserProfile {
  id: 'user';
  name: string;
  calorieTarget: number;
  proteinTargetG: number;
  carbsTargetG: number;
  fatTargetG: number;
  waterTargetMl: number;
  targetWeightKg: number;
  barWeightKg: number;
  defaultRestSec: number;
  hasDemoData: boolean;
}

export interface Exercise {
  id: string;
  name: string;
  category: ExerciseCategory;
  equipment: EquipmentType;
  notes?: string;
}

export interface WorkoutTemplateExercise {
  exerciseId: string;
  exerciseName: string;
  targetSets: number;
  targetReps: string;
  defaultWeightKg?: number;
}

export interface WorkoutTemplate {
  id: string;
  name: string;
  description: string;
  exercises: WorkoutTemplateExercise[];
}

export interface WorkoutSetLog {
  id: string;
  weightKg: number;
  reps: number;
  rpe?: number;
  completed: boolean;
  isPR?: boolean;
}

export interface WorkoutExerciseLog {
  exerciseId: string;
  exerciseName: string;
  sets: WorkoutSetLog[];
}

export type WorkoutStatus = 'active' | 'completed';

export interface WorkoutSession {
  id: string;
  dateKey: string;
  templateId?: string;
  name: string;
  status: WorkoutStatus;
  startedAt: number;
  endedAt?: number;
  exercises: WorkoutExerciseLog[];
  notes?: string;
}

export type TaskStatus = 'inbox' | 'today' | 'upcoming' | 'done';
export type TaskPriority = 'low' | 'medium' | 'high';
export type TaskArea = 'Health' | 'Work' | 'Build' | 'Personal';

export interface TaskItem {
  id: string;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  area: TaskArea;
  dueDateKey?: string;
  estMinutes?: number;
  createdAt: number;
  completedAt?: number;
}

export type HabitCategory = 'Training' | 'Nutrition' | 'Focus' | 'Recovery';

export interface Habit {
  id: string;
  name: string;
  category: HabitCategory;
  active: boolean;
  order: number;
}

export interface HabitLog {
  id: string;
  habitId: string;
  dateKey: string;
  completed: boolean;
}

export type MealType = 'Breakfast' | 'Lunch' | 'Dinner' | 'Snack' | 'Pre/Post Workout';

export interface NutritionLog {
  id: string;
  dateKey: string;
  mealType: MealType;
  name: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  createdAt: number;
}

export interface QuickFood {
  id: string;
  name: string;
  mealType: MealType;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export interface DailyMetric {
  dateKey: string;
  weightKg?: number;
  waterMl: number;
  sleepHours?: number;
  energyScore?: number;
  isRestDay?: boolean;
  dailyNote?: string;
}

export type SupplementTiming = 'Morning' | 'Pre-Workout' | 'Post-Workout' | 'Night';

export interface Supplement {
  id: string;
  name: string;
  dosage: string;
  timing: SupplementTiming;
  active: boolean;
}

export interface SupplementLog {
  id: string;
  supplementId: string;
  dateKey: string;
  taken: boolean;
}
