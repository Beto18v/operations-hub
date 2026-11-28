export type Vec2Tuple = [number, number];
export type Vec3Tuple = [number, number, number];

export type StationId = 'intake' | 'reasoning' | 'tools' | 'delivery';

export type CameraPresetId = 'overview' | 'core' | 'intake' | 'tools';

export type SystemHealth = 'healthy' | 'stressed' | 'critical';

export type ChaosKey =
  | 'trafficSpike'
  | 'infiniteLoop'
  | 'hallucinationCascade'
  | 'killExternalApi';

export type DefenseKey =
  | 'redisQueue'
  | 'schemaGuardrails'
  | 'selfHealing'
  | 'loopBreaker';

export type AgentStatus =
  | 'Idle'
  | 'Processing'
  | 'Overloaded!'
  | 'Retrying...'
  | 'Blocked'
  | 'Rerouting...';

export type AgentBubbleKey =
  | 'idle'
  | 'processing'
  | 'overloaded'
  | 'retrying'
  | 'blockedApi'
  | 'recovering'
  | 'redisBuffered'
  | 'escalated'
  | 'hallucinating'
  | 'schemaVerified'
  | 'badPayload'
  | 'starved'
  | 'fallbackActive';

export type CoreAlertKind = 'badPayload' | 'blockedJson' | 'loopBroken';

export type TaskBoxKind = 'normal' | 'hallucination' | 'loop' | 'sanitized';

export type TaskBoxStage =
  | 'intake_pile'
  | 'intake_queue'
  | 'to_core'
  | 'to_reasoning'
  | 'loop_pingpong'
  | 'to_tools'
  | 'to_delivery'
  | 'bypass_to_delivery'
  | 'stalled_at_tools';

export interface ChaosFlags {
  trafficSpike: boolean;
  infiniteLoop: boolean;
  hallucinationCascade: boolean;
  killExternalApi: boolean;
}

export interface DefenseFlags {
  redisQueue: boolean;
  schemaGuardrails: boolean;
  selfHealing: boolean;
  loopBreaker: boolean;
}

export interface StationConfig {
  id: StationId;
  name: string;
  subtitle: string;
  accentHex: string;
  floorTintHex: string;
  position: Vec3Tuple;
  deskPosition: Vec3Tuple;
  deskRotationY: number;
  homeAgentPos: Vec2Tuple;
  homeAgentYaw: number;
  labelAnchor: Vec3Tuple;
  conduitPoints: Vec2Tuple[];
  avatar: {
    shirtColor: string;
    pantsColor: string;
    skinColor: string;
    hairColor: string;
    hairStyle: 'flat' | 'swept' | 'parted' | 'tall';
    hasHeadset?: boolean;
    hasGlasses?: boolean;
  };
}

export interface CameraPresetConfig {
  id: CameraPresetId;
  label: string;
  position: Vec3Tuple;
  target: Vec3Tuple;
}

export interface TaskBoxEntity {
  id: number;
  kind: TaskBoxKind;
  stage: TaskBoxStage;
  progress: number;
  loopDir?: 1 | -1;
  x: number;
  y: number;
  z: number;
  rotY: number;
  pileSlot: number;
  scale: number;
  interceptedAtCore: boolean;
}

export interface SmokeParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  scale: number;
}

export interface SparkParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  colorIndex: number;
}

export interface AgentRuntimeState {
  id: StationId;
  x: number;
  z: number;
  yaw: number;
  isWalking: boolean;
  walkBlend: number;
  walkCycle: number;
  typingPhase: number;
  status: AgentStatus;
  bubbleKey: AgentBubbleKey;
  bubbleCount?: number;
  bubbleText: string;
  bubbleTone: 'normal' | 'warning' | 'critical' | 'defense';
  carryingKind: TaskBoxKind | null;
  tripPhase: number;
  routeKey: string;
  waypointIndex: number;
  waypointDir: 1 | -1;
  pauseTimer: number;
}

export type LogSeverity = 'info' | 'chaos' | 'alert' | 'defense' | 'heal';

export interface LogEntry {
  id: number;
  timestamp: string;
  tag: string;
  message: string;
  severity: LogSeverity;
}

