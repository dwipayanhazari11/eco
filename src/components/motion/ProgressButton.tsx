import {
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type ReactNode,
  type Ref,
} from 'react';
import { AlertCircle, Check, Loader2 } from 'lucide-react';

export type ProgressButtonStatus = 'idle' | 'loading' | 'success' | 'error';

interface ProgressButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  status: ProgressButtonStatus;
  idleLabel: ReactNode;
  loadingLabel?: ReactNode;
  successLabel?: ReactNode;
  errorLabel?: ReactNode;
  idleIcon?: ReactNode;
  successIcon?: ReactNode;
  /** Duration in ms to show the success flash before invoking onSuccessComplete. */
  successDurationMs?: number;
  onSuccessComplete?: () => void;
  variant?: 'primary' | 'mesh' | 'soft' | 'outline' | 'ghost';
  size?: 'xs' | 'sm' | 'md' | 'lg';
  fullWidth?: boolean;
  contentRef?: Ref<HTMLSpanElement>;
  contentStyle?: CSSProperties;
}

const VARIANT_CLASSES = {
  primary:
    'border border-transparent bg-[#2563EB] text-white eco-text-on-solid shadow-[0_12px_28px_-10px_rgba(37,99,235,0.45)] hover:bg-[#1D4ED8] dark:bg-[#6D5EF5] dark:shadow-[0_12px_28px_-10px_rgba(109,94,245,0.58)] dark:hover:bg-[#5E4EE6]',
  mesh: 'border border-transparent bg-[#2563EB] text-white eco-text-on-solid shadow-[0_12px_28px_-10px_rgba(37,99,235,0.48)] hover:bg-[#1D4ED8] dark:bg-[#6D5EF5] dark:shadow-[0_12px_28px_-10px_rgba(109,94,245,0.62)] dark:hover:bg-[#5E4EE6]',
  soft: 'border border-[#2563EB]/25 bg-[#2563EB]/10 text-[#1D4ED8] hover:bg-[#2563EB]/18 dark:border-[#9B91FF]/30 dark:bg-[#6D5EF5]/18 dark:text-[#D5D0FF] dark:hover:bg-[#6D5EF5]/28',
  outline:
    'border border-blue-200/80 bg-white text-[#1D4ED8] shadow-2xs hover:border-[#2563EB]/45 hover:bg-[#F8FBFF] dark:border-[#9B91FF]/24 dark:bg-[#1E2240] dark:text-[#F1F0FB] dark:hover:border-[#9B91FF]/45 dark:hover:bg-[#262B4E]',
  ghost:
    'border border-transparent bg-transparent text-[#2563EB] hover:bg-white/75 hover:text-[#1D4ED8] dark:text-[#A7AAC8] dark:hover:bg-white/10 dark:hover:text-[#F1F0FB]',
} as const;

const SIZE_CLASSES = {
  xs: {
    base: 'min-h-7 px-2.5 py-0.5 text-[10px]',
    loading: 'min-h-7 px-3 py-0.5 text-[10px]',
    icon: 'h-2.5 w-2.5',
  },
  sm: {
    base: 'min-h-8 px-3 py-1 text-[11px]',
    loading: 'min-h-8 px-3.5 py-1 text-[11px]',
    icon: 'h-3 w-3',
  },
  md: {
    base: 'min-h-10 px-4 py-2 text-xs',
    loading: 'min-h-10 px-5 py-2 text-xs',
    icon: 'h-3.5 w-3.5',
  },
  lg: {
    base: 'min-h-12 px-6 py-3 text-sm',
    loading: 'min-h-12 px-6 py-3 text-sm',
    icon: 'h-4 w-4',
  },
} as const;

