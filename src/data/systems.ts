import type {
  ActiveScenarioEvaluation,
  CameraPreset,
  CameraPresetId,
  CentralCoreConfig,
  HubStationConfig,
  ScenarioPhase,
  StationId,
  Vec2Tuple,
} from '../types/hub';

export const HUB_GRID_SIZE = 20;
export const HUB_HALF_EXTENT = HUB_GRID_SIZE / 2;

export const CENTRAL_CORE: CentralCoreConfig = {
  id: 'core',
  name: 'n8n & AI Orchestrator',
  tagline: 'Central Event Bus & Agentic Workflow Core',
  stackItems: ['n8n', 'Webhooks', 'Redis Streams', 'LLM Router'],
  stackBadgeText: 'n8n · Webhooks · Redis Streams',
  problemSolved:
    'Coordinates event-driven routing, retries, context hydration, and tool execution across every production AI service from a single observable hub.',
  architectureNote:
    'Receives real-time webhooks from corner systems, enforces rate limits and schema guards, and fans out structured responses back down each conduit.',
  accentHex: '#38bdf8',
  labelAnchor: [0, 3.75, 0],
  cameraFocus: {
    position: [11.5, 9.6, 11.8],
    target: [1.6, 1.3, -0.4],
  },
};

export const HUB_STATIONS: HubStationConfig[] = [
  {
    id: 'nunca-cierro',
    name: 'Nunca Cierro',
    tagline: 'WhatsApp & Telegram 24/7 AI Automation',
    stackItems: ['FastAPI', 'Redis', 'WhatsApp API'],
    stackBadgeText: 'FastAPI · Redis · WhatsApp API',
    problemSolved:
      'Eliminates missed after-hours sales and support leads by qualifying, answering, and routing WhatsApp and Telegram conversations autonomously 24/7.',
    architectureNote:
      'Stateful Redis conversation windows paired with FastAPI webhook workers keep sub-second replies reliable under burst traffic.',
    accentHex: '#10b981',
    glowHex: '#34d399',
    floorTintHex: '#a7f3d0',
    zoneCenter: [-6.0, 6.0],
    zoneSize: [5.4, 5.4],
    deskPosition: [-7.0, 0, 6.8],
    deskRotationY: 0,
    avatarHome: [-5.8, 5.3],
    avatarHomeYaw: Math.PI * 0.25,
    coreMeetPoint: [-2.6, 2.6],
    conduitPoints: [
      [-5.6, 5.6],
      [-2.8, 5.6],
      [-2.8, 2.8],
      [-1.9, 1.9],
    ],
    agentWalkPath: [
      [-5.8, 5.3],
      [-4.2, 4.2],
      [-2.6, 2.6],
    ],
    labelAnchor: [-6.6, 2.65, 6.6],
    cameraFocus: {
      position: [2.8, 7.6, 14.8],
      target: [-4.2, 1.0, 5.4],
    },
    avatar: {
      skinColor: '#f1c6a7',
      hairColor: '#1f2937',
      jacketColor: '#10b981',
      pantsColor: '#1e293b',
      shoeColor: '#0f172a',
      accentColor: '#ecfdf5',
      hasHeadset: true,
      hairStyle: 'bob',
    },
    scenario: {
      id: 'incoming-whatsapp-lead',
      name: 'Incoming WhatsApp Lead',
      triggerLabel: 'Run Live Scenario',
      dispatchBubble: 'New WhatsApp lead at 02:14',
      routeBubble: 'Routing lead via FastAPI...',
      coreBubble: 'n8n hydrating Redis session',
      returnBubble: 'Dispatching instant reply...',
      completeBubble: 'Lead qualified & CRM synced',
      traceSteps: [
        {
          id: 'nc-1',
          index: '01',
          label: 'WhatsApp Webhook Received',
          detail: 'FastAPI ingests inbound message and verifies HMAC signature.',
          latencyMs: 42,
          phase: 'dispatch',
        },
        {
          id: 'nc-2',
          index: '02',
          label: 'Redis Context & Core Dispatch',
          detail: 'Loads 24h chat memory from Redis and forwards payload to n8n Core.',
          latencyMs: 118,
          phase: 'route_to_core',
        },
        {
          id: 'nc-3',
          index: '03',
          label: 'Orchestrator Intent Routing',
          detail: 'Central Core classifies buying intent and triggers pricing tool.',
          latencyMs: 340,
          phase: 'core_orchestrate',
        },
        {
          id: 'nc-4',
          index: '04',
          label: 'Response Stream & Audit Log',
          detail: 'Structured WhatsApp reply returns along conduit and persists state.',
          latencyMs: 165,
          phase: 'return_sync',
        },
        {
          id: 'nc-5',
          index: '05',
          label: '24/7 Client Reply Delivered',
          detail: 'WhatsApp API confirms delivery and schedules follow-up reminder.',
          latencyMs: 84,
          phase: 'complete',
        },
      ],
    },
  },
  {
    id: 'matcher',
    name: 'Matcher',
    tagline: 'Hybrid Semantic Talent Matching',
    stackItems: ['LangGraph', 'Qdrant', 'PostgreSQL'],
    stackBadgeText: 'LangGraph · Qdrant · PostgreSQL',
    problemSolved:
      'Replaces brittle keyword CV filtering with hybrid dense-vector and structured SQL scoring to surface best-fit engineering talent in seconds.',
    architectureNote:
      'LangGraph multi-step agents blend Qdrant semantic similarity with PostgreSQL availability, seniority, and domain constraints.',
    accentHex: '#6366f1',
    glowHex: '#818cf8',
    floorTintHex: '#c7d2fe',
    zoneCenter: [-6.0, -6.0],
    zoneSize: [5.4, 5.4],
    deskPosition: [-6.2, 0, -7.0],
    deskRotationY: 0,
    avatarHome: [-6.0, -5.5],
    avatarHomeYaw: Math.PI * 0.22,
    coreMeetPoint: [-2.6, -2.6],
    conduitPoints: [
      [-5.6, -5.6],
      [-2.8, -5.6],
      [-2.8, -2.8],
      [-1.9, -1.9],
    ],
    agentWalkPath: [
      [-6.0, -5.5],
      [-4.2, -4.1],
      [-2.6, -2.6],
    ],
    labelAnchor: [-6.2, 3.1, -7.2],
    cameraFocus: {
      position: [2.8, 8.2, 3.4],
      target: [-4.4, 1.1, -5.6],
    },
    avatar: {
      skinColor: '#e7b999',
      hairColor: '#451a03',
      jacketColor: '#6366f1',
      pantsColor: '#1e293b',
      shoeColor: '#1e1b4b',
      accentColor: '#eef2ff',
      hasGlasses: true,
      hairStyle: 'parted',
    },
    scenario: {
      id: 'semantic-candidate-search',
      name: 'Semantic Candidate Search',
      triggerLabel: 'Run Live Scenario',
      dispatchBubble: 'Parsing Senior ML role brief',
      routeBubble: 'Querying Qdrant + Postgres...',
      coreBubble: 'LangGraph reranking 140 profiles',
      returnBubble: 'Returning ranked shortlist...',
      completeBubble: 'Top 5 matches scored & explained',
      traceSteps: [
        {
          id: 'mt-1',
          index: '01',
          label: 'Role Brief Decomposition',
          detail: 'Extracts required skills, domain signals, and hard constraints.',
          latencyMs: 95,
          phase: 'dispatch',
        },
        {
          id: 'mt-2',
          index: '02',
          label: 'Hybrid Vector + SQL Fan-Out',
          detail: 'Agent carries query graph to Core for Qdrant + PostgreSQL fusion.',
          latencyMs: 142,
          phase: 'route_to_core',
        },
        {
          id: 'mt-3',
          index: '03',
          label: 'LangGraph Semantic Rerank',
          detail: 'Central Core runs rubric evaluation and eliminates false positives.',
          latencyMs: 410,
          phase: 'core_orchestrate',
        },
        {
          id: 'mt-4',
          index: '04',
          label: 'Evidence Cards Assembled',
          detail: 'Attaches skill overlap rationale and streams shortlist back.',
          latencyMs: 128,
          phase: 'return_sync',
        },
        {
          id: 'mt-5',
          index: '05',
          label: 'Shortlist Ready for Review',
          detail: 'Top 5 semantic matches published with transparent match scores.',
          latencyMs: 62,
          phase: 'complete',
        },
      ],
    },
  },
  {
    id: 'sia',
    name: 'SIA',
    tagline: 'Commercial RAG Assistant',
    stackItems: ['FAISS', 'LangGraph', 'FastAPI'],
    stackBadgeText: 'FAISS · LangGraph · FastAPI',
    problemSolved:
      'Equips commercial teams with grounded, citation-backed answers across catalogs, SLAs, and pricing playbooks with zero hallucinated terms.',
    architectureNote:
      'High-throughput FAISS vector indices orchestrated by LangGraph validation nodes behind a typed FastAPI gateway.',
    accentHex: '#f59e0b',
    glowHex: '#fbbf24',
    floorTintHex: '#fde68a',
    zoneCenter: [6.0, -6.0],
    zoneSize: [5.4, 5.4],
    deskPosition: [6.2, 0, -7.0],
    deskRotationY: 0,
    avatarHome: [6.0, -5.5],
    avatarHomeYaw: -Math.PI * 0.24,
    coreMeetPoint: [2.6, -2.6],
    conduitPoints: [
      [5.6, -5.6],
      [2.8, -5.6],
      [2.8, -2.8],
      [1.9, -1.9],
    ],
    agentWalkPath: [
      [6.0, -5.5],
      [4.2, -4.1],
      [2.6, -2.6],
    ],
    labelAnchor: [6.2, 3.15, -7.2],
    cameraFocus: {
      position: [13.2, 8.4, 3.6],
      target: [7.0, 1.1, -5.6],
    },
    avatar: {
      skinColor: '#c98d68',
      hairColor: '#18181b',
      jacketColor: '#f59e0b',
      pantsColor: '#27272a',
      shoeColor: '#18181b',
      accentColor: '#fffbeb',
      hairStyle: 'tall',
    },
    scenario: {
      id: 'document-query',
      name: 'Document Query',
      triggerLabel: 'Run Live Scenario',
      dispatchBubble: 'Querying enterprise SLA terms',
      routeBubble: 'Fetching FAISS index chunks...',
      coreBubble: 'Verifying citations in LangGraph',
      returnBubble: 'Streaming grounded brief...',
      completeBubble: 'Cited commercial answer ready',
      traceSteps: [
        {
          id: 'sia-1',
          index: '01',
          label: 'Commercial Question Parsed',
          detail: 'FastAPI normalizes SKU codes and contract tier filters.',
          latencyMs: 58,
          phase: 'dispatch',
        },
        {
          id: 'sia-2',
          index: '02',
          label: 'FAISS Dense Retrieval',
          detail: 'Retrieves top-k policy chunks and routes evidence to Central Core.',
          latencyMs: 92,
          phase: 'route_to_core',
        },
        {
          id: 'sia-3',
          index: '03',
          label: 'LangGraph Grounding Check',
          detail: 'Central Core verifies every figure against source PDF passages.',
          latencyMs: 365,
          phase: 'core_orchestrate',
        },
        {
          id: 'sia-4',
          index: '04',
          label: 'Citation Payload Synthesis',
          detail: 'Formats executive response with inline page references.',
          latencyMs: 134,
          phase: 'return_sync',
        },
        {
          id: 'sia-5',
          index: '05',
          label: 'Grounded Answer Published',
          detail: 'Commercial rep receives verified SLA response with zero drift.',
          latencyMs: 49,
          phase: 'complete',
        },
      ],
    },
  },
  {
    id: 'ai-lab',
    name: 'AI Engineering Lab',
    tagline: 'Interactive R&D Kiosk',
    stackItems: ['aienglab.vercel.app', 'Deterministic Labs'],
    stackBadgeText: 'aienglab.vercel.app · Deterministic Labs',
    problemSolved:
      'Demystifies production LLM mechanics—tokenization, attention heads, KV caching, and retrieval math—through interactive deterministic experiments.',
    architectureNote:
      'Built for technical leaders and AI engineers who want hands-on, reproducible visualizations of how modern transformer and RAG systems behave.',
    accentHex: '#a855f7',
    glowHex: '#c084fc',
    floorTintHex: '#e9d5ff',
    zoneCenter: [6.0, 6.0],
    zoneSize: [5.4, 5.4],
    deskPosition: [6.8, 0, 6.2],
    deskRotationY: -Math.PI / 2,
    avatarHome: [5.3, 6.0],
    avatarHomeYaw: -Math.PI * 0.42,
    coreMeetPoint: [2.6, 2.6],
    conduitPoints: [
      [5.6, 5.6],
      [2.8, 5.6],
      [2.8, 2.8],
      [1.9, 1.9],
    ],
    agentWalkPath: [
      [5.3, 6.0],
      [4.0, 4.3],
      [2.6, 2.6],
    ],
    labelAnchor: [6.4, 2.85, 6.0],
    cameraFocus: {
      position: [13.8, 7.8, 14.8],
      target: [7.1, 1.1, 5.5],
    },
    avatar: {
      skinColor: '#f5d0b5',
      hairColor: '#3b0764',
      jacketColor: '#a855f7',
      pantsColor: '#1f2937',
      shoeColor: '#0f172a',
      accentColor: '#faf5ff',
      hasGlasses: true,
      hairStyle: 'cropped',
    },
    externalUrl: 'https://aienglab.vercel.app',
    externalCtaLabel: 'Open AI Engineering Lab',
    scenario: {
      id: 'deterministic-lab-probe',
      name: 'Deterministic Lab Telemetry',
      triggerLabel: 'Run Live Scenario',
      dispatchBubble: 'Launching attention probe',
      routeBubble: 'Streaming eval vectors to Core...',
      coreBubble: 'Verifying deterministic logits',
      returnBubble: 'Syncing R&D benchmark...',
      completeBubble: 'Lab diagnostics verified',
      traceSteps: [
        {
          id: 'lab-1',
          index: '01',
          label: 'Deterministic Seed Initialized',
          detail: 'Locks temperature=0 and prepares attention inspection tokens.',
          latencyMs: 36,
          phase: 'dispatch',
        },
        {
          id: 'lab-2',
          index: '02',
          label: 'Conduit Telemetry Dispatch',
          detail: 'R&D agent sends benchmark suite to Central Orchestrator Core.',
          latencyMs: 112,
          phase: 'route_to_core',
        },
        {
          id: 'lab-3',
          index: '03',
          label: 'Core Eval & Drift Audit',
          detail: 'Validates embedding cosine margins and KV cache throughput.',
          latencyMs: 285,
          phase: 'core_orchestrate',
        },
        {
          id: 'lab-4',
          index: '04',
          label: 'Diagnostic Trace Returned',
          detail: 'Streams layer-by-layer metrics back to the R&D Kiosk.',
          latencyMs: 98,
          phase: 'return_sync',
        },
        {
          id: 'lab-5',
          index: '05',
          label: 'Interactive Lab Ready',
          detail: 'Launch aienglab.vercel.app to explore live LLM mechanics.',
          latencyMs: 41,
          phase: 'complete',
        },
      ],
    },
  },
];

