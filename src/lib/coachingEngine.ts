import { differenceInCalendarDays, parseISO } from 'date-fns';
import type {
  BiologicalSex,
  DailyMetric,
  EquipmentType,
  Exercise,
  ExperienceLevel,
  FitnessGoal,
  MuscleGroup,
  NutritionLog,
  UserProfile,
  WorkoutSession,
  WorkoutTemplate,
} from '../db/types';
import {
  calculateEstimated1RM,
  calculateWeightTrend,
  calculateWorkoutVolume,
} from './calculations';
import { getOffsetDateKey } from './date';

export type ProgressionAction =
  | 'add_weight'
  | 'add_reps'
  | 'hold'
  | 'reduce_load'
  | 'deload'
  | 'autoregulate_deload'
  | 'baseline';

export interface ReadinessResult {
  score: number;
  tier: 'high' | 'moderate' | 'low';
  sleepHours?: number;
  energyScore?: number;
}

export interface AdaptiveTdeeResult {
  status: 'calibrating' | 'on_track' | 'adjust_recommended';
  confidence: 'low' | 'medium' | 'high';
  validIntakeDays: number;
  weighInCount: number;
  meanDailyIntakeKcal: number;
  weeklyTrendChangeKg: number;
  weeklyTrendChangePct: number;
  targetWeeklyChangeKg: number;
  priorTdeeKcal: number;
  estimatedTdeeKcal: number;
  recommendedCalories: number;
  calorieDeltaFromCurrent: number;
  recommendedMacros: {
    proteinG: number;
    carbsG: number;
    fatG: number;
    perMealProteinG: number;
  };
  rationale: string;
}

export interface ExerciseProgressionTarget {
  exerciseId: string;
  action: ProgressionAction;
  targetWeightKg: number;
  targetReps: number;
  targetSets: number;
  targetRpeCap: number;
  deltaLabel: string;
  reason: string;
  lastBest1RM: number;
  stallCount: number;
}

export interface WarmupRampStep {
  weightKg: number;
  reps: number;
  pctOfWorking: number;
  restSec: number;
  label: string;
}

export type VolumeZone = 'under_mev' | 'mav_optimal' | 'approaching_mrv' | 'over_mrv';

export interface MuscleVolumeRecovery {
  muscle: MuscleGroup;
  effectiveSets7d: number;
  directSets7d: number;
  synergistSets7d: number;
  landmarks: { mev: number; mavLow: number; mavHigh: number; mrv: number };
  zone: VolumeZone;
  recoveryPct: number;
  recoveryStatus: 'ready' | 'recovering' | 'fatigued';
  hoursSinceLastTrained: number | null;
}

export interface SessionDeltaComparison {
  prevSessionId: string;
  prevDateKey: string;
  prevSessionName: string;
  currVolumeKg: number;
  prevVolumeKg: number;
  volumeDeltaKg: number;
  volumeDeltaPct: number | null;
  strengthDeltaPct: number | null;
  exerciseDeltas: {
    exerciseId: string;
    exerciseName: string;
    currBest1RM: number;
    prevBest1RM: number;
    e1rmDeltaPct: number;
  }[];
}

export const ALL_MUSCLE_GROUPS: MuscleGroup[] = [
  'Chest',
  'Back',
  'Legs',
  'Shoulders',
  'Arms',
  'Core',
];

const BUILTIN_SYNERGISTS: Record<string, MuscleGroup[]> = {
  'ex-squat': ['Core'],
  'ex-bench': ['Shoulders', 'Arms'],
  'ex-deadlift': ['Legs', 'Core'],
  'ex-ohp': ['Arms', 'Core'],
  'ex-pullup': ['Arms'],
  'ex-row': ['Arms', 'Shoulders'],
  'ex-rdl': ['Back', 'Core'],
  'ex-incline-db': ['Shoulders', 'Arms'],
  'ex-dip': ['Shoulders', 'Arms'],
};

const AXIAL_IDS = new Set(['ex-squat', 'ex-deadlift', 'ex-ohp', 'ex-row', 'ex-rdl']);

const BASE_LANDMARKS: Record<
  MuscleGroup,
  { mev: number; mavLow: number; mavHigh: number; mrv: number; baseRecoveryH: number }
> = {
  Chest: { mev: 8, mavLow: 12, mavHigh: 18, mrv: 22, baseRecoveryH: 48 },
  Back: { mev: 10, mavLow: 14, mavHigh: 20, mrv: 25, baseRecoveryH: 56 },
  Legs: { mev: 8, mavLow: 12, mavHigh: 18, mrv: 22, baseRecoveryH: 64 },
  Shoulders: { mev: 8, mavLow: 12, mavHigh: 18, mrv: 22, baseRecoveryH: 40 },
  Arms: { mev: 6, mavLow: 10, mavHigh: 16, mrv: 20, baseRecoveryH: 36 },
  Core: { mev: 4, mavLow: 8, mavHigh: 14, mrv: 18, baseRecoveryH: 32 },
};

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

export function roundToStep(value: number, step = 2.5): number {
  return Math.round(value / step) * step;
}

export function defaultWeeklyRateForGoal(goal: FitnessGoal): number {
  switch (goal) {
    case 'cut':
      return -0.5;
    case 'lean_bulk':
      return 0.25;
    case 'strength_peak':
      return 0.12;
    case 'recomp':
    default:
      return 0;
  }
}

