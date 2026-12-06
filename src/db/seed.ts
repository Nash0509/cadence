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
import { getOffsetDateKey, toDateKey } from '../lib/date';

const DEFAULT_PROFILE: UserProfile = {
  id: 'user',
  name: 'Nash',
  calorieTarget: 2550,
  proteinTargetG: 175,
  carbsTargetG: 260,
  fatTargetG: 80,
  waterTargetMl: 3500,
  targetWeightKg: 76.0,
  barWeightKg: 20,
  defaultRestSec: 120,
  hasDemoData: true,
  goal: 'cut',
  weeklyRatePct: -0.5,
  experienceLevel: 'intermediate',
  sex: 'male',
  age: 25,
  heightCm: 176,
  estimatedTdeeKcal: 2950,
  onboardingComplete: true,
  shakeToRestEnabled: false,
};

export const STARTER_EXERCISES: Exercise[] = [
  { id: 'ex-squat', name: 'Back Squat', category: 'Legs', secondaryMuscles: ['Core'], equipment: 'Barbell', isAxialCompound: true },
  { id: 'ex-bench', name: 'Barbell Bench Press', category: 'Chest', secondaryMuscles: ['Shoulders', 'Arms'], equipment: 'Barbell' },
  { id: 'ex-deadlift', name: 'Conventional Deadlift', category: 'Back', secondaryMuscles: ['Legs', 'Core'], equipment: 'Barbell', isAxialCompound: true },
  { id: 'ex-ohp', name: 'Overhead Press', category: 'Shoulders', secondaryMuscles: ['Arms', 'Core'], equipment: 'Barbell', isAxialCompound: true },
  { id: 'ex-pullup', name: 'Weighted Pull-Up', category: 'Back', secondaryMuscles: ['Arms'], equipment: 'Bodyweight' },
  { id: 'ex-row', name: 'Barbell Row', category: 'Back', secondaryMuscles: ['Arms', 'Shoulders'], equipment: 'Barbell', isAxialCompound: true },
  { id: 'ex-rdl', name: 'Romanian Deadlift', category: 'Legs', secondaryMuscles: ['Back', 'Core'], equipment: 'Barbell', isAxialCompound: true },
  { id: 'ex-incline-db', name: 'Incline DB Press', category: 'Chest', secondaryMuscles: ['Shoulders', 'Arms'], equipment: 'Dumbbell' },
  { id: 'ex-dip', name: 'Weighted Dip', category: 'Chest', secondaryMuscles: ['Shoulders', 'Arms'], equipment: 'Bodyweight' },
  { id: 'ex-lat-raise', name: 'Dumbbell Lateral Raise', category: 'Shoulders', equipment: 'Dumbbell' },
  { id: 'ex-curl', name: 'Incline Dumbbell Curl', category: 'Arms', equipment: 'Dumbbell' },
  { id: 'ex-pushdown', name: 'Rope Triceps Pushdown', category: 'Arms', equipment: 'Cable' },
  { id: 'ex-leg-raise', name: 'Hanging Leg Raise', category: 'Core', equipment: 'Bodyweight' },
  { id: 'ex-run', name: '5km Tempo Run', category: 'Conditioning', equipment: 'Cardio' },
  { id: 'ex-sled', name: 'Wrestling Conditioning Circuit', category: 'Conditioning', secondaryMuscles: ['Legs', 'Core'], equipment: 'Bodyweight' },
];

