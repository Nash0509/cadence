import React, { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'framer-motion';
import { Dumbbell, Timer, X } from 'lucide-react';
import { db } from '../../db/database';
import { useApp } from '../../context/AppContext';
import { formatDurationMinutes } from '../../lib/date';

export const ActiveSessionBar: React.FC = () => {
  const { activeTab, setActiveTab, isResting, restRemainingSec, adjustRestTimer, skipRestTimer } =
    useApp();

  const activeSession = useLiveQuery(
    () => db.workoutSessions.where('status').equals('active').first(),
    []
  );

  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (!activeSession) {
      setElapsedSec(0);
      return;
    }
    const update = () => {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - activeSession.startedAt) / 1000)));
    };
    update();
    const id = window.setInterval(update, 1000);
    return () => window.clearInterval(id);
  }, [activeSession]);

  return (
    <AnimatePresence>
      {(activeSession || isResting) && (
        <motion.div
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -12 }}
          transition={{ type: 'spring', stiffness: 360, damping: 28 }}
          className="px-4 pt-2 sm:px-6 lg:px-8"
        >
          <div className="mx-auto max-w-5xl rounded-2xl bg-[#0B1220] px-4 py-2.5 text-white shadow-[0_6px_20px_rgba(11,18,32,0.16)] flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              {activeSession && (
                <div className="flex items-center gap-2 min-w-0">
                  <span className="relative flex h-2.5 w-2.5 shrink-0">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#FB7185] opacity-75" />
                    <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#F97316]" />
                  </span>
                  <Dumbbell className="h-4 w-4 shrink-0 text-[#FB923C]" />
                  <span className="truncate text-xs sm:text-sm font-semibold">{activeSession.name}</span>
                  <span className="rounded-lg bg-white/10 px-2 py-0.5 font-mono text-xs font-medium text-white tabular-nums">
                    {formatDurationMinutes(elapsedSec)}
                  </span>
                </div>
              )}

              {isResting && (
                <div className="flex items-center gap-1.5 rounded-xl bg-amber-400/20 px-2.5 py-1 text-xs font-semibold text-amber-200">
                  <Timer className="h-3.5 w-3.5 text-amber-300" />
                  <span className="font-mono tabular-nums">{formatDurationMinutes(restRemainingSec)}</span>
                  <button
                    type="button"
                    onClick={() => adjustRestTimer(15)}
                    className="ml-1 rounded-md bg-white/10 px-1.5 py-0.5 font-mono text-[11px] hover:bg-white/20"
                  >
                    +15s
                  </button>
                  <button
                    type="button"
                    onClick={skipRestTimer}
                    aria-label="Skip rest timer"
                    className="rounded p-0.5 hover:bg-white/15"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              )}
            </div>

            {activeSession && activeTab !== 'gym' && (
              <motion.button
                type="button"
                whileTap={{ scale: 0.95 }}
                onClick={() => setActiveTab('gym')}
                className="rounded-xl bg-gradient-to-r from-[#F97316] to-[#FB7185] px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm"
              >
                Resume
              </motion.button>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
