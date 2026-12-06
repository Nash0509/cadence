import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { calculatePlateBreakdown } from '../../lib/calculations';

interface PlateCalculatorProps {
  initialWeightKg?: number;
  barWeightKg?: number;
}

const PLATE_STYLES: Record<number, { color: string; heightClass: string; label: string }> = {
  25: { color: '#EF4444', heightClass: 'h-24', label: '25' },
  20: { color: '#2563EB', heightClass: 'h-24', label: '20' },
  15: { color: '#F59E0B', heightClass: 'h-20', label: '15' },
  10: { color: '#10B981', heightClass: 'h-16', label: '10' },
  5: { color: '#475569', heightClass: 'h-14', label: '5' },
  2.5: { color: '#64748B', heightClass: 'h-11', label: '2.5' },
  1.25: { color: '#94A3B8', heightClass: 'h-9', label: '1.25' },
};

export const PlateCalculator: React.FC<PlateCalculatorProps> = ({
  initialWeightKg = 100,
  barWeightKg: defaultBarWeight = 20,
}) => {
  const [targetWeight, setTargetWeight] = useState<number>(initialWeightKg);
  const [barWeight, setBarWeight] = useState<number>(defaultBarWeight);

  const breakdown = useMemo(
    () => calculatePlateBreakdown(targetWeight, barWeight),
    [targetWeight, barWeight]
  );

  const expandedPlates = useMemo(() => {
    const list: number[] = [];
    for (const item of breakdown.perSide) {
      for (let i = 0; i < item.countPerSide; i += 1) {
        list.push(item.weightKg);
      }
    }
    return list;
  }, [breakdown]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-[#F4F6F9] px-3.5 py-2.5">
          <label className="block text-[11px] font-semibold text-[#64748B]">Target (kg)</label>
          <input
            type="number"
            step="2.5"
            min="0"
            value={targetWeight}
            onChange={(e) => setTargetWeight(Math.max(0, parseFloat(e.target.value) || 0))}
            className="mt-0.5 w-full bg-transparent font-mono text-xl font-bold text-[#0B1220] focus:outline-none"
          />
        </div>
        <div className="rounded-2xl bg-[#F4F6F9] px-3.5 py-2.5">
          <label className="block text-[11px] font-semibold text-[#64748B]">Barbell</label>
          <select
            value={barWeight}
            onChange={(e) => setBarWeight(Number(e.target.value))}
            className="mt-1 w-full bg-transparent font-mono text-base font-bold text-[#0B1220] focus:outline-none"
          >
            <option value={20}>20 kg</option>
            <option value={15}>15 kg</option>
            <option value={10}>10 kg</option>
          </select>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {[-10, -5, -2.5, 2.5, 5, 10].map((delta) => (
          <motion.button
            key={delta}
            type="button"
            whileTap={{ scale: 0.93 }}
            onClick={() => setTargetWeight((w) => Math.max(barWeight, Math.round((w + delta) * 10) / 10))}
            className="flex-1 min-w-[52px] rounded-xl bg-[#F4F6F9] py-2 font-mono text-xs font-semibold text-[#0B1220] hover:bg-slate-200/70"
          >
            {delta > 0 ? `+${delta}` : delta}
          </motion.button>
        ))}
      </div>

      {/* Symmetrical Barbell Render */}
      <div className="rounded-[20px] bg-[#F4F6F9] p-4">
        <div className="mb-2 flex items-center justify-between text-xs">
          <span className="font-semibold text-[#64748B]">Per side</span>
          <span className="font-mono font-bold text-[#0B1220]">{breakdown.achievableWeightKg} kg total</span>
        </div>

        <div className="flex h-28 items-center justify-center overflow-x-auto py-2">
          <div className="flex items-center gap-0.5 flex-row-reverse">
            {expandedPlates.map((plate, i) => {
              const style = PLATE_STYLES[plate] ?? PLATE_STYLES[5];
              return (
                <motion.div
                  key={`l-${i}-${plate}`}
                  initial={{ scaleY: 0.6, opacity: 0 }}
                  animate={{ scaleY: 1, opacity: 1 }}
                  className={`flex w-5 items-center justify-center rounded-md text-[9px] font-mono font-bold text-white shadow-sm ${style.heightClass}`}
                  style={{ backgroundColor: style.color }}
                >
                  {style.label}
                </motion.div>
              );
            })}
          </div>

          <div className="h-6 w-2 rounded-l-sm bg-[#334155]" />
          <div className="h-2.5 w-24 sm:w-32 bg-gradient-to-b from-[#CBD5E1] to-[#94A3B8]" />
          <div className="h-6 w-2 rounded-r-sm bg-[#334155]" />

          <div className="flex items-center gap-0.5">
            {expandedPlates.map((plate, i) => {
              const style = PLATE_STYLES[plate] ?? PLATE_STYLES[5];
              return (
                <motion.div
                  key={`r-${i}-${plate}`}
                  initial={{ scaleY: 0.6, opacity: 0 }}
                  animate={{ scaleY: 1, opacity: 1 }}
                  className={`flex w-5 items-center justify-center rounded-md text-[9px] font-mono font-bold text-white shadow-sm ${style.heightClass}`}
                  style={{ backgroundColor: style.color }}
                >
                  {style.label}
                </motion.div>
              );
            })}
          </div>
        </div>

        {breakdown.perSide.length > 0 ? (
          <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
            {breakdown.perSide.map((p) => (
              <span
                key={p.weightKg}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white px-2.5 py-1 font-mono text-xs font-semibold text-[#0B1220] shadow-sm"
              >
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: PLATE_STYLES[p.weightKg]?.color ?? '#475569' }}
                />
                {p.countPerSide} × {p.weightKg}kg
              </span>
            ))}
          </div>
        ) : (
          <p className="mt-2 text-center text-xs font-medium text-[#64748B]">Empty {barWeight} kg barbell</p>
        )}

        {Math.abs(breakdown.remainderKg) > 0.01 && (
          <p className="mt-2 text-center text-[11px] font-medium text-[#D97706]">
            Closest plate combo: {breakdown.achievableWeightKg} kg
          </p>
        )}
      </div>
    </div>
  );
};
