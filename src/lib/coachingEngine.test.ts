import { describe, expect, it } from 'vitest';
import type { DailyMetric, Exercise, NutritionLog, UserProfile, WorkoutSession, WorkoutTemplate } from '../db/types';
import { calculateWorkoutVolume } from './calculations';
import {
  calculateAdaptiveTdee,
  calculateExerciseProgression,
  calculateGoalTrajectory,
  calculateMuscleVolumeAndRecovery,
  calculateReadiness,
  calculateSessionDelta,
  generateWarmupRamp,
  prescribeTodayWorkout,
} from './coachingEngine';

const BASE_PROFILE: UserProfile = {
  id: 'user',
  name: 'Nash',
  calorieTarget: 2550,
  proteinTargetG: 175,
  carbsTargetG: 260,
  fatTargetG: 80,
  waterTargetMl: 3500,
  targetWeightKg: 76,
  barWeightKg: 20,
  defaultRestSec: 120,
  hasDemoData: false,
  goal: 'cut',
  weeklyRatePct: -0.5,
  experienceLevel: 'intermediate',
  sex: 'male',
  age: 25,
  heightCm: 176,
  estimatedTdeeKcal: 2950,
};

const BENCH_EX: Exercise = {
  id: 'ex-bench',
  name: 'Barbell Bench Press',
  category: 'Chest',
  secondaryMuscles: ['Shoulders', 'Arms'],
  equipment: 'Barbell',
};

const SQUAT_EX: Exercise = {
  id: 'ex-squat',
  name: 'Back Squat',
  category: 'Legs',
  secondaryMuscles: ['Core'],
  equipment: 'Barbell',
  isAxialCompound: true,
};

describe('calculateWorkoutVolume warm-up exclusion', () => {
  it('excludes warmup sets by default while preserving working tonnage', () => {
    const vol = calculateWorkoutVolume([
      {
        exerciseId: 'ex-squat',
        exerciseName: 'Back Squat',
        sets: [
          { id: 'w1', weightKg: 60, reps: 6, setType: 'warmup', completed: true },
          { id: 's1', weightKg: 120, reps: 5, setType: 'working', completed: true },
        ],
      },
    ]);
    expect(vol).toBe(600);
    expect(
      calculateWorkoutVolume(
        [
          {
            exerciseId: 'ex-squat',
            exerciseName: 'Back Squat',
            sets: [
              { id: 'w1', weightKg: 60, reps: 6, setType: 'warmup', completed: true },
              { id: 's1', weightKg: 120, reps: 5, setType: 'working', completed: true },
            ],
          },
        ],
        true
      )
    ).toBe(960);
  });
});

describe('Engine 1: calculateReadiness & calculateAdaptiveTdee', () => {
  it('computes high readiness from 8h sleep and energy 5', () => {
    const r = calculateReadiness(
      { dateKey: '2026-12-06', waterMl: 2000, sleepHours: 8.0, energyScore: 5 },
      []
    );
    expect(r.score).toBe(100);
    expect(r.tier).toBe('high');
  });

  it('filters partial intake logs and calibrates TDEE from 14d EMA delta', () => {
    const metrics: DailyMetric[] = Array.from({ length: 14 }, (_, idx) => {
      const day = String(idx + 1).padStart(2, '0');
      // 79.0 down to 78.2 over 13 days (~ -0.8kg -> ~473 kcal daily deficit)
      return {
        dateKey: `2026-12-${day}`,
        weightKg: Math.round((79.0 - idx * 0.06) * 10) / 10,
        waterMl: 3000,
      };
    });

    const nutrition: NutritionLog[] = [];
    for (let i = 1; i <= 13; i += 1) {
      const day = String(i).padStart(2, '0');
      nutrition.push({
        id: `n-${i}`,
        dateKey: `2026-12-${day}`,
        mealType: 'Lunch',
        name: 'Full day',
        // Inject 1 partial 300kcal day on day 5 that must be ignored
        calories: i === 5 ? 300 : 2500,
        proteinG: 175,
        carbsG: 250,
        fatG: 80,
        createdAt: i,
      });
    }

    const res = calculateAdaptiveTdee(BASE_PROFILE, nutrition, metrics, [], '2026-12-14');
    expect(res.status).not.toBe('calibrating');
    expect(res.validIntakeDays).toBe(12); // skipped the 300 kcal partial day
    expect(res.meanDailyIntakeKcal).toBe(2500);
    expect(res.estimatedTdeeKcal).toBeGreaterThan(2800);
    expect(res.recommendedMacros.perMealProteinG).toBeGreaterThan(35);
  });
});

