import React from 'react';
import { motion } from 'framer-motion';
import { Droplets } from 'lucide-react';

interface LiquidHydrationCardProps {
  waterMl: number;
  targetMl: number;
  onAddWater: (deltaMl: number) => void;
  showSubtract?: boolean;
}

export const LiquidHydrationCard: React.FC<LiquidHydrationCardProps> = ({
  waterMl,
  targetMl,
  onAddWater,
  showSubtract = false,
}) => {
  const ratio = targetMl > 0 ? Math.min(1, Math.max(0, waterMl / targetMl)) : 0;
  const pct = Math.round(ratio * 100);
  const liters = (waterMl / 1000).toFixed(2).replace(/\.?0+$/, '');
  const targetLiters = (targetMl / 1000).toFixed(1).replace(/\.0$/, '');

  // SVG viewBox height = 100; wave top rises as ratio grows (100 = empty, 8 = full)
  const waveY = 96 - ratio * 84;

  return (
    <div className="relative overflow-hidden rounded-[24px] bg-white p-5 shadow-card border border-slate-900/[0.05] flex flex-col justify-between gap-4">
      <div className="relative z-10 flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0EA5E9]">
            <Droplets className="h-3.5 w-3.5" />
            <span>Hydration</span>
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="font-mono text-[26px] font-semibold tracking-tight text-[#0B1220] tabular-nums">
              {liters}L
            </span>
            <span className="font-mono text-xs font-medium text-[#64748B] tabular-nums">
              / {targetLiters}L
            </span>
          </div>
        </div>

        {/* Mini Animated Liquid Drop Vessel */}
        <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-2xl bg-[#F0F9FF] border border-[#BAE6FD]/60">
          <svg viewBox="0 0 100 100" className="h-full w-full" preserveAspectRatio="none">
            <defs>
              <linearGradient id="waterBack" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#7DD3FC" stopOpacity="0.65" />
                <stop offset="100%" stopColor="#0EA5E9" stopOpacity="0.75" />
              </linearGradient>
              <linearGradient id="waterFront" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.9" />
                <stop offset="100%" stopColor="#0284C7" stopOpacity="0.95" />
              </linearGradient>
            </defs>

            <motion.g
              initial={false}
              animate={{ y: waveY }}
              transition={{ type: 'spring', stiffness: 120, damping: 18 }}
            >
              {/* Back undulating wave */}
              <motion.path
                d="M -100 4 Q -75 -4 -50 4 T 0 4 T 50 4 T 100 4 T 150 4 T 200 4 L 200 120 L -100 120 Z"
                fill="url(#waterBack)"
                animate={{ x: [0, -100] }}
                transition={{ repeat: Infinity, duration: 5.5, ease: 'linear' }}
              />
              {/* Front undulating wave */}
              <motion.path
                d="M -100 6 Q -75 13 -50 6 T 0 6 T 50 6 T 100 6 T 150 6 T 200 6 L 200 120 L -100 120 Z"
                fill="url(#waterFront)"
                animate={{ x: [-100, 0] }}
                transition={{ repeat: Infinity, duration: 4.2, ease: 'linear' }}
              />
            </motion.g>
          </svg>
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span
              className={`font-mono text-[11px] font-bold tabular-nums ${
                pct >= 55 ? 'text-white drop-shadow-sm' : 'text-[#0284C7]'
              }`}
            >
              {pct}%
            </span>
          </div>
        </div>
      </div>

      <div className="relative z-10 flex items-center gap-2">
        <motion.button
          type="button"
          whileTap={{ scale: 0.94 }}
          onClick={() => onAddWater(250)}
          className="flex-1 min-h-[40px] rounded-xl bg-[#F0F9FF] px-3 py-2 font-mono text-xs font-semibold text-[#0284C7] transition-colors hover:bg-[#E0F2FE]"
        >
          +250 ml
        </motion.button>
        <motion.button
          type="button"
          whileTap={{ scale: 0.94 }}
          onClick={() => onAddWater(500)}
          className="flex-1 min-h-[40px] rounded-xl bg-[#0EA5E9] px-3 py-2 font-mono text-xs font-semibold text-white shadow-[0_2px_10px_rgba(14,165,233,0.28)] transition-colors hover:bg-[#0284C7]"
        >
          +500 ml
        </motion.button>
        {showSubtract && (
          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            onClick={() => onAddWater(-250)}
            className="min-h-[40px] rounded-xl bg-[#F1F5F9] px-3 py-2 font-mono text-xs font-medium text-[#64748B] hover:bg-slate-200"
          >
            -250
          </motion.button>
        )}
      </div>
    </div>
  );
};
