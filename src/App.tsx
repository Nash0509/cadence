import React, { useEffect, useState } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { AppShell } from './components/layout/AppShell';
import { seedInitialData } from './db/seed';
import { initNativeChrome } from './services/nativeBridge';
import { OverviewDashboard } from './features/overview/OverviewDashboard';
import { GymTracker } from './features/gym/GymTracker';
import { GtdTasksView } from './features/tasks/GtdTasksView';
import { BodyNutritionView } from './features/nutrition/BodyNutritionView';
import { VaultSettingsView } from './features/vault/VaultSettingsView';

const ActiveView: React.FC = () => {
  const { activeTab } = useApp();

  switch (activeTab) {
    case 'overview':
      return <OverviewDashboard />;
    case 'gym':
      return <GymTracker />;
    case 'tasks':
      return <GtdTasksView />;
    case 'nutrition':
      return <BodyNutritionView />;
    case 'vault':
      return <VaultSettingsView />;
    default:
      return <OverviewDashboard />;
  }
};

export function App() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let mounted = true;
    Promise.all([seedInitialData(), initNativeChrome()]).finally(() => {
      if (mounted) setReady(true);
    });
    return () => {
      mounted = false;
    };
  }, []);

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F6F8FA] text-sm font-medium text-[#475569]">
        Loading Cadence...
      </div>
    );
  }

  return (
    <AppProvider>
      <AppShell>
        <ActiveView />
      </AppShell>
    </AppProvider>
  );
}

export default App;
