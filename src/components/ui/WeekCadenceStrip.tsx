import React from 'react';
import { format, parseISO } from 'date-fns';
import { getRecentDateKeys, toDateKey } from '../../lib/date';
import { cn } from '../../lib/cn';

interface DaySummary {
  dateKey: string;
  hasWorkout: boolean;
  habitsRatio: number; // 0..1
}

interface WeekCadenceStripProps {
  summaries: Map<string, DaySummary>;
}

export const WeekCadenceStrip: React.FC<WeekCadenceStripProps> = ({ summaries }) => {
  const todayKey = toDateKey();
  const days = getRecentDateKeys(7);

  return (
    <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
      {days.map((dk) => {
        const dt = parseISO(dk);
        const letter = format(dt, 'EEEEE');
        const dayNum = format(dt, 'd');
        const isToday = dk === todayKey;
        const summary = summaries.get(dk);
        const ratio = summary ? Math.min(1, Math.max(0, summary.habitsRatio)) : 0;
        const hasWorkout = summary?.hasWorkout ?? false;

        const r = 13;
        const c = 2 * Math.PI * r;
        const offset = c - ratio * c;

        return (
          <div
            key={dk}
            className={cn(
              'flex flex-col items-center justify-center rounded-2xl py-2 transition-colors',
              isToday
                ? 'bg-[#0B1220] text-white shadow-[0_4px_12px_rgba(11,18,32,0.16)]'
                : 'bg-white text-[#64748B] border border-slate-900/[0.04] shadow-[0_1px_4px_rgba(15,23,42,0.03)]'
            )}
          >
            <span className={cn('text-[10px] font-semibold', isToday ? 'text-slate-300' : 'text-[#94A3B8]')}>
              {letter}
            </span>

            <div className="relative mt-1 flex h-8 w-8 items-center justify-center">
              <svg width="32" height="32" className="-rotate-90">
                <circle
                  cx="16"
                  cy="16"
                  r={r}
                  fill="none"
                  stroke={isToday ? 'rgba(255,255,255,0.18)' : '#F1F5F9'}
                  strokeWidth="2.75"
                />
                {ratio > 0 && (
                  <circle
                    cx="16"
                    cy="16"
                    r={r}
                    fill="none"
                    stroke={hasWorkout ? '#F97316' : isToday ? '#60A5FA' : '#10B981'}
                    strokeWidth="2.75"
                    strokeLinecap="round"
                    strokeDasharray={c}
                    strokeDashoffset={offset}
                  />
                )}
              </svg>
              <span
                className={cn(
                  'absolute font-mono text-[11px] font-semibold tabular-nums',
                  isToday ? 'text-white' : 'text-[#0B1220]'
                )}
              >
                {dayNum}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
};