export const STARTER_TEMPLATES: WorkoutTemplate[] = [
  {
    id: 'tpl-upper-heavy',
    name: 'Upper Strength (Heavy)',
    description: 'Primary horizontal push/pull & overhead strength progression.',
    exercises: [
      { exerciseId: 'ex-bench', exerciseName: 'Barbell Bench Press', targetSets: 4, targetReps: '5', defaultWeightKg: 90 },
      { exerciseId: 'ex-row', exerciseName: 'Barbell Row', targetSets: 4, targetReps: '6-8', defaultWeightKg: 82.5 },
      { exerciseId: 'ex-ohp', exerciseName: 'Overhead Press', targetSets: 3, targetReps: '6', defaultWeightKg: 57.5 },
      { exerciseId: 'ex-pullup', exerciseName: 'Weighted Pull-Up', targetSets: 3, targetReps: '6-8', defaultWeightKg: 15 },
    ],
  },
  {
    id: 'tpl-lower-power',
    name: 'Lower Power (Squat / Hinge)',
    description: 'Heavy squat & posterior chain hinge work with core stability.',
    exercises: [
      { exerciseId: 'ex-squat', exerciseName: 'Back Squat', targetSets: 4, targetReps: '5', defaultWeightKg: 120 },
      { exerciseId: 'ex-rdl', exerciseName: 'Romanian Deadlift', targetSets: 3, targetReps: '8', defaultWeightKg: 100 },
      { exerciseId: 'ex-deadlift', exerciseName: 'Conventional Deadlift', targetSets: 3, targetReps: '3-5', defaultWeightKg: 150 },
      { exerciseId: 'ex-leg-raise', exerciseName: 'Hanging Leg Raise', targetSets: 3, targetReps: '12', defaultWeightKg: 0 },
    ],
  },
  {
    id: 'tpl-hypertrophy',
    name: 'Push / Pull Hypertrophy',
    description: 'Moderate-load volume for chest, back, shoulders, and arms.',
    exercises: [
      { exerciseId: 'ex-incline-db', exerciseName: 'Incline DB Press', targetSets: 4, targetReps: '8-10', defaultWeightKg: 32.5 },
      { exerciseId: 'ex-pullup', exerciseName: 'Weighted Pull-Up', targetSets: 3, targetReps: '8', defaultWeightKg: 10 },
      { exerciseId: 'ex-lat-raise', exerciseName: 'Dumbbell Lateral Raise', targetSets: 4, targetReps: '12-15', defaultWeightKg: 12.5 },
      { exerciseId: 'ex-curl', exerciseName: 'Incline Dumbbell Curl', targetSets: 3, targetReps: '10-12', defaultWeightKg: 15 },
      { exerciseId: 'ex-pushdown', exerciseName: 'Rope Triceps Pushdown', targetSets: 3, targetReps: '12', defaultWeightKg: 25 },
    ],
  },
  {
    id: 'tpl-conditioning',
    name: 'Athletic Conditioning & Core',
    description: 'High-output work capacity, roadwork, and grappling endurance.',
    exercises: [
      { exerciseId: 'ex-run', exerciseName: '5km Tempo Run', targetSets: 1, targetReps: '1', defaultWeightKg: 0 },
      { exerciseId: 'ex-sled', exerciseName: 'Wrestling Conditioning Circuit', targetSets: 4, targetReps: '1', defaultWeightKg: 20 },
      { exerciseId: 'ex-leg-raise', exerciseName: 'Hanging Leg Raise', targetSets: 4, targetReps: '15', defaultWeightKg: 0 },
    ],
  },
];

export const STARTER_QUICK_FOODS: QuickFood[] = [
  { id: 'qf-whey', name: 'Whey Isolate (1.5 scoops)', mealType: 'Pre/Post Workout', calories: 180, proteinG: 38, carbsG: 3, fatG: 1 },
  { id: 'qf-eggs', name: '4 Whole Eggs + 2 Toast', mealType: 'Breakfast', calories: 470, proteinG: 31, carbsG: 34, fatG: 23 },
  { id: 'qf-chicken', name: 'Chicken Breast 200g + Rice', mealType: 'Lunch', calories: 580, proteinG: 52, carbsG: 65, fatG: 9 },
  { id: 'qf-oats', name: 'Greek Yogurt + Oats + Berries', mealType: 'Breakfast', calories: 410, proteinG: 30, carbsG: 54, fatG: 7 },
  { id: 'qf-paneer', name: 'Paneer 150g Stir Fry + Roti', mealType: 'Dinner', calories: 610, proteinG: 34, carbsG: 48, fatG: 30 },
  { id: 'qf-banana-pb', name: 'Banana + Peanut Butter (2 tbsp)', mealType: 'Snack', calories: 295, proteinG: 9, carbsG: 33, fatG: 16 },
  { id: 'qf-soya', name: 'Soya Chunks 60g + Bowl', mealType: 'Dinner', calories: 340, proteinG: 32, carbsG: 38, fatG: 4 },
  { id: 'qf-coffee', name: 'Black Coffee + Creatine', mealType: 'Pre/Post Workout', calories: 5, proteinG: 0, carbsG: 1, fatG: 0 },
];

