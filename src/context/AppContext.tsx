import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { triggerHaptic } from '../services/nativeBridge';

export type NavTab = 'overview' | 'gym' | 'sensors' | 'nutrition' | 'vault';

interface AppContextValue {
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;
  restRemainingSec: number;
  restTotalSec: number;
  isResting: boolean;
  startRestTimer: (seconds: number) => void;
  adjustRestTimer: (deltaSec: number) => void;
  skipRestTimer: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [restEndTimeMs, setRestEndTimeMs] = useState<number | null>(null);
  const [restTotalSec, setRestTotalSec] = useState<number>(0);
  const [restRemainingSec, setRestRemainingSec] = useState<number>(0);

  const startRestTimer = useCallback((seconds: number) => {
    const clean = Math.max(10, Math.round(seconds));
    setRestTotalSec(clean);
    setRestRemainingSec(clean);
    setRestEndTimeMs(Date.now() + clean * 1000);
  }, []);

  const adjustRestTimer = useCallback((deltaSec: number) => {
    setRestEndTimeMs((prev) => {
      if (!prev) return null;
      const next = prev + deltaSec * 1000;
      if (next <= Date.now()) {
        setRestRemainingSec(0);
        return null;
      }
      setRestRemainingSec(Math.ceil((next - Date.now()) / 1000));
      setRestTotalSec((t) => Math.max(t, Math.ceil((next - Date.now()) / 1000)));
      return next;
    });
  }, []);

  const skipRestTimer = useCallback(() => {
    setRestEndTimeMs(null);
    setRestRemainingSec(0);
    setRestTotalSec(0);
  }, []);

  useEffect(() => {
    if (!restEndTimeMs) return;
    const interval = window.setInterval(() => {
      const remaining = Math.ceil((restEndTimeMs - Date.now()) / 1000);
      if (remaining <= 0) {
        setRestRemainingSec(0);
        setRestEndTimeMs(null);
        void triggerHaptic('success');
      } else {
        setRestRemainingSec(remaining);
      }
    }, 250);
    return () => window.clearInterval(interval);
  }, [restEndTimeMs]);

  return (
    <AppContext.Provider
      value={{
        activeTab,
        setActiveTab,
        restRemainingSec,
        restTotalSec,
        isResting: restEndTimeMs !== null && restRemainingSec > 0,
        startRestTimer,
        adjustRestTimer,
        skipRestTimer,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
