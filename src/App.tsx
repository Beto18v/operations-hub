import { useCallback, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Camera,
  Cpu,
  ExternalLink,
  PanelRightClose,
  PanelRightOpen,
  Play,
  RotateCcw,
} from 'lucide-react';
import { OperationsHubScene } from './components/OperationsHubScene';
import type {
  CameraPresetId,
  SelectableNodeId,
  StationId,
  Vec3Tuple,
} from './types/hub';
import {
  CAMERA_PRESET_LIST,
  CENTRAL_CORE,
  HUB_STATIONS,
  STATION_BY_ID,
  TOTAL_SCENARIO_DURATION,
  evaluateScenario,
} from './data/systems';

export default function App() {
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>('overview');
  const [cameraRequestNonce, setCameraRequestNonce] = useState(0);
  const [customCameraTarget, setCustomCameraTarget] = useState<{
    position: Vec3Tuple;
    target: Vec3Tuple;
  } | null>(null);
  const [selectedNode, setSelectedNode] = useState<SelectableNodeId>('nunca-cierro');
  const [panelOpen, setPanelOpen] = useState(true);

  const activeStationRef = useRef<StationId | null>(null);
  const scenarioElapsedRef = useRef<number | null>(null);
  const [uiActiveStation, setUiActiveStation] = useState<StationId | null>(null);
  const [uiScenarioElapsed, setUiScenarioElapsed] = useState<number | null>(null);
  const [isScenarioRunning, setIsScenarioRunning] = useState(false);
  const lastUiSyncRef = useRef<number>(0);

  const scenarioEval = useMemo(
    () => evaluateScenario(uiActiveStation, uiScenarioElapsed),
    [uiActiveStation, uiScenarioElapsed],
  );

  const selectedStation =
    selectedNode === 'core' ? null : STATION_BY_ID[selectedNode];

  // Show trace for actively running/completed scenario, or preview trace for selected station
  const traceStation =
    uiActiveStation !== null
      ? STATION_BY_ID[uiActiveStation]
      : selectedStation ?? STATION_BY_ID['nunca-cierro'];

  const handleSelectCameraPreset = useCallback((presetId: CameraPresetId) => {
    setCustomCameraTarget(null);
    setCameraPreset(presetId);
    setCameraRequestNonce((n) => n + 1);
  }, []);

  const handleSelectNode = useCallback((nodeId: SelectableNodeId) => {
    setSelectedNode(nodeId);
    setPanelOpen(true);

    if (nodeId === 'core') {
      setCustomCameraTarget(CENTRAL_CORE.cameraFocus);
    } else {
      setCustomCameraTarget(STATION_BY_ID[nodeId].cameraFocus);
    }
    setCameraRequestNonce((n) => n + 1);
  }, []);

  const handleRunScenario = useCallback((stationId: StationId) => {
    activeStationRef.current = stationId;
    scenarioElapsedRef.current = 0;
    lastUiSyncRef.current = performance.now();

    setSelectedNode(stationId);
    setUiActiveStation(stationId);
    setUiScenarioElapsed(0);
    setIsScenarioRunning(true);

    // Glide to overview so the full spoke-to-core routing animation & core pulse stay in view
    setCustomCameraTarget(null);
    setCameraPreset('overview');
    setCameraRequestNonce((n) => n + 1);
  }, []);

  const handleResetScenario = useCallback(() => {
    activeStationRef.current = null;
    scenarioElapsedRef.current = null;
    setUiActiveStation(null);
    setUiScenarioElapsed(null);
    setIsScenarioRunning(false);
  }, []);

  const handleAdvanceScenario = useCallback((deltaSeconds: number) => {
    if (!activeStationRef.current || scenarioElapsedRef.current === null) return;
    const next = scenarioElapsedRef.current + deltaSeconds;

    if (next >= TOTAL_SCENARIO_DURATION) {
      scenarioElapsedRef.current = TOTAL_SCENARIO_DURATION;
      setUiScenarioElapsed(TOTAL_SCENARIO_DURATION);
      setIsScenarioRunning(false);
      return;
    }

    scenarioElapsedRef.current = next;

    const now = performance.now();
    const prevEval = evaluateScenario(
      activeStationRef.current,
      next - deltaSeconds,
    );
    const nextEval = evaluateScenario(activeStationRef.current, next);
    if (prevEval.phase !== nextEval.phase || now - lastUiSyncRef.current >= 100) {
      lastUiSyncRef.current = now;
      setUiScenarioElapsed(next);
    }
  }, []);

  const progressPct = Math.round(scenarioEval.totalProgress * 100);
  const inspectorAccent = selectedStation
    ? selectedStation.accentHex
    : CENTRAL_CORE.accentHex;
  const isSelectedLab = selectedNode === 'ai-lab';

  return (
    <div
      className="relative w-screen h-screen overflow-hidden bg-[#0d1322] text-slate-100"
      data-selected-node={selectedNode}
      data-scenario-station={uiActiveStation ?? 'none'}
      data-scenario-phase={scenarioEval.phase}
      data-scenario-running={isScenarioRunning ? 'true' : 'false'}
      data-camera-preset={cameraPreset}
    >
      {/* Full-viewport 3D Hub & Spoke Scene */}
      <main className="w-full h-full">
        <OperationsHubScene
          cameraPreset={cameraPreset}
          cameraRequestNonce={cameraRequestNonce}
          customCameraTarget={customCameraTarget}
          selectedNode={selectedNode}
          onSelectNode={handleSelectNode}
          activeStationRef={activeStationRef}
          scenarioElapsedRef={scenarioElapsedRef}
          scenarioEval={scenarioEval}
          isScenarioRunning={isScenarioRunning}
          onAdvanceScenario={handleAdvanceScenario}
        />
      </main>

      {/* Top HUD Bar: Brand Wordmark + Camera Presets */}
      <header className="pointer-events-none fixed top-5 left-5 right-5 z-20 flex flex-wrap items-center justify-between gap-4">
        <div className="pointer-events-auto glass-bar rounded-xl px-4 py-2.5 flex items-center gap-3">
          <div className="grid grid-cols-2 gap-0.5 shrink-0" aria-hidden="true">
            <span className="w-2 h-2 rounded-[2px] bg-emerald-400" />
            <span className="w-2 h-2 rounded-[2px] bg-indigo-400" />
            <span className="w-2 h-2 rounded-[2px] bg-amber-400" />
            <span className="w-2 h-2 rounded-[2px] bg-purple-400" />
          </div>
          <h1 className="font-display text-sm font-bold tracking-tight text-white whitespace-nowrap">
            NIVAL // AI Operations Hub
          </h1>
        </div>

        <nav
          aria-label="Camera presets"
          className={`pointer-events-auto glass-bar rounded-xl p-1 flex items-center gap-1 transition-transform duration-200 ${
            panelOpen ? 'lg:mr-[388px]' : 'lg:mr-14'
          }`}
        >
          <span className="hidden sm:flex items-center gap-1.5 pl-2.5 pr-1.5 text-xs font-medium text-slate-400 whitespace-nowrap">
            <Camera className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
            <span>View</span>
          </span>
          {CAMERA_PRESET_LIST.map((preset) => {
            const isActive = !customCameraTarget && cameraPreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => handleSelectCameraPreset(preset.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 ${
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

      {/* Expand Panel Button when collapsed */}
      {!panelOpen && (
        <button
          type="button"
          aria-label="Open operations inspector"
          onClick={() => setPanelOpen(true)}
          className="fixed top-5 right-5 z-30 glass-bar rounded-xl p-2.5 text-slate-200 hover:text-white hover:bg-white/10 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-400"
        >
          <PanelRightOpen className="w-4 h-4" />
        </button>
      )}

      {/* Right-Hand Sleek Dark Glassmorphism HUD: Station Switcher + Inspector Card + Live Execution Trace */}
      {panelOpen && (
        <aside
          aria-label="System inspector and execution trace"
          className="fixed top-5 right-5 bottom-5 z-30 w-[368px] max-w-[calc(100vw-2.5rem)] glass-panel rounded-2xl flex flex-col overflow-hidden"
        >
          {/* Node Directory Strip (Quick Switch Stations + Core) */}
          <div className="px-4 pt-3.5 pb-3 border-b border-white/10">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <span className="font-display text-xs font-semibold text-slate-400 tracking-wide">
                Hub Systems
              </span>
              <button
                type="button"
                aria-label="Collapse inspector panel"
                onClick={() => setPanelOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/8 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-400"
              >
                <PanelRightClose className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-5 gap-1" role="tablist" aria-label="Select hub system">
              <button
                type="button"
                role="tab"
                aria-selected={selectedNode === 'core'}
                onClick={() => handleSelectNode('core')}
                className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer truncate focus-visible:outline-2 focus-visible:outline-sky-400 ${
                  selectedNode === 'core'
                    ? 'bg-sky-400/20 text-sky-200 border border-sky-400/50'
                    : 'bg-white/4 text-slate-300 border border-transparent hover:bg-white/8 hover:text-white'
                }`}
              >
                Core
              </button>
              {HUB_STATIONS.map((st) => {
                const isSelected = selectedNode === st.id;
                const shortLabel =
                  st.id === 'nunca-cierro'
                    ? 'N. Cierro'
                    : st.id === 'ai-lab'
                      ? 'AI Lab'
                      : st.name;
                return (
                  <button
                    key={st.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => handleSelectNode(st.id)}
                    className={`px-1.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer truncate focus-visible:outline-2 focus-visible:outline-sky-400 ${
                      isSelected
                        ? 'text-white border'
                        : 'bg-white/4 text-slate-300 border border-transparent hover:bg-white/8 hover:text-white'
                    }`}
                    style={
                      isSelected
                        ? {
                            backgroundColor: `${st.accentHex}26`,
                            borderColor: `${st.accentHex}88`,
                          }
                        : undefined
                    }
                  >
                    {shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Scrollable Inspector & Live Trace Content */}
          <div className="flex-1 overflow-y-auto panel-scroll px-4 py-3.5 space-y-4">
            {/* System Inspector Card */}
            <section
              aria-label="System inspector card"
              className="rounded-xl p-3.5 bg-white/[0.04] border border-white/10"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                      style={{ backgroundColor: inspectorAccent }}
                      aria-hidden="true"
                    />
                    <h2 className="font-display text-base font-bold tracking-tight text-white truncate">
                      {selectedStation ? selectedStation.name : CENTRAL_CORE.name}
                    </h2>
                  </div>
                  <p className="text-xs text-slate-300 mt-0.5 font-medium">
                    {selectedStation ? selectedStation.tagline : CENTRAL_CORE.tagline}
                  </p>
                </div>
                {selectedNode === 'core' && (
                  <Cpu className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" aria-hidden="true" />
                )}
              </div>

              {/* Clean unboxed tech stack metadata with typographic separators */}
              <div className="mt-2.5 pt-2.5 border-t border-white/8 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] font-mono-num text-slate-300">
                {(selectedStation
                  ? selectedStation.stackItems
                  : CENTRAL_CORE.stackItems
                ).map((item, idx, arr) => (
                  <span key={item} className="inline-flex items-center gap-1.5">
                    <span style={{ color: inspectorAccent }}>{item}</span>
                    {idx < arr.length - 1 && (
                      <span className="text-slate-600" aria-hidden="true">
                        ·
                      </span>
                    )}
                  </span>
                ))}
              </div>

              <p className="text-xs text-slate-300 mt-2.5 leading-relaxed">
                {selectedStation
                  ? selectedStation.problemSolved
                  : CENTRAL_CORE.problemSolved}
              </p>

              <p className="text-[11px] text-slate-400 mt-1.5 leading-relaxed">
                {selectedStation
                  ? selectedStation.architectureNote
                  : CENTRAL_CORE.architectureNote}
              </p>

              {/* Dedicated AI Engineering Lab Bridge Action */}
              {isSelectedLab && selectedStation?.externalUrl && (
                <div className="mt-3 pt-3 border-t border-white/10 space-y-2">
                  <p className="text-xs text-purple-200/90 leading-snug">
                    Inspect tokenization, attention heads, KV cache behavior, and RAG scoring interactively.
                  </p>
                  <a
                    href={selectedStation.externalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-purple-500 hover:bg-purple-400 text-white font-display text-xs font-bold tracking-tight transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple-300"
                  >
                    <span>Explore AI Engineering Lab</span>
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  </a>
                </div>
              )}

              {/* Scenario Trigger Controls */}
              <div className="mt-3 flex items-center gap-2">
                {selectedStation ? (
                  <button
                    type="button"
                    onClick={() => handleRunScenario(selectedStation.id)}
                    className={`flex-1 inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl font-display text-xs font-bold tracking-tight transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300 ${
                      isSelectedLab
                        ? 'bg-white/10 hover:bg-white/16 text-slate-100'
                        : 'text-slate-950 hover:brightness-110'
                    }`}
                    style={
                      isSelectedLab
                        ? undefined
                        : { backgroundColor: selectedStation.accentHex }
                    }
                  >
                    <Play className="w-3.5 h-3.5 fill-current shrink-0" aria-hidden="true" />
                    <span>
                      Run Live Scenario: {selectedStation.scenario.name}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleRunScenario('nunca-cierro')}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-display text-xs font-bold tracking-tight transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300"
                  >
                    <Play className="w-3.5 h-3.5 fill-current shrink-0" aria-hidden="true" />
                    <span>Run Sample Hub Routing</span>
                  </button>
                )}

                {(isScenarioRunning || scenarioEval.isComplete) && (
                  <button
                    type="button"
                    aria-label="Reset scenario"
                    onClick={handleResetScenario}
                    className="p-2.5 rounded-xl bg-white/8 hover:bg-white/14 text-slate-200 hover:text-white transition-colors shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-400"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </section>

            {/* Live Step-by-Step Execution Trace */}
            <section aria-label="Execution trace">
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="min-w-0">
                  <h3 className="font-display text-xs font-semibold text-slate-300 truncate">
                    Execution Trace · {traceStation.scenario.name}
                  </h3>
                </div>
                <span className="font-mono-num text-[11px] text-slate-400 shrink-0">
                  {uiActiveStation ? `${progressPct}%` : 'Idle'}
                </span>
              </div>

              {/* Progress bar */}
              <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden mb-3">
                <div
                  className="h-full rounded-full transition-all duration-150"
                  style={{
                    width: `${uiActiveStation ? progressPct : 0}%`,
                    backgroundColor: traceStation.accentHex,
                  }}
                />
              </div>

              <ol className="space-y-1.5">
                {traceStation.scenario.traceSteps.map((step, index) => {
                  const isRunningThisStation = uiActiveStation === traceStation.id;
                  const isCurrent =
                    isRunningThisStation &&
                    isScenarioRunning &&
                    scenarioEval.activeStepIndex === index;
                  const isDone =
                    isRunningThisStation &&
                    (scenarioEval.isComplete ||
                      (scenarioEval.activeStepIndex > index &&
                        scenarioEval.phase !== 'idle'));

                  return (
                    <li
                      key={step.id}
                      className={`rounded-lg px-2.5 py-2 border transition-colors ${
                        isCurrent
                          ? 'bg-white/8 border-white/20'
                          : 'bg-transparent border-white/6'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <div className="flex items-baseline gap-2 min-w-0">
                          <span
                            className="font-mono-num text-[11px] font-semibold shrink-0"
                            style={{
                              color:
                                isCurrent || isDone
                                  ? traceStation.accentHex
                                  : '#64748b',
                            }}
                          >
                            {step.index}
                          </span>
                          <span
                            className={`font-display text-xs font-semibold truncate ${
                              isCurrent || isDone ? 'text-white' : 'text-slate-300'
                            }`}
                          >
                            {step.label}
                          </span>
                        </div>
                        <span className="font-mono-num text-[10px] text-slate-400 shrink-0">
                          {isCurrent
                            ? 'Running'
                            : isDone
                              ? `${step.latencyMs}ms`
                              : 'Queued'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5 pl-6 leading-snug">
                        {step.detail}
                      </p>
                    </li>
                  );
                })}
              </ol>
            </section>
          </div>

          {/* Clean Footer with Direct Lab Link & Interaction Hint */}
          <div className="px-4 py-2.5 border-t border-white/10 text-[11px] text-slate-400 flex items-center justify-between gap-2">
            <span className="truncate">
              {isScenarioRunning
                ? `Routing via n8n Core`
                : 'Autonomous idle · Click any station'}
            </span>
            <a
              href="https://aienglab.vercel.app"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-purple-300 hover:text-purple-200 font-medium whitespace-nowrap shrink-0 transition-colors"
            >
              <span>aienglab</span>
              <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
            </a>
          </div>
        </aside>
      )}
    </div>
  );
}