export const STARTER_HABITS: Habit[] = [
  { id: 'hab-train', name: 'Strength or Conditioning', category: 'Training', active: true, order: 1 },
  { id: 'hab-protein', name: 'Hit 175g Protein', category: 'Nutrition', active: true, order: 2 },
  { id: 'hab-deepwork', name: 'Deep Work Block (90m)', category: 'Focus', active: true, order: 3 },
  { id: 'hab-steps', name: '8,000+ Daily Steps', category: 'Training', active: true, order: 4 },
  { id: 'hab-sleep', name: '7.5h+ Quality Sleep', category: 'Recovery', active: true, order: 5 },
];

export const STARTER_SUPPLEMENTS: Supplement[] = [
  { id: 'sup-creatine', name: 'Creatine Monohydrate', dosage: '5 g', timing: 'Post-Workout', active: true },
  { id: 'sup-whey', name: 'Whey Isolate', dosage: '38 g protein', timing: 'Post-Workout', active: true },
  { id: 'sup-omega3', name: 'Omega-3 Fish Oil', dosage: '2000 mg', timing: 'Morning', active: true },
  { id: 'sup-vitd', name: 'Vitamin D3 + K2', dosage: '2000 IU', timing: 'Morning', active: true },
];

export function buildDemoConditioningSession(now: Date): WorkoutSession {
  const ts = (d: number, hour = 7) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() - d, hour, 0, 0).getTime();
  const baseTs = ts(3, 7);
  const route = [
    { lat: 26.4499, lng: 80.3319, ts: baseTs, accuracyM: 6 },
    { lat: 26.4534, lng: 80.3352, ts: baseTs + 260000, accuracyM: 5 },
    { lat: 26.4572, lng: 80.3385, ts: baseTs + 540000, accuracyM: 6 },
    { lat: 26.4586, lng: 80.3341, ts: baseTs + 820000, accuracyM: 5 },
    { lat: 26.4551, lng: 80.3298, ts: baseTs + 1100000, accuracyM: 6 },
    { lat: 26.4512, lng: 80.3306, ts: baseTs + 1380000, accuracyM: 5 },
    { lat: 26.4499, lng: 80.3319, ts: baseTs + 1500000, accuracyM: 6 },
  ];

  return {
    id: 'ws-demo-run-3',
    dateKey: getOffsetDateKey(-3, now),
    name: '5km Tempo Roadwork',
    sessionKind: 'conditioning',
    status: 'completed',
    startedAt: baseTs,
    endedAt: baseTs + 1500000,
    exercises: [],
    telemetry: {
      activityType: 'run',
      distanceKm: 5.04,
      durationSec: 1500,
      avgPaceSecPerKm: 298,
      caloriesEst: 407,
      steps: 4410,
      avgCadenceSpm: 176,
      route,
      splits: [
        { kmIndex: 1, paceSecPerKm: 304 },
        { kmIndex: 2, paceSecPerKm: 298 },
        { kmIndex: 3, paceSecPerKm: 295 },
        { kmIndex: 4, paceSecPerKm: 299 },
        { kmIndex: 5, paceSecPerKm: 294 },
      ],
    },
  };
}

