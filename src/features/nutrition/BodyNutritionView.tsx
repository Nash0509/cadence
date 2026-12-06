import React, { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, HeartPulse, Moon, Plus, Scale, Sparkles, Trash2, Zap } from 'lucide-react';
import { db } from '../../db/database';
import type { MealType, QuickFood, SupplementTiming } from '../../db/types';
import { calculateAdaptiveTdee } from '../../lib/coachingEngine';
import { toDateKey } from '../../lib/date';
import { cn } from '../../lib/cn';
import { triggerHaptic } from '../../services/nativeBridge';
import { BottomSheet } from '../../components/ui/BottomSheet';
import { LiquidHydrationCard } from '../../components/ui/LiquidHydrationCard';

const MEAL_SLOTS: MealType[] = ['Breakfast', 'Lunch', 'Pre/Post Workout', 'Dinner', 'Snack'];

export const BodyNutritionView: React.FC = () => {
  const todayKey = toDateKey();

  const profile = useLiveQuery(() => db.profile.get('user'), []);
  const nutritionAll = useLiveQuery(() => db.nutritionLogs.toArray(), []);
  const quickFoods = useLiveQuery(() => db.quickFoods.orderBy('name').toArray(), []);
  const metrics = useLiveQuery(() => db.dailyMetrics.toArray(), []);
  const sessions = useLiveQuery(() => db.workoutSessions.toArray(), []);
  const supplements = useLiveQuery(() => db.supplements.toArray(), []);
  const suppLogsToday = useLiveQuery(
    () => db.supplementLogs.where('dateKey').equals(todayKey).toArray(),
    [todayKey]
  );

  const [loggedToast, setLoggedToast] = useState<string | null>(null);
  const [tdeeSheetOpen, setTdeeSheetOpen] = useState(false);

  const [mealSheetOpen, setMealSheetOpen] = useState(false);
  const [mealName, setMealName] = useState('');
  const [mealType, setMealType] = useState<MealType>('Lunch');
  const [calories, setCalories] = useState('');
  const [proteinG, setProteinG] = useState('');
  const [carbsG, setCarbsG] = useState('');
  const [fatG, setFatG] = useState('');

  const [stapleModalOpen, setStapleModalOpen] = useState(false);
  const [stapleName, setStapleName] = useState('');
  const [stapleMealType, setStapleMealType] = useState<MealType>('Snack');
  const [stapleCal, setStapleCal] = useState('300');
  const [stapleP, setStapleP] = useState('25');
  const [stapleC, setStapleC] = useState('30');
  const [stapleF, setStapleF] = useState('8');

  const [suppModalOpen, setSuppModalOpen] = useState(false);
  const [suppName, setSuppName] = useState('');
  const [suppDosage, setSuppDosage] = useState('5 g');
  const [suppTiming, setSuppTiming] = useState<SupplementTiming>('Morning');

  const [weightInput, setWeightInput] = useState('');
  const [sleepInput, setSleepInput] = useState('');
  const [rhrInput, setRhrInput] = useState('');
  const [energyScore, setEnergyScore] = useState<number>(4);
  const [dailyNote, setDailyNote] = useState('');
  const [bioSavedNotice, setBioSavedNotice] = useState(false);

  const todayMetric = useMemo(
    () => (metrics ?? []).find((m) => m.dateKey === todayKey),
    [metrics, todayKey]
  );

  const nutritionToday = useMemo(
    () => (nutritionAll ?? []).filter((n) => n.dateKey === todayKey),
    [nutritionAll, todayKey]
  );

  useEffect(() => {
    if (todayMetric) {
      setWeightInput(todayMetric.weightKg !== undefined ? String(todayMetric.weightKg) : '');
      setSleepInput(todayMetric.sleepHours !== undefined ? String(todayMetric.sleepHours) : '');
      setRhrInput(todayMetric.restingHrBpm !== undefined ? String(todayMetric.restingHrBpm) : '');
      setEnergyScore(todayMetric.energyScore ?? 4);
      setDailyNote(todayMetric.dailyNote ?? '');
    }
  }, [todayMetric]);

  const totals = useMemo(() => {
    return nutritionToday.reduce(
      (acc, item) => ({
        calories: acc.calories + item.calories,
        proteinG: acc.proteinG + item.proteinG,
        carbsG: acc.carbsG + item.carbsG,
        fatG: acc.fatG + item.fatG,
      }),
      { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 }
    );
  }, [nutritionToday]);

  // Number of >=25g protein boluses today (mTOR leucine threshold pacing)
  const proteinBolusCount = useMemo(
    () => nutritionToday.filter((n) => n.proteinG >= 25).length,
    [nutritionToday]
  );

  const adaptiveTdee = useMemo(() => {
    if (!profile) return null;
    return calculateAdaptiveTdee(
      profile,
      nutritionAll ?? [],
      metrics ?? [],
      (sessions ?? []).filter((s) => s.status === 'completed'),
      todayKey
    );
  }, [profile, nutritionAll, metrics, sessions, todayKey]);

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
    setLoggedToast(`+${qf.calories} kcal · ${qf.proteinG}g protein`);
    window.setTimeout(() => setLoggedToast(null), 2200);
  };

  const handleApplyTdeeCheckIn = async () => {
    if (!adaptiveTdee) return;
    await triggerHaptic('success');
    await db.profile.update('user', {
      calorieTarget: adaptiveTdee.recommendedCalories,
      proteinTargetG: adaptiveTdee.recommendedMacros.proteinG,
      carbsTargetG: adaptiveTdee.recommendedMacros.carbsG,
      fatTargetG: adaptiveTdee.recommendedMacros.fatG,
      estimatedTdeeKcal: adaptiveTdee.estimatedTdeeKcal,
      lastTdeeCheckInDate: todayKey,
    });
    setTdeeSheetOpen(false);
    setLoggedToast(`Updated to ${adaptiveTdee.recommendedCalories} kcal/day`);
    window.setTimeout(() => setLoggedToast(null), 2400);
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
    setMealSheetOpen(false);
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
    const parsedRhr = parseInt(rhrInput, 10);

    await db.dailyMetrics.put({
      ...(existing ?? { dateKey: todayKey, waterMl: 0 }),
      weightKg:
        Number.isFinite(parsedWeight) && parsedWeight > 0
          ? Math.round(parsedWeight * 10) / 10
          : undefined,
      sleepHours:
        Number.isFinite(parsedSleep) && parsedSleep >= 0
          ? Math.round(parsedSleep * 10) / 10
          : undefined,
      restingHrBpm:
        Number.isFinite(parsedRhr) && parsedRhr >= 30 && parsedRhr <= 140 ? parsedRhr : undefined,
      energyScore,
      dailyNote: dailyNote.trim() || undefined,
    });

    setBioSavedNotice(true);
    window.setTimeout(() => setBioSavedNotice(false), 2200);
  };

  const calTarget = profile?.calorieTarget ?? 2550;
  const pTarget = profile?.proteinTargetG ?? 175;
  const cTarget = profile?.carbsTargetG ?? 260;
  const fTarget = profile?.fatTargetG ?? 80;
  const wTarget = profile?.waterTargetMl ?? 3500;

  const calRatio = Math.min(1, Math.max(0, totals.calories / calTarget));
  const arcRadius = 74;
  const arcLen = Math.PI * arcRadius;
  const arcOffset = arcLen - calRatio * arcLen;
  const remainingKcal = Math.max(0, calTarget - totals.calories);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h1 className="text-[26px] sm:text-3xl font-extrabold tracking-tight text-[#0B1220]">Fuel</h1>
        <motion.button
          type="button"
          whileTap={{ scale: 0.94 }}
          onClick={() => setMealSheetOpen(true)}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-2xl bg-[#10B981] px-4 py-2 text-xs font-bold text-white shadow-[0_4px_14px_rgba(16,185,129,0.28)]"
        >
          <Plus className="h-4 w-4" />
          <span>Log meal</span>
        </motion.button>
      </div>

      <AnimatePresence>
        {loggedToast && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className="fixed bottom-24 sm:bottom-6 inset-x-4 sm:inset-x-auto sm:right-6 z-50 rounded-2xl bg-[#0B1220] px-4 py-3 text-center sm:text-left text-xs font-bold text-white shadow-[0_8px_24px_rgba(11,18,32,0.24)]"
          >
            <span className="text-[#34D399]">Logged</span> · {loggedToast}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Promoted Adaptive TDEE Coach Card */}
      {adaptiveTdee && (
        <section className="rounded-[24px] bg-gradient-to-br from-[#EFF6FF]/90 via-white to-[#ECFDF5]/80 p-5 shadow-card border border-[#2563EB]/15 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[#2563EB] text-white shadow-sm">
                <Sparkles className="h-4.5 w-4.5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-extrabold text-[#0B1220]">Adaptive TDEE Coach</span>
                  <span className="rounded-full bg-white px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[#2563EB] border border-[#2563EB]/15">
                    {adaptiveTdee.confidence} conf.
                  </span>
                </div>
                <p className="text-xs font-medium text-[#475569]">{adaptiveTdee.rationale}</p>
              </div>
            </div>

            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={() => setTdeeSheetOpen(true)}
              className={cn(
                'min-h-[40px] rounded-2xl px-4 py-2 text-xs font-bold shadow-sm transition-colors',
                adaptiveTdee.status === 'adjust_recommended'
                  ? 'bg-[#2563EB] text-white'
                  : 'bg-white text-[#0B1220] border border-slate-900/[0.08]'
              )}
            >
              {adaptiveTdee.status === 'adjust_recommended'
                ? `Review Check-In (${adaptiveTdee.calorieDeltaFromCurrent > 0 ? '+' : ''}${adaptiveTdee.calorieDeltaFromCurrent} kcal)`
                : 'Review Check-In'}
            </motion.button>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-2xl bg-white/90 px-3.5 py-2.5 border border-slate-900/[0.04]">
              <div className="text-[10px] font-semibold text-[#64748B]">14d Avg Intake</div>
              <div className="mt-0.5 font-mono text-sm font-extrabold text-[#0B1220] tabular-nums">
                {adaptiveTdee.meanDailyIntakeKcal} kcal
              </div>
            </div>
            <div className="rounded-2xl bg-white/90 px-3.5 py-2.5 border border-slate-900/[0.04]">
              <div className="text-[10px] font-semibold text-[#64748B]">Weekly EMA Trend</div>
              <div className="mt-0.5 font-mono text-sm font-extrabold text-[#10B981] tabular-nums">
                {adaptiveTdee.weeklyTrendChangeKg > 0 ? `+${adaptiveTdee.weeklyTrendChangeKg}` : adaptiveTdee.weeklyTrendChangeKg} kg/wk
              </div>
            </div>
            <div className="rounded-2xl bg-white/90 px-3.5 py-2.5 border border-slate-900/[0.04]">
              <div className="text-[10px] font-semibold text-[#64748B]">True Est. TDEE</div>
              <div className="mt-0.5 font-mono text-sm font-extrabold text-[#2563EB] tabular-nums">
                {adaptiveTdee.estimatedTdeeKcal} kcal
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Calorie Arc Hero + 3 Macro Bars */}
      <section className="rounded-[24px] bg-white p-5 sm:p-6 shadow-card border border-slate-900/[0.05] space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="relative mx-auto sm:mx-0 flex flex-col items-center justify-end h-[112px] w-[184px] shrink-0">
            <svg viewBox="0 0 184 106" className="w-full h-full overflow-visible">
              <defs>
                <linearGradient id="calArcGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#10B981" />
                  <stop offset="100%" stopColor="#34D399" />
                </linearGradient>
              </defs>
              <path
                d="M 18 92 A 74 74 0 0 1 166 92"
                fill="none"
                stroke="#F1F5F9"
                strokeWidth="14"
                strokeLinecap="round"
              />
              <motion.path
                d="M 18 92 A 74 74 0 0 1 166 92"
                fill="none"
                stroke="url(#calArcGrad)"
                strokeWidth="14"
                strokeLinecap="round"
                strokeDasharray={arcLen}
                initial={{ strokeDashoffset: arcLen }}
                animate={{ strokeDashoffset: arcOffset }}
                transition={{ type: 'spring', stiffness: 80, damping: 18 }}
              />
            </svg>
            <div className="absolute bottom-2 flex flex-col items-center">
              <span className="font-mono text-[26px] font-bold tracking-tight text-[#0B1220] tabular-nums leading-none">
                {totals.calories}
              </span>
              <span className="mt-1 text-[11px] font-semibold text-[#64748B]">
                {remainingKcal} kcal left
              </span>
            </div>
          </div>

          <div className="flex-1 grid grid-cols-3 gap-3">
            {[
              { label: 'Protein', val: totals.proteinG, target: pTarget, color: 'bg-[#10B981]', text: 'text-[#059669]', showDots: true },
              { label: 'Carbs', val: totals.carbsG, target: cTarget, color: 'bg-[#2563EB]', text: 'text-[#2563EB]', showDots: false },
              { label: 'Fat', val: totals.fatG, target: fTarget, color: 'bg-[#F59E0B]', text: 'text-[#D97706]', showDots: false },
            ].map((m) => {
              const pct = Math.min(100, Math.round((m.val / m.target) * 100));
              return (
                <div key={m.label} className="rounded-2xl bg-[#F4F6F9] p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#64748B]">{m.label}</span>
                    {m.showDots && (
                      <div className="flex items-center gap-0.5" title={`${proteinBolusCount}/4 ≥25g protein boluses`}>
                        {[0, 1, 2, 3].map((idx) => (
                          <span
                            key={idx}
                            className={cn(
                              'h-1.5 w-1.5 rounded-full',
                              idx < proteinBolusCount ? 'bg-[#10B981]' : 'bg-slate-300'
                            )}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                  <div className={`font-mono text-lg font-extrabold tabular-nums ${m.text}`}>
                    {m.val}g
                  </div>
                  <div className="text-[11px] font-mono text-[#94A3B8]">/ {m.target}g</div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-white">
                    <div className={`h-full rounded-full ${m.color}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Horizontal 1-Tap Staples Strip */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-[15px] font-bold text-[#0B1220]">Quick staples</h2>
          <button
            type="button"
            onClick={() => setStapleModalOpen(true)}
            className="text-xs font-bold text-[#2563EB] hover:underline"
          >
            + Staple
          </button>
        </div>

        <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1">
          {(quickFoods ?? []).map((qf) => (
            <motion.button
              key={qf.id}
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={() => handleLogQuickFood(qf)}
              className="shrink-0 rounded-2xl bg-white px-4 py-3 text-left shadow-card border border-slate-900/[0.05] hover:border-[#10B981]/40"
            >
              <div className="text-xs font-bold text-[#0B1220] whitespace-nowrap">{qf.name}</div>
              <div className="mt-1 font-mono text-[11px] font-semibold text-[#10B981] tabular-nums">
                {qf.calories} kcal · {qf.proteinG}g P
              </div>
            </motion.button>
          ))}
        </div>
      </section>

      {/* Main Split: Today's Meals + Hydration/Recovery */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-7 rounded-[24px] bg-white p-5 shadow-card border border-slate-900/[0.05] space-y-3 self-start">
          <div className="flex items-center justify-between">
            <h2 className="text-[17px] font-bold text-[#0B1220]">Today&apos;s meals</h2>
            <span className="font-mono text-xs font-semibold text-[#64748B]">
              {nutritionToday.length} logged
            </span>
          </div>

          {nutritionToday.length > 0 ? (
            <div className="space-y-2">
              {nutritionToday
                .slice()
                .sort((a, b) => b.createdAt - a.createdAt)
                .map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 rounded-2xl bg-[#F4F6F9] px-3.5 py-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-bold text-[#0B1220]">{item.name}</span>
                        <span className="rounded-lg bg-white px-2 py-0.5 text-[10px] font-semibold text-[#64748B]">
                          {item.mealType}
                        </span>
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] font-medium text-[#64748B] tabular-nums">
                        {item.calories} kcal · {item.proteinG}P · {item.carbsG}C · {item.fatG}F
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label="Delete meal"
                      onClick={() => handleDeleteMeal(item.id)}
                      className="rounded-full p-1.5 text-[#94A3B8] hover:bg-white hover:text-[#EF4444]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
            </div>
          ) : (
            <div className="rounded-2xl bg-[#F4F6F9] py-8 text-center text-xs font-medium text-[#64748B]">
              Tap a staple above or Log meal to add food
            </div>
          )}
        </section>

        <div className="lg:col-span-5 space-y-5">
          <LiquidHydrationCard
            waterMl={todayMetric?.waterMl ?? 0}
            targetMl={wTarget}
            onAddWater={handleAdjustWater}
            showSubtract
          />

          <section className="rounded-[24px] bg-white p-5 shadow-card border border-slate-900/[0.05] space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[17px] font-bold text-[#0B1220]">Supplements</h2>
              <button
                type="button"
                onClick={() => setSuppModalOpen(true)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#F4F6F9] text-[#2563EB]"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {(supplements ?? []).map((supp) => {
                const taken = takenSuppIds.has(supp.id);
                return (
                  <div key={supp.id} className="inline-flex items-center gap-1">
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.94 }}
                      onClick={() => handleToggleSupplement(supp.id)}
                      className={cn(
                        'inline-flex min-h-[38px] items-center gap-1.5 rounded-2xl px-3 py-1.5 text-xs font-semibold transition-colors',
                        taken
                          ? 'bg-[#ECFDF5] text-[#059669] ring-1 ring-[#10B981]/30'
                          : 'bg-[#F4F6F9] text-[#475569]'
                      )}
                    >
                      {taken && <Check className="h-3.5 w-3.5" />}
                      <span>{supp.name}</span>
                      <span className="font-mono text-[10px] opacity-75">{supp.dosage}</span>
                    </motion.button>
                    <button
                      type="button"
                      aria-label="Remove supplement"
                      onClick={() => handleDeleteSupplement(supp.id)}
                      className="rounded-full p-1 text-[#CBD5E1] hover:text-[#EF4444]"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          <form
            onSubmit={handleSaveBiometrics}
            className="rounded-[24px] bg-white p-5 shadow-card border border-slate-900/[0.05] space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[17px] font-bold text-[#0B1220]">Recovery check-in</h2>
              {bioSavedNotice && (
                <span className="rounded-full bg-[#ECFDF5] px-2.5 py-0.5 text-xs font-bold text-[#059669]">
                  Saved
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-2xl bg-[#F4F6F9] px-3 py-2.5">
                <label className="flex items-center gap-1 text-[10px] font-semibold text-[#64748B]">
                  <Scale className="h-3 w-3 text-[#2563EB]" />
                  Weight
                </label>
                <input
                  type="number"
                  step="0.1"
                  placeholder="77.9"
                  value={weightInput}
                  onChange={(e) => setWeightInput(e.target.value)}
                  className="mt-0.5 w-full bg-transparent font-mono text-sm font-bold text-[#0B1220] focus:outline-none"
                />
              </div>
              <div className="rounded-2xl bg-[#F4F6F9] px-3 py-2.5">
                <label className="flex items-center gap-1 text-[10px] font-semibold text-[#64748B]">
                  <Moon className="h-3 w-3 text-[#2563EB]" />
                  Sleep (h)
                </label>
                <input
                  type="number"
                  step="0.5"
                  placeholder="7.5"
                  value={sleepInput}
                  onChange={(e) => setSleepInput(e.target.value)}
                  className="mt-0.5 w-full bg-transparent font-mono text-sm font-bold text-[#0B1220] focus:outline-none"
                />
              </div>
              <div className="rounded-2xl bg-[#F4F6F9] px-3 py-2.5">
                <label className="flex items-center gap-1 text-[10px] font-semibold text-[#64748B]">
                  <HeartPulse className="h-3 w-3 text-[#F97316]" />
                  RHR
                </label>
                <input
                  type="number"
                  placeholder="54"
                  value={rhrInput}
                  onChange={(e) => setRhrInput(e.target.value)}
                  className="mt-0.5 w-full bg-transparent font-mono text-sm font-bold text-[#0B1220] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center gap-1 text-[11px] font-semibold text-[#64748B]">
                <Zap className="h-3 w-3 text-[#F59E0B]" />
                Readiness
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {[1, 2, 3, 4, 5].map((score) => (
                  <button
                    key={score}
                    type="button"
                    onClick={() => setEnergyScore(score)}
                    className={cn(
                      'rounded-xl py-2 font-mono text-sm font-bold transition-colors',
                      energyScore === score ? 'bg-[#0B1220] text-white' : 'bg-[#F4F6F9] text-[#64748B]'
                    )}
                  >
                    {score}
                  </button>
                ))}
              </div>
            </div>

            <textarea
              rows={2}
              placeholder="Notes..."
              value={dailyNote}
              onChange={(e) => setDailyNote(e.target.value)}
              className="w-full rounded-2xl bg-[#F4F6F9] px-3.5 py-2.5 text-sm focus:outline-none"
            />

            <button
              type="submit"
              className="w-full min-h-[42px] rounded-2xl bg-[#0B1220] text-xs font-bold text-white"
            >
              Save check-in
            </button>
          </form>
        </div>
      </div>

      {/* Adaptive TDEE Check-In BottomSheet */}
      <BottomSheet
        open={tdeeSheetOpen}
        onClose={() => setTdeeSheetOpen(false)}
        title="Adaptive TDEE check-in"
        subtitle={adaptiveTdee?.rationale}
      >
        {adaptiveTdee && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl bg-[#F4F6F9] p-3">
                <div className="text-[11px] font-semibold text-[#64748B]">14d Avg Intake</div>
                <div className="mt-0.5 font-mono text-lg font-extrabold text-[#0B1220]">
                  {adaptiveTdee.meanDailyIntakeKcal} kcal
                </div>
                <div className="text-[10px] font-medium text-[#94A3B8]">
                  {adaptiveTdee.validIntakeDays} adherent days
                </div>
              </div>
              <div className="rounded-2xl bg-[#F4F6F9] p-3">
                <div className="text-[11px] font-semibold text-[#64748B]">Estimated TDEE</div>
                <div className="mt-0.5 font-mono text-lg font-extrabold text-[#2563EB]">
                  {adaptiveTdee.estimatedTdeeKcal} kcal
                </div>
                <div className="text-[10px] font-medium text-[#94A3B8]">
                  Confidence: {adaptiveTdee.confidence}
                </div>
              </div>
            </div>

            <div className="rounded-2xl bg-[#0B1220] p-4 text-white space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-300">
                <span>Weekly trend</span>
                <span className="font-mono font-bold text-white">
                  {adaptiveTdee.weeklyTrendChangeKg > 0 ? `+${adaptiveTdee.weeklyTrendChangeKg}` : adaptiveTdee.weeklyTrendChangeKg} kg/wk
                  (Target {adaptiveTdee.targetWeeklyChangeKg})
                </span>
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-xs font-semibold text-emerald-300">Recommended Daily</span>
                <span className="font-mono text-xl font-extrabold">{adaptiveTdee.recommendedCalories} kcal</span>
              </div>
              <div className="grid grid-cols-3 gap-2 pt-1 text-center font-mono text-xs">
                <div className="rounded-xl bg-white/10 py-1.5">
                  <div className="font-bold text-emerald-300">{adaptiveTdee.recommendedMacros.proteinG}g</div>
                  <div className="text-[10px] text-slate-300">Protein</div>
                </div>
                <div className="rounded-xl bg-white/10 py-1.5">
                  <div className="font-bold text-blue-300">{adaptiveTdee.recommendedMacros.carbsG}g</div>
                  <div className="text-[10px] text-slate-300">Carbs</div>
                </div>
                <div className="rounded-xl bg-white/10 py-1.5">
                  <div className="font-bold text-amber-300">{adaptiveTdee.recommendedMacros.fatG}g</div>
                  <div className="text-[10px] text-slate-300">Fat</div>
                </div>
              </div>
            </div>

            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={handleApplyTdeeCheckIn}
              className="w-full min-h-[46px] rounded-2xl bg-[#2563EB] text-sm font-bold text-white"
            >
              Apply coaching targets
            </motion.button>
          </div>
        )}
      </BottomSheet>

      <BottomSheet open={mealSheetOpen} onClose={() => setMealSheetOpen(false)} title="Log meal">
        <form onSubmit={handleLogCustomMeal} className="space-y-3.5">
          <input
            type="text"
            autoFocus
            required
            placeholder="Meal name"
            value={mealName}
            onChange={(e) => setMealName(e.target.value)}
            className="w-full rounded-2xl bg-[#F4F6F9] px-4 py-3 text-sm font-medium"
          />
          <select
            value={mealType}
            onChange={(e) => setMealType(e.target.value as MealType)}
            className="w-full rounded-2xl bg-[#F4F6F9] px-3.5 py-2.5 text-sm font-semibold"
          >
            {MEAL_SLOTS.map((slot) => (
              <option key={slot} value={slot}>
                {slot}
              </option>
            ))}
          </select>
          <div className="grid grid-cols-2 gap-2.5">
            <input type="number" required min="0" placeholder="Calories (kcal)" value={calories} onChange={(e) => setCalories(e.target.value)} className="rounded-2xl bg-[#F4F6F9] px-3.5 py-2.5 font-mono text-sm" />
            <input type="number" min="0" placeholder="Protein (g)" value={proteinG} onChange={(e) => setProteinG(e.target.value)} className="rounded-2xl bg-[#F4F6F9] px-3.5 py-2.5 font-mono text-sm" />
            <input type="number" min="0" placeholder="Carbs (g)" value={carbsG} onChange={(e) => setCarbsG(e.target.value)} className="rounded-2xl bg-[#F4F6F9] px-3.5 py-2.5 font-mono text-sm" />
            <input type="number" min="0" placeholder="Fat (g)" value={fatG} onChange={(e) => setFatG(e.target.value)} className="rounded-2xl bg-[#F4F6F9] px-3.5 py-2.5 font-mono text-sm" />
          </div>
          <button type="submit" className="w-full min-h-[46px] rounded-2xl bg-[#10B981] text-sm font-bold text-white">
            Save meal
          </button>
        </form>
      </BottomSheet>

      <BottomSheet open={stapleModalOpen} onClose={() => setStapleModalOpen(false)} title="New staple food">
        <form onSubmit={handleSaveNewStaple} className="space-y-3">
          <input type="text" required placeholder="Food name" value={stapleName} onChange={(e) => setStapleName(e.target.value)} className="w-full rounded-2xl bg-[#F4F6F9] px-4 py-3 text-sm font-medium" />
          <select value={stapleMealType} onChange={(e) => setStapleMealType(e.target.value as MealType)} className="w-full rounded-2xl bg-[#F4F6F9] px-3.5 py-2.5 text-sm font-semibold">
            {MEAL_SLOTS.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <div className="grid grid-cols-2 gap-2.5">
            <input type="number" placeholder="kcal" value={stapleCal} onChange={(e) => setStapleCal(e.target.value)} className="rounded-2xl bg-[#F4F6F9] px-3.5 py-2.5 font-mono text-sm" />
            <input type="number" placeholder="Protein g" value={stapleP} onChange={(e) => setStapleP(e.target.value)} className="rounded-2xl bg-[#F4F6F9] px-3.5 py-2.5 font-mono text-sm" />
            <input type="number" placeholder="Carbs g" value={stapleC} onChange={(e) => setStapleC(e.target.value)} className="rounded-2xl bg-[#F4F6F9] px-3.5 py-2.5 font-mono text-sm" />
            <input type="number" placeholder="Fat g" value={stapleF} onChange={(e) => setStapleF(e.target.value)} className="rounded-2xl bg-[#F4F6F9] px-3.5 py-2.5 font-mono text-sm" />
          </div>
          <button type="submit" className="w-full min-h-[46px] rounded-2xl bg-[#2563EB] text-sm font-bold text-white">
            Save staple
          </button>
        </form>
      </BottomSheet>

      <BottomSheet open={suppModalOpen} onClose={() => setSuppModalOpen(false)} title="Add supplement">
        <form onSubmit={handleAddSupplement} className="space-y-3">
          <input type="text" required placeholder="Supplement name" value={suppName} onChange={(e) => setSuppName(e.target.value)} className="w-full rounded-2xl bg-[#F4F6F9] px-4 py-3 text-sm font-medium" />
          <div className="grid grid-cols-2 gap-2.5">
            <input type="text" placeholder="Dosage" value={suppDosage} onChange={(e) => setSuppDosage(e.target.value)} className="rounded-2xl bg-[#F4F6F9] px-3.5 py-2.5 text-sm" />
            <select value={suppTiming} onChange={(e) => setSuppTiming(e.target.value as SupplementTiming)} className="rounded-2xl bg-[#F4F6F9] px-3.5 py-2.5 text-sm font-semibold">
              <option value="Morning">Morning</option>
              <option value="Pre-Workout">Pre-Workout</option>
              <option value="Post-Workout">Post-Workout</option>
              <option value="Night">Night</option>
            </select>
          </div>
          <button type="submit" className="w-full min-h-[46px] rounded-2xl bg-[#2563EB] text-sm font-bold text-white">
            Save supplement
          </button>
        </form>
      </BottomSheet>
    </div>
  );
};
