import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import type { MuscleGroup } from '../../db/types';
import type { MuscleVolumeRecovery } from '../../lib/coachingEngine';
import { cn } from '../../lib/cn';

interface MuscleVolumeMapProps {
  stats: MuscleVolumeRecovery[];
}

function getZonePalette(item: MuscleVolumeRecovery): {
  fill: string;
  badgeBg: string;
  badgeText: string;
  zoneLabel: string;
} {
  if (item.zone === 'over_mrv' || item.recoveryStatus === 'fatigued') {
    return {
      fill: '#F97316',
      badgeBg: 'bg-[#FFF7ED]',
      badgeText: 'text-[#EA580C]',
      zoneLabel: item.zone === 'over_mrv' ? 'Over MRV' : 'Fatigued',
    };
  }
  if (item.zone === 'approaching_mrv' || item.recoveryStatus === 'recovering') {
    return {
      fill: '#F59E0B',
      badgeBg: 'bg-[#FEF3C7]',
      badgeText: 'text-[#B45309]',
      zoneLabel: item.zone === 'approaching_mrv' ? 'Near MRV' : 'Recovering',
    };
  }
  if (item.zone === 'under_mev') {
    return {
      fill: '#3B82F6',
      badgeBg: 'bg-[#EFF6FF]',
      badgeText: 'text-[#2563EB]',
      zoneLabel: 'Under MEV',
    };
  }
  return {
    fill: '#10B981',
    badgeBg: 'bg-[#ECFDF5]',
    badgeText: 'text-[#059669]',
    zoneLabel: 'Optimal MAV',
  };
}

