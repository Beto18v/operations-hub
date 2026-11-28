import { useCallback, useMemo, useRef, useState } from 'react';
import {
  Camera,
  ChevronRight,
  PanelRightClose,
  PanelRightOpen,
  Play,
  RotateCcw,
} from 'lucide-react';
import { OfficeScene } from './components/OfficeScene';
import type { AgentId, CameraPresetId, Vec3Tuple } from './types/agents';
import {
  CAMERA_PRESET_LIST,
  FLOW_STEPS,
  TOTAL_FLOW_DURATION,
  WORKSTATIONS,
  WORKSTATION_BY_ID,
  evaluateFlow,
} from './utils/flowMachine';

function getFocusCameraForStation(stationId: AgentId): {
  position: Vec3Tuple;
  target: Vec3Tuple;
} {
  const station = WORKSTATION_BY_ID[stationId];
  const [x, z] = station.zoneCenter;
  return {
    position: [x + 7.2, 6.6, z + 7.6],
    target: [x + 1.1, 1.0, z - 0.3],
  };
}

export default function App() {
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>('overview');
  const [cameraRequestNonce, setCameraRequestNonce] = useState(0);
  const [customFocusTarget, setCustomFocusTarget] = useState<{
    position: Vec3Tuple;
    target: Vec3Tuple;
  } | null>(null);
  const [selectedStation, setSelectedStation] = useState<AgentId | null>(null);
  const [panelOpen, setPanelOpen] = useState(true);

  const flowElapsedRef = useRef<number | null>(null);
  const [uiFlowElapsed, setUiFlowElapsed] = useState<number | null>(null);
  const [isFlowRunning, setIsFlowRunning] = useState(false);
  const lastUiSyncRef = useRef<number>(0);

  const flowEvaluation = useMemo(
    () => evaluateFlow(uiFlowElapsed),
    [uiFlowElapsed],
  );

  const handleSelectCameraPreset = useCallback((presetId: CameraPresetId) => {
    setCustomFocusTarget(null);
    setCameraPreset(presetId);
    setCameraRequestNonce((n) => n + 1);
  }, []);

  const handleSelectStation = useCallback((stationId: AgentId) => {
    setSelectedStation(stationId);
    setCustomFocusTarget(getFocusCameraForStation(stationId));
    setCameraRequestNonce((n) => n + 1);
  }, []);

  const handleStartSimulation = useCallback(() => {
    flowElapsedRef.current = 0;
    lastUiSyncRef.current = performance.now();
    setUiFlowElapsed(0);
    setIsFlowRunning(true);
    setSelectedStation('reception');
    // Return to overview so the full journey across workstations is clearly visible
    setCustomFocusTarget(null);
    setCameraPreset('overview');
    setCameraRequestNonce((n) => n + 1);
  }, []);

  const handleResetSimulation = useCallback(() => {
    flowElapsedRef.current = null;
    setUiFlowElapsed(null);
    setIsFlowRunning(false);
    setSelectedStation(null);
  }, []);

  const handleAdvanceFlow = useCallback((deltaSeconds: number) => {
    if (flowElapsedRef.current === null) return;
    const next = flowElapsedRef.current + deltaSeconds;

    if (next >= TOTAL_FLOW_DURATION) {
      flowElapsedRef.current = TOTAL_FLOW_DURATION;
      setUiFlowElapsed(TOTAL_FLOW_DURATION);
      setIsFlowRunning(false);
      return;
    }

    flowElapsedRef.current = next;

    // Throttle React HUD re-renders to ~10Hz (or immediately on phase boundary)
    const now = performance.now();
    const prevEval = evaluateFlow(next - deltaSeconds);
    const nextEval = evaluateFlow(next);
    if (prevEval.phase !== nextEval.phase || now - lastUiSyncRef.current >= 100) {
      lastUiSyncRef.current = now;
      setUiFlowElapsed(next);
    }
  }, []);

  const progressPct = Math.round(flowEvaluation.totalProgress * 100);

  return (
    <div
      className="relative w-screen h-screen overflow-hidden bg-[#111827] text-slate-100"
      data-flow-phase={flowEvaluation.phase}
      data-flow-running={isFlowRunning ? 'true' : 'false'}
      data-camera-preset={cameraPreset}
    >
      {/* Full-bleed 3D Voxel Office Canvas */}
      <main className="w-full h-full">
        <OfficeScene
          cameraPreset={cameraPreset}
          cameraRequestNonce={cameraRequestNonce}
          customFocusTarget={customFocusTarget}
          selectedStation={selectedStation}
          onSelectStation={handleSelectStation}
          flowElapsedRef={flowElapsedRef}
          flowEvaluation={flowEvaluation}
          isFlowRunning={isFlowRunning}
          onAdvanceFlow={handleAdvanceFlow}
        />
      </main>

      {/* Top HUD Bar: Brand Wordmark + Camera Preset Switcher */}
      <header className="pointer-events-none fixed top-5 left-5 right-5 z-20 flex flex-wrap items-center justify-between gap-4">
        {/* Brand Title */}
        <div className="pointer-events-auto glass-bar rounded-xl px-4 py-2.5 flex items-center gap-3">
          <div className="grid grid-cols-2 gap-0.5 shrink-0" aria-hidden="true">
            <span className="w-2 h-2 rounded-[2px] bg-emerald-400" />
            <span className="w-2 h-2 rounded-[2px] bg-indigo-400" />
            <span className="w-2 h-2 rounded-[2px] bg-amber-400" />
            <span className="w-2 h-2 rounded-[2px] bg-rose-400" />
          </div>
          <h1 className="font-display text-sm font-bold tracking-tight text-white whitespace-nowrap">
            Voxel AI Operations Studio
          </h1>
        </div>

        {/* Camera Preset Switcher (center-left of panel on desktop) */}
        <nav
          aria-label="Camera presets"
          className={`pointer-events-auto glass-bar rounded-xl p-1 flex items-center gap-1 transition-transform duration-200 ${
            panelOpen ? 'lg:mr-[356px]' : 'lg:mr-14'
          }`}
        >
          <span className="hidden sm:flex items-center gap-1.5 pl-2.5 pr-1.5 text-xs font-medium text-slate-400 whitespace-nowrap">
            <Camera className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
            <span>Camera</span>
          </span>
          {CAMERA_PRESET_LIST.map((preset) => {
            const isActive = !customFocusTarget && cameraPreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => handleSelectCameraPreset(preset.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 ${
                  isActive
                    ? 'bg-slate-100 text-slate-950 shadow-sm'
                    : 'text-slate-300 hover:text-white hover:bg-white/8'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Panel Toggle Button when collapsed */}
      {!panelOpen && (
        <button
          type="button"
          aria-label="Open workflow control panel"
          onClick={() => setPanelOpen(true)}
          className="fixed top-5 right-5 z-30 glass-bar rounded-xl p-2.5 text-slate-200 hover:text-white hover:bg-white/10 transition-colors focus-visible:outline-2 focus-visible:outline-emerald-400"
        >
          <PanelRightOpen className="w-4 h-4" />
        </button>
      )}

      {/* Sleek Dark Glassmorphism Side Panel */}
      {panelOpen && (
        <aside
          aria-label="Client workflow control panel"
          className="fixed top-5 right-5 bottom-5 z-30 w-[336px] max-w-[calc(100vw-2.5rem)] glass-panel rounded-2xl flex flex-col overflow-hidden"
        >
          {/* Panel Header */}
          <div className="px-5 pt-4 pb-3.5 border-b border-white/10 flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold tracking-tight text-white">
                Agent Orchestration
              </h2>
              <p className="text-xs text-slate-400 mt-0.5 leading-snug">
                Reception hands off across RAG and Automation on the 16×16 floor.
              </p>
            </div>
            <button
              type="button"
              aria-label="Collapse control panel"
              onClick={() => setPanelOpen(false)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/8 transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-emerald-400"
            >
              <PanelRightClose className="w-4 h-4" />
            </button>
          </div>

          {/* Primary Action Area */}
          <div className="px-5 py-3.5 border-b border-white/10">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleStartSimulation}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 active:bg-emerald-500 text-slate-950 font-display text-sm font-bold tracking-tight transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
                <span>
                  {isFlowRunning
                    ? 'Restart Client Flow'
                    : 'Simulate Client Flow'}
                </span>
              </button>

              {(isFlowRunning || flowEvaluation.isComplete) && (
                <button
                  type="button"
                  aria-label="Reset client flow"
                  onClick={handleResetSimulation}
                  className="p-2.5 rounded-xl bg-white/8 hover:bg-white/14 text-slate-200 hover:text-white transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-emerald-400 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Clean Progress Readout */}
            <div className="mt-3">
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="text-slate-300 font-medium">
                  {flowEvaluation.phase === 'idle'
                    ? 'Ready to simulate'
                    : flowEvaluation.isComplete
                      ? 'Client flow completed'
                      : FLOW_STEPS[flowEvaluation.activeStepIndex]?.title ?? 'Running'}
                </span>
                <span className="font-mono-num text-slate-400">{progressPct}%</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-400 transition-all duration-150"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          </div>

          {/* Scrollable Body: Stepper + Workstation Directory */}
          <div className="flex-1 overflow-y-auto panel-scroll px-5 py-3.5 space-y-4">
            {/* Client Flow Sequence */}
            <section aria-label="Simulation steps">
              <h3 className="font-display text-xs font-semibold text-slate-400 tracking-wide mb-2">
                Client Flow Sequence
              </h3>
              <ol className="space-y-2">
                {FLOW_STEPS.map((step, index) => {
                  const station = WORKSTATION_BY_ID[step.stationId];
                  const isCurrent =
                    isFlowRunning && flowEvaluation.activeStepIndex === index;
                  const isDone =
                    flowEvaluation.isComplete ||
                    (flowEvaluation.activeStepIndex > index &&
                      flowEvaluation.phase !== 'idle');

                  return (
                    <li
                      key={step.id}
                      className={`rounded-xl px-3 py-2 transition-colors border ${
                        isCurrent
                          ? 'bg-white/8 border-white/18'
                          : 'bg-transparent border-white/6'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <div className="flex items-baseline gap-2 min-w-0">
                          <span
                            className="font-mono-num text-xs font-semibold shrink-0"
                            style={{
                              color: isCurrent || isDone ? station.accentHex : '#64748b',
                            }}
                          >
                            {step.index}
                          </span>
                          <span
                            className={`font-display text-xs font-semibold truncate ${
                              isCurrent || isDone ? 'text-white' : 'text-slate-300'
                            }`}
                          >
                            {step.title}
                          </span>
                        </div>
                        <span className="text-[11px] font-medium shrink-0 text-slate-400">
                          {isCurrent ? 'Active' : isDone ? 'Done' : 'Queued'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5 pl-6 leading-snug">
                        {step.description}
                      </p>
                    </li>
                  );
                })}
              </ol>
            </section>

            {/* 4 Workstations Directory */}
            <section aria-label="Office workstations">
              <h3 className="font-display text-xs font-semibold text-slate-400 tracking-wide mb-2">
                Office Workstations
              </h3>
              <div className="divide-y divide-white/8 border-t border-b border-white/8">
                {WORKSTATIONS.map((station) => {
                  const isFocused = selectedStation === station.id;
                  const isStationActive = flowEvaluation.activeAgentIds.includes(station.id);

                  return (
                    <button
                      key={station.id}
                      type="button"
                      onClick={() => handleSelectStation(station.id)}
                      className={`w-full py-2 px-1.5 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-emerald-400 ${
                        isFocused ? 'bg-white/6' : 'hover:bg-white/4'
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-[3px] mt-1 shrink-0"
                          style={{ backgroundColor: station.accentHex }}
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-xs">
                            <span className="font-display font-semibold text-slate-100 whitespace-nowrap">
                              {station.name}
                            </span>
                            <span className="text-slate-500" aria-hidden="true">
                              /
                            </span>
                            <span className="text-slate-400 truncate">
                              {station.subtitle}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-400 mt-0.5 line-clamp-1">
                            {isStationActive && flowEvaluation.bubbles[station.id]
                              ? flowEvaluation.bubbles[station.id]
                              : station.roleSummary}
                          </p>
                        </div>
                      </div>
                      <ChevronRight
                        className="w-3.5 h-3.5 text-slate-500 shrink-0"
                        aria-hidden="true"
                      />
                    </button>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Subtle Navigation Hint Footer */}
          <div className="px-5 py-3 border-t border-white/10 text-[11px] text-slate-400 flex items-center justify-between">
            <span>Drag to orbit · Scroll to zoom</span>
            <span className="font-mono-num text-slate-500">16×16 Grid</span>
          </div>
        </aside>
      )}
    </div>
  );
}