function buildDemoSessions(now: Date): WorkoutSession[] {
  const daysAgo = (d: number) => getOffsetDateKey(-d, now);
  const ts = (d: number, hour = 18) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() - d, hour, 0, 0).getTime();

  return [
    {
      id: 'ws-demo-12',
      dateKey: daysAgo(12),
      templateId: 'tpl-upper-heavy',
      name: 'Upper Strength (Heavy)',
      sessionKind: 'strength',
      status: 'completed',
      startedAt: ts(12, 18),
      endedAt: ts(12, 19) + 15 * 60 * 1000,
      exercises: [
        {
          exerciseId: 'ex-bench',
          exerciseName: 'Barbell Bench Press',
          sets: [
            { id: 's1', weightKg: 82.5, reps: 5, rpe: 8, setType: 'working', completed: true },
            { id: 's2', weightKg: 82.5, reps: 5, rpe: 8.5, setType: 'working', completed: true },
            { id: 's3', weightKg: 82.5, reps: 5, rpe: 8.5, setType: 'working', completed: true },
          ],
        },
        {
          exerciseId: 'ex-row',
          exerciseName: 'Barbell Row',
          sets: [
            { id: 'r1', weightKg: 77.5, reps: 8, rpe: 8, setType: 'working', completed: true },
            { id: 'r2', weightKg: 77.5, reps: 8, rpe: 8.5, setType: 'working', completed: true },
            { id: 'r3', weightKg: 77.5, reps: 8, rpe: 8.5, setType: 'working', completed: true },
          ],
        },
        {
          exerciseId: 'ex-ohp',
          exerciseName: 'Overhead Press',
          sets: [
            { id: 'o1', weightKg: 52.5, reps: 6, rpe: 8, setType: 'working', completed: true },
            { id: 'o2', weightKg: 52.5, reps: 6, rpe: 8.5, setType: 'working', completed: true },
          ],
        },
      ],
    },
    {
      id: 'ws-demo-10',
      dateKey: daysAgo(10),
      templateId: 'tpl-lower-power',
      name: 'Lower Power (Squat / Hinge)',
      sessionKind: 'strength',
      status: 'completed',
      startedAt: ts(10, 18),
      endedAt: ts(10, 19) + 20 * 60 * 1000,
      exercises: [
        {
          exerciseId: 'ex-squat',
          exerciseName: 'Back Squat',
          sets: [
            { id: 'sq1', weightKg: 112.5, reps: 5, rpe: 8, setType: 'working', completed: true },
            { id: 'sq2', weightKg: 112.5, reps: 5, rpe: 8.5, setType: 'working', completed: true },
            { id: 'sq3', weightKg: 112.5, reps: 5, rpe: 8.5, setType: 'working', completed: true },
          ],
        },
        {
          exerciseId: 'ex-deadlift',
          exerciseName: 'Conventional Deadlift',
          sets: [
            { id: 'dl1', weightKg: 140, reps: 4, rpe: 8.5, setType: 'working', completed: true },
            { id: 'dl2', weightKg: 140, reps: 4, rpe: 9, setType: 'working', completed: true },
          ],
        },
      ],
    },
    {
      id: 'ws-demo-8',
      dateKey: daysAgo(8),
      templateId: 'tpl-upper-heavy',
      name: 'Upper Strength (Heavy)',
      sessionKind: 'strength',
      status: 'completed',
      startedAt: ts(8, 18),
      endedAt: ts(8, 19) + 10 * 60 * 1000,
      exercises: [
        {
          exerciseId: 'ex-bench',
          exerciseName: 'Barbell Bench Press',
          sets: [
            { id: 'b21', weightKg: 85, reps: 5, rpe: 8, setType: 'working', completed: true },
            { id: 'b22', weightKg: 85, reps: 5, rpe: 8.5, setType: 'working', completed: true },
            { id: 'b23', weightKg: 85, reps: 5, rpe: 9, setType: 'working', completed: true },
            { id: 'b24', weightKg: 85, reps: 4, rpe: 9.5, setType: 'working', completed: true },
          ],
        },
        {
          exerciseId: 'ex-pullup',
          exerciseName: 'Weighted Pull-Up',
          sets: [
            { id: 'p21', weightKg: 12.5, reps: 7, rpe: 8, setType: 'working', completed: true },
            { id: 'p22', weightKg: 12.5, reps: 7, rpe: 8.5, setType: 'working', completed: true },
            { id: 'p23', weightKg: 12.5, reps: 6, rpe: 9, setType: 'working', completed: true },
          ],
        },
      ],
    },
    {
      id: 'ws-demo-6',
      dateKey: daysAgo(6),
      templateId: 'tpl-lower-power',
      name: 'Lower Power (Squat / Hinge)',
      sessionKind: 'strength',
      status: 'completed',
      startedAt: ts(6, 18),
      endedAt: ts(6, 19) + 18 * 60 * 1000,
      exercises: [
        {
          exerciseId: 'ex-squat',
          exerciseName: 'Back Squat',
          sets: [
            { id: 'sq21', weightKg: 117.5, reps: 5, rpe: 8, setType: 'working', completed: true },
            { id: 'sq22', weightKg: 117.5, reps: 5, rpe: 8.5, setType: 'working', completed: true },
            { id: 'sq23', weightKg: 117.5, reps: 5, rpe: 9, setType: 'working', completed: true },
          ],
        },
        {
          exerciseId: 'ex-rdl',
          exerciseName: 'Romanian Deadlift',
          sets: [
            { id: 'rd21', weightKg: 95, reps: 8, rpe: 8, setType: 'working', completed: true },
            { id: 'rd22', weightKg: 95, reps: 8, rpe: 8.5, setType: 'working', completed: true },
            { id: 'rd23', weightKg: 95, reps: 8, rpe: 8.5, setType: 'working', completed: true },
          ],
        },
      ],
    },
    {
      id: 'ws-demo-4',
      dateKey: daysAgo(4),
      templateId: 'tpl-upper-heavy',
      name: 'Upper Strength (Heavy)',
      sessionKind: 'strength',
      status: 'completed',
      startedAt: ts(4, 18),
      endedAt: ts(4, 19) + 12 * 60 * 1000,
      exercises: [
        {
          exerciseId: 'ex-bench',
          exerciseName: 'Barbell Bench Press',
          sets: [
            { id: 'b31', weightKg: 87.5, reps: 5, rpe: 8, setType: 'working', completed: true },
            { id: 'b32', weightKg: 87.5, reps: 5, rpe: 8, setType: 'working', completed: true },
            { id: 'b33', weightKg: 87.5, reps: 5, rpe: 8.5, setType: 'working', completed: true },
            { id: 'b34', weightKg: 87.5, reps: 5, rpe: 8.5, setType: 'working', completed: true, isPR: true },
          ],
        },
        {
          exerciseId: 'ex-row',
          exerciseName: 'Barbell Row',
          sets: [
            { id: 'r31', weightKg: 80, reps: 8, rpe: 8, setType: 'working', completed: true },
            { id: 'r32', weightKg: 80, reps: 8, rpe: 8.5, setType: 'working', completed: true },
            { id: 'r33', weightKg: 80, reps: 8, rpe: 8.5, setType: 'working', completed: true },
          ],
        },
        {
          exerciseId: 'ex-ohp',
          exerciseName: 'Overhead Press',
          sets: [
            { id: 'o31', weightKg: 55, reps: 6, rpe: 8, setType: 'working', completed: true },
            { id: 'o32', weightKg: 55, reps: 6, rpe: 8.5, setType: 'working', completed: true },
            { id: 'o33', weightKg: 55, reps: 6, rpe: 8.5, setType: 'working', completed: true },
          ],
        },
      ],
    },
    buildDemoConditioningSession(now),
    {
      id: 'ws-demo-2',
      dateKey: daysAgo(2),
      templateId: 'tpl-lower-power',
      name: 'Lower Power (Squat / Hinge)',
      sessionKind: 'strength',
      status: 'completed',
      startedAt: ts(2, 18),
      endedAt: ts(2, 19) + 22 * 60 * 1000,
      exercises: [
        {
          exerciseId: 'ex-squat',
          exerciseName: 'Back Squat',
          sets: [
            { id: 'sq31', weightKg: 120, reps: 5, rpe: 8, setType: 'working', completed: true },
            { id: 'sq32', weightKg: 120, reps: 5, rpe: 8.5, setType: 'working', completed: true },
            { id: 'sq33', weightKg: 120, reps: 5, rpe: 8.5, setType: 'working', completed: true, isPR: true },
          ],
        },
        {
          exerciseId: 'ex-deadlift',
          exerciseName: 'Conventional Deadlift',
          sets: [
            { id: 'dl31', weightKg: 150, reps: 4, rpe: 8.5, setType: 'working', completed: true },
            { id: 'dl32', weightKg: 150, reps: 4, rpe: 9, setType: 'working', completed: true, isPR: true },
          ],
        },
      ],
    },
    {
      id: 'ws-demo-1',
      dateKey: daysAgo(1),
      templateId: 'tpl-hypertrophy',
      name: 'Push / Pull Hypertrophy',
      sessionKind: 'strength',
      status: 'completed',
      startedAt: ts(1, 18),
      endedAt: ts(1, 19) + 5 * 60 * 1000,
      exercises: [
        {
          exerciseId: 'ex-incline-db',
          exerciseName: 'Incline DB Press',
          sets: [
            { id: 'in1', weightKg: 32.5, reps: 10, rpe: 8, setType: 'working', completed: true },
            { id: 'in2', weightKg: 32.5, reps: 10, rpe: 8.5, setType: 'working', completed: true },
            { id: 'in3', weightKg: 32.5, reps: 9, rpe: 9, setType: 'working', completed: true },
          ],
        },
        {
          exerciseId: 'ex-lat-raise',
          exerciseName: 'Dumbbell Lateral Raise',
          sets: [
            { id: 'lr1', weightKg: 12.5, reps: 14, rpe: 8.5, setType: 'working', completed: true },
            { id: 'lr2', weightKg: 12.5, reps: 14, rpe: 8.5, setType: 'working', completed: true },
            { id: 'lr3', weightKg: 12.5, reps: 13, rpe: 9, setType: 'working', completed: true },
          ],
        },
        {
          exerciseId: 'ex-curl',
          exerciseName: 'Incline Dumbbell Curl',
          sets: [
            { id: 'cu1', weightKg: 15, reps: 11, rpe: 8, setType: 'working', completed: true },
            { id: 'cu2', weightKg: 15, reps: 10, rpe: 8.5, setType: 'working', completed: true },
          ],
        },
        {
          exerciseId: 'ex-pushdown',
          exerciseName: 'Rope Triceps Pushdown',
          sets: [
            { id: 'pd1', weightKg: 25, reps: 12, rpe: 8, setType: 'working', completed: true },
            { id: 'pd2', weightKg: 25, reps: 12, rpe: 8.5, setType: 'working', completed: true },
          ],
        },
      ],
    },
  ];
}

