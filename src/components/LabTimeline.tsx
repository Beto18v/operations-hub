import React from 'react';
import { ArrowRight, Eye, Play } from 'lucide-react';
import { LABS, type LabDefinition } from '../data/labs';
import type { Locale, TranslationDictionary } from '../i18n/translations';

interface LabTimelineProps {
  locale: Locale;
  t: TranslationDictionary;
  onLaunchLab: (lab: LabDefinition) => void;
  onPreviewLab: (lab: LabDefinition) => void;
}

export const LabTimeline: React.FC<LabTimelineProps> = ({
  locale,
  t,
  onLaunchLab,
  onPreviewLab,
}) => {
  return (
    <ol className="relative space-y-5 before:content-[''] before:absolute before:left-[19px] sm:before:left-[23px] before:top-4 before:bottom-4 before:w-px before:bg-gradient-to-b before:from-emerald-400/50 before:via-sky-400/35 before:to-slate-700/30">
      {LABS.map((lab) => {
        const copy = lab.copy[locale];
        const isLive = lab.status === 'live';
        const isNext = lab.status === 'next';

        const nodeMarkerClass = isLive
          ? 'bg-emerald-400/20 border-emerald-400 text-emerald-300 shadow-[0_0_20px_rgba(16,185,129,0.35)]'
          : isNext
            ? 'bg-sky-400/15 border-sky-400/60 text-sky-300'
            : 'bg-slate-800/80 border-white/15 text-slate-400';

        const badgeClass = isLive
          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/35'
          : isNext
            ? 'bg-sky-500/15 text-sky-300 border-sky-400/35'
            : 'bg-slate-500/15 text-slate-400 border-slate-400/20';

        const cardBorderClass = isLive
          ? 'border-emerald-400/35 hover:border-emerald-400/65 shadow-[0_0_32px_rgba(16,185,129,0.08)]'
          : isNext
            ? 'border-sky-400/20 hover:border-sky-400/45'
            : 'border-white/10 hover:border-white/25';

        const handleCardAction = () => {
          if (isLive) {
            onLaunchLab(lab);
          } else {
            onPreviewLab(lab);
          }
        };

        return (
          <li key={lab.id} className="relative pl-12 sm:pl-16">
            {/* Timeline Node Circle */}
            <div
              className={`absolute left-0 top-6 w-10 h-10 sm:w-12 sm:h-12 rounded-xl border flex items-center justify-center font-mono-num text-xs sm:text-sm font-bold ${nodeMarkerClass}`}
              aria-hidden="true"
            >
              {lab.order}
            </div>

            {/* Lab Card */}
            <article
              className={`glass-panel rounded-2xl p-5 sm:p-6 border transition-all duration-200 ${cardBorderClass}`}
            >
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wide border ${badgeClass}`}
                    >
                      {isLive && (
                        <span
                          className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"
                          aria-hidden="true"
                        />
                      )}
                      {t.hub.statusLabels[lab.status]}
                    </span>
                    <span className="font-mono-num text-xs text-slate-500">
                      {lab.route}
                    </span>
                  </div>

                  <h3 className="font-display text-lg sm:text-xl font-bold text-white mt-2.5">
                    {copy.title}
                  </h3>
                  <p className="text-xs sm:text-sm font-medium text-slate-300 mt-0.5">
                    {copy.subtitle}
                  </p>
                  <p className="text-sm text-slate-400 mt-2.5 leading-relaxed max-w-2xl">
                    {copy.description}
                  </p>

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
                </div>

                <div className="shrink-0 flex items-center">
                  <button
                    type="button"
                    onClick={handleCardAction}
                    data-testid={`timeline-action-${lab.id}`}
                    className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 ${
                      isLive
                        ? 'bg-emerald-400 hover:bg-emerald-300 text-slate-950 shadow-[0_0_24px_rgba(16,185,129,0.28)] focus-visible:outline-emerald-300'
                        : 'bg-white/5 hover:bg-white/10 border border-white/12 text-slate-200 hover:text-white focus-visible:outline-sky-400'
                    }`}
                  >
                    {isLive ? (
                      <>
                        <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                        <span>{t.hub.openLabCta}</span>
                        <ArrowRight className="w-4 h-4" aria-hidden="true" />
                      </>
                    ) : (
                      <>
                        <Eye className="w-4 h-4" aria-hidden="true" />
                        <span>{t.hub.previewLabCta}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </article>
          </li>
        );
      })}
    </ol>
  );
};
