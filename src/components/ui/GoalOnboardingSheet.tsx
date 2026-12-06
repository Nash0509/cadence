import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Flame, Scale, Sparkles, Trophy } from 'lucide-react';
import { db } from '../../db/database';
import type { BiologicalSex, ExperienceLevel, FitnessGoal, UserProfile } from '../../db/types';
import { calculateBmrAndMacros, defaultWeeklyRateForGoal } from '../../lib/coachingEngine';
import { cn } from '../../lib/cn';
import { triggerHaptic } from '../../services/nativeBridge';
import { BottomSheet } from './BottomSheet';

interface GoalOnboardingSheetProps {
  open: boolean;
  onClose: () => void;
  profile: UserProfile;
  currentWeightKg: number;
  weeklySessions: number;
}

const GOALS: {
  id: FitnessGoal;
  title: string;
  subtitle: string;
  icon: React.FC<{ className?: string }>;
  accent: string;
}[] = [
  { id: 'cut', title: 'Fat Loss (Cut)', subtitle: '-0.5% BW / wk · Preserve muscle', icon: Flame, accent: 'text-[#F97316]' },
  { id: 'lean_bulk', title: 'Lean Bulk', subtitle: '+0.25% BW / wk · Minimal fat gain', icon: Sparkles, accent: 'text-[#10B981]' },
  { id: 'recomp', title: 'Body Recomp', subtitle: '0% BW · High protein recomposition', icon: Scale, accent: 'text-[#2563EB]' },
  { id: 'strength_peak', title: 'Strength Peak', subtitle: '+0.12% BW · Neural & 1RM focus', icon: Trophy, accent: 'text-[#F59E0B]' },
];

