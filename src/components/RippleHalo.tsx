import type { CSSProperties, ReactNode, Ref } from 'react';

interface RippleHaloProps {
  children: ReactNode;
  variant?: 'hero' | 'subtle';
  className?: string;
  ctaContainerRef?: Ref<HTMLDivElement>;
  ringRef?: Ref<HTMLDivElement>;
  ringStyle?: CSSProperties;
}

/**
 * Pure CSS/HTML concentric stadium-pill ripple halo with horizontal
 * sky -> royal-blue tint gradients and specular top-curve bloom.
 * All decorative layers are `pointer-events-none`.
 */
export function RippleHalo({
  children,
  variant = 'hero',
  className = '',
  ctaContainerRef,
  ringRef,
  ringStyle,
}: RippleHaloProps) {
  const isHero = variant === 'hero';

  return (
    <div
      className={`relative inline-flex items-center justify-center overflow-visible ${
        isHero ? 'px-12 py-6 sm:px-16 sm:py-7' : 'px-11 py-6 sm:px-14 sm:py-7'
      } ${className}`}
    >
      {/* Decorative ring group drifts gently in sync with magnetic pull without conflicting with inner breathe animations */}
      <div
        ref={ringRef}
        aria-hidden="true"
        style={ringStyle}
        className="pointer-events-none absolute inset-0 overflow-visible"
      >
        {/* Wide, unclipped soft radial ambient glow fading completely inside generous bounds */}
        <span
          className={`pointer-events-none absolute -inset-16 rounded-full sm:-inset-20 ${
            isHero
              ? 'bg-[radial-gradient(ellipse_36%_42%_at_38%_50%,rgba(59,130,246,0.12),transparent_70%),radial-gradient(ellipse_36%_42%_at_62%_50%,rgba(93,194,188,0.075),transparent_70%),radial-gradient(ellipse_38%_30%_at_50%_32%,rgba(255,255,255,0.72),transparent_68%)] dark:bg-[radial-gradient(ellipse_36%_42%_at_38%_50%,rgba(59,130,246,0.18),transparent_70%),radial-gradient(ellipse_36%_42%_at_62%_50%,rgba(94,214,198,0.10),transparent_70%),radial-gradient(ellipse_38%_30%_at_50%_30%,rgba(224,242,254,0.16),transparent_68%)]'
              : 'bg-[radial-gradient(ellipse_36%_42%_at_38%_50%,rgba(59,130,246,0.10),transparent_70%),radial-gradient(ellipse_36%_42%_at_62%_50%,rgba(93,194,188,0.06),transparent_70%)] dark:bg-[radial-gradient(ellipse_36%_42%_at_38%_50%,rgba(59,130,246,0.15),transparent_70%),radial-gradient(ellipse_36%_42%_at_62%_50%,rgba(94,214,198,0.085),transparent_70%)]'
          }`}
        />

        {/* Ring 4 (outermost) */}
        <span
          style={{ animationDelay: '1.8s' }}
          className="eco-halo-ring eco-halo-ring-4 inset-0"
        />

        {/* Tiny subtle glowing accent dot drifting gently along the outer ring edge */}
        {isHero && (
          <span
            className="eco-halo-dot pointer-events-none absolute top-[11%] right-[14%] h-1.5 w-1.5 rounded-full bg-gradient-to-br from-[#38BDF8] to-[#5DC2BC] shadow-[0_0_10px_2px_rgba(93,194,188,0.28)] dark:from-[#93C5FD] dark:to-[#8BE0D4] dark:shadow-[0_0_12px_2px_rgba(94,214,198,0.52)]"
          />
        )}

        {/* Ring 3 */}
        <span
          style={{ animationDelay: '1.2s' }}
          className="eco-halo-ring eco-halo-ring-3 inset-[7px]"
        />

        {/* Ring 2 */}
        <span
          style={{ animationDelay: '0.6s' }}
          className="eco-halo-ring eco-halo-ring-2 inset-[14px]"
        />

        {/* Ring 1 (innermost frosted capsule cradling the CTA) */}
        <span className="eco-halo-ring eco-halo-ring-1 inset-[21px]" />
      </div>

      {/* Stationary CTA slot */}
      <div
        ref={ctaContainerRef}
        className="relative z-10 inline-flex w-full justify-center overflow-visible sm:w-auto"
      >
        {children}
      </div>
    </div>
  );
}
