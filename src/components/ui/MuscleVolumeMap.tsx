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
    return getZonePalette(item).fill;
  };

  const opacityFor = (m: MuscleGroup) => (selected === m ? 0.96 : 0.72);
  const strokeFor = (m: MuscleGroup) => (selected === m ? '#0B1220' : '#FFFFFF');
  const strokeWidthFor = (m: MuscleGroup) => (selected === m ? 1.8 : 0.9);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
        {/* Front & Back Contoured Anatomical Silhouettes */}
        <div className="sm:col-span-5 rounded-[20px] bg-[#F8FAFC] border border-slate-900/[0.05] p-3.5 flex flex-col items-center justify-center gap-2">
          <svg
            viewBox="0 0 300 228"
            className="w-full max-w-[285px] h-auto select-none"
            role="img"
            aria-label="Muscle volume and recovery map"
          >
            {/* FRONT VIEW (Left) */}
            <g transform="translate(10, 6)">
              <text x="64" y="10" textAnchor="middle" fill="#64748B" fontSize="9.5" fontWeight="800" letterSpacing="1.2">
                FRONT
              </text>
              {/* Head & Neck */}
              <ellipse cx="64" cy="27" rx="9.5" ry="11" fill="#E2E8F0" />
              <path d="M58 37 L70 37 L72 44 L56 44 Z" fill="#E2E8F0" />
              {/* Anatomical Torso Base */}
              <path
                d="M44 43 Q64 39 84 43 L87 72 L78 122 L50 122 L41 72 Z"
                fill="#E2E8F0"
              />
              {/* Pelvis */}
              <path d="M49 120 L79 120 L76 132 L52 132 Z" fill="#CBD5E1" />

              {/* Shoulders (Anterior/Lateral Delts) */}
              <g onClick={() => setSelected('Shoulders')} className="cursor-pointer">
                <path
                  d="M44 43 Q32 45 30 57 Q34 65 42 62 Z"
                  fill={fillFor('Shoulders')}
                  opacity={opacityFor('Shoulders')}
                  stroke={strokeFor('Shoulders')}
                  strokeWidth={strokeWidthFor('Shoulders')}
                />
                <path
                  d="M84 43 Q96 45 98 57 Q94 65 86 62 Z"
                  fill={fillFor('Shoulders')}
                  opacity={opacityFor('Shoulders')}
                  stroke={strokeFor('Shoulders')}
                  strokeWidth={strokeWidthFor('Shoulders')}
                />
              </g>

              {/* Chest (Pectoralis Major) */}
              <g onClick={() => setSelected('Chest')} className="cursor-pointer">
                <path
                  d="M44 47 L63 48 L63 69 Q50 72 42 63 Z"
                  fill={fillFor('Chest')}
                  opacity={opacityFor('Chest')}
                  stroke={strokeFor('Chest')}
                  strokeWidth={strokeWidthFor('Chest')}
                />
                <path
                  d="M84 47 L65 48 L65 69 Q78 72 86 63 Z"
                  fill={fillFor('Chest')}
                  opacity={opacityFor('Chest')}
                  stroke={strokeFor('Chest')}
                  strokeWidth={strokeWidthFor('Chest')}
                />
              </g>

              {/* Core (Rectus Abdominis & Obliques) */}
              <g onClick={() => setSelected('Core')} className="cursor-pointer">
                <path
                  d="M52 72 L76 72 L74 114 Q64 118 54 114 Z"
                  fill={fillFor('Core')}
                  opacity={opacityFor('Core')}
                  stroke={strokeFor('Core')}
                  strokeWidth={strokeWidthFor('Core')}
                />
                <line x1="64" y1="74" x2="64" y2="113" stroke="#FFFFFF" strokeWidth="1" opacity="0.6" />
                <line x1="54" y1="85" x2="74" y2="85" stroke="#FFFFFF" strokeWidth="1" opacity="0.6" />
                <line x1="55" y1="98" x2="73" y2="98" stroke="#FFFFFF" strokeWidth="1" opacity="0.6" />
              </g>

              {/* Arms (Biceps & Forearms) */}
              <g onClick={() => setSelected('Arms')} className="cursor-pointer">
                <path
                  d="M31 61 L41 63 L39 87 L35 113 Q30 115 27 111 L29 85 Z"
                  fill={fillFor('Arms')}
                  opacity={opacityFor('Arms')}
                  stroke={strokeFor('Arms')}
                  strokeWidth={strokeWidthFor('Arms')}
                />
                <path
                  d="M97 61 L87 63 L89 87 L93 113 Q98 115 101 111 L99 85 Z"
                  fill={fillFor('Arms')}
                  opacity={opacityFor('Arms')}
                  stroke={strokeFor('Arms')}
                  strokeWidth={strokeWidthFor('Arms')}
                />
              </g>

              {/* Legs (Quadriceps & Tibialis) */}
              <g onClick={() => setSelected('Legs')} className="cursor-pointer">
                <path
                  d="M46 124 L62 126 L60 166 L57 204 Q50 207 45 203 L44 166 Z"
                  fill={fillFor('Legs')}
                  opacity={opacityFor('Legs')}
                  stroke={strokeFor('Legs')}
                  strokeWidth={strokeWidthFor('Legs')}
                />
                <path
                  d="M82 124 L66 126 L68 166 L71 204 Q78 207 83 203 L84 166 Z"
                  fill={fillFor('Legs')}
                  opacity={opacityFor('Legs')}
                  stroke={strokeFor('Legs')}
                  strokeWidth={strokeWidthFor('Legs')}
                />
              </g>
            </g>

            {/* BACK VIEW (Right) */}
            <g transform="translate(162, 6)">
              <text x="64" y="10" textAnchor="middle" fill="#64748B" fontSize="9.5" fontWeight="800" letterSpacing="1.2">
                BACK
              </text>
              <ellipse cx="64" cy="27" rx="9.5" ry="11" fill="#E2E8F0" />
              <path d="M58 37 L70 37 L72 44 L56 44 Z" fill="#E2E8F0" />
              <path
                d="M44 43 Q64 39 84 43 L87 72 L78 122 L50 122 L41 72 Z"
                fill="#E2E8F0"
              />

              {/* Rear Delts */}
              <g onClick={() => setSelected('Shoulders')} className="cursor-pointer">
                <path
                  d="M44 43 Q32 45 30 57 Q34 65 42 62 Z"
                  fill={fillFor('Shoulders')}
                  opacity={opacityFor('Shoulders')}
                  stroke={strokeFor('Shoulders')}
                  strokeWidth={strokeWidthFor('Shoulders')}
                />
                <path
                  d="M84 43 Q96 45 98 57 Q94 65 86 62 Z"
                  fill={fillFor('Shoulders')}
                  opacity={opacityFor('Shoulders')}
                  stroke={strokeFor('Shoulders')}
                  strokeWidth={strokeWidthFor('Shoulders')}
                />
              </g>

              {/* Back (Traps, Lats, Erectors) */}
              <g onClick={() => setSelected('Back')} className="cursor-pointer">
                <path
                  d="M52 40 L76 40 L85 56 L77 88 L68 114 L60 114 L51 88 L43 56 Z"
                  fill={fillFor('Back')}
                  opacity={opacityFor('Back')}
                  stroke={strokeFor('Back')}
                  strokeWidth={strokeWidthFor('Back')}
                />
                <line x1="64" y1="43" x2="64" y2="112" stroke="#FFFFFF" strokeWidth="1" opacity="0.55" />
              </g>

              {/* Arms (Triceps & Forearms) */}
              <g onClick={() => setSelected('Arms')} className="cursor-pointer">
                <path
                  d="M31 61 L41 63 L39 87 L35 113 Q30 115 27 111 L29 85 Z"
                  fill={fillFor('Arms')}
                  opacity={opacityFor('Arms')}
                  stroke={strokeFor('Arms')}
                  strokeWidth={strokeWidthFor('Arms')}
                />
                <path
                  d="M97 61 L87 63 L89 87 L93 113 Q98 115 101 111 L99 85 Z"
                  fill={fillFor('Arms')}
                  opacity={opacityFor('Arms')}
                  stroke={strokeFor('Arms')}
                  strokeWidth={strokeWidthFor('Arms')}
                />
              </g>

              {/* Legs (Glutes, Hamstrings, Calves) */}
              <g onClick={() => setSelected('Legs')} className="cursor-pointer">
                <path
                  d="M46 118 Q55 114 63 122 L60 166 L57 204 Q50 207 45 203 L44 166 Z"
                  fill={fillFor('Legs')}
                  opacity={opacityFor('Legs')}
                  stroke={strokeFor('Legs')}
                  strokeWidth={strokeWidthFor('Legs')}
                />
                <path
                  d="M82 118 Q73 114 65 122 L68 166 L71 204 Q78 207 83 203 L84 166 Z"
                  fill={fillFor('Legs')}
                  opacity={opacityFor('Legs')}
                  stroke={strokeFor('Legs')}
                  strokeWidth={strokeWidthFor('Legs')}
                />
              </g>
            </g>
          </svg>

          {/* Compact Legend */}
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[10px] font-semibold text-[#64748B]">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#10B981]" />
              Optimal
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#3B82F6]" />
              Under MEV
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#F59E0B]" />
              Recovering
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#F97316]" />
              Fatigued
            </span>
          </div>
        </div>

        {/* 6-Muscle Volume & Recovery Bars */}
        <div className="sm:col-span-7 space-y-2">
          {stats.map((item) => {
            const p = getZonePalette(item);
            const pctOfMrv = Math.min(100, Math.round((item.effectiveSets7d / item.landmarks.mrv) * 100));
            const isActive = selected === item.muscle;
            const recency =
              item.hoursSinceLastTrained !== null ? `${Math.round(item.hoursSinceLastTrained)}h ago` : 'Fresh';

            return (
              <button
                key={item.muscle}
                type="button"
                onClick={() => setSelected(item.muscle)}
                className={cn(
                  'w-full rounded-2xl px-3.5 py-2.5 text-left transition-all',
                  isActive
                    ? 'bg-[#EFF6FF]/60 ring-1 ring-[#2563EB]/25'
                    : 'bg-[#F4F6F9]/75 hover:bg-[#F4F6F9]'
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: p.fill }}
                    />
                    <span className="font-bold text-[#0B1220] whitespace-nowrap">{item.muscle}</span>
                    <span
                      className={cn(
                        'rounded-md px-1.5 py-0.5 text-[10px] font-bold whitespace-nowrap shrink-0',
                        p.badgeBg,
                        p.badgeText
                      )}
                    >
                      {p.zoneLabel}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 font-mono text-[11px] font-semibold shrink-0 whitespace-nowrap">
                    <span className="text-[#0B1220] tabular-nums">
                      {item.effectiveSets7d} / {item.landmarks.mavLow}–{item.landmarks.mavHigh} sets
                    </span>
                    <span className="text-[#64748B] tabular-nums">
                      {item.recoveryPct}% · {recency}
                    </span>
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
            <span className="font-mono">{selectedStat.synergistSets7d}</span> synergist sets (7d) ·{' '}
            <span className="text-[#2563EB]">
              {selectedStat.hoursSinceLastTrained !== null
                ? `${Math.round(selectedStat.hoursSinceLastTrained)}h since stimulus`
                : 'Fresh & primed'}
            </span>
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
