import type { ReactNode } from 'react';

interface RippleHaloProps {
  children: ReactNode;
  variant?: 'hero' | 'subtle';
  className?: string;
}

/**
 * Pure CSS/HTML concentric stadium-pill ripple halo with horizontal
 * blue -> indigo -> purple tint gradients and specular top-curve bloom.
 * All decorative layers are `pointer-events-none`.
 */
export function RippleHalo({
  children,
  variant = 'hero',
  className = '',
}: RippleHaloProps) {
  const isHero = variant === 'hero';

  return (
    <div
      className={`relative inline-flex items-center justify-center ${
        isHero ? 'px-16 py-16 sm:px-24 sm:py-20' : 'px-8 py-6 sm:px-10 sm:py-7'
      } ${className}`}
    >
      {/* Top-center pearl-lavender (light) / icy blue-white (dark) spotlight bloom */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute rounded-full blur-2xl ${
          isHero
            ? '-inset-6 bg-[radial-gradient(ellipse_62%_48%_at_34%_48%,rgba(96,165,250,0.28),transparent_70%),radial-gradient(ellipse_62%_48%_at_68%_50%,rgba(167,139,250,0.32),transparent_70%),radial-gradient(ellipse_48%_32%_at_50%_18%,rgba(255,255,255,0.8),transparent_68%)] dark:bg-[radial-gradient(ellipse_58%_46%_at_32%_50%,rgba(59,130,246,0.32),transparent_70%),radial-gradient(ellipse_58%_46%_at_68%_50%,rgba(124,58,237,0.36),transparent_70%),radial-gradient(ellipse_46%_28%_at_50%_14%,rgba(224,242,254,0.3),transparent_68%)]'
            : '-inset-3 bg-[radial-gradient(ellipse_60%_50%_at_35%_50%,rgba(96,165,250,0.2),transparent_72%),radial-gradient(ellipse_60%_50%_at_65%_50%,rgba(167,139,250,0.22),transparent_72%)] dark:bg-[radial-gradient(ellipse_60%_50%_at_35%_50%,rgba(59,130,246,0.26),transparent_72%),radial-gradient(ellipse_60%_50%_at_65%_50%,rgba(124,58,237,0.28),transparent_72%)]'
        }`}
      />

      {/* Ring 4 (outermost) */}
      <span
        aria-hidden="true"
        style={{ animationDelay: '1.8s' }}
        className="eco-halo-ring eco-halo-ring-4 inset-0"
      >
        <span className="pointer-events-none absolute inset-x-10 -top-px h-px bg-gradient-to-r from-transparent via-white to-transparent opacity-85 dark:via-[#E0F2FE]/70" />
      </span>

      {/* Tiny subtle glowing accent dot drifting gently along the outer ring edge */}
      {isHero && (
        <span
          aria-hidden="true"
          className="eco-halo-dot pointer-events-none absolute top-[12%] right-[16%] h-1.5 w-1.5 rounded-full bg-gradient-to-br from-[#60A5FA] to-[#8B5CF6] shadow-[0_0_12px_2px_rgba(99,102,241,0.55)] dark:from-[#E0F2FE] dark:to-[#C4B5FD] dark:shadow-[0_0_14px_3px_rgba(147,197,253,0.75)]"
        />
      )}

      {/* Ring 3 */}
      <span
        aria-hidden="true"
        style={{ animationDelay: '1.2s' }}
        className={`eco-halo-ring eco-halo-ring-3 ${
          isHero ? 'inset-[14px] sm:inset-[18px]' : 'inset-[8px]'
        }`}
      />

      {/* Ring 2 */}
      <span
        aria-hidden="true"
        style={{ animationDelay: '0.6s' }}
        className={`eco-halo-ring eco-halo-ring-2 ${
          isHero ? 'inset-[28px] sm:inset-[36px]' : 'inset-[16px]'
        }`}
      />

      {/* Ring 1 (innermost frosted capsule cradling the CTA) */}
      <span
        aria-hidden="true"
        className={`eco-halo-ring eco-halo-ring-1 backdrop-blur-md ${
          isHero ? 'inset-[42px] sm:inset-[54px]' : 'inset-[22px]'
        }`}
      >
        <span className="pointer-events-none absolute inset-x-8 -top-px h-px bg-gradient-to-r from-transparent via-white to-transparent opacity-95 dark:via-[#EFF6FF]/85" />
      </span>

      {/* Interactive CTA slot */}
      <div className="relative z-10">{children}</div>
    </div>
  );
}