describe('Engine 2: calculateExerciseProgression', () => {
  it('prescribes +2.5 kg when all sets hit top of rep range at RPE <= 8.5', () => {
    const prev: WorkoutSession[] = [
      {
        id: 'ws-1',
        dateKey: '2026-12-04',
        name: 'Upper',
        status: 'completed',
        startedAt: 1000,
        exercises: [
          {
            exerciseId: 'ex-bench',
            exerciseName: 'Barbell Bench Press',
            sets: [
              { id: '1', weightKg: 87.5, reps: 5, rpe: 8, setType: 'working', completed: true },
              { id: '2', weightKg: 87.5, reps: 5, rpe: 8.5, setType: 'working', completed: true },
              { id: '3', weightKg: 87.5, reps: 5, rpe: 8.5, setType: 'working', completed: true },
            ],
          },
        ],
      },
    ];

    const target = calculateExerciseProgression(
      BENCH_EX,
      '5',
      prev,
      { score: 85, tier: 'high', sleepHours: 7.5, energyScore: 4 },
      BASE_PROFILE
    );
    expect(target.action).toBe('add_weight');
    expect(target.targetWeightKg).toBe(90);
    expect(target.targetReps).toBe(5);
  });

  it('autoregulates axial compound -5% when readiness is low', () => {
    const prev: WorkoutSession[] = [
      {
        id: 'ws-sq',
        dateKey: '2026-12-04',
        name: 'Lower',
        status: 'completed',
        startedAt: 1000,
        exercises: [
          {
            exerciseId: 'ex-squat',
            exerciseName: 'Back Squat',
            sets: [{ id: '1', weightKg: 120, reps: 5, rpe: 8, completed: true }],
          },
        ],
      },
    ];

    const target = calculateExerciseProgression(
      SQUAT_EX,
      '5',
      prev,
      { score: 35, tier: 'low', sleepHours: 4.8, energyScore: 2 },
      BASE_PROFILE
    );
    expect(target.action).toBe('autoregulate_deload');
    expect(target.targetWeightKg).toBe(115); // 120 * 0.95 = 114 -> rounded to 115
    expect(target.targetRpeCap).toBe(7.5);
  });

  it('triggers -10% deload and caps sets when muscle is over MRV', () => {
    const prev: WorkoutSession[] = [
      {
        id: 'ws-b',
        dateKey: '2026-12-04',
        name: 'Upper',
        status: 'completed',
        startedAt: 1000,
        exercises: [
          {
            exerciseId: 'ex-bench',
            exerciseName: 'Barbell Bench Press',
            sets: [
              { id: '1', weightKg: 100, reps: 5, rpe: 8.5, completed: true },
              { id: '2', weightKg: 100, reps: 5, rpe: 8.5, completed: true },
              { id: '3', weightKg: 100, reps: 5, rpe: 9, completed: true },
              { id: '4', weightKg: 100, reps: 5, rpe: 9, completed: true },
            ],
          },
        ],
      },
    ];

    const target = calculateExerciseProgression(
      BENCH_EX,
      '5',
      prev,
      { score: 80, tier: 'high' },
      BASE_PROFILE,
      'over_mrv'
    );
    expect(target.action).toBe('deload');
    expect(target.targetWeightKg).toBe(90);
    expect(target.targetSets).toBe(3);
  });
});

