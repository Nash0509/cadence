import type { WorkoutExerciseLog } from '../db/types';

export interface WeightEntryInput {
  dateKey: string;
  weightKg: number;
}

export interface WeightTrendPoint {
  dateKey: string;
  weightKg: number;
  trendKg: number;
}

export interface PlateAllocation {
  weightKg: number;
  countPerSide: number;
}

export interface PlateBreakdownResult {
  perSide: PlateAllocation[];
  achievableWeightKg: number;
  remainderKg: number;
}

export interface DailyScoreInput {
  todayTasksDone: number;
  todayTasksTotal: number;
  habitsDone: number;
  habitsTotal: number;
  hasCompletedWorkout: boolean;
  hasActiveWorkout: boolean;
  isRestDay: boolean;
  calories: number;
  calorieTarget: number;
  proteinG: number;
  proteinTargetG: number;
  mealsLogged: number;
  waterMl: number;
  waterTargetMl: number;
  supplementsDone: number;
  supplementsTotal: number;
}

export interface DailyScoreBreakdown {
  total: number;
  execution: number;
  training: number;
  nutrition: number;
  hydrationStack: number;
}

const STANDARD_PLATES_KG = [25, 20, 15, 10, 5, 2.5, 1.25] as const;

/**
 * Epley estimated 1RM formula: weight * (1 + reps / 30).
 */
export function calculateEstimated1RM(weightKg: number, reps: number): number {
  if (weightKg <= 0 || reps <= 0) return 0;
  if (reps === 1) return Math.round(weightKg * 10) / 10;
  return Math.round(weightKg * (1 + reps / 30) * 10) / 10;
}

/**
 * Computes completed set tonnage (weightKg * reps), excluding warm-up sets by default
 * so warm-up prep never inflates working tonnage.
 */
export function calculateWorkoutVolume(
  exercises: WorkoutExerciseLog[],
  includeWarmups = false
): number {
  let volume = 0;
  for (const exercise of exercises) {
    for (const set of exercise.sets) {
      if (!includeWarmups && set.setType === 'warmup') continue;
      if (set.completed && set.weightKg > 0 && set.reps > 0) {
        volume += set.weightKg * set.reps;
      }
    }
  }
  return Math.round(volume);
}

/**
 * 7-day Exponential Moving Average (alpha = 2 / (7 + 1) = 0.25) sorted ascending by dateKey.
 */
export function calculateWeightTrend(entries: WeightEntryInput[]): WeightTrendPoint[] {
  if (entries.length === 0) return [];
  const sorted = [...entries].sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  const alpha = 2 / (7 + 1);
  const result: WeightTrendPoint[] = [];

  for (let i = 0; i < sorted.length; i += 1) {
    const { dateKey, weightKg } = sorted[i];
    const trendKg =
      i === 0
        ? Math.round(weightKg * 100) / 100
        : Math.round((alpha * weightKg + (1 - alpha) * result[i - 1].trendKg) * 100) / 100;
    result.push({ dateKey, weightKg, trendKg });
  }

  return result;
}

/**
 * Greedy Olympic barbell plate loader for each side of the bar.
 */
export function calculatePlateBreakdown(
  targetWeightKg: number,
  barWeightKg = 20
): PlateBreakdownResult {
  if (targetWeightKg <= barWeightKg) {
    return {
      perSide: [],
      achievableWeightKg: barWeightKg,
      remainderKg: 0,
    };
  }

  let remainingPerSide = (targetWeightKg - barWeightKg) / 2;
  const perSide: PlateAllocation[] = [];

  for (const plate of STANDARD_PLATES_KG) {
    if (remainingPerSide >= plate - 1e-6) {
      const count = Math.floor((remainingPerSide + 1e-6) / plate);
      if (count > 0) {
        perSide.push({ weightKg: plate, countPerSide: count });
        remainingPerSide = Math.round((remainingPerSide - count * plate) * 1000) / 1000;
      }
    }
  }

  const loadedPerSide = perSide.reduce((sum, p) => sum + p.weightKg * p.countPerSide, 0);
  const achievableWeightKg = Math.round((barWeightKg + loadedPerSide * 2) * 100) / 100;
  const remainderKg = Math.round((targetWeightKg - achievableWeightKg) * 100) / 100;

  return {
    perSide,
    achievableWeightKg,
    remainderKg,
  };
}

/**
 * Calculates Daily Execution Score (0-100) across Execution (35), Training (30),
 * Nutrition (25), and Hydration & Stack (10).
 */
export function calculateDailyScore(input: DailyScoreInput): DailyScoreBreakdown {
  const execTotal = input.todayTasksTotal + input.habitsTotal;
  const execDone = input.todayTasksDone + input.habitsDone;
  const execution = execTotal > 0 ? (execDone / execTotal) * 35 : 0;

  let training = 0;
  if (input.hasCompletedWorkout || input.isRestDay) {
    training = 30;
  } else if (input.hasActiveWorkout) {
    training = 15;
  }

  const proteinRatio =
    input.proteinTargetG > 0 ? Math.min(1, Math.max(0, input.proteinG / input.proteinTargetG)) : 0;
  const proteinScore = proteinRatio * 15;

  let calorieScore = 0;
  if (input.mealsLogged > 0 && input.calorieTarget > 0) {
    const deviationRatio = Math.abs(input.calories - input.calorieTarget) / input.calorieTarget;
    calorieScore = Math.max(0, 1 - deviationRatio) * 10;
  }
  const nutrition = proteinScore + calorieScore;

  const waterRatio =
    input.waterTargetMl > 0 ? Math.min(1, Math.max(0, input.waterMl / input.waterTargetMl)) : 0;

  let hydrationStack = 0;
  if (input.supplementsTotal > 0) {
    const suppRatio = Math.min(1, Math.max(0, input.supplementsDone / input.supplementsTotal));
    hydrationStack = waterRatio * 5 + suppRatio * 5;
  } else {
    hydrationStack = waterRatio * 10;
  }

  const total = Math.min(100, Math.max(0, Math.round(execution + training + nutrition + hydrationStack)));

  return {
    total,
    execution: Math.round(execution),
    training: Math.round(training),
    nutrition: Math.round(nutrition),
    hydrationStack: Math.round(hydrationStack),
  };
}
