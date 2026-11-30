import React, { useEffect, useRef } from 'react';
import {
  Activity,
  ArrowLeft,
  ArrowUpRight,
  Camera,
  Flame,
  PanelRightClose,
  PanelRightOpen,
  RotateCcw,
  ShieldCheck,
  Terminal,
  Zap,
} from 'lucide-react';
import type { Locale, TranslationDictionary } from '../i18n/translations';
import { trackEvent } from '../utils/analytics';
import { LanguageSelector } from './LanguageSelector';
import {
  CAMERA_PRESET_LIST,
  HEALTH_COLORS,
  type CameraPresetId,
  type ChaosKey,
  type DefenseKey,
  type LogSeverity,
  type SimulationHudSnapshot,
} from '../types/simulation';

interface TelemetryHUDProps {
  hud: SimulationHudSnapshot;
  cameraPreset: CameraPresetId;
  panelOpen: boolean;
  locale: Locale;
  t: TranslationDictionary;
  onChangeLocale: (next: Locale) => void;
  onTogglePanel: (open: boolean) => void;
  onSelectCameraPreset: (preset: CameraPresetId) => void;
  onToggleChaos: (key: ChaosKey) => void;
  onToggleDefense: (key: DefenseKey) => void;
  onTriggerFullChaos: () => void;
  onResetOffice: () => void;
  onBackToHub?: () => void;
}

const CHAOS_KEYS: ChaosKey[] = [
  'trafficSpike',
  'infiniteLoop',
  'hallucinationCascade',
  'killExternalApi',
];

const DEFENSE_KEYS: DefenseKey[] = [
  'redisQueue',
  'schemaGuardrails',
  'selfHealing',
  'loopBreaker',
];

function logSeverityColor(severity: LogSeverity): string {
  switch (severity) {
    case 'alert':
      return 'text-rose-400';
    case 'chaos':
      return 'text-amber-300';
    case 'defense':
      return 'text-sky-300';
    case 'heal':
      return 'text-emerald-300';
    default:
      return 'text-slate-300';
  }
}