function buildDemoMetrics(now: Date): DailyMetric[] {
  const weights = [78.8, 78.7, 78.9, 78.5, 78.4, 78.6, 78.3, 78.2, 78.1, 78.3, 78.0, 78.1, 77.9, 77.9];
  return weights.map((w, idx) => {
    const offset = -(weights.length - 1 - idx);
    const dateKey = getOffsetDateKey(offset, now);
    const isToday = offset === 0;
    return {
      dateKey,
      weightKg: w,
      waterMl: isToday ? 1750 : 3250,
      sleepHours: isToday ? 7.6 : 7.4 + (idx % 3) * 0.3,
      energyScore: isToday ? 4 : 4,
      restingHrBpm: isToday ? 54 : 55,
      steps: isToday ? 6420 : 7600 + (idx % 5) * 480,
      dailyNote: isToday ? 'Ready for heavy upper session.' : undefined,
    };
  });
}

function buildDemoHabitLogs(now: Date): HabitLog[] {
  const logs: HabitLog[] = [];
  for (let d = 13; d >= 1; d -= 1) {
    const dateKey = getOffsetDateKey(-d, now);
    STARTER_HABITS.forEach((hab, idx) => {
      const missed = (d + idx) % 6 === 0;
      if (!missed) {
        logs.push({
          id: `hl-${hab.id}-${dateKey}`,
          habitId: hab.id,
          dateKey,
          completed: true,
        });
      }
    });
  }
  const todayKey = toDateKey(now);
  logs.push({ id: `hl-hab-sleep-${todayKey}`, habitId: 'hab-sleep', dateKey: todayKey, completed: true });
  logs.push({ id: `hl-hab-deepwork-${todayKey}`, habitId: 'hab-deepwork', dateKey: todayKey, completed: true });
  return logs;
}