export function calculateBmrAndMacros(params: {
  weightKg: number;
  heightCm: number;
  age: number;
  sex: BiologicalSex;
  weeklySessions: number;
  goal: FitnessGoal;
  weeklyRatePct: number;
  targetWeightKg: number;
  overrideTdeeKcal?: number;
}): {
  bmr: number;
  priorTdeeKcal: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  perMealProteinG: number;
} {
  const s = params.sex === 'female' ? -161 : 5;
  const bmr = 10 * params.weightKg + 6.25 * params.heightCm - 5 * params.age + s;
  const af = params.weeklySessions >= 5 ? 1.65 : params.weeklySessions >= 3 ? 1.55 : 1.45;
  const priorTdeeKcal = Math.round((bmr * af) / 25) * 25;
  const tdee = params.overrideTdeeKcal ?? priorTdeeKcal;

  const targetDailyOffset = params.weightKg * params.weeklyRatePct * 11;
  const minCal = Math.max(params.sex === 'female' ? 1200 : 1500, Math.round(bmr * 1.05));
  const rawCalories = Math.max(minCal, tdee + targetDailyOffset);
  const calories = Math.round(rawCalories / 25) * 25;

  const wRef = Math.min(params.weightKg, params.targetWeightKg + 8);
  const proteinPerKg =
    params.goal === 'cut' || params.goal === 'recomp'
      ? 2.2
      : params.goal === 'strength_peak'
        ? 2.0
        : 1.9;
  const proteinG = Math.round(wRef * proteinPerKg);
  const fatG = Math.round(Math.max(0.7 * wRef, (0.22 * calories) / 9));
  const carbsG = Math.max(50, Math.round((calories - 4 * proteinG - 9 * fatG) / 4));

  return {
    bmr: Math.round(bmr),
    priorTdeeKcal,
    calories,
    proteinG,
    carbsG,
    fatG,
    perMealProteinG: Math.round(proteinG / 4),
  };
}

/**
 * Engine 1A: Composite Readiness Index (0-100) from sleep & subjective energy.
 */
export function calculateReadiness(
  todayMetric: DailyMetric | undefined,
  recentMetrics: DailyMetric[]
): ReadinessResult {
  let sleepHours = todayMetric?.sleepHours;
  if (sleepHours === undefined) {
    const recentSleeps = recentMetrics
      .filter((m): m is DailyMetric & { sleepHours: number } => typeof m.sleepHours === 'number')
      .slice(-3);
    if (recentSleeps.length > 0) {
      sleepHours =
        Math.round(
          (recentSleeps.reduce((sum, m) => sum + m.sleepHours, 0) / recentSleeps.length) * 10
        ) / 10;
    }
  }

  const sleepScore =
    sleepHours !== undefined ? clamp((sleepHours - 4.5) / 3.5, 0, 1) * 100 : 75;
  const energyScore = todayMetric?.energyScore;
  const energyNorm = energyScore !== undefined ? ((energyScore - 1) / 4) * 100 : 75;

  const score = Math.round(0.55 * energyNorm + 0.45 * sleepScore);
  const tier: ReadinessResult['tier'] =
    score >= 75 ? 'high' : score >= 50 ? 'moderate' : 'low';

  return { score, tier, sleepHours, energyScore };
}

/**
 * Engine 1B: MacroFactor-style Adaptive TDEE & Macro Coaching using 14-day
 * adherent intake vs. 7-day EMA bodyweight trend.
 */