export const TelemetryHUD: React.FC<TelemetryHUDProps> = ({
  hud,
  cameraPreset,
  panelOpen,
  locale,
  t,
  onChangeLocale,
  onTogglePanel,
  onSelectCameraPreset,
  onToggleChaos,
  onToggleDefense,
  onTriggerFullChaos,
  onResetOffice,
  onBackToHub,
}) => {
  const logContainerRef = useRef<HTMLDivElement | null>(null);
  const { telemetry, health, chaos, defenses, logs } = hud;
  const healthHex = HEALTH_COLORS[health];

  useEffect(() => {
    const el = logContainerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [logs.length]);

  const activeChaosCount = Object.values(chaos).filter(Boolean).length;
  const activeDefenseCount = Object.values(defenses).filter(Boolean).length;

  const uptimeColor =
    telemetry.uptimePct >= 95
      ? 'text-emerald-300'
      : telemetry.uptimePct >= 75
        ? 'text-amber-300'
        : 'text-rose-400';

  const chaosBarColor =
    telemetry.chaosIndex >= 48
      ? '#f43f5e'
      : telemetry.chaosIndex >= 18
        ? '#f59e0b'
        : '#10b981';

  return (
    <>
      {/* Top Live Telemetry, Camera Presets & ES | EN Language Switcher Bar */}
      <header className="pointer-events-none fixed top-3.5 left-3.5 right-3.5 z-20 flex items-center justify-between gap-2">
        <div
          className={`pointer-events-auto glass-bar rounded-xl px-3 py-2 flex flex-wrap xl:flex-nowrap items-center gap-x-3 gap-y-1.5 transition-all duration-200 ${
            panelOpen ? 'max-w-[calc(100vw-408px)]' : 'max-w-[calc(100vw-80px)]'
          }`}
        >
          {/* Back to Hub & Brand Wordmark */}
          <div className="flex items-center gap-2 pr-3 border-r border-white/10 shrink-0">
            {onBackToHub && (
              <button
                type="button"
                onClick={onBackToHub}
                aria-label={t.header.backToHubAria}
                data-testid="back-to-hub-button"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-medium text-slate-300 hover:text-white transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 mr-0.5"
              >
                <ArrowLeft className="w-3 h-3" aria-hidden="true" />
                <span>{t.header.backToHub}</span>
              </button>
            )}
            <Activity
              className="w-4 h-4 shrink-0"
              style={{ color: healthHex }}
              aria-hidden="true"
            />
            <div className="leading-tight">
              <h1 className="font-display text-[13px] font-bold tracking-tight text-white whitespace-nowrap">
                {t.header.brandTitle}
              </h1>
              <p className="text-[10px] text-slate-400 whitespace-nowrap hidden 2xl:block">
                {t.header.brandSubtitle}
              </p>
            </div>
          </div>

          {/* Real-Time Metrics Strip (Tabular Numerals) */}
          <div
            className="flex flex-wrap xl:flex-nowrap items-center gap-x-3.5 gap-y-1"
            aria-label={t.header.metricsAria}
          >
            <div className="flex flex-col shrink-0">
              <span className="text-[9.5px] font-medium text-slate-400 whitespace-nowrap">
                {t.header.uptime}
              </span>
              <span
                className={`font-mono-num text-[13px] font-semibold leading-tight ${uptimeColor}`}
                data-testid="metric-uptime"
              >
                {telemetry.uptimePct.toFixed(1)}%
              </span>
            </div>

            <div className="flex flex-col shrink-0">
              <span className="text-[9.5px] font-medium text-slate-400 whitespace-nowrap">
                {t.header.tokensBurned}
              </span>
              <span
                className={`font-mono-num text-[13px] font-semibold leading-tight ${
                  chaos.infiniteLoop && !defenses.loopBreaker
                    ? 'text-rose-400'
                    : 'text-slate-100'
                }`}
                data-testid="metric-tokens"
              >
                ${telemetry.tokensBurnedUsd.toFixed(2)}
              </span>
            </div>

            <div className="flex flex-col shrink-0">
              <span className="text-[9.5px] font-medium text-slate-400 whitespace-nowrap">
                {t.header.tasksCompleted}
              </span>
              <span
                className="font-mono-num text-[13px] font-semibold text-slate-100 leading-tight"
                data-testid="metric-tasks"
              >
                {telemetry.tasksCompleted}
              </span>
            </div>

            <div className="flex flex-col min-w-[96px] shrink-0">
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[9.5px] font-medium text-slate-400 whitespace-nowrap">
                  {t.header.chaosIndex}
                </span>
                <span
                  className="font-mono-num text-[11px] font-semibold"
                  style={{ color: chaosBarColor }}
                  data-testid="metric-chaos-index"
                >
                  {telemetry.chaosIndex}%
                </span>
              </div>
              <div className="mt-1 h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-200"
                  style={{
                    width: `${telemetry.chaosIndex}%`,
                    backgroundColor: chaosBarColor,
                  }}
                />
              </div>
            </div>
          </div>

          {/* Camera Presets */}
          <nav
            aria-label={t.header.cameraAria}
            className="flex items-center gap-0.5 pl-3 border-l border-white/10 shrink-0"
          >
            <Camera
              className="w-3.5 h-3.5 text-slate-400 mr-1 hidden 2xl:block"
              aria-hidden="true"
            />
            {CAMERA_PRESET_LIST.map((preset) => {
              const isActive = cameraPreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => onSelectCameraPreset(preset.id)}
                  className={`px-2 py-1 rounded-lg text-[11.5px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 ${
                    isActive
                      ? 'bg-slate-100 text-slate-950'
                      : 'text-slate-300 hover:text-white hover:bg-white/10'
                  }`}
                >
                  {t.cameras[preset.id]}
                </button>
              );
            })}
          </nav>

          {/* Flag-Equipped Language Dropdown Selector */}
          <LanguageSelector
            locale={locale}
            ariaLabel={t.header.languageAria}
            onChangeLocale={onChangeLocale}
          />
        </div>
      </header>

      {/* Expand Right Control Panel Button when collapsed */}
      {!panelOpen && (
        <button
          type="button"
          aria-label={t.header.openPanelAria}
          onClick={() => onTogglePanel(true)}
          className="fixed top-4 right-4 z-30 glass-bar rounded-xl p-2.5 text-slate-200 hover:text-white hover:bg-white/10 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-400"
        >
          <PanelRightOpen className="w-4 h-4" />
        </button>
      )}

      {/* Right-Hand Sleek Dark Glassmorphism Chaos & Defense Panel + Live Log + Funnel Links */}
      {panelOpen && (
        <aside
          aria-label={t.panel.panelAria}
          className="fixed top-3.5 right-3.5 bottom-3.5 z-30 w-[380px] max-w-[calc(100vw-2rem)] glass-panel rounded-2xl flex flex-col overflow-hidden"
        >
          {/* Panel Header */}
          <div className="px-4 py-2.5 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
            <div className="min-w-0">
              <h2 className="font-display text-sm font-bold text-white tracking-tight">
                {t.panel.title}
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {activeChaosCount === 0
                  ? t.panel.baselineStatus
                  : t.panel.activeStatus(activeChaosCount, activeDefenseCount)}
              </p>
            </div>
            <button
              type="button"
              aria-label={t.header.collapsePanelAria}
              onClick={() => onTogglePanel(false)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-400"
            >
              <PanelRightClose className="w-4 h-4" />
            </button>
          </div>

          {/* Main Scrollable Controls (Chaos Injectors + Defense Switches) */}
          <div className="flex-1 overflow-y-auto panel-scroll px-3.5 py-2.5 space-y-3">
            {/* Section 1: Chaos Injection Controls */}
            <section aria-label={t.panel.chaosSectionAria}>
              <div className="flex items-center justify-between mb-1.5">
                <div className="flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5 text-rose-400" aria-hidden="true" />
                  <h3 className="font-display text-xs font-semibold text-slate-200">
                    {t.panel.chaosSectionTitle}
                  </h3>
                </div>
                <span className="font-mono-num text-[11px] text-slate-400">
                  {t.panel.activeCounter(activeChaosCount)}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-1.5">
                {CHAOS_KEYS.map((key) => {
                  const isActive = chaos[key];
                  const copy = t.chaosControls[key];
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => onToggleChaos(key)}
                      className={`w-full text-left px-3 py-1.5 rounded-xl border transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-400 ${
                        isActive
                          ? 'bg-rose-500/18 border-rose-400/60 text-white'
                          : 'bg-white/[0.03] border-white/10 text-slate-200 hover:bg-white/[0.07] hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-xs font-semibold whitespace-nowrap truncate">
                          {copy.label}
                        </span>
                        <span
                          className={`font-mono-num text-[10px] font-semibold shrink-0 ${
                            isActive ? 'text-rose-300' : 'text-slate-400'
                          }`}
                        >
                          {isActive ? t.panel.injectedLabel : t.panel.injectLabel}
                        </span>
                      </div>
                      <p className="text-[10.5px] text-slate-400 mt-0.5 leading-snug">
                        {copy.effect}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Master Controls: DESATAR CAOS TOTAL + Reiniciar Oficina */}
              <div className="mt-2 flex items-center gap-2">
                <button
                  type="button"
                  onClick={onTriggerFullChaos}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-display text-xs font-bold tracking-tight transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-300"
                >
                  <Flame className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{t.panel.unleashFullChaos}</span>
                </button>
                <button
                  type="button"
                  onClick={onResetOffice}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/16 text-slate-100 font-display text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{t.panel.resetOffice}</span>
                </button>
              </div>
            </section>

            {/* Section 2: Live Architecture Defense Toggles (Hot-Swappable Mid-Chaos) */}
            <section
              aria-label={t.panel.defensesSectionAria}
              className="pt-2.5 border-t border-white/10"
            >
              <div className="flex items-center justify-between mb-1.5">
                <div className="flex items-center gap-1.5">
                  <ShieldCheck
                    className="w-3.5 h-3.5 text-emerald-400"
                    aria-hidden="true"
                  />
                  <h3 className="font-display text-xs font-semibold text-slate-200">
                    {t.panel.defensesSectionTitle}
                  </h3>
                </div>
                <span className="font-mono-num text-[11px] text-slate-400">
                  {t.panel.hotSwappable}
                </span>
              </div>

              <div className="space-y-1.5">
                {DEFENSE_KEYS.map((key) => {
                  const enabled = defenses[key];
                  const copy = t.defenseControls[key];
                  return (
                    <button
                      key={key}
                      type="button"
                      role="switch"
                      aria-checked={enabled}
                      onClick={() => onToggleDefense(key)}
                      className={`w-full flex items-center justify-between gap-3 px-3 py-1.5 rounded-xl border text-left transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 ${
                        enabled
                          ? 'bg-emerald-500/14 border-emerald-400/50 text-white'
                          : 'bg-white/[0.03] border-white/10 text-slate-200 hover:bg-white/[0.07]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-display text-xs font-semibold truncate">
                          {copy.label}
                        </div>
                        <div className="text-[10.5px] text-slate-400 leading-snug mt-0.5">
                          {copy.detail}
                        </div>
                      </div>
                      <span
                        aria-hidden="true"
                        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                          enabled ? 'bg-emerald-400' : 'bg-slate-700'
                        }`}
                      >
                        <span
                          className={`inline-block h-3.5 w-3.5 rounded-full bg-slate-950 transition-transform ${
                            enabled ? 'translate-x-4.5' : 'translate-x-1'
                          }`}
                        />
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Bottom-Right Live Event Log Terminal */}
          <section
            aria-label={t.panel.liveLogAria}
            className="border-t border-white/12 bg-[#070b14]/95 px-3.5 py-2 shrink-0"
          >
            <div className="flex items-center justify-between gap-2 mb-1">
              <div className="flex items-center gap-1.5 text-slate-300">
                <Terminal className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                <h3 className="font-display text-[11px] font-semibold">
                  {t.panel.liveLogTitle}
                </h3>
              </div>
              <span className="font-mono-num text-[10px] text-slate-400">
                {telemetry.latencyMs}ms · {t.health[health].toUpperCase()}
              </span>
            </div>

            <div
              ref={logContainerRef}
              data-testid="live-event-log"
              className="h-[100px] overflow-y-auto panel-scroll font-mono-num text-[10.5px] leading-[1.4] space-y-1 pr-1"
            >
              {logs.map((entry) => (
                <div key={entry.id} className="flex items-start gap-1.5">
                  <span className="text-slate-500 shrink-0">{entry.timestamp}</span>
                  <span
                    className={`font-semibold shrink-0 ${logSeverityColor(entry.severity)}`}
                  >
                    [{entry.tag}]
                  </span>
                  <span className="text-slate-200 break-words min-w-0">
                    {entry.message}
                  </span>
                </div>
              ))}
            </div>
          </section>

          {/* Discreet Strategic Funnel Links Footer */}
          <nav
            aria-label={t.funnelLinks.navAria}
            className="border-t border-white/10 bg-[#060911]/95 px-3.5 py-2 flex items-center justify-between gap-2 shrink-0 text-[11px]"
          >
            <a
              href="https://aienglab.vercel.app"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() =>
                trackEvent('outbound_ecosystem_click', {
                  target: 'aienglab',
                  source: 'chaos_hud',
                })
              }
              className="inline-flex items-center gap-1 text-slate-400 hover:text-sky-300 transition-colors whitespace-nowrap truncate focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 rounded"
            >
              <span>{t.funnelLinks.learnConcepts}</span>
              <ArrowUpRight className="w-3 h-3 shrink-0 opacity-75" aria-hidden="true" />
            </a>
            <span className="text-slate-700 select-none" aria-hidden="true">
              ·
            </span>
            <a
              href="https://nival.is-a.dev"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() =>
                trackEvent('outbound_ecosystem_click', {
                  target: 'portfolio',
                  source: 'chaos_hud',
                })
              }
              className="inline-flex items-center gap-1 text-slate-300 hover:text-emerald-300 font-medium transition-colors whitespace-nowrap truncate focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 rounded"
            >
              <span>{t.funnelLinks.productionAgents}</span>
              <ArrowUpRight className="w-3 h-3 shrink-0 opacity-75" aria-hidden="true" />
            </a>
          </nav>
        </aside>
      )}
    </>
  );
};