describe('Engine 3: generateWarmupRamp', () => {
  it('generates deduplicated PAP ramp for 120kg barbell squat', () => {
    const ramp = generateWarmupRamp(120, 'Barbell', 20, 5);
    expect(ramp.map((s) => `${s.weightKg}x${s.reps}`)).toEqual([
      '20x10',
      '60x6',
      '85x3',
      '102.5x1',
    ]);
  });

  it('deduplicates light barbell loads without exceeding 92% working weight', () => {
    const ramp = generateWarmupRamp(30, 'Barbell', 20, 8);
    expect(ramp.every((s) => s.weightKg < 30 * 0.92)).toBe(true);
  });
});

describe('Engine 4 & 5: Muscle Volume/Recovery & Session Delta', () => {
  it('attributes 1.0 direct and 0.5 synergist sets and applies cut-phase MRV reduction', () => {
    const now = Date.now();
    const sessions: WorkoutSession[] = [
      {
        id: 'ws-1',
        dateKey: '2026-12-05',
        name: 'Push',
        status: 'completed',
        startedAt: now - 24 * 3600000,
        endedAt: now - 23 * 3600000,
        exercises: [
          {
            exerciseId: 'ex-bench',
            exerciseName: 'Barbell Bench Press',
            sets: [
              { id: 'w', weightKg: 40, reps: 10, setType: 'warmup', completed: true },
              { id: '1', weightKg: 90, reps: 5, rpe: 8, setType: 'working', completed: true },
              { id: '2', weightKg: 90, reps: 5, rpe: 8, setType: 'working', completed: true },
              { id: '3', weightKg: 90, reps: 5, rpe: 8.5, setType: 'working', completed: true },
              { id: '4', weightKg: 90, reps: 5, rpe: 9, setType: 'working', completed: true },
            ],
          },
        ],
      },
    ];

    const stats = calculateMuscleVolumeAndRecovery(
      sessions,
      [BENCH_EX],
      BASE_PROFILE,
      80,
      now
    );
    const chest = stats.find((m) => m.muscle === 'Chest')!;
    const shoulders = stats.find((m) => m.muscle === 'Shoulders')!;

    expect(chest.directSets7d).toBe(4);
    expect(chest.landmarks.mrv).toBe(19); // 22 * 0.85 rounded = 19 in Cut mode
    expect(shoulders.synergistSets7d).toBe(2);
    expect(chest.recoveryPct).toBeLessThan(100);
    expect(chest.recoveryPct).toBeGreaterThan(50);
  });

  it('computes accurate session-over-session % volume and % e1RM delta', () => {
    const s1: WorkoutSession = {
      id: 's1',
      dateKey: '2026-12-01',
      templateId: 'tpl-1',
      name: 'Upper',
      status: 'completed',
      startedAt: 1000,
      exercises: [
        {
          exerciseId: 'ex-bench',
          exerciseName: 'Barbell Bench Press',
          sets: [{ id: '1', weightKg: 80, reps: 5, setType: 'working', completed: true }],
        },
      ],
    };
    const s2: WorkoutSession = {
      id: 's2',
      dateKey: '2026-12-05',
      templateId: 'tpl-1',
      name: 'Upper',
      status: 'completed',
      startedAt: 2000,
      exercises: [
        {
          exerciseId: 'ex-bench',
          exerciseName: 'Barbell Bench Press',
          sets: [{ id: '1', weightKg: 88, reps: 5, setType: 'working', completed: true }],
        },
      ],
    };

    const delta = calculateSessionDelta(s2, [s1, s2]);
    expect(delta).not.toBeNull();
    expect(delta!.volumeDeltaPct).toBe(10);
    expect(delta!.strengthDeltaPct).toBe(10.1);
  });
});