export const STATION_BY_ID: Record<StationId, HubStationConfig> = {
  'nunca-cierro': HUB_STATIONS[0],
  matcher: HUB_STATIONS[1],
  sia: HUB_STATIONS[2],
  'ai-lab': HUB_STATIONS[3],
};

export const CAMERA_PRESETS: Record<CameraPresetId, CameraPreset> = {
  overview: {
    id: 'overview',
    label: 'Overview',
    position: [22.8, 18.6, 23.4],
    target: [2.9, 0.6, -0.8],
  },
  core: {
    id: 'core',
    label: 'Core',
    position: [11.5, 9.6, 11.8],
    target: [1.6, 1.3, -0.4],
  },
  stations: {
    id: 'stations',
    label: 'Operations',
    position: [3.4, 11.4, 11.6],
    target: [2.2, 1.0, -5.2],
  },
};

export const CAMERA_PRESET_LIST: CameraPreset[] = [
  CAMERA_PRESETS.overview,
  CAMERA_PRESETS.core,
  CAMERA_PRESETS.stations,
];

export interface ScenarioPhaseTiming {
  phase: Exclude<ScenarioPhase, 'idle'>;
  duration: number;
}

export const SCENARIO_TIMELINE: ScenarioPhaseTiming[] = [
  { phase: 'dispatch', duration: 1.5 },
  { phase: 'route_to_core', duration: 2.6 },
  { phase: 'core_orchestrate', duration: 2.3 },
  { phase: 'return_sync', duration: 2.6 },
  { phase: 'complete', duration: 2.2 },
];