export interface TelemetryMetrics {
  uptimePct: number;
  tokensBurnedUsd: number;
  tasksCompleted: number;
  chaosIndex: number;
  latencyMs: number;
  intakeBacklog: number;
  loopRetries: number;
  guardrailBlockedCount: number;
}

export interface AgentHudSummary {
  id: StationId;
  status: AgentStatus;
  bubbleKey: AgentBubbleKey;
  bubbleCount?: number;
  bubbleText: string;
  bubbleTone: 'normal' | 'warning' | 'critical' | 'defense';
}

export interface SimulationEngineState {
  locale: 'es' | 'en';
  elapsedSec: number;
  chaos: ChaosFlags;
  defenses: DefenseFlags;
  health: SystemHealth;
  telemetry: TelemetryMetrics;
  agents: Record<StationId, AgentRuntimeState>;
  taskBoxes: TaskBoxEntity[];
  smokeParticles: SmokeParticle[];
  sparkParticles: SparkParticle[];
  logs: LogEntry[];
  nextBoxId: number;
  nextLogId: number;
  spawnTimer: number;
  hallucinationTimer: number;
  loopTimer: number;
  smokeTimer: number;
  sparkTimer: number;
  idleTaskTimer: number;
  redFlashIntensity: number;
  corePulseIntensity: number;
  guardrailFlashIntensity: number;
  coreAlertKind: CoreAlertKind | null;
  coreAlertBubble: string | null;
  coreAlertTimer: number;
  loopBreakerTripped: boolean;
  selfHealLogged: boolean;
  queueStabilizedLogged: boolean;
  badPayloadBannerTimer: number;
  rngState: number;
}

export interface SimulationHudSnapshot {
  health: SystemHealth;
  chaos: ChaosFlags;
  defenses: DefenseFlags;
  telemetry: TelemetryMetrics;
  agents: Record<StationId, AgentHudSummary>;
  logs: LogEntry[];
  coreAlertKind: CoreAlertKind | null;
  coreAlertBubble: string | null;
  redFlashActive: boolean;
  bypassActive: boolean;
  guardrailActive: boolean;
  redisQueueActive: boolean;
  toolsDead: boolean;
}

export const GRID_SIZE = 20;
export const MAX_TASK_BOXES = 48;
export const MAX_SMOKE_PARTICLES = 28;
export const MAX_SPARK_PARTICLES = 24;
export const MAX_LOG_ENTRIES = 42;

export const HEALTH_COLORS: Record<SystemHealth, string> = {
  healthy: '#10b981',
  stressed: '#f59e0b',
  critical: '#f43f5e',
};

export const PAYLOAD_COLORS: Record<TaskBoxKind, string> = {
  normal: '#38BDF8',
  hallucination: '#F43F5E',
  loop: '#F59E0B',
  sanitized: '#10B981',
};

