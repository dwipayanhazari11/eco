import { useId, type CSSProperties } from 'react';

interface EcoLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showIcon?: boolean;
  monochrome?: boolean;
  className?: string;
}

const SIZE_CLASSES = {
  sm: {
    lockup: 'h-6 w-auto',
    wordmark: 'h-[18px] w-auto',
  },
  md: {
    lockup: 'h-8 w-auto',
    wordmark: 'h-[22px] w-auto',
  },
  lg: {
    lockup: 'h-10 w-auto',
    wordmark: 'h-7 w-auto',
  },
} as const;

export function EcoLogo({
  size = 'md',
  showIcon = true,
  monochrome = false,
  className = '',
}: EcoLogoProps) {
  const gradId = useId();
  const heightClass = showIcon ? SIZE_CLASSES[size].lockup : SIZE_CLASSES[size].wordmark;
  const viewBox = showIcon ? '6 9 285 88' : '111 25 180 62';
  const themeColorClass = monochrome ? '' : 'text-[#2563EB] dark:text-[#FFFFFF]';

  return (
    <span
      className={`inline-flex shrink-0 items-center transition-opacity duration-200 hover:opacity-80 motion-reduce:transition-none ${themeColorClass} ${className}`}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox={viewBox}
        fill="none"
        role="img"
        aria-label="eco"
        style={
          {
            filter: 'var(--eco-drop-shadow-logo)',
            '--eco-logo-dark-stroke': `url(#${gradId})`,
          } as CSSProperties
        }
        className={`block ${heightClass}`}
      >
        {showIcon && !monochrome && (
          <defs>
            <linearGradient
              id={gradId}
              gradientUnits="userSpaceOnUse"
              x1="11"
              y1="14"
              x2="87"
              y2="86"
            >
              <stop offset="0%" stopColor="#8BE0D4" />
              <stop offset="48%" stopColor="#60A5FA" />
              <stop offset="100%" stopColor="#2563EB" />
            </linearGradient>
          </defs>
        )}
        <g
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {showIcon && (
            <g
              className="eco-logo-icon-mark"
              data-gradient={monochrome ? 'false' : 'true'}
            >
              <path
                d="M49 14C27 14 11 29 11 49c0 12 5 21 13 27l-4 16 18-9c4 2 8 2 12 2 22 0 38-15 38-36S71 14 49 14Z"
                strokeWidth="8"
              />
              <path
                d="M29 49h5l6-10 9 21 9-21 6 10h6"
                strokeWidth="5"
              />
            </g>
          )}
          <g strokeWidth="10">
            <path d="M119 55h44c0-14-9-24-22-24-14 0-24 11-24 25s11 25 25 25c8 0 15-3 20-8" />
            <path d="M219 37c-5-4-10-6-17-6-14 0-25 11-25 25s11 25 25 25c7 0 12-2 17-6" />
            <path d="M285 56c0 14-11 25-25 25s-25-11-25-25 11-25 25-25 25 11 25 25Z" />
          </g>
        </g>
      </svg>
    </span>
  );
}
