import React from 'react';
import { motion } from 'framer-motion';

interface AnimatedCheckProps {
  checked: boolean;
  onChange: () => void;
  ariaLabel?: string;
  accent?: 'emerald' | 'cobalt' | 'coral';
  size?: 'md' | 'lg';
}

export const AnimatedCheck: React.FC<AnimatedCheckProps> = ({
  checked,
  onChange,
  ariaLabel = 'Toggle complete',
  accent = 'emerald',
  size = 'md',
}) => {
  const activeBg =
    accent === 'cobalt'
      ? 'bg-[#2563EB] border-[#2563EB] shadow-[0_2px_8px_rgba(37,99,235,0.28)]'
      : accent === 'coral'
        ? 'bg-[#F97316] border-[#F97316] shadow-[0_2px_8px_rgba(249,115,22,0.28)]'
        : 'bg-[#10B981] border-[#10B981] shadow-[0_2px_8px_rgba(16,185,129,0.28)]';

  const dimensions = size === 'lg' ? 'h-11 w-11 rounded-2xl' : 'h-6 w-6 rounded-full';

  return (
    <motion.button
      type="button"
      aria-label={ariaLabel}
      onClick={onChange}
      whileTap={{ scale: 0.86 }}
      animate={checked ? { scale: [1, 1.1, 1] } : { scale: 1 }}
      transition={{ type: 'spring', stiffness: 450, damping: 24 }}
      className={`flex shrink-0 items-center justify-center border transition-colors ${dimensions} ${
        checked
          ? `${activeBg} text-white`
          : 'border-slate-300/80 bg-white text-transparent hover:border-[#2563EB]'
      }`}
    >
      <svg
        viewBox="0 0 20 20"
        fill="none"
        className={size === 'lg' ? 'h-5 w-5' : 'h-3.5 w-3.5'}
      >
        <motion.path
          d="M5 10.5L8.5 14L15 6.5"
          stroke="currentColor"
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={false}
          animate={{ pathLength: checked ? 1 : 0, opacity: checked ? 1 : 0 }}
          transition={{ duration: 0.22, ease: 'easeOut' }}
        />
      </svg>
    </motion.button>
  );
};
