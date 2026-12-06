import React from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { motion } from 'framer-motion';
import { Activity, Compass, Dumbbell, Flame, Sparkles, Target } from 'lucide-react';
import { db } from '../../db/database';
import { clearDemoLogsKeepSetup } from '../../db/seed';
import { useApp, type NavTab } from '../../context/AppContext';
import { cn } from '../../lib/cn';
import { triggerHaptic } from '../../services/nativeBridge';
import { ActiveSessionBar } from './ActiveSessionBar';

interface NavItem {
  id: NavTab;
  label: string;
  icon: React.FC<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Coach', icon: Sparkles },
  { id: 'gym', label: 'Train', icon: Dumbbell },
  { id: 'sensors', label: 'Sensors', icon: Compass },
  { id: 'nutrition', label: 'Fuel', icon: Flame },
  { id: 'vault', label: 'Plan', icon: Target },
];

const GOAL_SHORT_LABEL: Record<string, string> = {
  cut: 'Cut',
  lean_bulk: 'Lean Bulk',
  recomp: 'Recomp',
  strength_peak: 'Strength',
};

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { activeTab, setActiveTab } = useApp();
  const profile = useLiveQuery(() => db.profile.get('user'), []);

  const handleNav = (id: NavTab) => {
    void triggerHaptic('light');
    setActiveTab(id);
  };

  const handleClearSample = async () => {
    await triggerHaptic('medium');
    await clearDemoLogsKeepSetup();
  };

  const goalName = GOAL_SHORT_LABEL[profile?.goal ?? 'cut'] ?? 'Cut';

  return (
    <div className="min-h-screen bg-[#F4F6F9] text-[#0B1220] flex flex-col md:flex-row">
      {/* Desktop Frosted Left Sidebar */}
      <aside className="hidden md:flex md:w-64 md:shrink-0 md:flex-col border-r border-slate-900/[0.06] bg-white/90 backdrop-blur-xl sticky top-0 h-screen">
        <div className="flex items-center justify-between px-5 py-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] text-white shadow-[0_4px_12px_rgba(37,99,235,0.28)]">
              <Activity className="h-4.5 w-4.5" />
            </div>
            <div>
              <div className="text-[17px] font-extrabold tracking-tight text-[#0B1220] leading-none">
                Cadence
              </div>
              <div className="mt-1 text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                Performance &amp; Sensor OS
              </div>
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-2" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={cn(
                  'relative flex w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-semibold transition-colors',
                  active ? 'text-[#2563EB]' : 'text-[#64748B] hover:text-[#0B1220]'
                )}
              >
                {active && (
                  <motion.span
                    layoutId="desktopNavPill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-2xl bg-[#EFF6FF]"
                  />
                )}
                <Icon className={cn('relative z-10 h-4 w-4', active ? 'text-[#2563EB]' : 'text-[#94A3B8]')} />
                <span className="relative z-10">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 space-y-2.5">
          {profile && (
            <button
              type="button"
              onClick={() => handleNav('vault')}
              className="w-full rounded-2xl bg-gradient-to-br from-[#EFF6FF] to-[#ECFDF5] border border-[#2563EB]/15 px-3.5 py-2.5 text-left transition-colors hover:border-[#2563EB]/30"
            >
              <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-[#2563EB]">
                <span>{goalName} Phase</span>
                <span className="font-mono">{profile.targetWeightKg} kg</span>
              </div>
              <div className="mt-0.5 font-mono text-xs font-bold text-[#0B1220]">
                TDEE {profile.estimatedTdeeKcal ?? 2950} kcal
              </div>
            </button>
          )}
          {profile?.hasDemoData && (
            <button
              type="button"
              onClick={handleClearSample}
              className="flex w-full items-center justify-between rounded-2xl bg-[#EFF6FF] px-3.5 py-2.5 text-xs font-semibold text-[#2563EB] transition-colors hover:bg-blue-100/70"
            >
              <span className="flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5" />
                Sample data
              </span>
              <span className="underline">Clear</span>
            </button>
          )}
        </div>
      </aside>

      {/* Main Scroll Column */}
      <div className="flex-1 flex flex-col min-w-0 pb-28 md:pb-8">
        {/* Minimal Mobile Header */}
        <header className="md:hidden sticky top-0 z-30 bg-[#F4F6F9]/85 backdrop-blur-xl safe-top">
          <div className="flex items-center justify-between px-4 py-3 gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] text-white shadow-[0_3px_10px_rgba(37,99,235,0.28)]">
                <Activity className="h-4 w-4" />
              </div>
              <span className="text-[16px] font-extrabold tracking-tight text-[#0B1220]">Cadence</span>
              {profile && (
                <button
                  type="button"
                  onClick={() => handleNav('vault')}
                  className="truncate rounded-full bg-[#EFF6FF] px-2.5 py-0.5 text-[10px] font-bold text-[#2563EB]"
                >
                  {goalName} · {profile.targetWeightKg}kg
                </button>
              )}
            </div>

            {profile?.hasDemoData && (
              <button
                type="button"
                onClick={handleClearSample}
                className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-[11px] font-semibold text-[#2563EB] shadow-sm border border-slate-900/[0.06]"
              >
                <Sparkles className="h-3 w-3" />
                <span>Sample · Clear</span>
              </button>
            )}
          </div>
        </header>

        <ActiveSessionBar />

        <main className="flex-1 px-4 pt-2 pb-4 sm:px-6 sm:pt-6 lg:px-8">
          <div className="mx-auto max-w-5xl">{children}</div>
        </main>
      </div>

      {/* Floating Frosted Glass Mobile Dock */}
      <nav
        className="md:hidden fixed bottom-3 inset-x-3 z-40 rounded-[26px] border border-slate-900/[0.07] bg-white/90 backdrop-blur-xl shadow-dock safe-bottom"
        aria-label="Mobile navigation"
      >
        <div className="grid grid-cols-5 p-1.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={cn(
                  'relative flex min-h-[50px] flex-col items-center justify-center gap-0.5 rounded-2xl px-1 py-1 text-[11px] font-semibold transition-colors',
                  active ? 'text-[#2563EB]' : 'text-[#64748B]'
                )}
              >
                {active && (
                  <motion.span
                    layoutId="mobileNavPill"
                    transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                    className="absolute inset-0 rounded-2xl bg-[#EFF6FF]"
                  />
                )}
                <Icon className={cn('relative z-10 h-5 w-5', active ? 'text-[#2563EB]' : 'text-[#94A3B8]')} />
                <span className="relative z-10 truncate max-w-full">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
