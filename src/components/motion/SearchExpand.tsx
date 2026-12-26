import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Search, X } from 'lucide-react';

interface SearchExpandProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
}

export function SearchExpand({
  value,
  onChange,
  placeholder = 'Search…',
  ariaLabel = 'Search',
  className = '',
}: SearchExpandProps) {
  const [expanded, setExpanded] = useState(() => value.trim().length > 0);
  const inputRef = useRef<HTMLInputElement>(null);

  const isOpen = expanded || value.length > 0;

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
      className={`eco-search-expand relative inline-flex h-9 items-center overflow-hidden rounded-full border backdrop-blur-xl transition-[width,background-color,border-color,box-shadow] duration-300 ease-[cubic-bezier(0.34,1.26,0.64,1)] ${
        isOpen
          ? 'w-56 border-[#6D5EF5]/35 bg-white/90 shadow-[0_8px_22px_-10px_rgba(109,94,245,0.3)] sm:w-64 dark:border-[#9B91FF]/40 dark:bg-[#161932]/92'
          : 'w-9 border-[#6D5EF5]/18 bg-white/80 hover:border-[#6D5EF5]/38 dark:border-[#9B91FF]/22 dark:bg-[#14162A]/85 dark:hover:border-[#9B91FF]/45'
      } ${className}`}
    >
      <button
        type="button"
        onClick={handleOpen}
        aria-label={ariaLabel}
        aria-expanded={isOpen}
        className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#6D5EF5] transition hover:bg-[#6D5EF5]/8 dark:text-[#A9A0FF] dark:hover:bg-[#9B91FF]/12"
      >
        <Search className="h-4 w-4" aria-hidden="true" />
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
        className={`h-full min-w-0 flex-1 bg-transparent pr-2 text-xs text-[#1C1B33] outline-none placeholder:text-[#8B8FA8] transition-opacity duration-200 dark:text-[#F1F0FB] dark:placeholder:text-[#7C80A2] ${
          isOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      />

      {isOpen && value && (
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={handleClear}
          aria-label="Clear search"
          className="mr-1.5 inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#5C5E78] transition hover:bg-[#6D5EF5]/10 hover:text-[#1C1B33] dark:text-[#A7AAC8] dark:hover:bg-white/10 dark:hover:text-[#F1F0FB]"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
