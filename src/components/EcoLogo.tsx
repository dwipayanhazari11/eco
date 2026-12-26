interface EcoLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  className?: string;
}

const SIZE_CLASSES = {
  sm: {
    badge: 'h-8 w-8 rounded-xl',
    icon: 'h-4 w-4',
    text: 'text-base',
  },
  md: {
    badge: 'h-10 w-10 rounded-2xl',
    icon: 'h-5 w-5',
    text: 'text-xl',
  },
  lg: {
    badge: 'h-12 w-12 rounded-2xl',
    icon: 'h-6 w-6',
    text: 'text-2xl',
  },
} as const;

export function EcoLogo({
  size = 'md',
  showWordmark = true,
  className = '',
}: EcoLogoProps) {
  const tokens = SIZE_CLASSES[size];

  return (
    <div className={`inline-flex items-center gap-2.5 ${className}`}>
      <div
        className={`relative flex shrink-0 items-center justify-center overflow-hidden border border-[#6D5EF5]/20 bg-white/85 shadow-[0_8px_22px_-8px_rgba(109,94,245,0.28)] backdrop-blur-md dark:border-[#9B91FF]/28 dark:bg-[#191C36]/90 dark:shadow-[0_8px_24px_-8px_rgba(0,0,0,0.6)] ${tokens.badge}`}
      >
        <div
          aria-hidden="true"
          className="eco-mesh-accent pointer-events-none absolute inset-0 opacity-30 blur-[2px]"
        />
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          className={`relative ${tokens.icon}`}
        >
          {/* Core acoustic origin */}
          <circle cx="7" cy="17" r="2.2" fill="#6D5EF5" />
          {/* Concentric acoustic ripple arcs */}
          <path
            d="M7 11.5A5.5 5.5 0 0 1 12.5 17"
            stroke="#6D5EF5"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M7 7.5A9.5 9.5 0 0 1 16.5 17"
            stroke="#7B6EF6"
            strokeOpacity="0.82"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
          <path
            d="M7 3.75A13.25 13.25 0 0 1 20.25 17"
            stroke="#7DB9FF"
            strokeOpacity="0.9"
            strokeWidth="1.75"
            strokeLinecap="round"
          />
        </svg>
      </div>

      {showWordmark && (
        <span
          className={`font-display font-bold tracking-tight text-[#1C1B33] dark:text-[#F1F0FB] ${tokens.text}`}
        >
          ECO
        </span>
      )}
    </div>
  );
}
