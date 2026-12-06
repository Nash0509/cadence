import React, { useMemo, useState } from 'react';
import { calculatePlateBreakdown } from '../../lib/calculations';

interface PlateCalculatorProps {
  initialWeightKg?: number;
  barWeightKg?: number;
}

const PLATE_STYLES: Record<number, { color: string; heightClass: string; label: string }> = {
  25: { color: '#DC2626', heightClass: 'h-24', label: '25' },
  20: { color: '#2563EB', heightClass: 'h-24', label: '20' },
  15: { color: '#D97706', heightClass: 'h-20', label: '15' },
  10: { color: '#059669', heightClass: 'h-16', label: '10' },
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
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="mb-1.5 block text-xs font-medium text-[#475569]">Target total (kg)</label>
          <input
            type="number"
            step="2.5"
            min="0"
            value={targetWeight}
            onChange={(e) => setTargetWeight(Math.max(0, parseFloat(e.target.value) || 0))}
            className="w-full rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2.5 font-mono text-base font-semibold text-[#0F172A] focus:border-[#2563EB] focus:bg-white focus:outline-none"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-medium text-[#475569]">Barbell weight (kg)</label>
          <select
            value={barWeight}
            onChange={(e) => setBarWeight(Number(e.target.value))}
            className="w-full rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2.5 font-mono text-base font-medium text-[#0F172A] focus:border-[#2563EB] focus:bg-white focus:outline-none"
          >
            <option value={20}>20 kg (Olympic)</option>
            <option value={15}>15 kg (Women/Tech)</option>
            <option value={10}>10 kg (EZ / Light)</option>
          </select>
        </div>
      </div>

      {/* Quick steppers */}
      <div className="flex flex-wrap gap-2">
        {[-10, -5, -2.5, 2.5, 5, 10].map((delta) => (
          <button
            key={delta}
            type="button"
            onClick={() => setTargetWeight((w) => Math.max(barWeight, Math.round((w + delta) * 10) / 10))}
            className="rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-1.5 font-mono text-xs font-medium text-[#0F172A] hover:border-[#2563EB] hover:bg-[#EFF6FF]"
          >
            {delta > 0 ? `+${delta}` : delta} kg
          </button>
        ))}
      </div>

      {/* Visual Barbell Diagram */}
      <div className="rounded-xl border border-[#E2E8F0] bg-[#F6F8FA] p-4">
        <div className="mb-3 flex items-center justify-between text-xs text-[#64748B]">
          <span>Loaded visual (symmetrical)</span>
          <span className="font-mono font-semibold text-[#0F172A]">
            {breakdown.achievableWeightKg} kg total
          </span>
        </div>

        <div className="flex h-28 items-center justify-center overflow-x-auto py-2">
          {/* Left plates (reversed so heaviest is inside) */}
          <div className="flex items-center gap-0.5 flex-row-reverse">
            {expandedPlates.map((plate, i) => {
              const style = PLATE_STYLES[plate] ?? PLATE_STYLES[5];
              return (
                <div
                  key={`l-${i}`}
                  title={`${plate} kg`}
                  className={`flex w-5 items-center justify-center rounded-sm text-[9px] font-mono font-bold text-white ${style.heightClass}`}
                  style={{ backgroundColor: style.color }}
                >
                  {style.label}
                </div>
              );
            })}
          </div>

          {/* Left collar + bar shaft + right collar */}
          <div className="h-6 w-2 bg-[#475569] rounded-l-sm" />
          <div className="h-2.5 w-24 sm:w-32 bg-[#94A3B8] border-y border-[#64748B]" />
          <div className="h-6 w-2 bg-[#475569] rounded-r-sm" />

          {/* Right plates */}
          <div className="flex items-center gap-0.5">
            {expandedPlates.map((plate, i) => {
              const style = PLATE_STYLES[plate] ?? PLATE_STYLES[5];
              return (
                <div
                  key={`r-${i}`}
                  title={`${plate} kg`}
                  className={`flex w-5 items-center justify-center rounded-sm text-[9px] font-mono font-bold text-white ${style.heightClass}`}
                  style={{ backgroundColor: style.color }}
                >
                  {style.label}
                </div>
              );
            })}
          </div>
        </div>

        {breakdown.perSide.length > 0 ? (
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            {breakdown.perSide.map((p) => (
              <span
                key={p.weightKg}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1 font-mono text-xs font-medium text-[#0F172A]"
              >
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: PLATE_STYLES[p.weightKg]?.color ?? '#475569' }}
                />
                {p.countPerSide} × {p.weightKg} kg / side
              </span>
            ))}
          </div>
        ) : (
          <p className="mt-2 text-center text-xs text-[#64748B]">Empty {barWeight} kg barbell (no plates).</p>
        )}

        {Math.abs(breakdown.remainderKg) > 0.01 && (
          <p className="mt-2 text-center text-xs text-[#D97706]">
            Closest standard plate combo is {breakdown.achievableWeightKg} kg (remainder {breakdown.remainderKg} kg).
          </p>
        )}
      </div>
    </div>
  );
};
