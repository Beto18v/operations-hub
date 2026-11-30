import React, { useEffect, useState } from 'react';
import { Activity, ArrowDown, ArrowUpRight, Play } from 'lucide-react';
import { LanguageSelector } from '../components/LanguageSelector';
import { LabTimeline } from '../components/LabTimeline';
import { UpcomingLabModal } from '../components/UpcomingLabModal';
import { getPrimaryLiveLab, type LabDefinition } from '../data/labs';
import { useI18n } from '../i18n/useI18n';
import { trackEvent, trackPageView } from '../utils/analytics';

interface HubPageProps {
  onNavigate: (to: string) => void;
}

export const HubPage: React.FC<HubPageProps> = ({ onNavigate }) => {
  const { locale, setLocale, t } = useI18n();
  const [previewLab, setPreviewLab] = useState<LabDefinition | null>(null);
  const primaryLab = getPrimaryLiveLab();

  useEffect(() => {
    document.title = t.hub.metaTitle;
    trackPageView('/', t.hub.metaTitle);
  }, [t.hub.metaTitle]);

  const handleLaunchLab = (lab: LabDefinition, source: 'hero' | 'timeline') => {
    trackEvent('launch_lab', { lab_id: lab.id, route: lab.route, source });
    onNavigate(lab.route);
  };

  const handlePreviewLab = (lab: LabDefinition) => {
    trackEvent('preview_upcoming_lab', { lab_id: lab.id, status: lab.status });
    setPreviewLab(lab);
  };

  return (
    <div
      className="min-h-screen bg-[#0B101B] text-slate-100 relative overflow-x-hidden"
      data-locale={locale}
      data-testid="operations-hub-page"
    >
      {/* Subtle radial glow & technical grid backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 opacity-70"
        style={{
          backgroundImage:
            'radial-gradient(circle at 80% 10%, rgba(56, 189, 248, 0.12), transparent 42%), radial-gradient(circle at 18% 82%, rgba(16, 185, 129, 0.10), transparent 45%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 opacity-30"
        style={{
          backgroundImage:
            'linear-gradient(rgba(148, 163, 184, 0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(148, 163, 184, 0.06) 1px, transparent 1px)',
          backgroundSize: '48px 48px',
          maskImage: 'radial-gradient(ellipse at top, black 35%, transparent 85%)',
        }}
      />

      {/* Top Navigation */}
      <header className="relative z-30 max-w-5xl mx-auto px-4 sm:px-6 pt-5 pb-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-emerald-400/10 border border-emerald-400/30 flex items-center justify-center shrink-0">
            <Activity className="w-4 h-4 text-emerald-400" aria-hidden="true" />
          </div>
          <div className="leading-tight min-w-0">
            <span className="font-display text-sm font-bold tracking-tight text-white block truncate">
              {t.hub.brandName}
            </span>
            <span className="text-[11px] text-slate-400 hidden sm:block truncate">
              {t.hub.brandTagline}
            </span>
          </div>
        </div>

        <nav className="flex items-center gap-3 sm:gap-4 shrink-0" aria-label={t.funnelLinks.navAria}>
          <a
            href="https://aienglab.vercel.app/"
            target="_blank"
            rel="noopener noreferrer"
            onClick={() =>
              trackEvent('outbound_ecosystem_click', {
                target: 'aienglab',
                source: 'hub_header',
              })
            }
            className="hidden md:inline-flex items-center gap-1 text-xs font-medium text-slate-300 hover:text-sky-300 transition-colors"
          >
            <span>aienglab</span>
            <ArrowUpRight className="w-3.5 h-3.5 opacity-75" aria-hidden="true" />
          </a>
          <a
            href="https://nival.is-a.dev/"
            target="_blank"
            rel="noopener noreferrer"
            onClick={() =>
              trackEvent('outbound_ecosystem_click', {
                target: 'portfolio',
                source: 'hub_header',
              })
            }
            className="hidden md:inline-flex items-center gap-1 text-xs font-medium text-slate-300 hover:text-emerald-300 transition-colors"
          >
            <span>nival.is-a.dev</span>
            <ArrowUpRight className="w-3.5 h-3.5 opacity-75" aria-hidden="true" />
          </a>
          <LanguageSelector
            locale={locale}
            ariaLabel={t.header.languageAria}
            onChangeLocale={setLocale}
          />
        </nav>
      </header>

      {/* Main Content */}
      <main className="relative z-10 max-w-5xl mx-auto px-4 sm:px-6 pt-8 sm:pt-14 pb-16">
        {/* Hero */}
        <section className="max-w-3xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-400/30 text-emerald-300 text-xs font-semibold tracking-wide">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
            <span>{t.hub.heroBadge}</span>
          </div>

          <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-white mt-5 leading-[1.08]">
            {t.hub.heroTitleLead}
            <span className="bg-gradient-to-r from-sky-400 to-emerald-400 bg-clip-text text-transparent">
              {t.hub.heroTitleAccent}
            </span>
          </h1>

          <p className="text-base sm:text-lg text-slate-300 mt-5 leading-relaxed max-w-2xl">
            {t.hub.heroSubtitle}
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3.5">
            <button
              type="button"
              onClick={() => handleLaunchLab(primaryLab, 'hero')}
              data-testid="launch-primary-lab-cta"
              className="inline-flex items-center gap-2.5 px-6 py-3.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-display font-bold text-sm sm:text-base shadow-[0_0_32px_rgba(16,185,129,0.3)] transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300"
            >
              <Play className="w-4 h-4 fill-current" aria-hidden="true" />
              <span>{t.hub.launchPrimaryCta}</span>
            </button>

            <a
              href="#roadmap"
              className="inline-flex items-center gap-2 px-5 py-3.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-sm font-semibold text-slate-200 transition-colors"
            >
              <span>{t.hub.exploreTimelineCta}</span>
              <ArrowDown className="w-4 h-4 text-slate-400" aria-hidden="true" />
            </a>
          </div>
        </section>

        {/* Visual Lab Timeline */}
        <section id="roadmap" className="mt-16 sm:mt-20">
          <div className="mb-8">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
              {t.hub.timelineTitle}
            </h2>
            <p className="text-sm sm:text-base text-slate-400 mt-1.5">
              {t.hub.timelineSubtitle}
            </p>
          </div>

          <LabTimeline
            locale={locale}
            t={t}
            onLaunchLab={(lab) => handleLaunchLab(lab, 'timeline')}
            onPreviewLab={handlePreviewLab}
          />
        </section>
      </main>

      {/* Ecosystem Footer */}
      <footer className="relative z-10 border-t border-white/10 bg-[#070B14]/80">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-400">
          <span>{t.hub.footerNote}</span>
          <div className="flex flex-wrap items-center gap-5">
            <a
              href="https://aienglab.vercel.app/"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() =>
                trackEvent('outbound_ecosystem_click', {
                  target: 'aienglab',
                  source: 'hub_footer',
                })
              }
              className="inline-flex items-center gap-1 text-slate-300 hover:text-sky-300 transition-colors"
            >
              <span>{t.hub.ecosystemCourseLabel}</span>
              <ArrowUpRight className="w-3.5 h-3.5 opacity-75" aria-hidden="true" />
            </a>
            <a
              href="https://nival.is-a.dev/"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() =>
                trackEvent('outbound_ecosystem_click', {
                  target: 'portfolio',
                  source: 'hub_footer',
                })
              }
              className="inline-flex items-center gap-1 text-slate-300 hover:text-emerald-300 transition-colors"
            >
              <span>{t.hub.ecosystemPortfolioLabel}</span>
              <ArrowUpRight className="w-3.5 h-3.5 opacity-75" aria-hidden="true" />
            </a>
          </div>
        </div>
      </footer>

      <UpcomingLabModal
        lab={previewLab}
        locale={locale}
        t={t}
        onClose={() => setPreviewLab(null)}
      />
    </div>
  );
};

export default HubPage;