export const MuscleVolumeMap: React.FC<MuscleVolumeMapProps> = ({ stats }) => {
  const [selected, setSelected] = useState<MuscleGroup>('Chest');

  const statsMap = useMemo(() => new Map(stats.map((s) => [s.muscle, s])), [stats]);
  const selectedStat = statsMap.get(selected) ?? stats[0];

  const fillFor = (m: MuscleGroup, fallback = '#CBD5E1') => {
    const item = statsMap.get(m);
    if (!item) return fallback;
    const p = getZonePalette(item);
    return p.fill;
  };

  const opacityFor = (m: MuscleGroup) => (selected === m ? 0.95 : 0.68);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
        {/* Front & Back Interactive Silhouettes */}
        <div className="sm:col-span-5 rounded-2xl bg-[#F4F6F9] p-3 flex items-center justify-center">
          <svg
            viewBox="0 0 280 220"
            className="w-full max-w-[260px] h-auto select-none"
            role="img"
            aria-label="Muscle volume and recovery map"
          >
            {/* FRONT VIEW (Left) */}
            <g transform="translate(8, 6)">
              <text x="58" y="10" textAnchor="middle" fill="#94A3B8" fontSize="9" fontWeight="700">
                FRONT
              </text>
              {/* Head */}
              <circle cx="58" cy="26" r="10" fill="#E2E8F0" />
              {/* Neck/Torso Frame */}
              <path
                d="M42 40 L74 40 L78 88 L72 118 L44 118 L38 88 Z"
                fill="#E2E8F0"
              />
              {/* Shoulders (Front Delts) */}
              <g
                onClick={() => setSelected('Shoulders')}
                className="cursor-pointer transition-opacity"
              >
                <ellipse
                  cx="35"
                  cy="49"
                  rx="8"
                  ry="9"
                  fill={fillFor('Shoulders')}
                  opacity={opacityFor('Shoulders')}
                  stroke={selected === 'Shoulders' ? '#0B1220' : 'none'}
                  strokeWidth="1.5"
                />
                <ellipse
                  cx="81"
                  cy="49"
                  rx="8"
                  ry="9"
                  fill={fillFor('Shoulders')}
                  opacity={opacityFor('Shoulders')}
                  stroke={selected === 'Shoulders' ? '#0B1220' : 'none'}
                  strokeWidth="1.5"
                />
              </g>
              {/* Chest (Pecs) */}
              <g onClick={() => setSelected('Chest')} className="cursor-pointer">
                <path
                  d="M41 44 L57 44 L57 67 Q46 69 40 61 Z"
                  fill={fillFor('Chest')}
                  opacity={opacityFor('Chest')}
                  stroke={selected === 'Chest' ? '#0B1220' : 'none'}
                  strokeWidth="1.5"
                />
                <path
                  d="M59 44 L75 44 L76 61 Q70 69 59 67 Z"
                  fill={fillFor('Chest')}
                  opacity={opacityFor('Chest')}
                  stroke={selected === 'Chest' ? '#0B1220' : 'none'}
                  strokeWidth="1.5"
                />
              </g>
              {/* Core (Abs) */}
              <g onClick={() => setSelected('Core')} className="cursor-pointer">
                <rect
                  x="46"
                  y="71"
                  width="24"
                  height="38"
                  rx="6"
                  fill={fillFor('Core')}
                  opacity={opacityFor('Core')}
                  stroke={selected === 'Core' ? '#0B1220' : 'none'}
                  strokeWidth="1.5"
                />
              </g>
              {/* Arms (Biceps/Forearms) */}
              <g onClick={() => setSelected('Arms')} className="cursor-pointer">
                <rect
                  x="25"
                  y="59"
                  width="11"
                  height="46"
                  rx="5.5"
                  fill={fillFor('Arms')}
                  opacity={opacityFor('Arms')}
                  stroke={selected === 'Arms' ? '#0B1220' : 'none'}
                  strokeWidth="1.5"
                />
                <rect
                  x="80"
                  y="59"
                  width="11"
                  height="46"
                  rx="5.5"
                  fill={fillFor('Arms')}
                  opacity={opacityFor('Arms')}
                  stroke={selected === 'Arms' ? '#0B1220' : 'none'}
                  strokeWidth="1.5"
                />
              </g>
              {/* Legs (Quads/Calves) */}
              <g onClick={() => setSelected('Legs')} className="cursor-pointer">
                <path
                  d="M42 120 L56 120 L54 196 Q47 199 42 195 Z"
                  fill={fillFor('Legs')}
                  opacity={opacityFor('Legs')}
                  stroke={selected === 'Legs' ? '#0B1220' : 'none'}
                  strokeWidth="1.5"
                />
                <path
                  d="M60 120 L74 120 L74 195 Q69 199 62 196 Z"
                  fill={fillFor('Legs')}
                  opacity={opacityFor('Legs')}
                  stroke={selected === 'Legs' ? '#0B1220' : 'none'}
                  strokeWidth="1.5"
                />
              </g>
            </g>

            {/* BACK VIEW (Right) */}
            <g transform="translate(152, 6)">
              <text x="58" y="10" textAnchor="middle" fill="#94A3B8" fontSize="9" fontWeight="700">
                BACK
              </text>
              <circle cx="58" cy="26" r="10" fill="#E2E8F0" />
              <path
                d="M42 40 L74 40 L78 88 L72 118 L44 118 L38 88 Z"
                fill="#E2E8F0"
              />
              {/* Rear Delts */}
              <g onClick={() => setSelected('Shoulders')} className="cursor-pointer">
                <ellipse
                  cx="35"
                  cy="49"
                  rx="8"
                  ry="9"
                  fill={fillFor('Shoulders')}
                  opacity={opacityFor('Shoulders')}
                  stroke={selected === 'Shoulders' ? '#0B1220' : 'none'}
                  strokeWidth="1.5"
                />
                <ellipse
                  cx="81"
                  cy="49"
                  rx="8"
                  ry="9"
                  fill={fillFor('Shoulders')}
                  opacity={opacityFor('Shoulders')}
                  stroke={selected === 'Shoulders' ? '#0B1220' : 'none'}
                  strokeWidth="1.5"
                />
              </g>
              {/* Back (Traps/Lats/Erectors) */}
              <g onClick={() => setSelected('Back')} className="cursor-pointer">
                <path
                  d="M41 42 L75 42 L73 86 L62 106 L54 106 L43 86 Z"
                  fill={fillFor('Back')}
                  opacity={opacityFor('Back')}
                  stroke={selected === 'Back' ? '#0B1220' : 'none'}
                  strokeWidth="1.5"
                />
              </g>
              {/* Arms (Triceps) */}
              <g onClick={() => setSelected('Arms')} className="cursor-pointer">
                <rect
                  x="25"
                  y="59"
                  width="11"
                  height="46"
                  rx="5.5"
                  fill={fillFor('Arms')}
                  opacity={opacityFor('Arms')}
                  stroke={selected === 'Arms' ? '#0B1220' : 'none'}
                  strokeWidth="1.5"
                />
                <rect
                  x="80"
                  y="59"
                  width="11"
                  height="46"
                  rx="5.5"
                  fill={fillFor('Arms')}
                  opacity={opacityFor('Arms')}
                  stroke={selected === 'Arms' ? '#0B1220' : 'none'}
                  strokeWidth="1.5"
                />
              </g>
              {/* Legs (Glutes/Hamstrings/Calves) */}
              <g onClick={() => setSelected('Legs')} className="cursor-pointer">
                <path
                  d="M42 120 L56 120 L54 196 Q47 199 42 195 Z"
                  fill={fillFor('Legs')}
                  opacity={opacityFor('Legs')}
                  stroke={selected === 'Legs' ? '#0B1220' : 'none'}
                  strokeWidth="1.5"
                />
                <path
                  d="M60 120 L74 120 L74 195 Q69 199 62 196 Z"
                  fill={fillFor('Legs')}
                  opacity={opacityFor('Legs')}
                  stroke={selected === 'Legs' ? '#0B1220' : 'none'}
                  strokeWidth="1.5"
                />
              </g>
            </g>
          </svg>
        </div>

        {/* 6-Muscle Volume & Recovery Bars */}
        <div className="sm:col-span-7 space-y-2">
          {stats.map((item) => {
            const p = getZonePalette(item);
            const pctOfMrv = Math.min(100, Math.round((item.effectiveSets7d / item.landmarks.mrv) * 100));
            const isActive = selected === item.muscle;

            return (
              <button
                key={item.muscle}
                type="button"
                onClick={() => setSelected(item.muscle)}
                className={cn(
                  'w-full rounded-2xl px-3.5 py-2.5 text-left transition-all',
                  isActive ? 'bg-[#F4F6F9] ring-1 ring-[#0B1220]/15' : 'bg-[#F4F6F9]/60 hover:bg-[#F4F6F9]'
                )}
              >
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: p.fill }}
                    />
                    <span className="font-bold text-[#0B1220]">{item.muscle}</span>
                    <span className={cn('rounded-md px-1.5 py-0.5 text-[10px] font-bold', p.badgeBg, p.badgeText)}>
                      {p.zoneLabel}
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5 font-mono text-[11px] font-semibold">
                    <span className="text-[#0B1220] tabular-nums">
                      {item.effectiveSets7d} / {item.landmarks.mavLow}–{item.landmarks.mavHigh} sets
                    </span>
                    <span className="text-[#64748B] tabular-nums">{item.recoveryPct}%</span>
                  </div>
                </div>

                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${pctOfMrv}%` }}
                    transition={{ duration: 0.35 }}
                    className="h-full rounded-full"
                    style={{ backgroundColor: p.fill }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Focused Muscle Telemetry Strip */}
      {selectedStat && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#F4F6F9] px-4 py-2.5 text-xs">
          <div className="font-bold text-[#0B1220]">
            {selectedStat.muscle}: <span className="font-mono">{selectedStat.directSets7d}</span> direct +{' '}
            <span className="font-mono">{selectedStat.synergistSets7d}</span> synergist sets (7d)
          </div>
          <div className="font-mono text-[11px] font-semibold text-[#64748B]">
            MEV {selectedStat.landmarks.mev} · MAV {selectedStat.landmarks.mavLow}–{selectedStat.landmarks.mavHigh} · MRV{' '}
            {selectedStat.landmarks.mrv}
          </div>
        </div>
      )}
    </div>
  );
};
