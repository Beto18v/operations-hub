import React, { useEffect, useRef } from 'react';
import {
  Activity,
  Camera,
  Flame,
  PanelRightClose,
  PanelRightOpen,
  RotateCcw,
  ShieldCheck,
  Terminal,
  Zap,
} from 'lucide-react';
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
  onTogglePanel: (open: boolean) => void;
  onSelectCameraPreset: (preset: CameraPresetId) => void;
  onToggleChaos: (key: ChaosKey) => void;
  onToggleDefense: (key: DefenseKey) => void;
  onTriggerFullChaos: () => void;
  onResetOffice: () => void;
}

const CHAOS_CONTROLS: Array<{
  key: ChaosKey;
  label: string;
  effect: string;
  accent: string;
}> = [
  {
    key: 'trafficSpike',
    label: 'Traffic Spike (Flood)',
    effect: 'Floods Intake with cyan task boxes',
    accent: '#06b6d4',
  },
  {
    key: 'infiniteLoop',
    label: 'Infinite Agent Loop',
    effect: 'Intake <-> Reasoning ping-pong + Core smoke',
    accent: '#f59e0b',
  },
  {
    key: 'hallucinationCascade',
    label: 'Hallucination Cascade',
    effect: 'Injects corrupted crimson JSON payloads',
    accent: '#ef4444',
  },
  {
    key: 'killExternalApi',
    label: 'Kill External API',
    effect: 'Cuts Tool Engine power & stalls pipeline',
    accent: '#fb7185',
  },
];

const DEFENSE_CONTROLS: Array<{
  key: DefenseKey;
  label: string;
  detail: string;
}> = [
  {
    key: 'redisQueue',
    label: 'Redis Queue & Rate-Limiter',
    detail: 'Aligns floor pileups into a buffered queue',
  },
  {
    key: 'schemaGuardrails',
    label: 'Strict Schema Guardrails',
    detail: 'Scans & sanitizes crimson payloads at Core',
  },
  {
    key: 'selfHealing',
    label: 'Self-Healing & Fallbacks',
    detail: 'Activates golden Core -> Delivery bypass',
  },
  {
    key: 'loopBreaker',
    label: 'Loop & Budget Breaker',
    detail: 'Halts circular retries at 3x & clears smoke',
  },
];

