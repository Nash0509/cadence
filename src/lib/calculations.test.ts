import { describe, expect, it } from 'vitest';
import {
  calculateDailyScore,
  calculateEstimated1RM,
  calculatePlateBreakdown,
  calculateWeightTrend,
  calculateWorkoutVolume,
} from './calculations';
import { toDateKey } from './date';

describe('toDateKey', () => {
  it('formats local calendar date as yyyy-MM-dd without UTC drift', () => {
    const localMidnight = new Date(2026, 11, 5, 0, 15, 0);
    expect(toDateKey(localMidnight)).toBe('2026-12-05');
  });
});

describe('calculateEstimated1RM', () => {
  it('returns 0 for zero or negative inputs', () => {
    expect(calculateEstimated1RM(0, 5)).toBe(0);
    expect(calculateEstimated1RM(100, 0)).toBe(0);
    expect(calculateEstimated1RM(-20, 5)).toBe(0);
  });

  it('returns exact weight for 1 rep', () => {
    expect(calculateEstimated1RM(120, 1)).toBe(120);
  });

  it('computes Epley 1RM accurately', () => {
    // 100 * (1 + 5/30) = 116.666... -> 116.7
    expect(calculateEstimated1RM(100, 5)).toBe(116.7);
    // 80 * (1 + 10/30) = 106.666... -> 106.7
    expect(calculateEstimated1RM(80, 10)).toBe(106.7);
  });
});

describe('calculateWorkoutVolume', () => {
  it('sums only completed sets', () => {
    const vol = calculateWorkoutVolume([
      {
        exerciseId: 'bench',
        exerciseName: 'Barbell Bench Press',
        sets: [
          { id: '1', weightKg: 80, reps: 5, completed: true },
          { id: '2', weightKg: 80, reps: 5, completed: false },
        ],
      },
    ]);
    expect(vol).toBe(400);
  });
});

describe('calculateWeightTrend', () => {
  it('sorts ascending and calculates 7-day EMA with alpha=0.25', () => {
    const trend = calculateWeightTrend([
      { dateKey: '2026-12-02', weightKg: 78.0 },
      { dateKey: '2026-12-01', weightKg: 78.8 },
    ]);
    expect(trend).toHaveLength(2);
    expect(trend[0]).toEqual({ dateKey: '2026-12-01', weightKg: 78.8, trendKg: 78.8 });
    // 0.25 * 78.0 + 0.75 * 78.8 = 19.5 + 59.1 = 78.6
    expect(trend[1]).toEqual({ dateKey: '2026-12-02', weightKg: 78.0, trendKg: 78.6 });
  });
});

describe('calculatePlateBreakdown', () => {
  it('returns empty plates when target <= barWeightKg', () => {
    expect(calculatePlateBreakdown(20, 20)).toEqual({
      perSide: [],
      achievableWeightKg: 20,
      remainderKg: 0,
    });
  });

  it('allocates greedy Olympic plates for 102.5kg on a 20kg bar', () => {
    const result = calculatePlateBreakdown(102.5, 20);
    // (102.5 - 20) / 2 = 41.25 -> 25 + 15 + 1.25
    expect(result.perSide).toEqual([
      { weightKg: 25, countPerSide: 1 },
      { weightKg: 15, countPerSide: 1 },
      { weightKg: 1.25, countPerSide: 1 },
    ]);
    expect(result.achievableWeightKg).toBe(102.5);
    expect(result.remainderKg).toBe(0);
  });
});

describe('calculateDailyScore', () => {
  it('computes 100 when all pillars are fully hit', () => {
    const score = calculateDailyScore({
      todayTasksDone: 3,
      todayTasksTotal: 3,
      habitsDone: 5,
      habitsTotal: 5,
      hasCompletedWorkout: true,
      hasActiveWorkout: false,
      isRestDay: false,
      calories: 2550,
      calorieTarget: 2550,
      proteinG: 175,
      proteinTargetG: 175,
      mealsLogged: 4,
      waterMl: 3500,
      waterTargetMl: 3500,
      supplementsDone: 4,
      supplementsTotal: 4,
    });
    expect(score.total).toBe(100);
    expect(score.execution).toBe(35);
    expect(score.training).toBe(30);
    expect(score.nutrition).toBe(25);
    expect(score.hydrationStack).toBe(10);
  });

  it('weights habits across 35 pts when 0 tasks are scheduled today', () => {
    const score = calculateDailyScore({
      todayTasksDone: 0,
      todayTasksTotal: 0,
      habitsDone: 2,
      habitsTotal: 4,
      hasCompletedWorkout: false,
      hasActiveWorkout: true,
      isRestDay: false,
      calories: 0,
      calorieTarget: 2500,
      proteinG: 0,
      proteinTargetG: 170,
      mealsLogged: 0,
      waterMl: 0,
      waterTargetMl: 3500,
      supplementsDone: 0,
      supplementsTotal: 4,
    });
    expect(score.execution).toBe(18);
    expect(score.training).toBe(15);
    expect(score.nutrition).toBe(0);
    expect(score.total).toBe(33);
  });
});
