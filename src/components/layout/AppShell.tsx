import React from 'react';
import { Activity, CheckSquare, Database, Dumbbell, LayoutDashboard, Utensils } from 'lucide-react';
import { useApp, type NavTab } from '../../context/AppContext';
import { cn } from '../../lib/cn';
import { ActiveSessionBar } from './ActiveSessionBar';
import { isNativeApp } from '../../services/nativeBridge';

interface NavItem {
  id: NavTab;
  label: string;
  icon: React.FC<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'gym', label: 'Gym', icon: Dumbbell },
  { id: 'tasks', label: 'Tasks', icon: CheckSquare },
  { id: 'nutrition', label: 'Body & Fuel', icon: Utensils },
  { id: 'vault', label: 'Vault', icon: Database },
];

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { activeTab, setActiveTab } = useApp();
  const native = isNativeApp();

  return (
    <div className="min-h-screen bg-[#F6F8FA] text-[#0F172A] flex flex-col md:flex-row">
      {/* Desktop Left Sidebar */}
      <aside className="hidden md:flex md:w-60 md:shrink-0 md:flex-col border-r border-[#E2E8F0] bg-white sticky top-0 h-screen">
        <div className="flex items-center gap-2.5 border-b border-[#E2E8F0] px-5 py-4">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#2563EB] text-white">
            <Activity className="h-4 w-4" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight text-[#0F172A]">Cadence</div>
            <div className="text-xs text-[#64748B]">Health & execution</div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-4" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={cn(
                  'flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                  active
                    ? 'bg-[#EFF6FF] text-[#2563EB]'
                    : 'text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]'
                )}
              >
                <Icon className={cn('h-4 w-4', active ? 'text-[#2563EB]' : 'text-[#64748B]')} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[#E2E8F0] px-4 py-3 text-xs text-[#64748B]">
          <div className="flex items-center justify-between">
            <span>Storage</span>
            <span className="font-mono text-[#059669] font-medium">Offline-first</span>
          </div>
          <div className="mt-1 flex items-center justify-between">
            <span>Runtime</span>
            <span className="font-mono text-[#475569]">{native ? 'Capacitor Android' : 'Web App'}</span>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 pb-20 md:pb-0">
        {/* Mobile Top Header */}
        <header className="md:hidden sticky top-0 z-30 border-b border-[#E2E8F0] bg-white safe-top">
          <div className="flex items-center justify-between px-4 py-3">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#2563EB] text-white">
                <Activity className="h-4 w-4" />
              </div>
              <span className="text-sm font-bold text-[#0F172A]">Cadence</span>
            </div>
            <span className="rounded-md bg-[#F1F5F9] px-2 py-0.5 text-[11px] font-medium text-[#475569]">
              {NAV_ITEMS.find((n) => n.id === activeTab)?.label}
            </span>
          </div>
        </header>

        <ActiveSessionBar />

        <main className="flex-1 px-4 py-5 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl">{children}</div>
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-[#E2E8F0] bg-white safe-bottom"
        aria-label="Mobile navigation"
      >
        <div className="grid grid-cols-5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={cn(
                  'flex min-h-[54px] flex-col items-center justify-center gap-1 px-1 py-1.5 text-[11px] font-medium transition-colors',
                  active ? 'text-[#2563EB]' : 'text-[#64748B]'
                )}
              >
                <Icon className={cn('h-5 w-5', active ? 'text-[#2563EB]' : 'text-[#64748B]')} />
                <span className="truncate max-w-full">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