function buildDemoTasks(now: Date): TaskItem[] {
  const todayKey = toDateKey(now);
  const tomorrowKey = getOffsetDateKey(1, now);
  const ts = now.getTime();

  return [
    {
      id: 'tsk-1',
      title: 'Prep 4×45g protein meals & pack lifting belt',
      status: 'today',
      priority: 'high',
      area: 'Health',
      dueDateKey: todayKey,
      estMinutes: 25,
      createdAt: ts - 86400000,
    },
    {
      id: 'tsk-2',
      title: '15-min thoracic & hip flexor mobility flow',
      status: 'today',
      priority: 'medium',
      area: 'Health',
      dueDateKey: todayKey,
      estMinutes: 15,
      createdAt: ts - 43200000,
    },
    {
      id: 'tsk-3',
      title: 'Log morning fasted weigh-in for TDEE check-in',
      status: 'done',
      priority: 'high',
      area: 'Health',
      dueDateKey: todayKey,
      estMinutes: 5,
      createdAt: ts - 36000000,
      completedAt: ts - 28800000,
    },
    {
      id: 'tsk-4',
      title: 'Restock creatine monohydrate & whey isolate',
      status: 'upcoming',
      priority: 'medium',
      area: 'Health',
      dueDateKey: tomorrowKey,
      estMinutes: 10,
      createdAt: ts - 18000000,
    },
    {
      id: 'tsk-5',
      title: 'Review mesocycle progression & deload markers',
      status: 'inbox',
      priority: 'low',
      area: 'Personal',
      estMinutes: 20,
      createdAt: ts - 12000000,
    },
  ];
}