function logSeverityColor(severity: LogSeverity): string {
  switch (severity) {
    case 'alert':
      return 'text-rose-400';
    case 'chaos':
      return 'text-amber-300';
    case 'defense':
      return 'text-cyan-300';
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
  onTogglePanel,
  onSelectCameraPreset,
  onToggleChaos,
  onToggleDefense,
  onTriggerFullChaos,
  onResetOffice,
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
      ? '#ef4444'
      : telemetry.chaosIndex >= 18
        ? '#f59e0b'
        : '#10b981';

  return (
    <>
      {/* Top Live Telemetry & Camera Presets Bar */}
      <header className="pointer-events-none fixed top-4 left-4 right-4 z-20 flex flex-wrap items-center justify-between gap-3">
        {/* Brand + Live Telemetry Cluster */}
        <div
          className={`pointer-events-auto glass-bar rounded-xl px-4 py-2.5 flex flex-wrap items-center gap-x-5 gap-y-2 transition-all duration-200 ${
            panelOpen ? 'max-w-[calc(100vw-420px)]' : 'max-w-[calc(100vw-88px)]'
          }`}
        >
          {/* Brand Wordmark */}
          <div className="flex items-center gap-2.5 pr-4 border-r border-white/10 shrink-0">
            <Activity
              className="w-4 h-4 shrink-0"
              style={{ color: healthHex }}
              aria-hidden="true"
            />
            <div className="leading-tight">
              <h1 className="font-display text-sm font-bold tracking-tight text-white whitespace-nowrap">
                AGENT CHAOS LAB
              </h1>
              <p className="text-[11px] text-slate-400 whitespace-nowrap">
                Autonomous Office Resilience Simulator
              </p>
            </div>
          </div>

          {/* Real-Time Metrics Strip (Tabular Numerals) */}
          <div
            className="flex flex-wrap items-center gap-x-5 gap-y-1.5"
            aria-label="Live system telemetry"
          >
            <div className="flex flex-col">
              <span className="text-[10px] font-medium text-slate-400 whitespace-nowrap">
                System Uptime
              </span>
              <span
                className={`font-mono-num text-sm font-semibold leading-tight ${uptimeColor}`}
                data-testid="metric-uptime"
              >
                {telemetry.uptimePct.toFixed(1)}%
              </span>
            </div>

            <div className="flex flex-col">
              <span className="text-[10px] font-medium text-slate-400 whitespace-nowrap">
                Tokens Burned
              </span>
              <span
                className={`font-mono-num text-sm font-semibold leading-tight ${
                  chaos.infiniteLoop && !defenses.loopBreaker
                    ? 'text-rose-400'
                    : 'text-slate-100'
                }`}
                data-testid="metric-tokens"
              >
                ${telemetry.tokensBurnedUsd.toFixed(2)}
              </span>
            </div>

            <div className="flex flex-col">
              <span className="text-[10px] font-medium text-slate-400 whitespace-nowrap">
                Tasks Completed
              </span>
              <span
                className="font-mono-num text-sm font-semibold text-slate-100 leading-tight"
                data-testid="metric-tasks"
              >
                {telemetry.tasksCompleted}
              </span>
            </div>

            <div className="flex flex-col min-w-[116px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-medium text-slate-400 whitespace-nowrap">
                  Chaos Index
                </span>
                <span
                  className="font-mono-num text-xs font-semibold"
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
            aria-label="Camera presets"
            className="flex items-center gap-1 pl-4 border-l border-white/10 shrink-0"
          >
            <Camera
              className="w-3.5 h-3.5 text-slate-400 mr-1 hidden xl:block"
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
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 ${
                    isActive
                      ? 'bg-slate-100 text-slate-950'
                      : 'text-slate-300 hover:text-white hover:bg-white/10'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Expand Right Control Panel Button when collapsed */}
      {!panelOpen && (
        <button
          type="button"
          aria-label="Open chaos control panel"
          onClick={() => onTogglePanel(true)}
          className="fixed top-4 right-4 z-30 glass-bar rounded-xl p-2.5 text-slate-200 hover:text-white hover:bg-white/10 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-cyan-400"
        >
          <PanelRightOpen className="w-4 h-4" />
        </button>
      )}

      {/* Right-Hand Sleek Dark Glassmorphism Chaos & Defense Panel + Live Log */}
      {panelOpen && (
        <aside
          aria-label="Chaos engineering controls and live log"
          className="fixed top-4 right-4 bottom-4 z-30 w-[382px] max-w-[calc(100vw-2rem)] glass-panel rounded-2xl flex flex-col overflow-hidden"
        >
          {/* Panel Header */}
          <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
            <div className="min-w-0">
              <h2 className="font-display text-sm font-bold text-white tracking-tight">
                Chaos & Resilience Console
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {activeChaosCount === 0
                  ? 'Baseline healthy · Inject failures below'
                  : `${activeChaosCount} active fault${activeChaosCount > 1 ? 's' : ''} · ${activeDefenseCount}/4 defenses engaged`}
              </p>
            </div>
            <button
              type="button"
              aria-label="Collapse control panel"
              onClick={() => onTogglePanel(false)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-cyan-400"
            >
              <PanelRightClose className="w-4 h-4" />
            </button>
          </div>

          {/* Main Scrollable Controls (Chaos Injectors + Defense Switches) */}
          <div className="flex-1 overflow-y-auto panel-scroll px-4 py-3 space-y-4">
            {/* Section 1: Chaos Injection Controls */}
            <section aria-label="Chaos injection controls">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5 text-rose-400" aria-hidden="true" />
                  <h3 className="font-display text-xs font-semibold text-slate-200">
                    Chaos Injection
                  </h3>
                </div>
                <span className="font-mono-num text-[11px] text-slate-400">
                  {activeChaosCount}/4 Active
                </span>
              </div>

              <div className="grid grid-cols-1 gap-1.5">
                {CHAOS_CONTROLS.map((ctrl) => {
                  const isActive = chaos[ctrl.key];
                  return (
                    <button
                      key={ctrl.key}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => onToggleChaos(ctrl.key)}
                      className={`w-full text-left px-3 py-2 rounded-xl border transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-400 ${
                        isActive
                          ? 'bg-rose-500/18 border-rose-400/60 text-white'
                          : 'bg-white/[0.03] border-white/10 text-slate-200 hover:bg-white/[0.07] hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-xs font-semibold whitespace-nowrap truncate">
                          {ctrl.label}
                        </span>
                        <span
                          className={`font-mono-num text-[10px] font-semibold shrink-0 ${
                            isActive ? 'text-rose-300' : 'text-slate-400'
                          }`}
                        >
                          {isActive ? 'INJECTED' : 'Inject'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                        {ctrl.effect}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Master Controls: UNLEASH FULL CHAOS + Reset Office */}
              <div className="mt-2.5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={onTriggerFullChaos}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-display text-xs font-bold tracking-tight transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-300"
                >
                  <Flame className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>UNLEASH FULL CHAOS</span>
                </button>
                <button
                  type="button"
                  onClick={onResetOffice}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-white/10 hover:bg-white/16 text-slate-100 font-display text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Reset Office</span>
                </button>
              </div>
            </section>

            {/* Section 2: Live Architecture Defense Toggles (Hot-Swappable Mid-Chaos) */}
            <section
              aria-label="Architecture defense toggles"
              className="pt-3 border-t border-white/10"
            >
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-1.5">
                  <ShieldCheck
                    className="w-3.5 h-3.5 text-emerald-400"
                    aria-hidden="true"
                  />
                  <h3 className="font-display text-xs font-semibold text-slate-200">
                    Architecture Defenses
                  </h3>
                </div>
                <span className="font-mono-num text-[11px] text-slate-400">
                  Hot-swappable
                </span>
              </div>

              <div className="space-y-1.5">
                {DEFENSE_CONTROLS.map((def) => {
                  const enabled = defenses[def.key];
                  return (
                    <button
                      key={def.key}
                      type="button"
                      role="switch"
                      aria-checked={enabled}
                      onClick={() => onToggleDefense(def.key)}
                      className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl border text-left transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 ${
                        enabled
                          ? 'bg-emerald-500/14 border-emerald-400/50 text-white'
                          : 'bg-white/[0.03] border-white/10 text-slate-200 hover:bg-white/[0.07]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-display text-xs font-semibold truncate">
                          {def.label}
                        </div>
                        <div className="text-[11px] text-slate-400 leading-snug mt-0.5">
                          {def.detail}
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
            aria-label="Live system event log"
            className="border-t border-white/12 bg-[#070b14]/95 px-3.5 py-2.5 shrink-0"
          >
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <div className="flex items-center gap-1.5 text-slate-300">
                <Terminal className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                <h3 className="font-display text-[11px] font-semibold">
                  Live System Log
                </h3>
              </div>
              <span className="font-mono-num text-[10px] text-slate-400">
                {telemetry.latencyMs}ms · {health.toUpperCase()}
              </span>
            </div>

            <div
              ref={logContainerRef}
              data-testid="live-event-log"
              className="h-[136px] overflow-y-auto panel-scroll font-mono-num text-[10.5px] leading-[1.45] space-y-1 pr-1"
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
        </aside>
      )}
    </>
  );
};