export const TOTAL_SCENARIO_DURATION = SCENARIO_TIMELINE.reduce(
  (sum, step) => sum + step.duration,
  0,
);

export function easeInOutCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function computeYawBetween(from: Vec2Tuple, to: Vec2Tuple): number {
  const dx = to[0] - from[0];
  const dz = to[1] - from[1];
  if (Math.hypot(dx, dz) < 1e-4) return 0;
  return Math.atan2(dx, dz);
}

export function samplePolyline(
  points: Vec2Tuple[],
  rawT: number,
  eased = true,
): { position: Vec2Tuple; yaw: number } {
  if (points.length === 0) return { position: [0, 0], yaw: 0 };
  if (points.length === 1) return { position: points[0], yaw: 0 };

  const t = eased ? easeInOutCubic(rawT) : Math.max(0, Math.min(1, rawT));
  const segLengths: number[] = [];
  let totalLength = 0;

  for (let i = 0; i < points.length - 1; i++) {
    const len = Math.hypot(
      points[i + 1][0] - points[i][0],
      points[i + 1][1] - points[i][1],
    );
    segLengths.push(len);
    totalLength += len;
  }

  if (totalLength < 1e-5) {
    return { position: points[0], yaw: 0 };
  }

  const targetDist = t * totalLength;
  let traversed = 0;

  for (let i = 0; i < segLengths.length; i++) {
    const segLen = segLengths[i];
    if (traversed + segLen >= targetDist || i === segLengths.length - 1) {
      const localT = segLen > 1e-5 ? (targetDist - traversed) / segLen : 1;
      const clamped = Math.max(0, Math.min(1, localT));
      const a = points[i];
      const b = points[i + 1];
      return {
        position: [a[0] + (b[0] - a[0]) * clamped, a[1] + (b[1] - a[1]) * clamped],
        yaw: computeYawBetween(a, b),
      };
    }
    traversed += segLen;
  }

  const last = points.length - 1;
  return {
    position: points[last],
    yaw: computeYawBetween(points[last - 1], points[last]),
  };
}