export function buildDemoHistoricalNutrition(now: Date): NutritionLog[] {
  const logs: NutritionLog[] = [];
  for (let d = 13; d >= 1; d -= 1) {
    const dk = getOffsetDateKey(-d, now);
    const tsBase = new Date(now.getFullYear(), now.getMonth(), now.getDate() - d, 9, 0, 0).getTime();
    const jitter = ((d * 37) % 140) - 60; // ~2440-2580 kcal/day matching ~0.45kg/wk cut at ~2950 TDEE
    logs.push(
      {
        id: `nut-hist-${dk}-1`,
        dateKey: dk,
        mealType: 'Breakfast',
        name: '4 Whole Eggs + Oats & Whey',
        calories: 720,
        proteinG: 58,
        carbsG: 64,
        fatG: 24,
        createdAt: tsBase,
      },
      {
        id: `nut-hist-${dk}-2`,
        dateKey: dk,
        mealType: 'Lunch',
        name: 'Chicken Breast 200g + Rice',
        calories: 640 + jitter,
        proteinG: 54,
        carbsG: 72,
        fatG: 14,
        createdAt: tsBase + 4 * 3600000,
      },
      {
        id: `nut-hist-${dk}-3`,
        dateKey: dk,
        mealType: 'Pre/Post Workout',
        name: 'Whey Isolate + Banana',
        calories: 320,
        proteinG: 38,
        carbsG: 34,
        fatG: 2,
        createdAt: tsBase + 9 * 3600000,
      },
      {
        id: `nut-hist-${dk}-4`,
        dateKey: dk,
        mealType: 'Dinner',
        name: 'Paneer / Soya High-Protein Bowl',
        calories: 820,
        proteinG: 36,
        carbsG: 86,
        fatG: 34,
        createdAt: tsBase + 12 * 3600000,
      }
    );
  }
  return logs;
}

function buildDemoNutritionAndSupps(now: Date): {
  nutrition: NutritionLog[];
  supplementLogs: SupplementLog[];
} {
  const todayKey = toDateKey(now);
  const ts = now.getTime();
  return {
    nutrition: [
      ...buildDemoHistoricalNutrition(now),
      {
        id: 'nut-demo-1',
        dateKey: todayKey,
        mealType: 'Breakfast',
        name: '4 Whole Eggs + 2 Toast',
        calories: 470,
        proteinG: 31,
        carbsG: 34,
        fatG: 23,
        createdAt: ts - 18000000,
      },
      {
        id: 'nut-demo-2',
        dateKey: todayKey,
        mealType: 'Lunch',
        name: 'Chicken Breast 200g + Rice',
        calories: 580,
        proteinG: 52,
        carbsG: 65,
        fatG: 9,
        createdAt: ts - 7200000,
      },
    ],
    supplementLogs: [
      {
        id: `sl-sup-omega3-${todayKey}`,
        supplementId: 'sup-omega3',
        dateKey: todayKey,
        taken: true,
      },
      {
        id: `sl-sup-vitd-${todayKey}`,
        supplementId: 'sup-vitd',
        dateKey: todayKey,
        taken: true,
      },
    ],
  };
}

let seedPromise: Promise<void> | null = null;

/**
 * Idempotent initial seed + non-destructive v1->v2 upgrade backfill
 * guarded by a singleton promise and Dexie transaction.
 */