export function calculateAdaptiveTdee(
  profile: UserProfile,
  nutritionLogs: NutritionLog[],
  dailyMetrics: DailyMetric[],
  completedSessions: WorkoutSession[],
  todayKey: string
): AdaptiveTdeeResult {
  const goal: FitnessGoal = profile.goal ?? 'cut';
  const weeklyRatePct = profile.weeklyRatePct ?? defaultWeeklyRateForGoal(goal);
  const sex: BiologicalSex = profile.sex ?? 'male';
  const age = profile.age ?? 25;
  const heightCm = profile.heightCm ?? 176;

  const weightEntries = dailyMetrics
    .filter((m): m is DailyMetric & { weightKg: number } => typeof m.weightKg === 'number' && m.weightKg > 0)
    .map((m) => ({ dateKey: m.dateKey, weightKg: m.weightKg }));

  const weightTrend = calculateWeightTrend(weightEntries);
  const latestTrendKg =
    weightTrend.length > 0 ? weightTrend[weightTrend.length - 1].trendKg : profile.targetWeightKg;

  const sevenDaysAgoKey = getOffsetDateKey(-7, parseISO(todayKey));
  const sessionsLast7d = completedSessions.filter(
    (s) => s.status === 'completed' && s.dateKey >= sevenDaysAgoKey && s.dateKey <= todayKey
  ).length;

  const baseline = calculateBmrAndMacros({
    weightKg: latestTrendKg,
    heightCm,
    age,
    sex,
    weeklySessions: sessionsLast7d,
    goal,
    weeklyRatePct,
    targetWeightKg: profile.targetWeightKg,
  });

  const windowStartKey = getOffsetDateKey(-14, parseISO(todayKey));
  const yesterdayKey = getOffsetDateKey(-1, parseISO(todayKey));

  // Aggregate historical daily intake (excluding today so partial day never biases TDEE)
  const intakeByDay = new Map<string, number>();
  for (const item of nutritionLogs) {
    if (item.dateKey >= windowStartKey && item.dateKey <= yesterdayKey) {
      intakeByDay.set(item.dateKey, (intakeByDay.get(item.dateKey) ?? 0) + item.calories);
    }
  }

  const minAdherentKcal = Math.max(800, 0.45 * profile.calorieTarget);
  const validIntakes = Array.from(intakeByDay.values()).filter((kcal) => kcal >= minAdherentKcal);
  const validIntakeDays = validIntakes.length;

  const windowTrendPoints = weightTrend.filter(
    (pt) => pt.dateKey >= windowStartKey && pt.dateKey <= todayKey
  );
  const weighInCount = windowTrendPoints.length;
  const spanDays =
    weighInCount >= 2
      ? differenceInCalendarDays(
          parseISO(windowTrendPoints[weighInCount - 1].dateKey),
          parseISO(windowTrendPoints[0].dateKey)
        )
      : 0;

  const meanDailyIntakeKcal =
    validIntakeDays > 0
      ? Math.round(validIntakes.reduce((sum, v) => sum + v, 0) / validIntakeDays)
      : profile.calorieTarget;

  const priorTdee = profile.estimatedTdeeKcal ?? baseline.priorTdeeKcal;

  if (validIntakeDays < 7 || weighInCount < 5 || spanDays < 10) {
    return {
      status: 'calibrating',
      confidence: 'low',
      validIntakeDays,
      weighInCount,
      meanDailyIntakeKcal,
      weeklyTrendChangeKg: 0,
      weeklyTrendChangePct: 0,
      targetWeeklyChangeKg: Math.round(((latestTrendKg * weeklyRatePct) / 100) * 100) / 100,
      priorTdeeKcal: baseline.priorTdeeKcal,
      estimatedTdeeKcal: priorTdee,
      recommendedCalories: profile.calorieTarget,
      calorieDeltaFromCurrent: 0,
      recommendedMacros: {
        proteinG: baseline.proteinG,
        carbsG: baseline.carbsG,
        fatG: baseline.fatG,
        perMealProteinG: baseline.perMealProteinG,
      },
      rationale: `Calibrating: ${validIntakeDays}/7 nutrition days and ${weighInCount}/5 weigh-ins over 14d.`,
    };
  }

  const emaStart = windowTrendPoints[0].trendKg;
  const emaEnd = windowTrendPoints[weighInCount - 1].trendKg;
  const deltaTrendKg = emaEnd - emaStart;
  const effectiveSpan = Math.max(7, spanDays);
  const dailyEnergyBalance = (deltaTrendKg * 7700) / effectiveSpan;
  const rawObservedTdee = clamp(meanDailyIntakeKcal - dailyEnergyBalance, 1200, 5500);

  const completeness = clamp(0.6 * (validIntakeDays / 14) + 0.4 * (weighInCount / 14), 0.4, 1.0);
  const lambda = 0.2 + 0.2 * completeness;
  const estimatedTdeeKcal =
    Math.round(((1 - lambda) * priorTdee + lambda * rawObservedTdee) / 10) * 10;

  const prescribed = calculateBmrAndMacros({
    weightKg: emaEnd,
    heightCm,
    age,
    sex,
    weeklySessions: sessionsLast7d,
    goal,
    weeklyRatePct,
    targetWeightKg: profile.targetWeightKg,
    overrideTdeeKcal: estimatedTdeeKcal,
  });

  // Cap single check-in calorie swing to +/- 150 kcal for physiological sustainability
  const minCal = Math.max(sex === 'female' ? 1200 : 1500, Math.round(baseline.bmr * 1.05));
  const clampedTarget = clamp(
    prescribed.calories,
    Math.max(minCal, profile.calorieTarget - 150),
    profile.calorieTarget + 150
  );
  const recommendedCalories = Math.round(clampedTarget / 25) * 25;
  const calorieDeltaFromCurrent = recommendedCalories - profile.calorieTarget;

  const weeklyTrendChangeKg = Math.round(((deltaTrendKg / effectiveSpan) * 7) * 100) / 100;
  const weeklyTrendChangePct = Math.round(((weeklyTrendChangeKg / emaEnd) * 100) * 100) / 100;
  const targetWeeklyChangeKg = Math.round(((emaEnd * weeklyRatePct) / 100) * 100) / 100;

  const status: AdaptiveTdeeResult['status'] =
    Math.abs(calorieDeltaFromCurrent) >= 50 ? 'adjust_recommended' : 'on_track';
  const confidence: AdaptiveTdeeResult['confidence'] =
    validIntakeDays >= 11 && weighInCount >= 10 ? 'high' : 'medium';

  const goalName =
    goal === 'cut'
      ? 'Cut'
      : goal === 'lean_bulk'
        ? 'Lean Bulk'
        : goal === 'strength_peak'
          ? 'Strength'
          : 'Recomp';

  const rationale =
    status === 'on_track'
      ? `${weeklyTrendChangePct > 0 ? '+' : ''}${weeklyTrendChangePct}%/wk trend aligns with ${goalName}.`
      : `Trend ${weeklyTrendChangePct > 0 ? '+' : ''}${weeklyTrendChangePct}%/wk vs ${weeklyRatePct}%/wk ${goalName} target.`;

  return {
    status,
    confidence,
    validIntakeDays,
    weighInCount,
    meanDailyIntakeKcal,
    weeklyTrendChangeKg,
    weeklyTrendChangePct,
    targetWeeklyChangeKg,
    priorTdeeKcal: baseline.priorTdeeKcal,
    estimatedTdeeKcal,
    recommendedCalories,
    calorieDeltaFromCurrent,
    recommendedMacros: {
      proteinG: prescribed.proteinG,
      carbsG: Math.max(
        50,
        Math.round((recommendedCalories - 4 * prescribed.proteinG - 9 * prescribed.fatG) / 4)
      ),
      fatG: prescribed.fatG,
      perMealProteinG: prescribed.perMealProteinG,
    },
    rationale,
  };
}

function parseRepRange(repSpec: string): { min: number; max: number } {
  const clean = repSpec.trim();
  const rangeMatch = clean.match(/^(\d+)\s*[-–]\s*(\d+)$/);
  if (rangeMatch) {
    const a = parseInt(rangeMatch[1], 10);
    const b = parseInt(rangeMatch[2], 10);
    return { min: Math.min(a, b), max: Math.max(a, b) };
  }
  const single = parseInt(clean, 10);
  if (Number.isFinite(single) && single > 0) {
    return { min: single, max: single };
  }
  return { min: 8, max: 10 };
}

function getLoadIncrementKg(
  exercise: Exercise,
  meanRpe: number,
  experienceLevel: ExperienceLevel,
  lastWeightKg: number
): number {
  if (lastWeightKg <= 0 && exercise.equipment === 'Bodyweight') return 0;
  if (exercise.equipment === 'Barbell') {
    if (
      (exercise.category === 'Legs' || exercise.id === 'ex-deadlift') &&
      meanRpe <= 7.5 &&
      experienceLevel === 'beginner'
    ) {
      return 5;
    }
    if (exercise.id === 'ex-ohp' && experienceLevel === 'advanced') {
      return 1.25;
    }
    return 2.5;
  }
  return 2.5;
}

