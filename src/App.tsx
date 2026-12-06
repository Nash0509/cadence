import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AppProvider, useApp } from './context/AppContext';
import { AppShell } from './components/layout/AppShell';
import { seedInitialData } from './db/seed';
import { initNativeChrome } from './services/nativeBridge';
import { OverviewDashboard } from './features/overview/OverviewDashboard';
import { GymTracker } from './features/gym/GymTracker';
import { SensorLabView } from './features/sensors/SensorLabView';
import { BodyNutritionView } from './features/nutrition/BodyNutritionView';
import { PlanVaultHubView } from './features/plan/PlanVaultHubView';

const ActiveView: React.FC = () => {
  const { activeTab } = useApp();

  const renderTab = () => {
    switch (activeTab) {
      case 'overview':
        return <OverviewDashboard />;
      case 'gym':
        return <GymTracker />;
      case 'sensors':
        return <SensorLabView />;
      case 'nutrition':
        return <BodyNutritionView />;
      case 'vault':
        return <PlanVaultHubView />;
      default:
        return <OverviewDashboard />;
    }
  };

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={activeTab}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -4 }}
        transition={{ duration: 0.16, ease: 'easeOut' }}
      >
        {renderTab()}
      </motion.div>
    </AnimatePresence>
  );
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
      <div className="flex min-h-screen items-center justify-center bg-[#F4F6F9]">
        <div className="h-7 w-7 animate-spin rounded-full border-2 border-[#2563EB] border-t-transparent" />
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
