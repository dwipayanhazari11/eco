import type { ReactNode } from 'react';
import {
  useMagnetic,
  type UseMagneticOptions,
  type UseMagneticResult,
} from '../hooks/useMagnetic';

interface MagneticButtonProps extends UseMagneticOptions {
  className?: string;
  children: (magnetic: UseMagneticResult) => ReactNode;
}

/**
 * Stationary pointer-proximity wrapper driving GPU-composited magnetic pull
 * on a primary CTA pill, its inner content, and optional decorative halo rings.
 */
export function MagneticButton({
  className = '',
  children,
  ...options
}: MagneticButtonProps) {
  const magnetic = useMagnetic(options);

  return (
    <div
      {...magnetic.zoneProps}
      className={`inline-flex overflow-visible ${className}`}
    >
      {children(magnetic)}
    </div>
  );
}