/**
 * Engine 2: Auto-Regulated Double Progression + RPE + Readiness Coaching.
 */
export function calculateExerciseProgression(
  exercise: Exercise,
  targetRepsSpec: string,
  completedSessions: WorkoutSession[],
  readiness: ReadinessResult,
  profile: UserProfile,
  muscleZone?: VolumeZone,
  defaultSets = 3,
  fallbackWeightKg = 20
): ExerciseProgressionTarget {
  const repRange = parseRepRange(targetRepsSpec);
  const experience = profile.experienceLevel ?? 'intermediate';
  const isAxial = Boolean(exercise.isAxialCompound || AXIAL_IDS.has(exercise.id));

  // Gather prior sessions containing working sets for this exercise (newest first)
  const historyWithExercise = [...completedSessions]
    .filter((s) => s.status === 'completed' && s.sessionKind !== 'conditioning')
    .sort((a, b) => b.startedAt - a.startedAt)
    .map((s) => {
      const log = s.exercises.find((e) => e.exerciseId === exercise.id);
      if (!log) return null;
      const workingSets = log.sets.filter((st) => st.completed && st.setType !== 'warmup' && st.reps > 0);
      if (workingSets.length === 0) return null;
      const best1RM = workingSets.reduce(
        (m, st) => Math.max(m, calculateEstimated1RM(st.weightKg, st.reps)),
        0
      );
      return { session: s, workingSets, best1RM };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  if (historyWithExercise.length === 0) {
    return {
      exerciseId: exercise.id,
      action: 'baseline',
      targetWeightKg: fallbackWeightKg,
      targetReps: repRange.min,
      targetSets: Math.min(5, Math.max(2, defaultSets)),
      targetRpeCap: 8,
      deltaLabel: 'Baseline',
      reason: `Establish baseline @ ${fallbackWeightKg}kg × ${repRange.min}`,
      lastBest1RM: 0,
      stallCount: 0,
    };
  }

  const latest = historyWithExercise[0];
  const workingSets = latest.workingSets;
  const lastWeight = Math.max(...workingSets.map((s) => s.weightKg));
  const rpes = workingSets.map((s) => s.rpe).filter((r): r is number => typeof r === 'number');
  const meanRpe = rpes.length > 0 ? rpes.reduce((a, b) => a + b, 0) / rpes.length : 8.5;
  const repsList = workingSets.map((s) => s.reps);
  const meanReps = repsList.reduce((a, b) => a + b, 0) / repsList.length;
  const minAchieved = Math.min(...repsList);
  const allHitTop = repsList.every((r) => r >= repRange.max);

  // Count consecutive sessions without >= 0.5% e1RM progress
  let stallCount = 0;
  for (let i = 0; i < historyWithExercise.length - 1; i += 1) {
    const curr = historyWithExercise[i].best1RM;
    const prev = historyWithExercise[i + 1].best1RM;
    if (prev > 0 && (curr - prev) / prev < 0.005) {
      stallCount += 1;
    } else {
      break;
    }
  }

  const baseSets = clamp(Math.max(defaultSets, workingSets.length), 2, 5);
  const increment = getLoadIncrementKg(exercise, meanRpe, experience, lastWeight);

  // Rule 1: Systemic Low Readiness
  if (readiness.score < 45 || (readiness.sleepHours !== undefined && readiness.sleepHours < 5.5)) {
    if (isAxial && lastWeight > 0) {
      const reduced = Math.max(0, roundToStep(lastWeight * 0.95, 2.5));
      return {
        exerciseId: exercise.id,
        action: 'autoregulate_deload',
        targetWeightKg: reduced,
        targetReps: repRange.min,
        targetSets: Math.min(3, baseSets),
        targetRpeCap: 7.5,
        deltaLabel: '-5% Fatigue',
        reason: `Low readiness (${readiness.score}%) — trim axial CNS load`,
        lastBest1RM: latest.best1RM,
        stallCount,
      };
    }
    return {
      exerciseId: exercise.id,
      action: 'hold',
      targetWeightKg: lastWeight,
      targetReps: repRange.min,
      targetSets: baseSets,
      targetRpeCap: 8.0,
      deltaLabel: 'Cap RPE 8',
      reason: `Low readiness (${readiness.score}%) — hold load & leave 2 RIR`,
      lastBest1RM: latest.best1RM,
      stallCount,
    };
  }

  // Rule 2: Stall or Over-MRV Fatigue Deload (anti-junk-volume guardrail)
  if ((stallCount >= 3 && meanRpe >= 9.0) || muscleZone === 'over_mrv') {
    const deloadWeight = lastWeight > 0 ? Math.max(0, roundToStep(lastWeight * 0.9, 2.5)) : 0;
    return {
      exerciseId: exercise.id,
      action: 'deload',
      targetWeightKg: deloadWeight,
      targetReps: repRange.min,
      targetSets: Math.max(2, baseSets - 1),
      targetRpeCap: 7.0,
      deltaLabel: 'Deload -10%',
      reason:
        muscleZone === 'over_mrv'
          ? 'Muscle volume over MRV — pull back 1 set & 10% load'
          : '3-session high-RPE plateau — scheduled deload',
      lastBest1RM: latest.best1RM,
      stallCount,
    };
  }

  // Rule 3: Earned Load Progression
  if (allHitTop && meanRpe <= 8.5 && readiness.score >= 55) {
    if (increment > 0) {
      const nextWeight = Math.round((lastWeight + increment) * 100) / 100;
      return {
        exerciseId: exercise.id,
        action: 'add_weight',
        targetWeightKg: nextWeight,
        targetReps: repRange.min,
        targetSets: baseSets,
        targetRpeCap: 8.5,
        deltaLabel: `+${increment} kg`,
        reason: `Hit ${repRange.max} reps @ RPE ${meanRpe.toFixed(1)} — increase load`,
        lastBest1RM: latest.best1RM,
        stallCount,
      };
    }
    const nextReps = Math.max(...repsList) + 1;
    return {
      exerciseId: exercise.id,
      action: 'add_reps',
      targetWeightKg: lastWeight,
      targetReps: nextReps,
      targetSets: baseSets,
      targetRpeCap: 8.5,
      deltaLabel: '+1 rep',
      reason: `Bodyweight progression — target ${nextReps} reps`,
      lastBest1RM: latest.best1RM,
      stallCount,
    };
  }

  // Rule 4: Rep Progression within Double-Progression Window
  if (!allHitTop && minAchieved >= repRange.min && meanRpe <= 9.0) {
    const nextReps = Math.min(repRange.max, Math.round(meanReps) + 1);
    return {
      exerciseId: exercise.id,
      action: 'add_reps',
      targetWeightKg: lastWeight,
      targetReps: nextReps,
      targetSets: baseSets,
      targetRpeCap: 8.5,
      deltaLabel: `+1 rep`,
      reason: `Build volume toward ${repRange.max} reps @ ${lastWeight}kg`,
      lastBest1RM: latest.best1RM,
      stallCount,
    };
  }

  // Rule 5: Load Overshoot
  if (minAchieved < repRange.min - 1 && lastWeight > 0) {
    const trimmed = Math.max(0, roundToStep(lastWeight * 0.95, 2.5));
    return {
      exerciseId: exercise.id,
      action: 'reduce_load',
      targetWeightKg: trimmed,
      targetReps: repRange.min,
      targetSets: baseSets,
      targetRpeCap: 8.5,
      deltaLabel: '-5% load',
      reason: `Reps fell short (${minAchieved} vs ${repRange.min}) — reset to hit target`,
      lastBest1RM: latest.best1RM,
      stallCount,
    };
  }

  // Rule 6: Consolidate High-RPE Reps
  return {
    exerciseId: exercise.id,
    action: 'hold',
    targetWeightKg: lastWeight,
    targetReps: repRange.max,
    targetSets: baseSets,
    targetRpeCap: 8.5,
    deltaLabel: 'Hold load',
    reason: `Consolidate ${lastWeight}kg until RPE ≤ 8.5`,
    lastBest1RM: latest.best1RM,
    stallCount,
  };
}

/**
 * Engine 3: PAP Smart Warm-Up Ramp Generator.
 */
export function generateWarmupRamp(
  workingWeightKg: number,
  equipment: EquipmentType,
  barWeightKg = 20,
  targetReps = 8
): WarmupRampStep[] {
  if (workingWeightKg <= 0 || equipment === 'Bodyweight' || equipment === 'Cardio') {
    return [
      {
        weightKg: 0,
        reps: Math.max(5, Math.round(targetReps * 0.5)),
        pctOfWorking: 50,
        restSec: 45,
        label: 'Prep',
      },
    ];
  }

  const rawSteps: { pct: number; reps: number; restSec: number; label: string; fixedWeight?: number }[] =
    equipment === 'Barbell' && workingWeightKg > barWeightKg * 1.4
      ? [
          { pct: 0, reps: 10, restSec: 45, label: 'Empty bar', fixedWeight: barWeightKg },
          { pct: 50, reps: 6, restSec: 60, label: '50% Groove' },
          { pct: 70, reps: 3, restSec: 90, label: '70% Prime' },
          ...(workingWeightKg >= barWeightKg * 2.5
            ? [{ pct: 85, reps: 1, restSec: 120, label: '85% PAP' }]
            : []),
        ]
      : [
          { pct: 50, reps: 8, restSec: 45, label: '50% Prep' },
          { pct: 75, reps: 3, restSec: 60, label: '75% Prime' },
        ];

  const deduped: WarmupRampStep[] = [];
  for (const step of rawSteps) {
    const w =
      step.fixedWeight !== undefined
        ? step.fixedWeight
        : roundToStep((workingWeightKg * step.pct) / 100, 2.5);

    if (w >= workingWeightKg * 0.92) continue;
    const prev = deduped[deduped.length - 1];
    if (prev && w <= prev.weightKg) continue;

    deduped.push({
      weightKg: w,
      reps: step.reps,
      pctOfWorking: step.fixedWeight ? Math.round((w / workingWeightKg) * 100) : step.pct,
      restSec: step.restSec,
      label: step.label,
    });
  }

  return deduped;
}

/**
 * Engine 4: Weekly Effective Set Volume Landmarks (MEV/MAV/MRV) & Neuromuscular Recovery %.
 */
export function calculateMuscleVolumeAndRecovery(
  completedSessions: WorkoutSession[],
  exercises: Exercise[],
  profile: UserProfile,
  readinessScore: number,
  nowMs: number = Date.now()
): MuscleVolumeRecovery[] {
  const experience = profile.experienceLevel ?? 'intermediate';
  const goal = profile.goal ?? 'cut';
  const expScale = experience === 'beginner' ? 0.75 : experience === 'advanced' ? 1.15 : 1.0;

  const exMap = new Map(exercises.map((e) => [e.id, e]));
  const sevenDaysAgoMs = nowMs - 7 * 24 * 3600 * 1000;

  const directSets = new Map<MuscleGroup, number>();
  const synergistSets = new Map<MuscleGroup, number>();
  const lastHardSessionByMuscle = new Map<
    MuscleGroup,
    { endedAt: number; setsInSession: number; meanRpe: number }
  >();

  const recentStrengthSessions = completedSessions
    .filter(
      (s) =>
        s.status === 'completed' &&
        s.sessionKind !== 'conditioning' &&
        (s.endedAt ?? s.startedAt) >= sevenDaysAgoMs
    )
    .sort((a, b) => (a.endedAt ?? a.startedAt) - (b.endedAt ?? b.startedAt));

  for (const session of recentStrengthSessions) {
    const sessionMuscleSets = new Map<MuscleGroup, number>();
    const sessionMuscleRpes = new Map<MuscleGroup, number[]>();

    for (const exLog of session.exercises) {
      const def = exMap.get(exLog.exerciseId);
      const primary = def?.category;
      const secondary = def?.secondaryMuscles ?? BUILTIN_SYNERGISTS[exLog.exerciseId] ?? [];

      const hardSets = exLog.sets.filter(
        (st) => st.completed && st.setType !== 'warmup' && (st.rpe === undefined || st.rpe >= 6.5)
      );
      if (hardSets.length === 0) continue;

      const rpes = hardSets.map((s) => s.rpe ?? 8.0);

      if (primary && primary !== 'Conditioning') {
        directSets.set(primary, (directSets.get(primary) ?? 0) + hardSets.length);
        sessionMuscleSets.set(primary, (sessionMuscleSets.get(primary) ?? 0) + hardSets.length);
        sessionMuscleRpes.set(primary, [...(sessionMuscleRpes.get(primary) ?? []), ...rpes]);
      }

      for (const sec of secondary) {
        const credit = hardSets.length * 0.5;
        synergistSets.set(sec, (synergistSets.get(sec) ?? 0) + credit);
        sessionMuscleSets.set(sec, (sessionMuscleSets.get(sec) ?? 0) + credit);
        sessionMuscleRpes.set(sec, [...(sessionMuscleRpes.get(sec) ?? []), ...rpes]);
      }
    }

    const sessionTs = session.endedAt ?? session.startedAt;
    for (const [muscle, count] of sessionMuscleSets.entries()) {
      if (count < 1.0) continue;
      const rpes = sessionMuscleRpes.get(muscle) ?? [8.0];
      const meanRpe = rpes.reduce((a, b) => a + b, 0) / rpes.length;
      lastHardSessionByMuscle.set(muscle, {
        endedAt: sessionTs,
        setsInSession: count,
        meanRpe,
      });
    }
  }

  return ALL_MUSCLE_GROUPS.map((muscle) => {
    const base = BASE_LANDMARKS[muscle];
    const mev = Math.max(3, Math.round(base.mev * expScale));
    const mavLow = Math.max(mev + 2, Math.round(base.mavLow * expScale));
    const mavHighRaw = Math.round(base.mavHigh * expScale);
    const mrvRaw = Math.round(base.mrv * expScale);
    const mavHigh = goal === 'cut' ? Math.round(mavHighRaw * 0.9) : mavHighRaw;
    const mrv = goal === 'cut' ? Math.round(mrvRaw * 0.85) : mrvRaw;

    const direct = directSets.get(muscle) ?? 0;
    const synergist = synergistSets.get(muscle) ?? 0;
    const effective = Math.round((direct + synergist) * 2) / 2;

    const zone: VolumeZone =
      effective < mev
        ? 'under_mev'
        : effective <= mavHigh
          ? 'mav_optimal'
          : effective <= mrv
            ? 'approaching_mrv'
            : 'over_mrv';

    const last = lastHardSessionByMuscle.get(muscle);
    let recoveryPct = 100;
    let hoursSinceLastTrained: number | null = null;

    if (last) {
      hoursSinceLastTrained = Math.max(0, Math.round(((nowMs - last.endedAt) / 3600000) * 10) / 10);
      const doseMod = clamp(
        0.7 + 0.07 * last.setsInSession + 0.12 * (last.meanRpe - 8.0),
        0.7,
        1.45
      );
      const sysMod = clamp(1.15 - 0.003 * readinessScore, 0.85, 1.25);
      const reqHours = base.baseRecoveryH * doseMod * sysMod;

      if (hoursSinceLastTrained >= 1.2 * reqHours) {
        recoveryPct = 100;
      } else {
        recoveryPct = clamp(
          Math.round(100 * (1 - Math.exp((-3.0 * hoursSinceLastTrained) / reqHours))),
          15,
          100
        );
      }
    }

    const recoveryStatus: MuscleVolumeRecovery['recoveryStatus'] =
      recoveryPct >= 85 ? 'ready' : recoveryPct >= 55 ? 'recovering' : 'fatigued';

    return {
      muscle,
      effectiveSets7d: effective,
      directSets7d: direct,
      synergistSets7d: synergist,
      landmarks: { mev, mavLow, mavHigh, mrv },
      zone,
      recoveryPct,
      recoveryStatus,
      hoursSinceLastTrained,
    };
  });
}

/**
 * Engine 5: Session-over-Session % Volume & Composite Strength (e1RM) Delta.
 */
export function calculateSessionDelta(
  targetSession: WorkoutSession,
  completedSessions: WorkoutSession[]
): SessionDeltaComparison | null {
  if (targetSession.sessionKind === 'conditioning' || targetSession.exercises.length === 0) {
    return null;
  }

  const targetExIds = new Set(targetSession.exercises.map((e) => e.exerciseId));
  const candidates = completedSessions
    .filter(
      (s) =>
        s.id !== targetSession.id &&
        s.status === 'completed' &&
        s.sessionKind !== 'conditioning' &&
        s.startedAt < targetSession.startedAt
    )
    .sort((a, b) => b.startedAt - a.startedAt);

  const prev = candidates.find((c) => {
    if (targetSession.templateId && c.templateId === targetSession.templateId) return true;
    const overlap = c.exercises.filter((e) => targetExIds.has(e.exerciseId)).length;
    return targetExIds.size > 0 && overlap / targetExIds.size >= 0.5;
  });

  if (!prev) return null;

  const currVolumeKg = calculateWorkoutVolume(targetSession.exercises, false);
  const prevVolumeKg = calculateWorkoutVolume(prev.exercises, false);
  const volumeDeltaKg = currVolumeKg - prevVolumeKg;
  const volumeDeltaPct =
    prevVolumeKg > 0 ? Math.round(((volumeDeltaKg / prevVolumeKg) * 100) * 10) / 10 : null;

  const prevBestMap = new Map<string, number>();
  for (const ex of prev.exercises) {
    const best = ex.sets
      .filter((s) => s.completed && s.setType !== 'warmup')
      .reduce((m, s) => Math.max(m, calculateEstimated1RM(s.weightKg, s.reps)), 0);
    if (best > 0) prevBestMap.set(ex.exerciseId, best);
  }

  const exerciseDeltas: SessionDeltaComparison['exerciseDeltas'] = [];
  for (const ex of targetSession.exercises) {
    const prevBest = prevBestMap.get(ex.exerciseId);
    if (!prevBest) continue;
    const currBest = ex.sets
      .filter((s) => s.completed && s.setType !== 'warmup')
      .reduce((m, s) => Math.max(m, calculateEstimated1RM(s.weightKg, s.reps)), 0);
    if (currBest <= 0) continue;
    const pct = Math.round(((currBest - prevBest) / prevBest) * 1000) / 10;
    exerciseDeltas.push({
      exerciseId: ex.exerciseId,
      exerciseName: ex.exerciseName,
      currBest1RM: currBest,
      prevBest1RM: prevBest,
      e1rmDeltaPct: pct,
    });
  }

  const strengthDeltaPct =
    exerciseDeltas.length > 0
      ? Math.round(
          (exerciseDeltas.reduce((sum, d) => sum + d.e1rmDeltaPct, 0) / exerciseDeltas.length) * 10
        ) / 10
      : null;

  return {
    prevSessionId: prev.id,
    prevDateKey: prev.dateKey,
    prevSessionName: prev.name,
    currVolumeKg,
    prevVolumeKg,
    volumeDeltaKg,
    volumeDeltaPct,
    strengthDeltaPct,
    exerciseDeltas,
  };
}

export interface PrescribedExerciseBrief {
  exerciseId: string;
  exerciseName: string;
  targetSets: number;
  targetReps: number;
  targetWeightKg: number;
  deltaLabel: string;
  action: ProgressionAction;
  reason: string;
}

export interface DailyWorkoutPrescription {
  mode: 'strength' | 'conditioning_recovery';
  template: WorkoutTemplate | null;
  avgMuscleRecoveryPct: number;
  headline: string;
  rationale: string;
  exerciseTargets: PrescribedExerciseBrief[];
}

/**
 * Engine 6: Daily Coach Workout Prescription — ranks strength splits by
 * primary muscle neuromuscular recovery, MEV/MRV landmarks, and split recency,
 * falling back to Zone 2 Conditioning when readiness or recovery is low.
 */
export function prescribeTodayWorkout(params: {
  templates: WorkoutTemplate[];
  exercises: Exercise[];
  completedSessions: WorkoutSession[];
  muscleStats: MuscleVolumeRecovery[];
  readiness: ReadinessResult;
  profile: UserProfile;
  nowMs?: number;
}): DailyWorkoutPrescription {
  const { templates, exercises, completedSessions, muscleStats, readiness, profile } = params;
  const nowMs = params.nowMs ?? Date.now();
  const exMap = new Map(exercises.map((e) => [e.id, e]));
  const muscleMap = new Map(muscleStats.map((m) => [m.muscle, m]));

  const strengthTemplates = templates.filter((tpl) => {
    if (tpl.id === 'tpl-conditioning') return false;
    return tpl.exercises.some((tEx) => {
      const def = exMap.get(tEx.exerciseId);
      return def && def.category !== 'Conditioning';
    });
  });

  if (strengthTemplates.length === 0) {
    return {
      mode: 'conditioning_recovery',
      template: null,
      avgMuscleRecoveryPct: 100,
      headline: 'Active Recovery & Zone 2 Roadwork',
      rationale: 'Add a strength template or track an aerobic Zone 2 GPS run today.',
      exerciseTargets: [],
    };
  }

  const lastCompletedByTpl = new Map<string, number>();
  for (const s of completedSessions) {
    if (s.status !== 'completed' || !s.templateId) continue;
    const ts = s.endedAt ?? s.startedAt;
    const prev = lastCompletedByTpl.get(s.templateId) ?? 0;
    if (ts > prev) lastCompletedByTpl.set(s.templateId, ts);
  }

  const scored = strengthTemplates.map((tpl) => {
    const primaryMuscles = Array.from(
      new Set(
        tpl.exercises
          .map((e) => exMap.get(e.exerciseId)?.category)
          .filter((cat): cat is MuscleGroup => Boolean(cat && cat !== 'Conditioning'))
      )
    );

    const recoveries = primaryMuscles.map((m) => muscleMap.get(m)?.recoveryPct ?? 100);
    const avgRec =
      recoveries.length > 0
        ? Math.round(recoveries.reduce((sum, r) => sum + r, 0) / recoveries.length)
        : 100;

    let score = avgRec;
    for (const m of primaryMuscles) {
      const stat = muscleMap.get(m);
      if (!stat) continue;
      if (stat.zone === 'over_mrv') score -= 35;
      if (stat.recoveryStatus === 'fatigued') score -= 30;
      if (stat.zone === 'under_mev') score += 10;
    }

    const lastTplTs = lastCompletedByTpl.get(tpl.id);
    const hoursSinceTpl = lastTplTs ? Math.max(0, (nowMs - lastTplTs) / 3600000) : 168;
    score += Math.min(15, hoursSinceTpl / 12);

    return { tpl, primaryMuscles, avgRec, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const top = scored[0];

  const exerciseTargets: PrescribedExerciseBrief[] = top.tpl.exercises.map((tEx) => {
    const def = exMap.get(tEx.exerciseId);
    const muscleZone =
      def && def.category !== 'Conditioning' ? muscleMap.get(def.category)?.zone : undefined;

    const prog = def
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

    return {
      exerciseId: tEx.exerciseId,
      exerciseName: tEx.exerciseName,
      targetSets: prog?.targetSets ?? tEx.targetSets,
      targetReps: prog?.targetReps ?? (parseInt(tEx.targetReps, 10) || 8),
      targetWeightKg: prog?.targetWeightKg ?? tEx.defaultWeightKg ?? 20,
      deltaLabel: prog?.deltaLabel ?? 'Baseline',
      action: prog?.action ?? 'baseline',
      reason: prog?.reason ?? `Target ${tEx.targetSets} × ${tEx.targetReps}`,
    };
  });

  const allPrimaryFatigued =
    top.primaryMuscles.length > 0 &&
    top.primaryMuscles.every((m) => (muscleMap.get(m)?.recoveryPct ?? 100) < 60);

  if (readiness.score < 45 || allPrimaryFatigued) {
    const why =
      readiness.score < 45
        ? `Readiness ${readiness.score}% is low — favor 25–35 min Zone 2 GPS walk/run over heavy CNS stress.`
        : `Primary muscle groups average ${top.avgRec}% recovery — schedule Zone 2 conditioning before pushing ${top.tpl.name}.`;
    return {
      mode: 'conditioning_recovery',
      template: top.tpl,
      avgMuscleRecoveryPct: top.avgRec,
      headline: 'Active Recovery & Zone 2 Roadwork',
      rationale: why,
      exerciseTargets,
    };
  }

  const muscleSummary = top.primaryMuscles
    .slice(0, 2)
    .map((m) => `${m} ${muscleMap.get(m)?.recoveryPct ?? 100}%`)
    .join(' & ');

  return {
    mode: 'strength',
    template: top.tpl,
    avgMuscleRecoveryPct: top.avgRec,
    headline: top.tpl.name,
    rationale: `${muscleSummary || 'All groups'} recovered · Readiness ${readiness.score}%`,
    exerciseTargets,
  };
}

export interface GoalTrajectoryPoint {
  dateKey: string;
  label: string;
  actualTrendKg?: number;
  projectedKg?: number;
}

export interface GoalTrajectoryResult {
  startWeightKg: number;
  currentTrendKg: number;
  targetWeightKg: number;
  weeklyRatePct: number;
  targetWeeklyChangeKg: number;
  remainingKg: number;
  progressPct: number;
  estimatedWeeksLeft: number;
  projectedDateKey: string;
  projectionSeries: GoalTrajectoryPoint[];
}

/**
 * Engine 7: Goal Trajectory & Body-Weight Projection based on 7d EMA weight trend
 * and target weekly % rate.
 */
export function calculateGoalTrajectory(
  profile: UserProfile,
  dailyMetrics: DailyMetric[],
  todayKey: string
): GoalTrajectoryResult {
  const goal: FitnessGoal = profile.goal ?? 'cut';
  const weeklyRatePct = profile.weeklyRatePct ?? defaultWeeklyRateForGoal(goal);
  const weightEntries = dailyMetrics
    .filter(
      (m): m is DailyMetric & { weightKg: number } => typeof m.weightKg === 'number' && m.weightKg > 0
    )
    .map((m) => ({ dateKey: m.dateKey, weightKg: m.weightKg }));

  const trend = calculateWeightTrend(weightEntries);
  const startWeightKg = trend.length > 0 ? trend[0].trendKg : profile.targetWeightKg;
  const currentTrendKg = trend.length > 0 ? trend[trend.length - 1].trendKg : profile.targetWeightKg;
  const targetWeightKg = profile.targetWeightKg;

  const targetWeeklyChangeKg =
    Math.round(((currentTrendKg * weeklyRatePct) / 100) * 100) / 100;
  const remainingKg = Math.round((targetWeightKg - currentTrendKg) * 10) / 10;
  const absRemaining = Math.abs(remainingKg);

  const totalSpan = Math.abs(targetWeightKg - startWeightKg);
  let progressPct = 100;
  if (absRemaining > 0.2) {
    if (totalSpan > 0.2) {
      const covered = Math.abs(currentTrendKg - startWeightKg);
      const movingRightWay =
        (targetWeightKg < startWeightKg && currentTrendKg <= startWeightKg) ||
        (targetWeightKg > startWeightKg && currentTrendKg >= startWeightKg);
      progressPct = movingRightWay ? clamp(Math.round((covered / totalSpan) * 100), 5, 99) : 5;
    } else {
      progressPct = 50;
    }
  }

  const effectiveWeeklyStep =
    Math.abs(targetWeeklyChangeKg) >= 0.08
      ? Math.abs(targetWeeklyChangeKg)
      : absRemaining > 0.2
        ? 0.25
        : 0;
  const estimatedWeeksLeft =
    absRemaining <= 0.2 || effectiveWeeklyStep === 0
      ? 0
      : clamp(Math.round((absRemaining / effectiveWeeklyStep) * 10) / 10, 0, 52);

  const todayDate = parseISO(todayKey);
  const projectedDateKey = getOffsetDateKey(Math.round(estimatedWeeksLeft * 7), todayDate);

  const recentActual = trend.slice(-7);
  const projectionSeries: GoalTrajectoryPoint[] = recentActual.map((pt, idx) => ({
    dateKey: pt.dateKey,
    label: pt.dateKey.slice(5),
    actualTrendKg: pt.trendKg,
    projectedKg: idx === recentActual.length - 1 ? pt.trendKg : undefined,
  }));

  const dir = remainingKg < 0 ? -1 : remainingKg > 0 ? 1 : 0;
  const weeklyStepSigned =
    dir === 0 ? 0 : Math.abs(targetWeeklyChangeKg) >= 0.08 ? dir * Math.abs(targetWeeklyChangeKg) : dir * 0.25;

  for (let w = 1; w <= 5; w += 1) {
    const dk = getOffsetDateKey(w * 7, todayDate);
    let nextVal = currentTrendKg + weeklyStepSigned * w;
    if (dir < 0) nextVal = Math.max(targetWeightKg, nextVal);
    if (dir > 0) nextVal = Math.min(targetWeightKg, nextVal);
    projectionSeries.push({
      dateKey: dk,
      label: `+${w}w`,
      projectedKg: Math.round(nextVal * 10) / 10,
    });
  }

  return {
    startWeightKg,
    currentTrendKg,
    targetWeightKg,
    weeklyRatePct,
    targetWeeklyChangeKg,
    remainingKg,
    progressPct,
    estimatedWeeksLeft,
    projectedDateKey,
    projectionSeries,
  };
}