export function evaluateScenario(
  stationId: StationId | null,
  elapsedSeconds: number | null,
): ActiveScenarioEvaluation {
  if (!stationId || elapsedSeconds === null || elapsedSeconds < 0) {
    return {
      stationId: null,
      phase: 'idle',
      phaseProgress: 0,
      totalProgress: 0,
      isRunning: false,
      isComplete: false,
      agentPos: null,
      agentYaw: 0,
      agentIsWalking: false,
      carryingPacket: false,
      packetProgress: null,
      packetDirection: 'to_core',
      corePulseIntensity: 0,
      activeStepIndex: -1,
    };
  }

  const station = STATION_BY_ID[stationId];
  const clamped = Math.min(elapsedSeconds, TOTAL_SCENARIO_DURATION);
  let cursor = 0;
  let currentPhase: Exclude<ScenarioPhase, 'idle'> = 'complete';
  let phaseElapsed = 0;
  let phaseDuration = SCENARIO_TIMELINE[SCENARIO_TIMELINE.length - 1].duration;

  for (const item of SCENARIO_TIMELINE) {
    if (clamped < cursor + item.duration) {
      currentPhase = item.phase;
      phaseElapsed = clamped - cursor;
      phaseDuration = item.duration;
      break;
    }
    cursor += item.duration;
  }

  const isComplete = elapsedSeconds >= TOTAL_SCENARIO_DURATION;
  const phaseProgress = isComplete
    ? 1
    : Math.max(0, Math.min(1, phaseElapsed / phaseDuration));
  const totalProgress = Math.max(0, Math.min(1, clamped / TOTAL_SCENARIO_DURATION));

  const reverseWalkPath = [...station.agentWalkPath].reverse();

  let agentPos: Vec2Tuple = station.avatarHome;
  let agentYaw = station.avatarHomeYaw;
  let agentIsWalking = false;
  let carryingPacket = false;
  let packetProgress: number | null = null;
  let packetDirection: 'to_core' | 'to_station' = 'to_core';
  let corePulseIntensity = 0;
  let stationBubble: string | undefined;
  let coreBubble: string | undefined;

  switch (currentPhase) {
    case 'dispatch': {
      agentPos = station.avatarHome;
      agentYaw = computeYawBetween(station.avatarHome, [0, 0]);
      carryingPacket = phaseProgress > 0.3;
      packetProgress = phaseProgress * 0.25;
      packetDirection = 'to_core';
      stationBubble = station.scenario.dispatchBubble;
      break;
    }
    case 'route_to_core': {
      const sample = samplePolyline(station.agentWalkPath, phaseProgress, true);
      agentPos = sample.position;
      agentYaw = sample.yaw;
      agentIsWalking = true;
      carryingPacket = true;
      packetProgress = phaseProgress;
      packetDirection = 'to_core';
      corePulseIntensity = Math.max(0, (phaseProgress - 0.65) / 0.35) * 0.45;
      stationBubble = station.scenario.routeBubble;
      break;
    }
    case 'core_orchestrate': {
      agentPos = station.coreMeetPoint;
      agentYaw = computeYawBetween(station.coreMeetPoint, [0, 0]);
      carryingPacket = true;
      packetProgress = null;
      // Smooth sine-bell pulse peaking in the middle of core orchestration
      corePulseIntensity = 0.45 + Math.sin(phaseProgress * Math.PI) * 0.55;
      coreBubble = station.scenario.coreBubble;
      stationBubble = 'Syncing with Orchestrator...';
      break;
    }
    case 'return_sync': {
      const sample = samplePolyline(reverseWalkPath, phaseProgress, true);
      agentPos = sample.position;
      agentYaw = sample.yaw;
      agentIsWalking = true;
      carryingPacket = true;
      packetProgress = 1 - phaseProgress;
      packetDirection = 'to_station';
      corePulseIntensity = Math.max(0, (1 - phaseProgress) * 0.35);
      stationBubble = station.scenario.returnBubble;
      break;
    }
    case 'complete': {
      agentPos = station.avatarHome;
      agentYaw = station.avatarHomeYaw;
      carryingPacket = false;
      packetProgress = null;
      corePulseIntensity = 0.12 * (1 - phaseProgress);
      stationBubble = station.scenario.completeBubble;
      break;
    }
  }

  const activeStepIndex = station.scenario.traceSteps.findIndex(
    (s) => s.phase === currentPhase,
  );

  return {
    stationId,
    phase: currentPhase,
    phaseProgress,
    totalProgress,
    isRunning: !isComplete,
    isComplete,
    agentPos,
    agentYaw,
    agentIsWalking,
    carryingPacket,
    packetProgress,
    packetDirection,
    corePulseIntensity,
    stationBubble,
    coreBubble,
    activeStepIndex,
  };
}

/**
 * Computes deterministic ambient conduit pulse position (0..1 along conduit toward Core)
 * for Autonomous Idle Mode.
 */
export function getIdleConduitPulseProgress(
  stationIndex: number,
  elapsedSeconds: number,
): number {
  const period = 4.6;
  const offset = stationIndex * 1.15;
  return ((elapsedSeconds + offset) % period) / period;
}