describe('Engine 6 & 7: Daily Prescription & Goal Trajectory', () => {
  it('selects recovered split with progression targets and switches to recovery on low readiness', () => {
    const now = Date.now();
    const rowEx: Exercise = {
      id: 'ex-row',
      name: 'Barbell Row',
      category: 'Back',
      secondaryMuscles: ['Arms'],
      equipment: 'Barbell',
    };
    const templates: WorkoutTemplate[] = [
      {
        id: 'tpl-upper',
        name: 'Upper Strength (Heavy)',
        description: 'Upper',
        exercises: [
          { exerciseId: 'ex-bench', exerciseName: 'Barbell Bench Press', targetSets: 4, targetReps: '5', defaultWeightKg: 87.5 },
          { exerciseId: 'ex-row', exerciseName: 'Barbell Row', targetSets: 3, targetReps: '8', defaultWeightKg: 80 },
        ],
      },
      {
        id: 'tpl-lower',
        name: 'Lower Power',
        description: 'Lower',
        exercises: [
          { exerciseId: 'ex-squat', exerciseName: 'Back Squat', targetSets: 4, targetReps: '5', defaultWeightKg: 120 },
        ],
      },
    ];
    // Lower trained 4h ago -> fatigued, Upper rested 96h -> ready
    const sessions: WorkoutSession[] = [
      {
        id: 'ws-lower-recent',
        dateKey: '2026-12-06',
        templateId: 'tpl-lower',
        name: 'Lower Power',
        status: 'completed',
        startedAt: now - 5 * 3600000,
        endedAt: now - 4 * 3600000,
        exercises: [
          {
            exerciseId: 'ex-squat',
            exerciseName: 'Back Squat',
            sets: [
              { id: '1', weightKg: 120, reps: 5, rpe: 9, completed: true },
              { id: '2', weightKg: 120, reps: 5, rpe: 9, completed: true },
              { id: '3', weightKg: 120, reps: 5, rpe: 9, completed: true },
              { id: '4', weightKg: 120, reps: 5, rpe: 9.5, completed: true },
            ],
          },
        ],
      },
    ];

    const muscleStats = calculateMuscleVolumeAndRecovery(
      sessions,
      [BENCH_EX, rowEx, SQUAT_EX],
      BASE_PROFILE,
      82,
      now
    );

    const strengthPrescription = prescribeTodayWorkout({
      templates,
      exercises: [BENCH_EX, rowEx, SQUAT_EX],
      completedSessions: sessions,
      muscleStats,
      readiness: { score: 82, tier: 'high' },
      profile: BASE_PROFILE,
      nowMs: now,
    });

    expect(strengthPrescription.mode).toBe('strength');
    expect(strengthPrescription.template?.id).toBe('tpl-upper');
    expect(strengthPrescription.exerciseTargets).toHaveLength(2);

    const lowReadinessRx = prescribeTodayWorkout({
      templates,
      exercises: [BENCH_EX, rowEx, SQUAT_EX],
      completedSessions: sessions,
      muscleStats,
      readiness: { score: 38, tier: 'low', sleepHours: 4.9, energyScore: 2 },
      profile: BASE_PROFILE,
      nowMs: now,
    });
    expect(lowReadinessRx.mode).toBe('conditioning_recovery');
  });

  it('computes goal progress %, remaining weight, and 5-week projection series', () => {
    const metrics: DailyMetric[] = [
      { dateKey: '2026-11-28', weightKg: 78.8, waterMl: 3000 },
      { dateKey: '2026-12-01', weightKg: 78.3, waterMl: 3000 },
      { dateKey: '2026-12-06', weightKg: 77.9, waterMl: 3000 },
    ];
    const traj = calculateGoalTrajectory(BASE_PROFILE, metrics, '2026-12-06');
    expect(traj.startWeightKg).toBe(78.8);
    expect(traj.targetWeightKg).toBe(76);
    expect(traj.remainingKg).toBeLessThan(0);
    expect(traj.progressPct).toBeGreaterThan(0);
    expect(traj.progressPct).toBeLessThan(100);
    expect(traj.estimatedWeeksLeft).toBeGreaterThan(0);
    expect(traj.projectionSeries.length).toBe(8); // 3 actual + 5 forward
  });
});
