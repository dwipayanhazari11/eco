import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';

export interface PillGlideTabItem<T extends string> {
  id: T;
  label: ReactNode;
  icon?: ReactNode;
  badge?: ReactNode;
  domId?: string;
  ariaControls?: string;
}

interface PillGlideTabsProps<T extends string> {
  items: ReadonlyArray<PillGlideTabItem<T>>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  variant?: 'pill' | 'segmented';
  size?: 'sm' | 'md';
  fullWidth?: boolean;
  className?: string;
  indicatorClassName?: string;
}

interface IndicatorRect {
  x: number;
  width: number;
  ready: boolean;
}

export function PillGlideTabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel,
  variant = 'pill',
  size = 'md',
  fullWidth = false,
  className = '',
  indicatorClassName = '',
}: PillGlideTabsProps<T>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRefs = useRef<Map<T, HTMLButtonElement>>(new Map());
  const [indicator, setIndicator] = useState<IndicatorRect>({
    x: 0,
    width: 0,
    ready: false,
  });

  const measureActiveTab = useCallback(() => {
    const container = containerRef.current;
    const activeBtn = buttonRefs.current.get(value);
    if (!container || !activeBtn) return;

    const containerRect = container.getBoundingClientRect();
    const btnRect = activeBtn.getBoundingClientRect();

    setIndicator({
      x: Math.round(btnRect.left - containerRect.left - container.clientLeft),
      width: Math.round(btnRect.width),
      ready: true,
    });
  }, [value]);

  useLayoutEffect(() => {
    measureActiveTab();
  }, [measureActiveTab, items.length]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver(() => {
      measureActiveTab();
    });
    observer.observe(container);
    for (const btn of buttonRefs.current.values()) {
      observer.observe(btn);
    }

    return () => observer.disconnect();
  }, [measureActiveTab, items]);

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (items.length === 0) return;

    let nextIndex = -1;
    if (e.key === 'ArrowRight') {
      nextIndex = (index + 1) % items.length;
    } else if (e.key === 'ArrowLeft') {
      nextIndex = (index - 1 + items.length) % items.length;
    } else if (e.key === 'Home') {
      nextIndex = 0;
    } else if (e.key === 'End') {
      nextIndex = items.length - 1;
    }

    if (nextIndex === -1) return;

    e.preventDefault();
    const nextItem = items[nextIndex];
    onChange(nextItem.id);
    buttonRefs.current.get(nextItem.id)?.focus();
  };

  const isPill = variant === 'pill';
  const radiusClass = isPill ? 'rounded-full' : 'rounded-xl';
  const indicatorRadiusClass = isPill ? 'rounded-full' : 'rounded-lg';
  const paddingClass =
    size === 'sm' ? 'min-h-8 px-3 py-1 text-xs' : 'min-h-9 px-3.5 py-1.5 text-xs';

  return (
    <div
      ref={containerRef}
      role="tablist"
      aria-label={ariaLabel}
      className={`relative items-center gap-1 border p-1 ${radiusClass} ${
        fullWidth ? 'grid' : 'inline-flex'
      } ${
        isPill
          ? 'border-[#6D5EF5]/14 bg-white/75 backdrop-blur-xl dark:border-[#9B91FF]/20 dark:bg-[#14162A]/80'
          : 'border-indigo-100/80 bg-[#EEF0FA] dark:border-[#9B91FF]/16 dark:bg-[#0F1121]'
      } ${className}`}
      style={
        fullWidth
          ? { gridTemplateColumns: `repeat(${Math.max(items.length, 1)}, minmax(0, 1fr))` }
          : undefined
      }
    >
      {/* Gliding indicator */}
      <span
        aria-hidden="true"
        style={{
          width: `${indicator.width}px`,
          transform: `translate3d(${indicator.x}px, 0, 0)`,
          opacity: indicator.ready ? 1 : 0,
        }}
        className={`eco-pill-indicator pointer-events-none absolute top-1 bottom-1 left-0 transition-[transform,width,opacity] duration-300 ease-[cubic-bezier(0.34,1.36,0.64,1)] ${indicatorRadiusClass} ${
          isPill
            ? 'bg-[#6D5EF5] shadow-[0_6px_18px_-6px_rgba(109,94,245,0.55)]'
            : 'border border-indigo-100/80 bg-white shadow-xs dark:border-[#9B91FF]/22 dark:bg-[#1F223E]'
        } ${indicatorClassName}`}
      />

      {items.map((item, idx) => {
        const isActive = item.id === value;
        return (
          <button
            key={item.id}
            id={item.domId}
            ref={(el) => {
              if (el) {
                buttonRefs.current.set(item.id, el);
              } else {
                buttonRefs.current.delete(item.id);
              }
            }}
            type="button"
            role="tab"
            aria-selected={isActive}
            aria-controls={item.ariaControls}
            tabIndex={isActive ? 0 : -1}
            onClick={() => onChange(item.id)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={`relative z-10 inline-flex cursor-pointer items-center justify-center gap-1.5 font-semibold whitespace-nowrap transition-colors duration-200 ${indicatorRadiusClass} ${paddingClass} ${
              isPill
                ? isActive
                  ? 'text-white'
                  : 'text-[#5C5E78] hover:text-[#1C1B33] dark:text-[#A7AAC8] dark:hover:text-[#F1F0FB]'
                : isActive
                  ? 'text-[#1C1B33] dark:text-[#F1F0FB]'
                  : 'text-[#5C5E78] hover:text-[#1C1B33] dark:text-[#A7AAC8] dark:hover:text-[#F1F0FB]'
            }`}
          >
            {item.icon}
            <span>{item.label}</span>
            {item.badge}
          </button>
        );
      })}
    </div>
  );
}
