import React, { useEffect } from 'react';
import { ArrowUpRight, CheckCircle2, Sparkles, X } from 'lucide-react';
import type { LabDefinition } from '../data/labs';
import type { Locale, TranslationDictionary } from '../i18n/translations';
import { trackEvent } from '../utils/analytics';

interface UpcomingLabModalProps {
  lab: LabDefinition | null;
  locale: Locale;
  t: TranslationDictionary;
  onClose: () => void;
}

export const UpcomingLabModal: React.FC<UpcomingLabModalProps> = ({
  lab,
  locale,
  t,
  onClose,
}) => {
  useEffect(() => {
    if (!lab) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lab, onClose]);

  if (!lab) return null;

  const copy = lab.copy[locale];
  const statusLabel = t.hub.statusLabels[lab.status];
  const isNext = lab.status === 'next';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upcoming-lab-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="glass-panel rounded-2xl w-full max-w-lg p-6 text-slate-100 relative">
        <button
          type="button"
          onClick={onClose}
          aria-label={t.upcomingModal.closeAria}
          className="absolute top-4 right-4 p-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-400 hover:text-white transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>

        <div className="flex items-center gap-2.5 pr-8">
          <span className="font-mono-num text-xs font-bold text-slate-400">
            LAB {lab.order}
          </span>
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wide border ${
              isNext
                ? 'bg-sky-500/15 text-sky-300 border-sky-400/35'
                : 'bg-slate-500/15 text-slate-300 border-slate-400/25'
            }`}
          >
            <Sparkles className="w-3 h-3" aria-hidden="true" />
            {statusLabel}
          </span>
        </div>

        <h3
          id="upcoming-lab-modal-title"
          className="font-display text-xl font-bold text-white mt-3"
        >
          {copy.title}
        </h3>
        <p className="text-sm text-slate-300 mt-1.5 leading-relaxed">
          {copy.description}
        </p>

        <div className="mt-5 rounded-xl bg-white/[0.03] border border-white/10 p-4">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            {t.upcomingModal.simulatesTitle}
          </h4>
          <ul className="mt-3 space-y-2.5">
            {copy.simulates.map((item) => (
              <li key={item} className="flex items-start gap-2.5 text-sm text-slate-200">
                <CheckCircle2
                  className="w-4 h-4 text-sky-400 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-4 flex flex-wrap gap-1.5">
          {copy.tags.map((tag) => (
            <span
              key={tag}
              className="px-2.5 py-1 rounded-md bg-white/5 border border-white/10 font-mono-num text-[11px] text-slate-300"
            >
              {tag}
            </span>
          ))}
        </div>

        <div className="mt-6 pt-4 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-slate-400">{t.upcomingModal.newsletterHint}</p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-slate-300 transition-colors cursor-pointer"
            >
              {t.upcomingModal.closeButton}
            </button>
            <a
              href="https://aienglab.vercel.app/"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() =>
                trackEvent('outbound_ecosystem_click', {
                  target: 'aienglab',
                  source: 'upcoming_modal',
                  lab_id: lab.id,
                })
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-400 hover:bg-sky-300 text-slate-950 font-semibold text-xs transition-colors"
            >
              <span>{t.upcomingModal.newsletterCta}</span>
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
