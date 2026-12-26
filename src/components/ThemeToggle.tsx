import { useRef, useState, type CSSProperties } from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

interface ThemeToggleProps {
  size?: 'sm' | 'md';
  className?: string;
}

const SIZE_TOKENS = {
  sm: {
    track: 'h-8 w-[52px] p-[3px]',
    knob: 'h-6 w-6',
    shift: '20px',
    trackIcon: 'h-3 w-3',
    knobIcon: 'h-3.5 w-3.5',
    sunInset: 'left-[7px]',
    moonInset: 'right-[7px]',
  },
  md: {
    track: 'h-9 w-[60px] p-1',
    knob: 'h-[26px] w-[26px]',
    shift: '24px',
    trackIcon: 'h-3.5 w-3.5',
    knobIcon: 'h-3.5 w-3.5',
    sunInset: 'left-[9px]',
    moonInset: 'right-[9px]',
  },
} as const;

export function ThemeToggle({ size = 'md', className = '' }: ThemeToggleProps) {
  const { isDark, toggleTheme } = useTheme();
  const [animDir, setAnimDir] = useState<'idle' | 'to-dark' | 'to-light'>('idle');
  const animTimerRef = useRef<number | null>(null);
  const tokens = SIZE_TOKENS[size];

  const handleToggle = () => {
    const nextDir = isDark ? 'to-light' : 'to-dark';
    setAnimDir(nextDir);

    if (animTimerRef.current !== null) {
      window.clearTimeout(animTimerRef.current);
    }
    animTimerRef.current = window.setTimeout(() => {
      setAnimDir('idle');
      animTimerRef.current = null;
    }, 460);

    toggleTheme();
  };

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      onClick={handleToggle}
      style={{ '--eco-knob-shift': tokens.shift } as CSSProperties}
      className={`group relative inline-flex shrink-0 cursor-pointer items-center rounded-full border transition-[background-color,border-color,box-shadow,transform] duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] active:scale-95 ${tokens.track} ${
        isDark
          ? 'border-[#9B91FF]/30 bg-[#1B1E38]/95 shadow-[inset_0_1px_3px_rgba(0,0,0,0.45),0_6px_18px_-8px_rgba(109,94,245,0.48)] hover:border-[#9B91FF]/50'
          : 'border-[#6D5EF5]/20 bg-[#ECEFFA]/95 shadow-[inset_0_1px_3px_rgba(28,27,51,0.08),0_4px_14px_-8px_rgba(109,94,245,0.3)] hover:border-[#6D5EF5]/38'
      } ${className}`}
    >
      {/* Subtle background track icons */}
      <Sun
        aria-hidden="true"
        className={`pointer-events-none absolute top-1/2 -translate-y-1/2 transition-all duration-300 ${tokens.trackIcon} ${tokens.sunInset} ${
          isDark ? 'scale-90 text-amber-300/45 opacity-75' : 'scale-50 opacity-0'
        }`}
      />
      <Moon
        aria-hidden="true"
        className={`pointer-events-none absolute top-1/2 -translate-y-1/2 transition-all duration-300 ${tokens.trackIcon} ${tokens.moonInset} ${
          isDark ? 'scale-50 opacity-0' : 'scale-90 text-[#6D5EF5]/55 opacity-75'
        }`}
      />

      {/* Squash-and-stretch sliding knob */}
      <span
        data-state={isDark ? 'dark' : 'light'}
        data-anim={animDir === 'idle' ? undefined : animDir}
        className={`eco-toggle-knob relative z-10 flex items-center justify-center rounded-full shadow-sm transition-colors duration-300 ${tokens.knob} ${
          isDark
            ? 'bg-gradient-to-br from-[#8376FA] to-[#6D5EF5] text-white shadow-[0_2px_10px_rgba(109,94,245,0.55)]'
            : 'bg-white text-amber-500 shadow-[0_2px_8px_rgba(28,27,51,0.14)]'
        }`}
      >
        <Sun
          aria-hidden="true"
          className={`absolute transition-all duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${tokens.knobIcon} ${
            isDark ? 'rotate-90 scale-0 opacity-0' : 'rotate-0 scale-100 opacity-100'
          }`}
        />
        <Moon
          aria-hidden="true"
          className={`absolute transition-all duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${tokens.knobIcon} ${
            isDark ? 'rotate-0 scale-100 opacity-100' : '-rotate-90 scale-0 opacity-0'
          }`}
        />
      </span>
    </button>
  );
}
