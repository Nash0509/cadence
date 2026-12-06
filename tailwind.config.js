/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        canvas: '#F4F6F9',
        surface: '#FFFFFF',
        recessed: '#F1F5F9',
        ink: {
          DEFAULT: '#0B1220',
          secondary: '#64748B',
          muted: '#94A3B8',
        },
        cobalt: {
          DEFAULT: '#2563EB',
          light: '#3B82F6',
          soft: '#EFF6FF',
        },
        coral: {
          DEFAULT: '#F97316',
          rose: '#FB7185',
          soft: '#FFF7ED',
        },
        emerald: {
          DEFAULT: '#10B981',
          light: '#34D399',
          soft: '#ECFDF5',
        },
        aqua: {
          DEFAULT: '#0EA5E9',
          light: '#38BDF8',
          soft: '#F0F9FF',
        },
        gold: {
          DEFAULT: '#F59E0B',
          soft: '#FEF3C7',
        },
        danger: {
          DEFAULT: '#EF4444',
          soft: '#FEF2F2',
        },
      },
      boxShadow: {
        card: '0 2px 16px rgba(15, 23, 42, 0.045), 0 1px 2px rgba(15, 23, 42, 0.03)',
        dock: '0 8px 32px rgba(15, 23, 42, 0.08), 0 1px 3px rgba(15, 23, 42, 0.04)',
      },
    },
  },
  plugins: [],
};
