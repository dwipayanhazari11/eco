import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Search, X } from 'lucide-react';

interface SearchExpandProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  size?: 'sm' | 'md';
  expandedWidthClass?: string;
  className?: string;
}

export function SearchExpand({
  value,
  onChange,
  placeholder = 'Search…',
  ariaLabel = 'Search',
  size = 'md',
  expandedWidthClass = 'w-56 sm:w-64',
  className = '',
}: SearchExpandProps) {
  const [expanded, setExpanded] = useState(() => value.trim().length > 0);
  const inputRef = useRef<HTMLInputElement>(null);

  const isOpen = expanded || value.length > 0;
  const heightClass = size === 'sm' ? 'h-8' : 'h-9';
  const btnSizeClass = size === 'sm' ? 'h-8 w-8' : 'h-9 w-9';
  const collapsedWidthClass = size === 'sm' ? 'w-8' : 'w-9';

  useEffect(() => {
    if (expanded) {
      const frame = window.requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
      return () => window.cancelAnimationFrame(frame);
    }
  }, [expanded]);

  const handleOpen = () => {
    setExpanded(true);
    window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  };

  const handleClear = () => {
    onChange('');
    inputRef.current?.focus();
  };

  const handleBlur = () => {
    if (!value.trim()) {
      setExpanded(false);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      if (value) {
        onChange('');
      } else {
        setExpanded(false);
        inputRef.current?.blur();
      }
    }
  };

  return (
    <div
      className={`eco-search-expand relative inline-flex items-center overflow-hidden rounded-full border backdrop-blur-xl transition-[width,background-color,border-color,box-shadow] duration-300 ease-[cubic-bezier(0.34,1.26,0.64,1)] ${heightClass} ${
        isOpen
          ? `${expandedWidthClass} border-[#2563EB]/35 bg-white/95 shadow-[0_8px_22px_-10px_rgba(37,99,235,0.25)] dark:border-[#9B91FF]/45 dark:bg-[#161932]/95`
          : `${collapsedWidthClass} border-blue-200/80 bg-white/90 hover:border-[#2563EB]/45 dark:border-[#9B91FF]/24 dark:bg-[#14162A]/85 dark:hover:border-[#9B91FF]/45`
      } ${className}`}
    >
      <button
        type="button"
        onClick={handleOpen}
        aria-label={ariaLabel}
        aria-expanded={isOpen}
        className={`flex shrink-0 cursor-pointer items-center justify-center rounded-full text-[#2563EB] transition hover:bg-[#2563EB]/8 dark:text-[#A9A0FF] dark:hover:bg-[#9B91FF]/12 ${btnSizeClass}`}
      >
        <Search className={size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'} aria-hidden="true" />
      </button>

      <input
        ref={inputRef}
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        aria-label={ariaLabel}
        tabIndex={isOpen ? 0 : -1}
        className={`h-full min-w-0 flex-1 bg-transparent pr-2 text-xs text-[#1D4ED8] outline-none placeholder:text-[#6482AD] transition-opacity duration-200 dark:text-[#F1F0FB] dark:placeholder:text-[#7C80A2] ${
          isOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      />

      {isOpen && value && (
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={handleClear}
          aria-label="Clear search"
          className="mr-1 inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#2563EB]/75 transition hover:bg-[#2563EB]/10 hover:text-[#1D4ED8] dark:text-[#A7AAC8] dark:hover:bg-white/10 dark:hover:text-[#F1F0FB]"
        >
          <X className="h-3 w-3" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
