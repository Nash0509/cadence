import React, { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CheckCircle2, Droplets, Flame, Moon, Plus, Scale, Trash2, Zap } from 'lucide-react';
import { db } from '../../db/database';
import type { MealType, QuickFood, SupplementTiming } from '../../db/types';
import { toDateKey } from '../../lib/date';
import { cn } from '../../lib/cn';
import { triggerHaptic } from '../../services/nativeBridge';
import { Modal } from '../../components/ui/Modal';

const MEAL_SLOTS: MealType[] = ['Breakfast', 'Lunch', 'Pre/Post Workout', 'Dinner', 'Snack'];

export const BodyNutritionView: React.FC = () => {
  const todayKey = toDateKey();

  const profile = useLiveQuery(() => db.profile.get('user'), []);
  const nutritionToday = useLiveQuery(
    () => db.nutritionLogs.where('dateKey').equals(todayKey).toArray(),
    [todayKey]
  );
  const quickFoods = useLiveQuery(() => db.quickFoods.orderBy('name').toArray(), []);
  const todayMetric = useLiveQuery(() => db.dailyMetrics.get(todayKey), [todayKey]);
  const supplements = useLiveQuery(() => db.supplements.toArray(), []);
  const suppLogsToday = useLiveQuery(
    () => db.supplementLogs.where('dateKey').equals(todayKey).toArray(),
    [todayKey]
  );

  // Custom meal form
  const [mealName, setMealName] = useState('');
  const [mealType, setMealType] = useState<MealType>('Lunch');
  const [calories, setCalories] = useState('');
  const [proteinG, setProteinG] = useState('');
  const [carbsG, setCarbsG] = useState('');
  const [fatG, setFatG] = useState('');

  // Quick staple modal
  const [stapleModalOpen, setStapleModalOpen] = useState(false);
  const [stapleName, setStapleName] = useState('');
  const [stapleMealType, setStapleMealType] = useState<MealType>('Snack');
  const [stapleCal, setStapleCal] = useState('300');
  const [stapleP, setStapleP] = useState('25');
  const [stapleC, setStapleC] = useState('30');
  const [stapleF, setStapleF] = useState('8');

  // Supplement modal
  const [suppModalOpen, setSuppModalOpen] = useState(false);
  const [suppName, setSuppName] = useState('');
  const [suppDosage, setSuppDosage] = useState('5 g');
  const [suppTiming, setSuppTiming] = useState<SupplementTiming>('Morning');

  // Biometrics local controlled form
  const [weightInput, setWeightInput] = useState('');
  const [sleepInput, setSleepInput] = useState('');
  const [energyScore, setEnergyScore] = useState<number>(4);
  const [dailyNote, setDailyNote] = useState('');
  const [bioSavedNotice, setBioSavedNotice] = useState(false);

  useEffect(() => {
    if (todayMetric) {
      setWeightInput(todayMetric.weightKg !== undefined ? String(todayMetric.weightKg) : '');
      setSleepInput(todayMetric.sleepHours !== undefined ? String(todayMetric.sleepHours) : '');
      setEnergyScore(todayMetric.energyScore ?? 4);
      setDailyNote(todayMetric.dailyNote ?? '');
    }
  }, [todayMetric]);

  const totals = useMemo(() => {
    return (nutritionToday ?? []).reduce(
      (acc, item) => ({
        calories: acc.calories + item.calories,
        proteinG: acc.proteinG + item.proteinG,
        carbsG: acc.carbsG + item.carbsG,
        fatG: acc.fatG + item.fatG,
      }),
      { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 }
    );
  }, [nutritionToday]);

  const takenSuppIds = useMemo(() => {
    const set = new Set<string>();
    for (const log of suppLogsToday ?? []) {
      if (log.taken) set.add(log.supplementId);
    }
    return set;
  }, [suppLogsToday]);

  const handleLogQuickFood = async (qf: QuickFood) => {
    await triggerHaptic('light');
    await db.nutritionLogs.add({
      id: `nut-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      dateKey: todayKey,
      mealType: qf.mealType,
      name: qf.name,
      calories: qf.calories,
      proteinG: qf.proteinG,
      carbsG: qf.carbsG,
      fatG: qf.fatG,
      createdAt: Date.now(),
    });
  };

  const handleLogCustomMeal = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = mealName.trim();
    if (!clean) return;
    await triggerHaptic('success');
    await db.nutritionLogs.add({
      id: `nut-${Date.now()}`,
      dateKey: todayKey,
      mealType,
      name: clean,
      calories: Math.max(0, Math.round(Number(calories) || 0)),
      proteinG: Math.max(0, Math.round(Number(proteinG) || 0)),
      carbsG: Math.max(0, Math.round(Number(carbsG) || 0)),
      fatG: Math.max(0, Math.round(Number(fatG) || 0)),
      createdAt: Date.now(),
    });
    setMealName('');
    setCalories('');
    setProteinG('');
    setCarbsG('');
    setFatG('');
  };

  const handleSaveNewStaple = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = stapleName.trim();
    if (!clean) return;
    await db.quickFoods.add({
      id: `qf-${Date.now()}`,
      name: clean,
      mealType: stapleMealType,
      calories: Math.max(0, Math.round(Number(stapleCal) || 0)),
      proteinG: Math.max(0, Math.round(Number(stapleP) || 0)),
      carbsG: Math.max(0, Math.round(Number(stapleC) || 0)),
      fatG: Math.max(0, Math.round(Number(stapleF) || 0)),
    });
    setStapleName('');
    setStapleModalOpen(false);
  };

  const handleDeleteMeal = async (id: string) => {
    await db.nutritionLogs.delete(id);
  };

  const handleAdjustWater = async (deltaMl: number) => {
    await triggerHaptic('light');
    const existing = await db.dailyMetrics.get(todayKey);
    const nextWater = Math.max(0, (existing?.waterMl ?? 0) + deltaMl);
    await db.dailyMetrics.put({
      ...(existing ?? { dateKey: todayKey, waterMl: 0 }),
      waterMl: nextWater,
    });
  };

  const handleToggleSupplement = async (suppId: string) => {
    await triggerHaptic('light');
    const id = `sl-${suppId}-${todayKey}`;
    const existing = await db.supplementLogs.get(id);
    if (existing?.taken) {
      await db.supplementLogs.delete(id);
    } else {
      await db.supplementLogs.put({ id, supplementId: suppId, dateKey: todayKey, taken: true });
    }
  };

  const handleAddSupplement = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = suppName.trim();
    if (!clean) return;
    await db.supplements.add({
      id: `sup-${Date.now()}`,
      name: clean,
      dosage: suppDosage.trim() || '1 serving',
      timing: suppTiming,
      active: true,
    });
    setSuppName('');
    setSuppModalOpen(false);
  };

  const handleDeleteSupplement = async (id: string) => {
    await db.supplements.delete(id);
  };

  const handleSaveBiometrics = async (e: React.FormEvent) => {
    e.preventDefault();
    await triggerHaptic('success');
    const existing = await db.dailyMetrics.get(todayKey);
    const parsedWeight = parseFloat(weightInput);
    const parsedSleep = parseFloat(sleepInput);

    await db.dailyMetrics.put({
      ...(existing ?? { dateKey: todayKey, waterMl: 0 }),
      weightKg: Number.isFinite(parsedWeight) && parsedWeight > 0 ? Math.round(parsedWeight * 10) / 10 : undefined,
      sleepHours: Number.isFinite(parsedSleep) && parsedSleep >= 0 ? Math.round(parsedSleep * 10) / 10 : undefined,
      energyScore,
      dailyNote: dailyNote.trim() || undefined,
    });

    setBioSavedNotice(true);
    window.setTimeout(() => setBioSavedNotice(false), 2500);
  };

  const calTarget = profile?.calorieTarget ?? 2550;
  const pTarget = profile?.proteinTargetG ?? 175;
  const cTarget = profile?.carbsTargetG ?? 260;
  const fTarget = profile?.fatTargetG ?? 80;
  const wTarget = profile?.waterTargetMl ?? 3500;
  const currentWater = todayMetric?.waterMl ?? 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0F172A]">
          Body, nutrition &amp; recovery
        </h1>
        <p className="text-sm text-[#475569]">
          Track macros with 1-tap staples, hydration, supplements, morning weight, and readiness.
        </p>
      </div>

      {/* Macro Summary Row */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: 'Calories', val: totals.calories, target: calTarget, unit: 'kcal', color: '#2563EB' },
          { label: 'Protein', val: totals.proteinG, target: pTarget, unit: 'g', color: '#059669' },
          { label: 'Carbs', val: totals.carbsG, target: cTarget, unit: 'g', color: '#2563EB' },
          { label: 'Fat', val: totals.fatG, target: fTarget, unit: 'g', color: '#D97706' },
        ].map((m) => {
          const pct = Math.min(100, Math.round((m.val / m.target) * 100));
          return (
            <div key={m.label} className="rounded-xl border border-[#E2E8F0] bg-white p-4 space-y-2">
              <div className="flex items-center justify-between text-xs text-[#64748B]">
                <span className="font-medium text-[#475569]">{m.label}</span>
                <span className="font-mono">{pct}%</span>
              </div>
              <div className="font-mono text-lg font-bold text-[#0F172A] tabular-nums">
                {m.val}{' '}
                <span className="text-xs font-normal text-[#64748B]">
                  / {m.target} {m.unit}
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-[#F1F5F9]">
                <div
                  className="h-full rounded-full transition-all"
                  style={{ width: `${pct}%`, backgroundColor: m.color }}
                />
              </div>
            </div>
          );
        })}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Quick Staples + Custom Meal + Today's Meals */}
        <div className="lg:col-span-7 space-y-6">
          {/* 1-Tap Quick Staples */}
          <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-[#0F172A]">1-tap staple foods</h2>
                <p className="text-xs text-[#64748B]">Tap any staple to log instantly to today</p>
              </div>
              <button
                type="button"
                onClick={() => setStapleModalOpen(true)}
                className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-2.5 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-[#F1F5F9]"
              >
                <Plus className="h-3.5 w-3.5 text-[#2563EB]" />
                <span>Save staple</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {(quickFoods ?? []).map((qf) => (
                <button
                  key={qf.id}
                  type="button"
                  onClick={() => handleLogQuickFood(qf)}
                  className="flex items-center justify-between rounded-lg border border-[#E2E8F0] bg-[#F6F8FA]/70 px-3 py-2.5 text-left hover:border-[#2563EB] hover:bg-[#EFF6FF]"
                >
                  <div className="min-w-0 pr-2">
                    <div className="truncate text-sm font-medium text-[#0F172A]">{qf.name}</div>
                    <div className="font-mono text-[11px] text-[#64748B] tabular-nums">
                      {qf.calories} kcal · {qf.proteinG}g P · {qf.carbsG}g C · {qf.fatG}g F
                    </div>
                  </div>
                  <Plus className="h-4 w-4 shrink-0 text-[#2563EB]" />
                </button>
              ))}
            </div>
          </section>

          {/* Custom Meal Entry + Today's Meal List */}
          <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 space-y-4">
            <h2 className="text-base font-semibold text-[#0F172A]">Log custom meal</h2>
            <form onSubmit={handleLogCustomMeal} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  required
                  placeholder="Meal or food description"
                  value={mealName}
                  onChange={(e) => setMealName(e.target.value)}
                  className="sm:col-span-2 rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2 text-sm focus:border-[#2563EB] focus:bg-white focus:outline-none"
                />
                <select
                  value={mealType}
                  onChange={(e) => setMealType(e.target.value as MealType)}
                  className="rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2 text-sm"
                >
                  {MEAL_SLOTS.map((slot) => (
                    <option key={slot} value={slot}>
                      {slot}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-4 gap-2">
                <input
                  type="number"
                  required
                  min="0"
                  placeholder="kcal"
                  value={calories}
                  onChange={(e) => setCalories(e.target.value)}
                  className="rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-2.5 py-2 font-mono text-xs"
                />
                <input
                  type="number"
                  min="0"
                  placeholder="Protein g"
                  value={proteinG}
                  onChange={(e) => setProteinG(e.target.value)}
                  className="rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-2.5 py-2 font-mono text-xs"
                />
                <input
                  type="number"
                  min="0"
                  placeholder="Carbs g"
                  value={carbsG}
                  onChange={(e) => setCarbsG(e.target.value)}
                  className="rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-2.5 py-2 font-mono text-xs"
                />
                <input
                  type="number"
                  min="0"
                  placeholder="Fat g"
                  value={fatG}
                  onChange={(e) => setFatG(e.target.value)}
                  className="rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-2.5 py-2 font-mono text-xs"
                />
              </div>
              <button
                type="submit"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
              >
                <Flame className="h-3.5 w-3.5" />
                <span>Log meal</span>
              </button>
            </form>

            {/* Meals Logged Today */}
            <div className="border-t border-[#E2E8F0] pt-4 space-y-3">
              <h3 className="text-xs font-semibold text-[#475569]">Today&apos;s food log</h3>
              {(nutritionToday ?? []).length > 0 ? (
                <div className="space-y-2">
                  {(nutritionToday ?? [])
                    .slice()
                    .sort((a, b) => b.createdAt - a.createdAt)
                    .map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-[#E2E8F0] px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-sm font-medium text-[#0F172A]">{item.name}</span>
                            <span className="rounded bg-[#F1F5F9] px-1.5 py-0.5 text-[10px] font-medium text-[#475569]">
                              {item.mealType}
                            </span>
                          </div>
                          <div className="font-mono text-[11px] text-[#64748B] tabular-nums">
                            {item.calories} kcal · {item.proteinG}g P · {item.carbsG}g C · {item.fatG}g F
                          </div>
                        </div>
                        <button
                          type="button"
                          aria-label="Delete meal"
                          onClick={() => handleDeleteMeal(item.id)}
                          className="rounded p-1.5 text-[#94A3B8] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                </div>
              ) : (
                <p className="text-xs text-[#64748B]">No meals logged today yet.</p>
              )}
            </div>
          </section>
        </div>

        {/* Right: Biometrics + Hydration + Supplements */}
        <div className="lg:col-span-5 space-y-6">
          {/* Daily Biometrics & Readiness */}
          <form
            onSubmit={handleSaveBiometrics}
            className="rounded-xl border border-[#E2E8F0] bg-white p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#0F172A]">Bodyweight &amp; recovery</h2>
              {bioSavedNotice && (
                <span className="rounded bg-[#ECFDF5] px-2 py-0.5 text-xs font-medium text-[#059669]">
                  Saved
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 flex items-center gap-1.5 text-xs font-medium text-[#475569]">
                  <Scale className="h-3.5 w-3.5 text-[#2563EB]" />
                  Morning weight (kg)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="25"
                  max="250"
                  placeholder="77.9"
                  value={weightInput}
                  onChange={(e) => setWeightInput(e.target.value)}
                  className="w-full rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label className="mb-1 flex items-center gap-1.5 text-xs font-medium text-[#475569]">
                  <Moon className="h-3.5 w-3.5 text-[#2563EB]" />
                  Sleep (hours)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max="16"
                  placeholder="7.5"
                  value={sleepInput}
                  onChange={(e) => setSleepInput(e.target.value)}
                  className="w-full rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2 font-mono text-sm"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-[#475569]">
                <Zap className="h-3.5 w-3.5 text-[#D97706]" />
                Readiness / energy (1–5)
              </label>
              <div className="grid grid-cols-5 gap-2">
                {[1, 2, 3, 4, 5].map((score) => (
                  <button
                    key={score}
                    type="button"
                    onClick={() => setEnergyScore(score)}
                    className={cn(
                      'rounded-lg border py-2 font-mono text-sm font-semibold transition-colors',
                      energyScore === score
                        ? 'border-[#2563EB] bg-[#EFF6FF] text-[#2563EB]'
                        : 'border-[#E2E8F0] bg-[#F6F8FA] text-[#475569]'
                    )}
                  >
                    {score}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#475569]">Daily reflection note</label>
              <textarea
                rows={2}
                placeholder="Soreness, energy, or training adjustments..."
                value={dailyNote}
                onChange={(e) => setDailyNote(e.target.value)}
                className="w-full rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2 text-sm focus:border-[#2563EB] focus:bg-white focus:outline-none"
              />
            </div>

            <button
              type="submit"
              className="w-full rounded-lg bg-[#0F172A] py-2.5 text-xs font-semibold text-white hover:bg-[#1E293B]"
            >
              Save today&apos;s biometrics
            </button>
          </form>

          {/* Hydration */}
          <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Droplets className="h-4 w-4 text-[#2563EB]" />
                <h2 className="text-base font-semibold text-[#0F172A]">Hydration</h2>
              </div>
              <span className="font-mono text-sm font-semibold text-[#0F172A] tabular-nums">
                {currentWater} / {wTarget} ml
              </span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-[#F1F5F9]">
              <div
                className="h-full rounded-full bg-[#2563EB] transition-all"
                style={{ width: `${Math.min(100, Math.round((currentWater / wTarget) * 100))}%` }}
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => handleAdjustWater(250)}
                className="rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] py-2 font-mono text-xs font-semibold text-[#0F172A] hover:border-[#2563EB]"
              >
                +250 ml
              </button>
              <button
                type="button"
                onClick={() => handleAdjustWater(500)}
                className="rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] py-2 font-mono text-xs font-semibold text-[#0F172A] hover:border-[#2563EB]"
              >
                +500 ml
              </button>
              <button
                type="button"
                onClick={() => handleAdjustWater(-250)}
                className="rounded-lg border border-[#E2E8F0] bg-white py-2 font-mono text-xs font-medium text-[#64748B] hover:bg-[#F1F5F9]"
              >
                -250 ml
              </button>
            </div>
          </section>

          {/* Supplement Stack */}
          <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#0F172A]">Supplement stack</h2>
              <button
                type="button"
                onClick={() => setSuppModalOpen(true)}
                className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-2.5 py-1.5 text-xs font-medium text-[#0F172A]"
              >
                <Plus className="h-3.5 w-3.5 text-[#2563EB]" />
                <span>Add</span>
              </button>
            </div>
            <div className="space-y-2">
              {(supplements ?? []).map((supp) => {
                const taken = takenSuppIds.has(supp.id);
                return (
                  <div key={supp.id} className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleToggleSupplement(supp.id)}
                      className={cn(
                        'flex flex-1 items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition-colors',
                        taken
                          ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]'
                          : 'border-[#E2E8F0] bg-white text-[#0F172A]'
                      )}
                    >
                      <div>
                        <div className="font-medium">{supp.name}</div>
                        <div className="text-[11px] opacity-75">
                          {supp.dosage} · {supp.timing}
                        </div>
                      </div>
                      <CheckCircle2
                        className={cn('h-4 w-4 shrink-0', taken ? 'text-[#059669]' : 'text-[#CBD5E1]')}
                      />
                    </button>
                    <button
                      type="button"
                      aria-label="Remove supplement"
                      onClick={() => handleDeleteSupplement(supp.id)}
                      className="rounded p-2 text-[#94A3B8] hover:text-[#DC2626]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>

      {/* Save Staple Modal */}
      <Modal
        open={stapleModalOpen}
        onClose={() => setStapleModalOpen(false)}
        title="Save quick staple food"
      >
        <form onSubmit={handleSaveNewStaple} className="space-y-3">
          <input
            type="text"
            required
            placeholder="Food name (e.g. 6 Egg Whites + Oats)"
            value={stapleName}
            onChange={(e) => setStapleName(e.target.value)}
            className="w-full rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2 text-sm"
          />
          <select
            value={stapleMealType}
            onChange={(e) => setStapleMealType(e.target.value as MealType)}
            className="w-full rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2 text-sm"
          >
            {MEAL_SLOTS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-[11px] text-[#64748B]">Calories (kcal)</label>
              <input
                type="number"
                value={stapleCal}
                onChange={(e) => setStapleCal(e.target.value)}
                className="w-full rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-[#64748B]">Protein (g)</label>
              <input
                type="number"
                value={stapleP}
                onChange={(e) => setStapleP(e.target.value)}
                className="w-full rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-[#64748B]">Carbs (g)</label>
              <input
                type="number"
                value={stapleC}
                onChange={(e) => setStapleC(e.target.value)}
                className="w-full rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-[#64748B]">Fat (g)</label>
              <input
                type="number"
                value={stapleF}
                onChange={(e) => setStapleF(e.target.value)}
                className="w-full rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2 font-mono text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setStapleModalOpen(false)}
              className="rounded-lg border border-[#E2E8F0] px-4 py-2 text-xs font-medium text-[#475569]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white"
            >
              Save staple
            </button>
          </div>
        </form>
      </Modal>

      {/* Add Supplement Modal */}
      <Modal
        open={suppModalOpen}
        onClose={() => setSuppModalOpen(false)}
        title="Add supplement"
      >
        <form onSubmit={handleAddSupplement} className="space-y-3">
          <input
            type="text"
            required
            placeholder="Supplement name (e.g. Magnesium Glycinate)"
            value={suppName}
            onChange={(e) => setSuppName(e.target.value)}
            className="w-full rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2 text-sm"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              placeholder="Dosage (e.g. 400 mg)"
              value={suppDosage}
              onChange={(e) => setSuppDosage(e.target.value)}
              className="rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2 text-sm"
            />
            <select
              value={suppTiming}
              onChange={(e) => setSuppTiming(e.target.value as SupplementTiming)}
              className="rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2 text-sm"
            >
              <option value="Morning">Morning</option>
              <option value="Pre-Workout">Pre-Workout</option>
              <option value="Post-Workout">Post-Workout</option>
              <option value="Night">Night</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setSuppModalOpen(false)}
              className="rounded-lg border border-[#E2E8F0] px-4 py-2 text-xs font-medium text-[#475569]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white"
            >
              Add supplement
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