export function ProgressButton({
  status,
  idleLabel,
  loadingLabel = 'Working…',
  successLabel = 'Done',
  errorLabel = 'Retry',
  idleIcon,
  successIcon,
  successDurationMs = 1500,
  onSuccessComplete,
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  contentRef,
  contentStyle,
  disabled,
  onClick,
  className = '',
  type = 'button',
  ...rest
}: ProgressButtonProps) {
  const [displayStatus, setDisplayStatus] = useState<ProgressButtonStatus>(status);
  const timerRef = useRef<number | null>(null);
  const onSuccessCompleteRef = useRef(onSuccessComplete);
  onSuccessCompleteRef.current = onSuccessComplete;

  useEffect(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    setDisplayStatus(status);

    if (status === 'success' && successDurationMs > 0) {
      timerRef.current = window.setTimeout(() => {
        setDisplayStatus('idle');
        onSuccessCompleteRef.current?.();
        timerRef.current = null;
      }, successDurationMs);
    }

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [status, successDurationMs]);

  const isLoading = displayStatus === 'loading' || status === 'loading';
  const isBlocked = Boolean(disabled || isLoading);
  const sizeTokens = SIZE_CLASSES[size];

  const surfaceClass =
    displayStatus === 'success'
      ? variant === 'outline' || variant === 'ghost' || variant === 'soft'
        ? 'border border-emerald-500/35 bg-emerald-500/15 text-emerald-800 dark:border-emerald-400/40 dark:bg-emerald-500/20 dark:text-emerald-200'
        : 'border border-transparent bg-emerald-600 text-white eco-text-on-solid shadow-[0_10px_24px_-8px_rgba(16,185,129,0.55)]'
      : displayStatus === 'error'
        ? variant === 'outline' || variant === 'ghost' || variant === 'soft'
          ? 'border border-rose-500/35 bg-rose-500/15 text-rose-800 dark:border-rose-400/40 dark:bg-rose-500/20 dark:text-rose-200'
          : 'border border-transparent bg-rose-600 text-white eco-text-on-solid shadow-[0_10px_24px_-8px_rgba(225,29,72,0.5)]'
        : VARIANT_CLASSES[variant];

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (isBlocked) {
      e.preventDefault();
      return;
    }
    onClick?.(e);
  };

  return (
    <button
      {...rest}
      type={type}
      disabled={isBlocked}
      aria-busy={isLoading}
      onClick={handleClick}
      className={`relative inline-flex cursor-pointer items-center justify-center gap-1.5 overflow-visible rounded-full font-semibold whitespace-nowrap transition-[width,padding,background-color,border-color,color,box-shadow,transform] duration-300 ease-[cubic-bezier(0.34,1.28,0.64,1)] active:scale-[0.97] disabled:cursor-not-allowed ${
        fullWidth
          ? `w-full ${sizeTokens.base}`
          : isLoading
            ? sizeTokens.loading
            : sizeTokens.base
      } ${surfaceClass} ${isLoading ? 'opacity-95' : disabled ? 'opacity-55' : ''} ${className}`}
    >
      {/* Keep sheen & mesh strictly clipped inside an inner pill wrapper so button box-shadow & border arcs never clip */}
      {((variant === 'mesh' && displayStatus === 'idle') || isLoading) && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
        >
          {variant === 'mesh' && displayStatus === 'idle' && (
            <>
              <span className="eco-mesh-accent pointer-events-none absolute inset-0 opacity-65" />
              <span className="eco-grain pointer-events-none absolute inset-0" />
            </>
          )}

          {/* Indeterminate sliding progress sheen during async calls */}
          {isLoading && (
            <span className="eco-progress-sheen pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/30 to-transparent" />
          )}
        </span>
      )}

      <span
        ref={contentRef}
        style={contentStyle}
        className="relative z-10 inline-flex items-center gap-1.5"
      >
        {isLoading ? (
          <>
            <Loader2 className={`${sizeTokens.icon} animate-spin`} aria-hidden="true" />
            <span>{loadingLabel}</span>
          </>
        ) : displayStatus === 'success' ? (
          <>
            {successIcon ?? <Check className={sizeTokens.icon} aria-hidden="true" />}
            <span>{successLabel}</span>
          </>
        ) : displayStatus === 'error' ? (
          <>
            <AlertCircle className={sizeTokens.icon} aria-hidden="true" />
            <span>{errorLabel}</span>
          </>
        ) : (
          <>
            {idleIcon}
            <span>{idleLabel}</span>
          </>
        )}
      </span>
    </button>
  );
}
