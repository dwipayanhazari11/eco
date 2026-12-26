interface EcoLogoProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES = {
  sm: 'text-[1.05rem]',
  md: 'text-[1.35rem]',
  lg: 'text-[1.65rem]',
} as const;

export function EcoLogo({ size = 'md', className = '' }: EcoLogoProps) {
  return (
    <span
      className={`font-display inline-flex shrink-0 items-center leading-none font-extrabold tracking-[-0.04em] text-[#1C1B33] select-none dark:text-[#F1F0FB] ${SIZE_CLASSES[size]} ${className}`}
    >
      ECO
    </span>
  );
}
