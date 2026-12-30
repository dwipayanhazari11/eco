import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

interface ThemeToggleProps {
  compact?: boolean;
  className?: string;
}

const SIZE_TOKENS = {
  default: {
    track: 'h-9 w-[68px] p-1',
    knob: 'h-7 w-7',
    shift: '32px',
    trackIcon: 'h-3.5 w-3.5',
    knobIcon: 'h-4 w-4',
    sunInset: 'left-2.5',
    moonInset: 'right-2.5',
  },
  compact: {
    track: 'h-[30px] w-[56px] p-1',
    knob: 'h-[22px] w-[22px]',
    shift: '26px',
    trackIcon: 'h-3 w-3',
    knobIcon: 'h-3.5 w-3.5',
    sunInset: 'left-2',
    moonInset: 'right-2',
  },
} as const;

export function ThemeToggle({ compact = false, className = '' }: ThemeToggleProps) {
  const { isDark, toggleTheme } = useTheme();
  const [animDir, setAnimDir] = useState<'idle' | 'to-dark' | 'to-light'>('idle');
  const [pressed, setPressed] = useState(false);
  const animTimerRef = useRef<number | null>(null);
  const tokens = compact ? SIZE_TOKENS.compact : SIZE_TOKENS.default;

  useEffect(() => {
    return () => {
      if (animTimerRef.current !== null) {
        window.clearTimeout(animTimerRef.current);
      }
    };
  }, []);

  const handleToggle = () => {
    setPressed(false);
    const nextDir = isDark ? 'to-light' : 'to-dark';
    setAnimDir(nextDir);

    if (animTimerRef.current !== null) {
      window.clearTimeout(animTimerRef.current);
    }
    animTimerRef.current = window.setTimeout(() => {
      setAnimDir('idle');
      animTimerRef.current = null;
    }, 440);

    toggleTheme();
  };

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      data-pressed={pressed ? 'true' : undefined}
      onPointerDown={() => setPressed(true)}
      onPointerUp={() => setPressed(false)}
      onPointerCancel={() => setPressed(false)}
      onPointerLeave={() => setPressed(false)}
      onBlur={() => setPressed(false)}
      onClick={handleToggle}
      style={{ '--eco-knob-shift': tokens.shift } as CSSProperties}
      className={`eco-toggle-btn group relative inline-flex shrink-0 cursor-pointer items-center overflow-hidden rounded-full ring-1 ring-inset transition-[background-color,box-shadow] duration-300 ${tokens.track} ${
        isDark
          ? 'bg-[#0E1021]/95 ring-[#9B91FF]/34 shadow-[inset_0_2px_6px_rgba(0,0,0,0.58),0_6px_18px_-8px_rgba(109,94,245,0.55)] hover:ring-[#9B91FF]/55'
          : 'bg-[#DBEAFE]/95 ring-[#2563EB]/24 shadow-[inset_0_2px_5px_rgba(30,58,138,0.10),0_4px_14px_-8px_rgba(37,99,235,0.26)] hover:ring-[#2563EB]/42'
      } ${className}`}
    >
      {/* Subtle background track icons */}
      <Sun
        aria-hidden="true"
        className={`eco-toggle-icon pointer-events-none absolute top-1/2 -translate-y-1/2 transition-all duration-300 ${tokens.trackIcon} ${tokens.sunInset} ${
          isDark ? 'scale-90 text-amber-300/60 opacity-85' : 'scale-50 opacity-0'
        }`}
      />
      <Moon
        aria-hidden="true"
        className={`eco-toggle-icon pointer-events-none absolute top-1/2 -translate-y-1/2 transition-all duration-300 ${tokens.trackIcon} ${tokens.moonInset} ${
          isDark ? 'scale-50 opacity-0' : 'scale-90 text-[#2563EB]/60 opacity-85'
        }`}
      />

      {/* Layer 1: Pure horizontal position glide */}
      <span
        data-state={isDark ? 'dark' : 'light'}
        className={`eco-toggle-glide relative z-10 flex items-center justify-center ${tokens.knob}`}
      >
        {/* Layer 2: Solid rubber squash-and-stretch capsule shape */}
        <span
          aria-hidden="true"
          data-resting={isDark ? 'dark' : 'light'}
          data-anim={animDir === 'idle' ? undefined : animDir}
          className={`eco-toggle-squash absolute inset-0 rounded-full ${
            isDark
              ? 'bg-gradient-to-br from-[#A196FF] via-[#7D6FF8] to-[#6D5EF5] shadow-[0_2px_12px_rgba(109,94,245,0.68),inset_0_1px_1px_rgba(255,255,255,0.45)]'
              : 'bg-white shadow-[0_2px_8px_rgba(30,58,138,0.18),0_0_0_1px_rgba(37,99,235,0.10)]'
          }`}
        />

        {/* Layer 3: Crisp un-distorted Sun / Moon icon swap & rotation */}
        <Sun
          aria-hidden="true"
          className={`eco-toggle-icon relative z-10 transition-all duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${tokens.knobIcon} ${
            isDark
              ? 'rotate-90 scale-0 text-amber-500 opacity-0'
              : 'rotate-0 scale-100 text-amber-500 opacity-100'
          }`}
        />
        <Moon
          aria-hidden="true"
          className={`eco-toggle-icon absolute z-10 transition-all duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${tokens.knobIcon} ${
            isDark
              ? 'rotate-0 scale-100 text-white opacity-100'
              : '-rotate-90 scale-0 text-white opacity-0'
          }`}
        />
      </span>
    </button>
  );
}
