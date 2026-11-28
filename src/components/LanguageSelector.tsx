import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { Locale } from '../i18n/translations';

interface LanguageOption {
  code: Locale;
  nativeName: string;
}

const LANGUAGE_OPTIONS: LanguageOption[] = [
  { code: 'es', nativeName: 'Español' },
  { code: 'en', nativeName: 'English' },
];

const FlagIcon: React.FC<{ locale: Locale; className?: string }> = ({
  locale,
  className = 'w-[22px] h-[15px] rounded-[2.5px] shrink-0 ring-1 ring-white/20 shadow-sm',
}) => {
  if (locale === 'es') {
    return (
      <svg
        viewBox="0 0 24 16"
        className={className}
        aria-hidden="true"
        role="img"
      >
        <rect width="24" height="16" fill="#AA151B" />
        <rect y="4" width="24" height="8" fill="#F1BF00" />
        {/* Stylized coat of arms emblem */}
        <rect x="6" y="6" width="2.8" height="4" rx="0.6" fill="#AA151B" />
        <rect x="6.5" y="6.6" width="1.8" height="2.4" rx="0.3" fill="#F1BF00" />
        <rect x="6.9" y="5.2" width="1" height="0.8" fill="#AA151B" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 24 16"
      className={className}
      aria-hidden="true"
      role="img"
    >
      <rect width="24" height="16" fill="#B22234" />
      <rect y="2.3" width="24" height="1.6" fill="#FFFFFF" />
      <rect y="5.5" width="24" height="1.6" fill="#FFFFFF" />
      <rect y="8.7" width="24" height="1.6" fill="#FFFFFF" />
      <rect y="11.9" width="24" height="1.6" fill="#FFFFFF" />
      <rect width="10.5" height="8.7" fill="#3C3B6E" />
      <g fill="#FFFFFF">
        <circle cx="2.1" cy="2" r="0.6" />
        <circle cx="4.6" cy="2" r="0.6" />
        <circle cx="7.1" cy="2" r="0.6" />
        <circle cx="9.2" cy="2" r="0.55" />
        <circle cx="3.35" cy="4.2" r="0.6" />
        <circle cx="5.85" cy="4.2" r="0.6" />
        <circle cx="8.2" cy="4.2" r="0.55" />
        <circle cx="2.1" cy="6.5" r="0.6" />
        <circle cx="4.6" cy="6.5" r="0.6" />
        <circle cx="7.1" cy="6.5" r="0.6" />
        <circle cx="9.2" cy="6.5" r="0.55" />
      </g>
    </svg>
  );
};

interface LanguageSelectorProps {
  locale: Locale;
  ariaLabel: string;
  onChangeLocale: (next: Locale) => void;
}

export const LanguageSelector: React.FC<LanguageSelectorProps> = ({
  locale,
  ariaLabel,
  onChangeLocale,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const activeOption =
    LANGUAGE_OPTIONS.find((opt) => opt.code === locale) ?? LANGUAGE_OPTIONS[0];

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleSelect = (next: Locale) => {
    onChangeLocale(next);
    setOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <div
      ref={containerRef}
      className="relative pl-2.5 border-l border-white/10 shrink-0"
    >
      <button
        ref={triggerRef}
        type="button"
        title={activeOption.nativeName}
        aria-label={`${ariaLabel}: ${activeOption.nativeName}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 ${
          open
            ? 'bg-sky-400/18 border-sky-400/50 text-white'
            : 'bg-white/[0.04] border-white/12 text-slate-200 hover:bg-white/[0.1] hover:border-white/25 hover:text-white'
        }`}
      >
        <FlagIcon locale={activeOption.code} />
        <ChevronDown
          className={`w-3 h-3 text-slate-400 transition-transform duration-150 ${
            open ? 'rotate-180 text-sky-300' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label={ariaLabel}
          className="absolute right-0 mt-2 rounded-xl glass-panel p-1 z-50 shadow-2xl border border-white/15 flex flex-col gap-1"
        >
          {LANGUAGE_OPTIONS.map((option) => {
            const isSelected = option.code === locale;
            return (
              <button
                key={option.code}
                type="button"
                role="option"
                title={option.nativeName}
                aria-label={option.nativeName}
                aria-selected={isSelected}
                onClick={() => handleSelect(option.code)}
                className={`flex items-center justify-center px-2.5 py-2 rounded-lg transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-sky-400 ${
                  isSelected
                    ? 'bg-sky-400/20 ring-1 ring-sky-400/50'
                    : 'hover:bg-white/[0.1]'
                }`}
              >
                <FlagIcon locale={option.code} />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
