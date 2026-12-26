import type { HTMLAttributes, ReactNode } from 'react';

interface SkeletonProps extends HTMLAttributes<HTMLDivElement> {
  rounded?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | 'full';
}

const ROUNDED_CLASSES = {
  sm: 'rounded-sm',
  md: 'rounded-md',
  lg: 'rounded-lg',
  xl: 'rounded-xl',
  '2xl': 'rounded-2xl',
  full: 'rounded-full',
} as const;

export function Skeleton({
  rounded = 'lg',
  className = '',
  ...rest
}: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={`eco-skeleton ${ROUNDED_CLASSES[rounded]} ${className}`}
      {...rest}
    />
  );
}

export function SkeletonLine({
  widthClass = 'w-full',
  heightClass = 'h-3',
  className = '',
}: {
  widthClass?: string;
  heightClass?: string;
  className?: string;
}) {
  return <Skeleton rounded="full" className={`${widthClass} ${heightClass} ${className}`} />;
}

export function SkeletonCard({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`space-y-3 rounded-2xl border border-[#6D5EF5]/12 bg-white/70 p-4 dark:border-[#9B91FF]/14 dark:bg-[#14162A]/70 ${className}`}
    >
      <div className="flex items-center justify-between gap-3">
        <SkeletonLine widthClass="w-2/3" heightClass="h-3.5" />
        <Skeleton rounded="full" className="h-5 w-14 shrink-0" />
      </div>
      <SkeletonLine widthClass="w-5/6" heightClass="h-2.5" />
      <SkeletonLine widthClass="w-1/2" heightClass="h-2.5" />
    </div>
  );
}

interface SkeletonHandoffProps {
  loading: boolean;
  skeleton: ReactNode;
  children: ReactNode;
  className?: string;
}

/**
 * Cross-fades smoothly from geometry-matched skeleton placeholders to real
 * content with a tiny translateY settle rather than snapping abruptly.
 */
export function SkeletonHandoff({
  loading,
  skeleton,
  children,
  className = '',
}: SkeletonHandoffProps) {
  if (loading) {
    return (
      <div aria-busy="true" className={className}>
        {skeleton}
      </div>
    );
  }

  return (
    <div className={`eco-handoff-in ${className}`}>
      {children}
    </div>
  );
}