export const STATIONS: StationConfig[] = [
  {
    id: 'intake',
    name: 'Intake',
    subtitle: 'WhatsApp / Web',
    accentHex: '#38bdf8',
    floorTintHex: '#d5edf6',
    position: [-6, 0, 6],
    deskPosition: [-6.4, 0, 6.2],
    deskRotationY: Math.PI / 4,
    homeAgentPos: [-5.4, 5.2],
    homeAgentYaw: -Math.PI * 0.75,
    labelAnchor: [-7.6, 2.85, 6.4],
    conduitPoints: [
      [-6.0, 6.0],
      [-3.2, 6.0],
      [-3.0, 2.2],
      [-1.7, 1.7],
    ],
    avatar: {
      shirtColor: '#0284c7',
      pantsColor: '#1e293b',
      skinColor: '#f3cfb3',
      hairColor: '#271c15',
      hairStyle: 'swept',
      hasHeadset: true,
    },
  },
  {
    id: 'reasoning',
    name: 'Reasoning',
    subtitle: 'RAG / LLM',
    accentHex: '#6366f1',
    floorTintHex: '#dde0f8',
    position: [-6, 0, -6],
    deskPosition: [-6.2, 0, -6.3],
    deskRotationY: 0,
    homeAgentPos: [-5.3, -5.0],
    homeAgentYaw: Math.PI,
    labelAnchor: [-6.9, 3.3, -8.1],
    conduitPoints: [
      [-6.0, -6.0],
      [-6.0, -3.2],
      [-2.2, -3.0],
      [-1.7, -1.7],
    ],
    avatar: {
      shirtColor: '#4f46e5',
      pantsColor: '#1e293b',
      skinColor: '#e8bc9b',
      hairColor: '#3b2416',
      hairStyle: 'parted',
      hasGlasses: true,
    },
  },
  {
    id: 'tools',
    name: 'Tool Engine',
    subtitle: 'APIs / Webhooks',
    accentHex: '#f59e0b',
    floorTintHex: '#f6ead2',
    position: [6, 0, -6],
    deskPosition: [6.2, 0, -6.3],
    deskRotationY: 0,
    homeAgentPos: [5.3, -5.0],
    homeAgentYaw: Math.PI,
    labelAnchor: [5.1, 3.15, -7.0],
    conduitPoints: [
      [6.0, -6.0],
      [6.0, -3.2],
      [2.2, -3.0],
      [1.7, -1.7],
    ],
    avatar: {
      shirtColor: '#d97706',
      pantsColor: '#1e293b',
      skinColor: '#cf956c',
      hairColor: '#18181b',
      hairStyle: 'flat',
    },
  },
  {
    id: 'delivery',
    name: 'Delivery',
    subtitle: 'CRM / Calendar',
    accentHex: '#10b981',
    floorTintHex: '#d4efe4',
    position: [6, 0, 6],
    deskPosition: [6.4, 0, 6.4],
    deskRotationY: -Math.PI * 0.62,
    homeAgentPos: [5.1, 5.1],
    homeAgentYaw: Math.PI * 0.35,
    labelAnchor: [7.65, 2.85, 4.3],
    conduitPoints: [
      [6.0, 6.0],
      [3.2, 6.0],
      [3.0, 2.2],
      [1.7, 1.7],
    ],
    avatar: {
      shirtColor: '#059669',
      pantsColor: '#1e293b',
      skinColor: '#f1c6a7',
      hairColor: '#4c1d95',
      hairStyle: 'tall',
      hasGlasses: true,
    },
  },
];

export const STATION_BY_ID: Record<StationId, StationConfig> = {
  intake: STATIONS[0],
  reasoning: STATIONS[1],
  tools: STATIONS[2],
  delivery: STATIONS[3],
};

// Direct self-healing bypass conduit curving cleanly along the east flank from Core [0,0,0] to Delivery [6,0,6]
export const BYPASS_CONDUIT_POINTS: Vec2Tuple[] = [
  [1.65, 1.25],
  [3.95, 1.85],
  [5.45, 3.65],
  [5.85, 5.45],
];

// Dedicated Intake <-> Reasoning ping-pong loop path curving cleanly around the west Core flank
export const LOOP_PINGPONG_POINTS: Vec2Tuple[] = [
  [-5.6, 5.4],
  [-3.2, 4.6],
  [-2.6, 0.0],
  [-3.2, -4.6],
  [-5.6, -5.4],
];

// Camera targets shifted slightly right (+X) in overview so the 20x20 grid sits cleanly
// in the unobstructed viewport left of the 380px right-hand glassmorphism panel.
export const CAMERA_PRESETS: Record<CameraPresetId, CameraPresetConfig> = {
  overview: {
    id: 'overview',
    label: 'Overview',
    position: [19.8, 17.5, 22.8],
    target: [2.8, 0.4, 0.2],
  },
  core: {
    id: 'core',
    label: 'Core',
    position: [7.8, 7.6, 10.2],
    target: [1.1, 1.2, 0.0],
  },
  intake: {
    id: 'intake',
    label: 'Intake',
    position: [-1.2, 7.2, 13.8],
    target: [-4.6, 0.7, 5.4],
  },
  tools: {
    id: 'tools',
    label: 'Tools',
    position: [12.4, 7.8, 1.6],
    target: [5.4, 0.9, -5.6],
  },
};

export const CAMERA_PRESET_LIST: CameraPresetConfig[] = [
  CAMERA_PRESETS.overview,
  CAMERA_PRESETS.core,
  CAMERA_PRESETS.intake,
  CAMERA_PRESETS.tools,
];
