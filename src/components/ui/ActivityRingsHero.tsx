import React from 'react';
import { motion } from 'framer-motion';

interface ActivityRingsHeroProps {
  totalScore: number;
  focusRatio: number; // 0..1
  trainingRatio: number; // 0..1
  nutritionRatio: number; // 0..1
  focusLabel: string;
  trainingLabel: string;
  nutritionLabel: string;
  actionSlot?: React.ReactNode;
}

interface RingSpec {
  radius: number;
  strokeWidth: number;
  ratio: number;
  gradId: string;
  startColor: string;
  endColor: string;
  trackColor: string;
}

export const ActivityRingsHero: React.FC<ActivityRingsHeroProps> = ({
  totalScore,
  focusRatio,
  trainingRatio,
  nutritionRatio,
  focusLabel,
  trainingLabel,
  nutritionLabel,
  actionSlot,
}) => {
  const size = 164;
  const center = size / 2;

  const rings: RingSpec[] = [
    {
      radius: 70,
      strokeWidth: 11,
      ratio: Math.min(1, Math.max(0, focusRatio)),
      gradId: 'ringFocusGrad',
      startColor: '#2563EB',
      endColor: '#60A5FA',
      trackColor: 'rgba(37, 99, 235, 0.10)',
    },
    {
      radius: 54,
      strokeWidth: 11,
      ratio: Math.min(1, Math.max(0, trainingRatio)),
      gradId: 'ringTrainGrad',
      startColor: '#F97316',
      endColor: '#FB7185',
      trackColor: 'rgba(249, 115, 22, 0.11)',
    },
    {
      radius: 38,
      strokeWidth: 11,
      ratio: Math.min(1, Math.max(0, nutritionRatio)),
      gradId: 'ringNutGrad',
      startColor: '#10B981',
      endColor: '#34D399',
      trackColor: 'rgba(16, 185, 129, 0.11)',
    },
  ];

  return (
    <div className="rounded-[24px] bg-white p-5 sm:p-6 shadow-card border border-slate-900/[0.05]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div className="flex items-center gap-5 sm:gap-7">
          {/* Concentric Animated Rings */}
          <div
            className="relative flex items-center justify-center shrink-0"
            style={{ width: size, height: size }}
          >
            <svg width={size} height={size} className="-rotate-90">
              <defs>
                {rings.map((ring) => (
                  <linearGradient key={ring.gradId} id={ring.gradId} x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor={ring.startColor} />
                    <stop offset="100%" stopColor={ring.endColor} />
                  </linearGradient>
                ))}
              </defs>

              {rings.map((ring, idx) => {
                const circumference = 2 * Math.PI * ring.radius;
                const targetOffset = circumference - ring.ratio * circumference;
                return (
                  <g key={ring.gradId}>
                    <circle
                      cx={center}
                      cy={center}
                      r={ring.radius}
                      fill="none"
                      stroke={ring.trackColor}
                      strokeWidth={ring.strokeWidth}
                    />
                    <motion.circle
                      cx={center}
                      cy={center}
                      r={ring.radius}
                      fill="none"
                      stroke={`url(#${ring.gradId})`}
                      strokeWidth={ring.strokeWidth}
                      strokeLinecap="round"
                      strokeDasharray={circumference}
                      initial={{ strokeDashoffset: circumference }}
                      animate={{ strokeDashoffset: targetOffset }}
                      transition={{
                        type: 'spring',
                        stiffness: 75,
                        damping: 18,
                        delay: idx * 0.08,
                      }}
                    />
                  </g>
                );
              })}
            </svg>

            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <motion.span
                key={totalScore}
                initial={{ scale: 0.9, opacity: 0.6 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ duration: 0.25 }}
                className="font-mono text-[28px] font-semibold tracking-tight text-[#0B1220] tabular-nums leading-none"
              >
                {totalScore}
              </motion.span>
              <span className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                Score
              </span>
            </div>
          </div>

          {/* 3 Clean Scannable Pillar Rows */}
          <div className="space-y-3 min-w-0">
            <div className="flex items-center gap-2.5">
              <span className="h-2.5 w-2.5 rounded-full bg-gradient-to-br from-[#2563EB] to-[#60A5FA] shrink-0" />
              <div>
                <div className="text-[11px] font-semibold text-[#64748B]">Focus</div>
                <div className="text-sm font-bold text-[#0B1220] tabular-nums">{focusLabel}</div>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <span className="h-2.5 w-2.5 rounded-full bg-gradient-to-br from-[#F97316] to-[#FB7185] shrink-0" />
              <div>
                <div className="text-[11px] font-semibold text-[#64748B]">Training</div>
                <div className="text-sm font-bold text-[#0B1220] tabular-nums">{trainingLabel}</div>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <span className="h-2.5 w-2.5 rounded-full bg-gradient-to-br from-[#10B981] to-[#34D399] shrink-0" />
              <div>
                <div className="text-[11px] font-semibold text-[#64748B]">Fuel &amp; Water</div>
                <div className="text-sm font-bold text-[#0B1220] tabular-nums">{nutritionLabel}</div>
              </div>
            </div>
          </div>
        </div>

        {actionSlot && <div className="shrink-0">{actionSlot}</div>}
      </div>
    </div>
  );
};
