import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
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
  /** Duration in ms to show the success flash before invoking onSuccessComplete. */
  successDurationMs?: number;
  onSuccessComplete?: () => void;
  variant?: 'primary' | 'mesh' | 'soft';
  fullWidth?: boolean;
}

const VARIANT_CLASSES = {
  primary:
    'bg-[#6D5EF5] text-white shadow-[0_12px_28px_-10px_rgba(109,94,245,0.58)] hover:bg-[#5E4EE6]',
  mesh: 'bg-[#6D5EF5] text-white shadow-[0_12px_28px_-10px_rgba(109,94,245,0.62)] hover:bg-[#5E4EE6]',
  soft: 'border border-[#6D5EF5]/25 bg-[#6D5EF5]/10 text-[#4638CA] hover:bg-[#6D5EF5]/18 dark:border-[#9B91FF]/30 dark:bg-[#6D5EF5]/18 dark:text-[#D5D0FF] dark:hover:bg-[#6D5EF5]/28',
} as const;

export function ProgressButton({
  status,
  idleLabel,
  loadingLabel = 'Working…',
  successLabel = 'Done',
  errorLabel = 'Retry',
  idleIcon,
  successDurationMs = 1500,
  onSuccessComplete,
  variant = 'primary',
  fullWidth = false,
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

  const surfaceClass =
    displayStatus === 'success'
      ? 'bg-emerald-600 text-white shadow-[0_10px_24px_-8px_rgba(16,185,129,0.55)] border-transparent'
      : displayStatus === 'error'
        ? 'bg-rose-600 text-white shadow-[0_10px_24px_-8px_rgba(225,29,72,0.5)] border-transparent'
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
      className={`relative inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 overflow-hidden rounded-full text-xs font-semibold transition-[width,padding,background-color,box-shadow,transform] duration-300 ease-[cubic-bezier(0.34,1.28,0.64,1)] active:scale-[0.98] disabled:cursor-not-allowed ${
        fullWidth ? 'w-full px-5 py-2.5' : isLoading ? 'px-5 py-2' : 'px-4 py-2'
      } ${surfaceClass} ${isLoading ? 'opacity-95' : disabled ? 'opacity-55' : ''} ${className}`}
    >
      {variant === 'mesh' && displayStatus === 'idle' && (
        <>
          <span
            aria-hidden="true"
            className="eco-mesh-accent pointer-events-none absolute inset-0 opacity-65"
          />
          <span
            aria-hidden="true"
            className="eco-grain pointer-events-none absolute inset-0"
          />
        </>
      )}

      {/* Indeterminate sliding progress sheen during async calls */}
      {isLoading && (
        <span
          aria-hidden="true"
          className="eco-progress-sheen pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/30 to-transparent"
        />
      )}

      <span className="relative z-10 inline-flex items-center gap-2">
        {isLoading ? (
          <>
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            <span>{loadingLabel}</span>
          </>
        ) : displayStatus === 'success' ? (
          <>
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{successLabel}</span>
          </>
        ) : displayStatus === 'error' ? (
          <>
            <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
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