export const GoalOnboardingSheet: React.FC<GoalOnboardingSheetProps> = ({
  open,
  onClose,
  profile,
  currentWeightKg,
  weeklySessions,
}) => {
  const [goal, setGoal] = useState<FitnessGoal>(profile.goal ?? 'cut');
  const [weeklyRatePct, setWeeklyRatePct] = useState<number>(
    profile.weeklyRatePct ?? defaultWeeklyRateForGoal(profile.goal ?? 'cut')
  );
  const [experienceLevel, setExperienceLevel] = useState<ExperienceLevel>(
    profile.experienceLevel ?? 'intermediate'
  );
  const [sex, setSex] = useState<BiologicalSex>(profile.sex ?? 'male');
  const [age, setAge] = useState<number>(profile.age ?? 25);
  const [heightCm, setHeightCm] = useState<number>(profile.heightCm ?? 176);
  const [targetWeightKg, setTargetWeightKg] = useState<number>(profile.targetWeightKg);

  const handleSelectGoal = (g: FitnessGoal) => {
    setGoal(g);
    setWeeklyRatePct(defaultWeeklyRateForGoal(g));
  };

  const preview = useMemo(
    () =>
      calculateBmrAndMacros({
        weightKg: currentWeightKg,
        heightCm,
        age,
        sex,
        weeklySessions,
        goal,
        weeklyRatePct,
        targetWeightKg,
      }),
    [currentWeightKg, heightCm, age, sex, weeklySessions, goal, weeklyRatePct, targetWeightKg]
  );

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    await triggerHaptic('success');
    await db.profile.update('user', {
      goal,
      weeklyRatePct,
      experienceLevel,
      sex,
      age,
      heightCm,
      targetWeightKg,
      calorieTarget: preview.calories,
      proteinTargetG: preview.proteinG,
      carbsTargetG: preview.carbsG,
      fatTargetG: preview.fatG,
      estimatedTdeeKcal: preview.priorTdeeKcal,
      onboardingComplete: true,
    });
    onClose();
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Fitness goal & physiology"
      subtitle="Calibrates TDEE, macros, and cut-phase recovery landmarks."
    >
      <form onSubmit={handleApply} className="space-y-4">
        <div className="grid grid-cols-2 gap-2">
          {GOALS.map((item) => {
            const Icon = item.icon;
            const active = goal === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectGoal(item.id)}
                className={cn(
                  'rounded-2xl p-3 text-left transition-all',
                  active
                    ? 'bg-[#EFF6FF] ring-2 ring-[#2563EB]'
                    : 'bg-[#F4F6F9] hover:bg-slate-200/60'
                )}
              >
                <div className="flex items-center gap-1.5">
                  <Icon className={cn('h-4 w-4', item.accent)} />
                  <span className="text-xs font-bold text-[#0B1220]">{item.title}</span>
                </div>
                <div className="mt-1 text-[11px] font-medium text-[#64748B]">{item.subtitle}</div>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div className="rounded-2xl bg-[#F4F6F9] px-3 py-2">
            <label className="block text-[10px] font-semibold text-[#64748B]">Level</label>
            <select
              value={experienceLevel}
              onChange={(e) => setExperienceLevel(e.target.value as ExperienceLevel)}
              className="mt-0.5 w-full bg-transparent text-xs font-bold text-[#0B1220] focus:outline-none"
            >
              <option value="beginner">Beginner</option>
              <option value="intermediate">Intermediate</option>
              <option value="advanced">Advanced</option>
            </select>
          </div>
          <div className="rounded-2xl bg-[#F4F6F9] px-3 py-2">
            <label className="block text-[10px] font-semibold text-[#64748B]">Sex</label>
            <select
              value={sex}
              onChange={(e) => setSex(e.target.value as BiologicalSex)}
              className="mt-0.5 w-full bg-transparent text-xs font-bold text-[#0B1220] focus:outline-none"
            >
              <option value="male">Male</option>
              <option value="female">Female</option>
            </select>
          </div>
          <div className="rounded-2xl bg-[#F4F6F9] px-3 py-2">
            <label className="block text-[10px] font-semibold text-[#64748B]">Height (cm)</label>
            <input
              type="number"
              value={heightCm}
              onChange={(e) => setHeightCm(Number(e.target.value) || 170)}
              className="mt-0.5 w-full bg-transparent font-mono text-xs font-bold text-[#0B1220] focus:outline-none"
            />
          </div>
          <div className="rounded-2xl bg-[#F4F6F9] px-3 py-2">
            <label className="block text-[10px] font-semibold text-[#64748B]">Target kg</label>
            <input
              type="number"
              step="0.5"
              value={targetWeightKg}
              onChange={(e) => setTargetWeightKg(Number(e.target.value) || 75)}
              className="mt-0.5 w-full bg-transparent font-mono text-xs font-bold text-[#0B1220] focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-2xl bg-[#F4F6F9] px-3 py-2">
            <label className="block text-[10px] font-semibold text-[#64748B]">Age</label>
            <input
              type="number"
              value={age}
              onChange={(e) => setAge(Number(e.target.value) || 25)}
              className="mt-0.5 w-full bg-transparent font-mono text-xs font-bold text-[#0B1220] focus:outline-none"
            />
          </div>
          <div className="rounded-2xl bg-[#F4F6F9] px-3 py-2">
            <label className="block text-[10px] font-semibold text-[#64748B]">
              Rate ({weeklyRatePct > 0 ? `+${weeklyRatePct}` : weeklyRatePct}%/wk)
            </label>
            <input
              type="range"
              min="-1.0"
              max="0.5"
              step="0.05"
              value={weeklyRatePct}
              onChange={(e) => setWeeklyRatePct(Number(e.target.value))}
              className="mt-1.5 w-full accent-[#2563EB]"
            />
          </div>
        </div>

        {/* Live Prescription Preview */}
        <div className="rounded-2xl bg-gradient-to-br from-[#EFF6FF] to-[#ECFDF5] border border-[#2563EB]/15 p-4 text-[#0B1220] space-y-2.5">
          <div className="flex items-center justify-between text-xs text-[#475569]">
            <span className="font-semibold">Estimated TDEE</span>
            <span className="font-mono font-bold text-[#0B1220]">{preview.priorTdeeKcal} kcal</span>
          </div>
          <div className="flex items-baseline justify-between">
            <span className="text-xs font-bold text-[#2563EB]">Daily Target</span>
            <span className="font-mono text-xl font-extrabold text-[#0B1220]">{preview.calories} kcal</span>
          </div>
          <div className="grid grid-cols-3 gap-2 pt-1 text-center font-mono text-xs">
            <div className="rounded-xl bg-white/90 py-1.5 border border-slate-900/[0.05]">
              <div className="font-bold text-[#059669]">{preview.proteinG}g</div>
              <div className="text-[10px] font-semibold text-[#64748B]">Protein</div>
            </div>
            <div className="rounded-xl bg-white/90 py-1.5 border border-slate-900/[0.05]">
              <div className="font-bold text-[#2563EB]">{preview.carbsG}g</div>
              <div className="text-[10px] font-semibold text-[#64748B]">Carbs</div>
            </div>
            <div className="rounded-xl bg-white/90 py-1.5 border border-slate-900/[0.05]">
              <div className="font-bold text-[#D97706]">{preview.fatG}g</div>
              <div className="text-[10px] font-semibold text-[#64748B]">Fat</div>
            </div>
          </div>
        </div>

        <motion.button
          type="submit"
          whileTap={{ scale: 0.97 }}
          className="w-full min-h-[46px] rounded-2xl bg-[#2563EB] text-sm font-bold text-white"
        >
          Apply coaching targets
        </motion.button>
      </form>
    </BottomSheet>
  );
};