export function seedInitialData(): Promise<void> {
  if (!seedPromise) {
    seedPromise = (async () => {
      const now = new Date();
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
          const existingProfile = await db.profile.get('user');
          if (existingProfile) {
            // Non-destructive v2 metadata backfill for existing databases
            if (!existingProfile.goal) {
              await db.profile.update('user', {
                goal: 'cut',
                weeklyRatePct: -0.5,
                experienceLevel: existingProfile.experienceLevel ?? 'intermediate',
                sex: existingProfile.sex ?? 'male',
                age: existingProfile.age ?? 25,
                heightCm: existingProfile.heightCm ?? 176,
                estimatedTdeeKcal: existingProfile.estimatedTdeeKcal ?? 2950,
                onboardingComplete: true,
              });
            }

            // Enrich starter exercises with secondaryMuscles & isAxialCompound without deleting custom ones
            const existingExercises = await db.exercises.toArray();
            const existingExMap = new Map(existingExercises.map((e) => [e.id, e]));
            const updates: Exercise[] = [];
            for (const starter of STARTER_EXERCISES) {
              const curr = existingExMap.get(starter.id);
              if (curr && !curr.secondaryMuscles && starter.secondaryMuscles) {
                updates.push({
                  ...curr,
                  secondaryMuscles: starter.secondaryMuscles,
                  isAxialCompound: starter.isAxialCompound,
                });
              }
            }
            if (updates.length > 0) {
              await db.exercises.bulkPut(updates);
            }

            if (existingProfile.hasDemoData) {
              const allNutrition = await db.nutritionLogs.toArray();
              const distinctDates = new Set(allNutrition.map((n) => n.dateKey));
              if (distinctDates.size < 8) {
                await db.nutritionLogs.bulkPut(buildDemoHistoricalNutrition(now));
              }
              const runDemo = await db.workoutSessions.get('ws-demo-run-3');
              if (!runDemo) {
                await db.workoutSessions.put(buildDemoConditioningSession(now));
              }
              const todayKeyNow = toDateKey(now);
              const todayMetricNow = await db.dailyMetrics.get(todayKeyNow);
              if (todayMetricNow && todayMetricNow.steps === undefined) {
                await db.dailyMetrics.update(todayKeyNow, { steps: 6420 });
              } else if (!todayMetricNow) {
                await db.dailyMetrics.put({
                  dateKey: todayKeyNow,
                  weightKg: 77.9,
                  waterMl: 1750,
                  sleepHours: 7.6,
                  energyScore: 4,
                  restingHrBpm: 54,
                  steps: 6420,
                  dailyNote: 'Ready for heavy upper session.',
                });
              }
            }
            return;
          }

          const { nutrition, supplementLogs } = buildDemoNutritionAndSupps(now);

          await db.profile.put(DEFAULT_PROFILE);
          await db.exercises.bulkPut(STARTER_EXERCISES);
          await db.workoutTemplates.bulkPut(STARTER_TEMPLATES);
          await db.quickFoods.bulkPut(STARTER_QUICK_FOODS);
          await db.habits.bulkPut(STARTER_HABITS);
          await db.supplements.bulkPut(STARTER_SUPPLEMENTS);
          await db.workoutSessions.bulkPut(buildDemoSessions(now));
          await db.dailyMetrics.bulkPut(buildDemoMetrics(now));
          await db.habitLogs.bulkPut(buildDemoHabitLogs(now));
          await db.tasks.bulkPut(buildDemoTasks(now));
          await db.nutritionLogs.bulkPut(nutrition);
          await db.supplementLogs.bulkPut(supplementLogs);
        }
      );
    })();
  }
  return seedPromise;
}

export async function clearDemoLogsKeepSetup(): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.profile,
      db.workoutSessions,
      db.tasks,
      db.habitLogs,
      db.nutritionLogs,
      db.dailyMetrics,
      db.supplementLogs,
    ],
    async () => {
      await db.workoutSessions.clear();
      await db.tasks.clear();
      await db.habitLogs.clear();
      await db.nutritionLogs.clear();
      await db.dailyMetrics.clear();
      await db.supplementLogs.clear();
      await db.profile.update('user', { hasDemoData: false });
    }
  );
}

export async function resetAllDataToCleanSlate(): Promise<void> {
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

      await db.profile.put({ ...DEFAULT_PROFILE, hasDemoData: false });
      await db.exercises.bulkPut(STARTER_EXERCISES);
      await db.workoutTemplates.bulkPut(STARTER_TEMPLATES);
      await db.quickFoods.bulkPut(STARTER_QUICK_FOODS);
      await db.habits.bulkPut(STARTER_HABITS);
      await db.supplements.bulkPut(STARTER_SUPPLEMENTS);
    }
  );
}
