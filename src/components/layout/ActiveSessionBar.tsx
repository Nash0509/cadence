import React, { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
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

  if (!activeSession && !isResting) return null;

  return (
    <div className="border-b border-[#E2E8F0] bg-[#EFF6FF] px-4 py-2.5 text-sm">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          {activeSession && (
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-flex h-2 w-2 rounded-full bg-[#2563EB]" />
              <Dumbbell className="h-4 w-4 shrink-0 text-[#2563EB]" />
              <span className="truncate font-semibold text-[#0F172A]">{activeSession.name}</span>
              <span className="rounded-md bg-white px-2 py-0.5 font-mono text-xs font-medium text-[#2563EB] border border-[#BFDBFE] tabular-nums">
                {formatDurationMinutes(elapsedSec)}
              </span>
            </div>
          )}

          {isResting && (
            <div className="flex items-center gap-1.5 rounded-md border border-[#FDE68A] bg-[#FEF3C7] px-2.5 py-0.5 text-xs font-medium text-[#92400E]">
              <Timer className="h-3.5 w-3.5 text-[#D97706]" />
              <span>Rest</span>
              <span className="font-mono font-semibold tabular-nums">
                {formatDurationMinutes(restRemainingSec)}
              </span>
              <button
                type="button"
                onClick={() => adjustRestTimer(15)}
                className="ml-1 rounded px-1.5 py-0.5 hover:bg-[#FDE68A]/60 font-mono"
              >
                +15s
              </button>
              <button
                type="button"
                onClick={skipRestTimer}
                aria-label="Skip rest timer"
                className="rounded p-0.5 hover:bg-[#FDE68A]/60"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          )}
        </div>

        {activeSession && activeTab !== 'gym' && (
          <button
            type="button"
            onClick={() => setActiveTab('gym')}
            className="rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
          >
            Return to session
          </button>
        )}
      </div>
    </div>
  );
};
