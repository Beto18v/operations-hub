import {
  getTranslations,
  type Locale,
} from '../i18n/translations';
import {
  BYPASS_CONDUIT_POINTS,
  LOOP_PINGPONG_POINTS,
  MAX_LOG_ENTRIES,
  MAX_SMOKE_PARTICLES,
  MAX_SPARK_PARTICLES,
  MAX_TASK_BOXES,
  STATION_BY_ID,
  STATIONS,
  type AgentHudSummary,
  type AgentRuntimeState,
  type ChaosKey,
  type DefenseKey,
  type LogEntry,
  type LogSeverity,
  type SimulationEngineState,
  type SimulationHudSnapshot,
  type SmokeParticle,
  type SparkParticle,
  type StationId,
  type SystemHealth,
  type TaskBoxEntity,
  type TaskBoxKind,
  type Vec2Tuple,
} from '../types/simulation';

/** Deterministic PRNG (Mulberry32 step) so unit tests and particle choreography are reproducible. */
function nextRand(state: SimulationEngineState): number {
  let t = (state.rngState += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function formatSimTimestamp(elapsedSec: number): string {
  const total = Math.max(0, Math.floor(elapsedSec));
  const mins = Math.floor(total / 60)
    .toString()
    .padStart(2, '0');
  const secs = (total % 60).toString().padStart(2, '0');
  const ms = Math.floor((elapsedSec % 1) * 100)
    .toString()
    .padStart(2, '0');
  return `${mins}:${secs}.${ms}`;
}

export function pushLog(
  state: SimulationEngineState,
  tag: string,
  message: string,
  severity: LogSeverity,
): void {
  const entry: LogEntry = {
    id: state.nextLogId++,
    timestamp: formatSimTimestamp(state.elapsedSec),
    tag,
    message,
    severity,
  };
  state.logs.push(entry);
  if (state.logs.length > MAX_LOG_ENTRIES) {
    state.logs.splice(0, state.logs.length - MAX_LOG_ENTRIES);
  }
}

export function setSimulationLocale(
  state: SimulationEngineState,
  locale: Locale,
): void {
  state.locale = locale;
  const dict = getTranslations(locale);
  if (state.coreAlertKind) {
    state.coreAlertBubble = dict.coreAlerts[state.coreAlertKind];
  }
  for (const st of STATIONS) {
    const a = state.agents[st.id];
    a.bubbleText = formatAgentBubble(dict, a.bubbleKey, a.bubbleCount);
  }
}

function formatAgentBubble(
  dict: ReturnType<typeof getTranslations>,
  key: AgentRuntimeState['bubbleKey'],
  count?: number,
): string {
  if (key === 'overloaded') return dict.agentBubbles.overloaded(count ?? 0);
  if (key === 'retrying') return dict.agentBubbles.retrying(count ?? 1);
  return dict.agentBubbles[key];
}

function catmullRom1D(
  p0: number,
  p1: number,
  p2: number,
  p3: number,
  t: number,
): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function catmullRomDeriv1D(
  p0: number,
  p1: number,
  p2: number,
  p3: number,
  t: number,
): number {
  const t2 = t * t;
  return (
    0.5 *
    (-p0 +
      p2 +
      2 * (2 * p0 - 5 * p1 + 4 * p2 - p3) * t +
      3 * (-p0 + 3 * p1 - 3 * p2 + p3) * t2)
  );
}

/**
 * Smooth Catmull-Rom spline sampler along conduit waypoints so payload boxes
 * glide seamlessly through rounded corners without abrupt 90-degree snaps.
 */
export function sampleSmoothPath(
  points: Vec2Tuple[],
  t: number,
  reverse = false,
): { x: number; z: number; yaw: number } {
  const pts = reverse ? [...points].reverse() : points;
  if (pts.length === 0) return { x: 0, z: 0, yaw: 0 };
  if (pts.length === 1) return { x: pts[0][0], z: pts[0][1], yaw: 0 };

  const clamped = Math.max(0, Math.min(1, t));
  const segCount = pts.length - 1;
  const scaled = clamped * segCount;
  const segIdx = Math.min(segCount - 1, Math.floor(scaled));
  const localT = scaled - segIdx;

  const p0 = pts[Math.max(0, segIdx - 1)];
  const p1 = pts[segIdx];
  const p2 = pts[Math.min(pts.length - 1, segIdx + 1)];
  const p3 = pts[Math.min(pts.length - 1, segIdx + 2)];

  const x = catmullRom1D(p0[0], p1[0], p2[0], p3[0], localT);
  const z = catmullRom1D(p0[1], p1[1], p2[1], p3[1], localT);

  const dx = catmullRomDeriv1D(p0[0], p1[0], p2[0], p3[0], localT);
  const dz = catmullRomDeriv1D(p0[1], p1[1], p2[1], p3[1], localT);
  const yaw = Math.hypot(dx, dz) > 1e-5 ? Math.atan2(dx, dz) : 0;

  return { x, z, yaw };
}

export function samplePolyline(
  points: Vec2Tuple[],
  t: number,
  reverse = false,
): { x: number; z: number; yaw: number } {
  return sampleSmoothPath(points, t, reverse);
}

function createInitialAgent(
  id: StationId,
  locale: Locale,
): AgentRuntimeState {
  const cfg = STATION_BY_ID[id];
  const dict = getTranslations(locale);
  const initialPause =
    id === 'intake' ? 0.6 : id === 'reasoning' ? 2.4 : id === 'tools' ? 4.0 : 5.4;
  return {
    id,
    x: cfg.homeAgentPos[0],
    z: cfg.homeAgentPos[1],
    yaw: cfg.homeAgentYaw,
    isWalking: false,
    walkBlend: 0,
    walkCycle: 0,
    typingPhase: id.length * 1.1,
    status: 'Idle',
    bubbleKey: 'idle',
    bubbleText: dict.agentBubbles.idle,
    bubbleTone: 'normal',
    carryingKind: null,
    tripPhase: 0,
    routeKey: 'home',
    waypointIndex: 0,
    waypointDir: 1,
    pauseTimer: initialPause,
  };
}

function createSmokePool(): SmokeParticle[] {
  return Array.from({ length: MAX_SMOKE_PARTICLES }, () => ({
    active: false,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    age: 0,
    maxAge: 2.2,
    scale: 0.2,
  }));
}

function createSparkPool(): SparkParticle[] {
  return Array.from({ length: MAX_SPARK_PARTICLES }, () => ({
    active: false,
    x: 6.2,
    y: 0.9,
    z: -6.3,
    vx: 0,
    vy: 0,
    vz: 0,
    age: 0,
    maxAge: 0.9,
    colorIndex: 0,
  }));
}

export function createInitialEngineState(
  seed = 4242,
  locale: Locale = 'es',
): SimulationEngineState {
  const dict = getTranslations(locale);

  const state: SimulationEngineState = {
    locale,
    elapsedSec: 0,
    chaos: {
      trafficSpike: false,
      infiniteLoop: false,
      hallucinationCascade: false,
      killExternalApi: false,
    },
    defenses: {
      redisQueue: false,
      schemaGuardrails: false,
      selfHealing: false,
      loopBreaker: false,
    },
    health: 'healthy',
    telemetry: {
      uptimePct: 99.9,
      tokensBurnedUsd: 0.42,
      tasksCompleted: 12,
      chaosIndex: 0,
      latencyMs: 118,
      intakeBacklog: 0,
      loopRetries: 0,
      guardrailBlockedCount: 0,
    },
    agents: {
      intake: createInitialAgent('intake', locale),
      reasoning: createInitialAgent('reasoning', locale),
      tools: createInitialAgent('tools', locale),
      delivery: createInitialAgent('delivery', locale),
    },
    taskBoxes: [],
    smokeParticles: createSmokePool(),
    sparkParticles: createSparkPool(),
    logs: [],
    nextBoxId: 1,
    nextLogId: 1,
    spawnTimer: 0.4,
    hallucinationTimer: 0.6,
    loopTimer: 0,
    smokeTimer: 0,
    sparkTimer: 0,
    idleTaskTimer: 0.2,
    redFlashIntensity: 0,
    corePulseIntensity: 0.2,
    guardrailFlashIntensity: 0,
    coreAlertKind: null,
    coreAlertBubble: null,
    coreAlertTimer: 0,
    loopBreakerTripped: false,
    selfHealLogged: false,
    queueStabilizedLogged: false,
    badPayloadBannerTimer: 0,
    rngState: seed,
  };

  // Seed 2 calm baseline boxes moving cleanly through the hub
  spawnTaskBox(state, 'normal', 'to_core', 0.32);
  spawnTaskBox(state, 'normal', 'to_delivery', 0.52);

  pushLog(state, dict.logs.tags.system, dict.logs.systemOnline, 'info');
  pushLog(state, dict.logs.tags.core, dict.logs.coreNominal, 'info');

  return state;
}

/**
 * Compute deterministic slot coordinates for either chaotic floor piles
 * or a neat single-file Redis Queue conveyor leading cleanly toward the Core.
 */
export function computeIntakeBoxCoords(
  slot: number,
  organized: boolean,
): { x: number; y: number; z: number; rotY: number } {
  if (organized) {
    // Neat single-file Redis queue aligned cleanly along the Intake -> Core buffer lane
    const clamped = Math.min(slot, 15);
    const col = clamped % 10;
    const row = Math.floor(clamped / 10);
    return {
      x: -4.4 - col * 0.46,
      y: 0.24 + row * 0.34,
      z: 7.9 - row * 0.52,
      rotY: Math.PI / 2,
    };
  }

  // Chaotic messy floor heap around Intake [-6, 0, 6]
  const layer = Math.floor(slot / 7);
  const idxInLayer = slot % 7;
  const angle = idxInLayer * 1.17 + layer * 0.72;
  const radius =
    Math.max(0.25, 1.35 - layer * 0.24) * (0.65 + ((slot * 37) % 10) * 0.05);
  return {
    x: -7.25 + Math.cos(angle) * radius,
    y: 0.22 + layer * 0.34,
    z: 7.35 + Math.sin(angle) * radius,
    rotY: ((slot * 1.31) % Math.PI) - Math.PI / 2,
  };
}

export function spawnTaskBox(
  state: SimulationEngineState,
  kind: TaskBoxKind,
  stage: TaskBoxEntity['stage'],
  initialProgress = 0,
): TaskBoxEntity | null {
  if (state.taskBoxes.length >= MAX_TASK_BOXES) {
    return null;
  }

  const pileCount = state.taskBoxes.filter(
    (b) => b.stage === 'intake_pile' || b.stage === 'intake_queue',
  ).length;
  const coords = computeIntakeBoxCoords(pileCount, state.defenses.redisQueue);

  const box: TaskBoxEntity = {
    id: state.nextBoxId++,
    kind,
    stage,
    progress: initialProgress,
    loopDir: stage === 'loop_pingpong' ? 1 : undefined,
    x: coords.x,
    y: coords.y,
    z: coords.z,
    rotY: coords.rotY,
    pileSlot: pileCount,
    scale: kind === 'hallucination' ? 0.38 : kind === 'loop' ? 0.36 : 0.34,
    interceptedAtCore: false,
  };

  positionBoxAlongStage(box);
  state.taskBoxes.push(box);
  return box;
}

function positionBoxAlongStage(box: TaskBoxEntity): void {
  if (box.stage === 'intake_pile') {
    const c = computeIntakeBoxCoords(box.pileSlot, false);
    box.x = c.x;
    box.y = c.y;
    box.z = c.z;
    box.rotY = c.rotY;
    return;
  }

  if (box.stage === 'intake_queue') {
    const c = computeIntakeBoxCoords(box.pileSlot, true);
    // Smooth orderly advance toward Core entrance along single-file Redis queue
    box.x = c.x + box.progress * 0.22;
    box.y = c.y;
    box.z = c.z;
    box.rotY = c.rotY;
    return;
  }

  if (box.stage === 'loop_pingpong') {
    const s = sampleSmoothPath(LOOP_PINGPONG_POINTS, box.progress, false);
    box.x = s.x;
    box.y = 0.32 + Math.sin(box.progress * Math.PI) * 0.16;
    box.z = s.z;
    box.rotY = box.loopDir === -1 ? s.yaw + Math.PI : s.yaw;
    return;
  }

  if (box.stage === 'to_core') {
    const s = sampleSmoothPath(STATION_BY_ID.intake.conduitPoints, box.progress, false);
    box.x = s.x;
    box.y = 0.26 + Math.sin(box.progress * Math.PI) * 0.12;
    box.z = s.z;
    box.rotY = s.yaw;
    return;
  }

  if (box.stage === 'to_reasoning') {
    const s = sampleSmoothPath(STATION_BY_ID.reasoning.conduitPoints, box.progress, true);
    box.x = s.x;
    box.y = 0.26 + Math.sin(box.progress * Math.PI) * 0.12;
    box.z = s.z;
    box.rotY = s.yaw;
    return;
  }

  if (box.stage === 'to_tools') {
    const s = sampleSmoothPath(STATION_BY_ID.tools.conduitPoints, box.progress, true);
    box.x = s.x;
    box.y = 0.26 + Math.sin(box.progress * Math.PI) * 0.12;
    box.z = s.z;
    box.rotY = s.yaw;
    return;
  }

  if (box.stage === 'stalled_at_tools') {
    const idx = box.pileSlot % 6;
    const row = Math.floor(box.pileSlot / 6);
    box.x = 4.6 - idx * 0.44;
    box.y = 0.24 + row * 0.34;
    box.z = -4.2 - (idx % 2) * 0.36;
    box.rotY = 0.25 * idx;
    return;
  }

  if (box.stage === 'bypass_to_delivery') {
    const s = sampleSmoothPath(BYPASS_CONDUIT_POINTS, box.progress, false);
    box.x = s.x;
    box.y = 0.34 + Math.sin(box.progress * Math.PI) * 0.22;
    box.z = s.z;
    box.rotY = s.yaw;
    return;
  }

  // to_delivery
  const s = sampleSmoothPath(STATION_BY_ID.delivery.conduitPoints, box.progress, true);
  box.x = s.x;
  box.y = 0.26 + Math.sin(box.progress * Math.PI) * 0.12;
  box.z = s.z;
  box.rotY = s.yaw;
}

export function computeChaosIndex(state: SimulationEngineState): number {
  let score = 0;
  const { chaos, defenses } = state;

  if (chaos.trafficSpike) {
    score += defenses.redisQueue ? 7 : 26;
  }
  if (chaos.infiniteLoop) {
    score += defenses.loopBreaker ? 6 : 27;
  }
  if (chaos.hallucinationCascade) {
    score += defenses.schemaGuardrails ? 5 : 25;
  }
  if (chaos.killExternalApi) {
    score += defenses.selfHealing ? 8 : 22;
  }

  return Math.max(0, Math.min(100, Math.round(score)));
}

export function computeSystemHealth(chaosIndex: number): SystemHealth {
  if (chaosIndex >= 48) return 'critical';
  if (chaosIndex >= 18) return 'stressed';
  return 'healthy';
}

export function toggleChaosFlag(
  state: SimulationEngineState,
  key: ChaosKey,
  forceValue?: boolean,
): void {
  const next = forceValue !== undefined ? forceValue : !state.chaos[key];
  if (state.chaos[key] === next) return;
  state.chaos[key] = next;

  const dict = getTranslations(state.locale);

  if (next) {
    if (key === 'trafficSpike') {
      pushLog(
        state,
        dict.logs.tags.chaos,
        state.defenses.redisQueue
          ? dict.logs.trafficSpikeBuffered
          : dict.logs.trafficSpikeFlood,
        'chaos',
      );
      for (let i = 0; i < 8; i++) {
        spawnTaskBox(
          state,
          'normal',
          state.defenses.redisQueue ? 'intake_queue' : 'intake_pile',
          0,
        );
      }
    } else if (key === 'infiniteLoop') {
      state.loopBreakerTripped = false;
      state.telemetry.loopRetries = state.defenses.loopBreaker ? 3 : 4;
      pushLog(
        state,
        dict.logs.tags.chaos,
        state.defenses.loopBreaker ? dict.logs.loopArmed : dict.logs.loopSurging,
        'chaos',
      );
      if (!state.defenses.loopBreaker) {
        // Immediately launch 2 pulsing amber ping-pong payloads between Intake and Reasoning
        spawnTaskBox(state, 'loop', 'loop_pingpong', 0.15);
        spawnTaskBox(state, 'loop', 'loop_pingpong', 0.65);
      }
    } else if (key === 'hallucinationCascade') {
      pushLog(
        state,
        dict.logs.tags.chaos,
        state.defenses.schemaGuardrails
          ? dict.logs.hallucinationGuarded
          : dict.logs.hallucinationInjected,
        'chaos',
      );
      spawnTaskBox(state, 'hallucination', 'to_core', 0.12);
      spawnTaskBox(state, 'hallucination', 'to_core', 0.45);
    } else if (key === 'killExternalApi') {
      state.selfHealLogged = false;
      pushLog(state, dict.logs.tags.chaos, dict.logs.apiOutage, 'chaos');
      if (state.defenses.selfHealing) {
        state.selfHealLogged = true;
        pushLog(
          state,
          dict.logs.tags.selfHeal,
          dict.logs.selfHealBypassActive,
          'heal',
        );
      }
    }
  } else {
    if (key === 'infiniteLoop') {
      state.telemetry.loopRetries = 0;
      state.loopBreakerTripped = false;
      state.taskBoxes = state.taskBoxes.filter(
        (b) => b.stage !== 'loop_pingpong',
      );
    }
    pushLog(
      state,
      dict.logs.tags.system,
      dict.logs.chaosCleared(dict.chaosControls[key].label),
      'info',
    );
  }

  recomputeHealthAndTargets(state);
}

export function unleashFullChaos(state: SimulationEngineState): void {
  toggleChaosFlag(state, 'trafficSpike', true);
  toggleChaosFlag(state, 'infiniteLoop', true);
  toggleChaosFlag(state, 'hallucinationCascade', true);
  toggleChaosFlag(state, 'killExternalApi', true);
  const dict = getTranslations(state.locale);
  pushLog(state, dict.logs.tags.alert, dict.logs.fullChaosUnleashed, 'alert');
}

export function toggleDefenseFlag(
  state: SimulationEngineState,
  key: DefenseKey,
  forceValue?: boolean,
): void {
  const next = forceValue !== undefined ? forceValue : !state.defenses[key];
  if (state.defenses[key] === next) return;
  state.defenses[key] = next;

  const dict = getTranslations(state.locale);

  if (next) {
    if (key === 'redisQueue') {
      let slot = 0;
      for (const box of state.taskBoxes) {
        if (box.stage === 'intake_pile') {
          box.stage = 'intake_queue';
          box.pileSlot = slot++;
          box.progress = 0;
          positionBoxAlongStage(box);
        }
      }
      state.queueStabilizedLogged = true;
      pushLog(state, dict.logs.tags.queue, dict.logs.redisQueueEnabled, 'defense');
    } else if (key === 'schemaGuardrails') {
      state.guardrailFlashIntensity = 1.0;
      state.redFlashIntensity = 0;
      let intercepted = 0;
      for (const box of state.taskBoxes) {
        if (box.kind === 'hallucination' && box.stage !== 'to_core') {
          box.kind = 'sanitized';
          box.interceptedAtCore = true;
          intercepted++;
        }
      }
      state.telemetry.guardrailBlockedCount += intercepted;
      pushLog(
        state,
        dict.logs.tags.guardrail,
        dict.logs.guardrailsEnabled,
        'defense',
      );
    } else if (key === 'selfHealing') {
      let rerouted = 0;
      for (const box of state.taskBoxes) {
        if (
          state.chaos.killExternalApi &&
          (box.stage === 'stalled_at_tools' || box.stage === 'to_tools')
        ) {
          box.stage = 'bypass_to_delivery';
          box.kind = 'sanitized';
          box.progress = 0.08 + (rerouted % 4) * 0.16;
          positionBoxAlongStage(box);
          rerouted++;
        }
      }
      state.selfHealLogged = state.chaos.killExternalApi;
      pushLog(
        state,
        dict.logs.tags.selfHeal,
        state.chaos.killExternalApi
          ? dict.logs.selfHealRerouting
          : dict.logs.selfHealArmed,
        'heal',
      );
    } else if (key === 'loopBreaker') {
      // Clear bouncing amber loop payloads immediately
      state.taskBoxes = state.taskBoxes.filter(
        (b) => b.stage !== 'loop_pingpong',
      );
      if (state.chaos.infiniteLoop) {
        state.telemetry.loopRetries = 3;
        state.loopBreakerTripped = true;
        for (const p of state.smokeParticles) {
          p.active = false;
        }
        state.coreAlertKind = 'loopBroken';
        state.coreAlertBubble = dict.coreAlerts.loopBroken;
        state.coreAlertTimer = 3.2;
        pushLog(
          state,
          dict.logs.tags.breaker,
          dict.logs.breakerTripped,
          'defense',
        );
      } else {
        pushLog(state, dict.logs.tags.breaker, dict.logs.breakerArmed, 'defense');
      }
    }
  } else {
    if (key === 'redisQueue' && state.chaos.trafficSpike) {
      let slot = 0;
      for (const box of state.taskBoxes) {
        if (box.stage === 'intake_queue') {
          box.stage = 'intake_pile';
          box.pileSlot = slot++;
          positionBoxAlongStage(box);
        }
      }
    }
    if (key === 'loopBreaker') {
      state.loopBreakerTripped = false;
      if (state.chaos.infiniteLoop) {
        spawnTaskBox(state, 'loop', 'loop_pingpong', 0.2);
      }
    }
    pushLog(
      state,
      dict.logs.tags.system,
      dict.logs.defenseDisabled(dict.defenseControls[key].label),
      'info',
    );
  }

  recomputeHealthAndTargets(state);
}

function recomputeHealthAndTargets(state: SimulationEngineState): void {
  const idx = computeChaosIndex(state);
  state.telemetry.chaosIndex = idx;
  state.health = computeSystemHealth(idx);
}

function spawnSmokeCube(state: SimulationEngineState): void {
  const slot = state.smokeParticles.find((p) => !p.active);
  if (!slot) return;
  slot.active = true;
  slot.x = (nextRand(state) - 0.5) * 1.45;
  slot.y = 2.65 + nextRand(state) * 0.45;
  slot.z = (nextRand(state) - 0.5) * 1.45;
  slot.vx = (nextRand(state) - 0.5) * 0.55;
  slot.vy = 1.15 + nextRand(state) * 0.75;
  slot.vz = (nextRand(state) - 0.5) * 0.55;
  slot.age = 0;
  slot.maxAge = 2.1 + nextRand(state) * 0.85;
  slot.scale = 0.36 + nextRand(state) * 0.24;
}

function spawnSparkCube(state: SimulationEngineState): void {
  const slot = state.sparkParticles.find((p) => !p.active);
  if (!slot) return;
  slot.active = true;
  slot.x = 6.2 + (nextRand(state) - 0.5) * 1.3;
  slot.y = 0.95 + nextRand(state) * 0.45;
  slot.z = -6.3 + (nextRand(state) - 0.5) * 0.7;
  const angle = nextRand(state) * Math.PI * 2;
  const speed = 1.2 + nextRand(state) * 1.8;
  slot.vx = Math.cos(angle) * speed;
  slot.vy = 2.0 + nextRand(state) * 1.8;
  slot.vz = Math.sin(angle) * speed;
  slot.age = 0;
  slot.maxAge = 0.55 + nextRand(state) * 0.35;
  slot.colorIndex = nextRand(state) > 0.35 ? 0 : 1;
}

/** Always returns the signed shortest angular delta in [-PI, PI]. */
export function shortestAngleDelta(current: number, target: number): number {
  return Math.atan2(Math.sin(target - current), Math.cos(target - current));
}

function turnAgentToward(
  agent: AgentRuntimeState,
  targetYaw: number,
  rate: number,
  dt: number,
): void {
  const delta = shortestAngleDelta(agent.yaw, targetYaw);
  const alpha = 1 - Math.exp(-rate * dt);
  agent.yaw += delta * alpha;
}

function moveAgentToward(
  agent: AgentRuntimeState,
  targetX: number,
  targetZ: number,
  speed: number,
  dt: number,
  restYaw: number,
): boolean {
  const dx = targetX - agent.x;
  const dz = targetZ - agent.z;
  const dist = Math.hypot(dx, dz);

  if (dist < 0.06) {
    agent.x = targetX;
    agent.z = targetZ;
    agent.isWalking = false;
    agent.walkBlend = Math.max(0, agent.walkBlend - dt * 6.5);
    turnAgentToward(agent, restYaw, 9, dt);
    return true;
  }

  const step = Math.min(dist, speed * dt);
  agent.x += (dx / dist) * step;
  agent.z += (dz / dist) * step;

  const desiredYaw = Math.atan2(dx, dz);
  turnAgentToward(agent, desiredYaw, 12, dt);

  agent.isWalking = true;
  agent.walkBlend = Math.min(1, agent.walkBlend + dt * 7.5);
  agent.walkCycle += step * 3.8;

  if (dist - step < 0.04) {
    agent.x = targetX;
    agent.z = targetZ;
    return true;
  }
  return false;
}

interface WaypointPatrolOptions {
  routeKey: string;
  waypoints: Vec2Tuple[];
  speed: number;
  endPauseSec: number;
  startPauseSec: number;
  startRestYaw: number;
  endRestYaw: number;
}

function advanceWaypointPatrol(
  agent: AgentRuntimeState,
  dt: number,
  opts: WaypointPatrolOptions,
): { atStart: boolean; atEnd: boolean; headingOutbound: boolean } {
  const {
    waypoints,
    routeKey,
    speed,
    endPauseSec,
    startPauseSec,
    startRestYaw,
    endRestYaw,
  } = opts;

  if (agent.routeKey !== routeKey) {
    const keepStagger =
      agent.routeKey === 'home' &&
      routeKey.startsWith('idle-') &&
      agent.pauseTimer > 0;
    agent.routeKey = routeKey;
    const distToStart = Math.hypot(
      waypoints[0][0] - agent.x,
      waypoints[0][1] - agent.z,
    );
    if (keepStagger) {
      agent.waypointIndex = 0;
      agent.waypointDir = 1;
    } else {
      agent.waypointIndex =
        distToStart > 0.35 ? 0 : Math.min(1, waypoints.length - 1);
      agent.waypointDir = 1;
      agent.pauseTimer = 0;
    }
  }

  if (agent.pauseTimer > 0) {
    agent.pauseTimer = Math.max(0, agent.pauseTimer - dt);
    agent.isWalking = false;
    agent.walkBlend = Math.max(0, agent.walkBlend - dt * 6.5);
    const restingAtStart = agent.waypointIndex === 0;
    turnAgentToward(
      agent,
      restingAtStart ? startRestYaw : endRestYaw,
      8,
      dt,
    );
    return {
      atStart: restingAtStart,
      atEnd: agent.waypointIndex === waypoints.length - 1,
      headingOutbound: agent.waypointDir === 1,
    };
  }

  const target = waypoints[agent.waypointIndex] ?? waypoints[0];
  const restYaw =
    agent.waypointIndex === 0
      ? startRestYaw
      : agent.waypointIndex === waypoints.length - 1
        ? endRestYaw
        : agent.yaw;

  const arrived = moveAgentToward(
    agent,
    target[0],
    target[1],
    speed,
    dt,
    restYaw,
  );

  if (arrived) {
    if (agent.waypointDir === 1) {
      if (agent.waypointIndex < waypoints.length - 1) {
        agent.waypointIndex += 1;
      } else {
        agent.waypointDir = -1;
        agent.waypointIndex = Math.max(0, waypoints.length - 2);
        if (endPauseSec > 0) {
          agent.pauseTimer = endPauseSec;
          agent.waypointIndex = waypoints.length - 1;
        }
      }
    } else {
      if (agent.waypointIndex > 0) {
        agent.waypointIndex -= 1;
      } else {
        agent.waypointDir = 1;
        agent.waypointIndex = Math.min(waypoints.length - 1, 1);
        if (startPauseSec > 0) {
          agent.pauseTimer = startPauseSec;
          agent.waypointIndex = 0;
        }
      }
    }
  }

  if (agent.pauseTimer === 0 && arrived) {
    if (
      agent.waypointIndex === 0 &&
      agent.waypointDir === 1 &&
      waypoints.length > 1
    ) {
      agent.waypointIndex = 1;
    } else if (
      agent.waypointIndex === waypoints.length - 1 &&
      agent.waypointDir === -1 &&
      waypoints.length > 1
    ) {
      agent.waypointIndex = waypoints.length - 2;
    }
  }

  return {
    atStart: agent.waypointIndex === 0 && !agent.isWalking,
    atEnd: agent.waypointIndex === waypoints.length - 1 && !agent.isWalking,
    headingOutbound: agent.waypointDir === 1,
  };
}

/**
 * Pure simulation step function: advances task boxes, agents, smoke/spark particles,
 * telemetry metrics, and event logs in real time.
 */
export function stepSimulation(
  state: SimulationEngineState,
  rawDt: number,
): void {
  const dt = Math.max(0, Math.min(rawDt, 0.25));
  if (dt <= 0) return;

  state.elapsedSec += dt;

  const dict = getTranslations(state.locale);
  const { chaos, defenses } = state;
  const unmitigatedSpike = chaos.trafficSpike && !defenses.redisQueue;
  const mitigatedSpike = chaos.trafficSpike && defenses.redisQueue;
  const unmitigatedLoop = chaos.infiniteLoop && !defenses.loopBreaker;
  const mitigatedLoop = chaos.infiniteLoop && defenses.loopBreaker;
  const unmitigatedHallucination =
    chaos.hallucinationCascade && !defenses.schemaGuardrails;
  const mitigatedHallucination =
    chaos.hallucinationCascade && defenses.schemaGuardrails;
  const unmitigatedApiOutage = chaos.killExternalApi && !defenses.selfHealing;
  const mitigatedApiOutage = chaos.killExternalApi && defenses.selfHealing;

  // Decay flash & pulse intensities
  state.redFlashIntensity = Math.max(0, state.redFlashIntensity - dt * 1.45);
  state.guardrailFlashIntensity = Math.max(
    0,
    state.guardrailFlashIntensity - dt * 1.8,
  );
  state.badPayloadBannerTimer = Math.max(0, state.badPayloadBannerTimer - dt);
  if (state.coreAlertTimer > 0) {
    state.coreAlertTimer = Math.max(0, state.coreAlertTimer - dt);
    if (state.coreAlertTimer === 0) {
      state.coreAlertKind = null;
      state.coreAlertBubble = null;
    }
  }

  // 1. Spawning incoming normal / spike / hallucination / loop task boxes
  state.idleTaskTimer += dt;
  const normalInterval = mitigatedSpike ? 0.55 : unmitigatedSpike ? 0.28 : 2.1;
  if (state.idleTaskTimer >= normalInterval) {
    state.idleTaskTimer = 0;
    if (unmitigatedSpike) {
      const pileCount = state.taskBoxes.filter(
        (b) => b.stage === 'intake_pile',
      ).length;
      if (pileCount < 22) {
        spawnTaskBox(state, 'normal', 'intake_pile', 0);
      }
    } else if (mitigatedSpike) {
      const queueCount = state.taskBoxes.filter(
        (b) => b.stage === 'intake_queue',
      ).length;
      if (queueCount < 10) {
        spawnTaskBox(state, 'normal', 'intake_queue', 0);
      }
    } else {
      const activeCount = state.taskBoxes.filter(
        (b) => b.kind !== 'hallucination' && b.kind !== 'loop',
      ).length;
      if (activeCount < 6) {
        spawnTaskBox(state, 'normal', 'to_core', 0);
      }
    }
  }

  // Maintain 2 bouncing amber loop payloads between Intake & Reasoning during unmitigated loop
  if (unmitigatedLoop) {
    const loopCount = state.taskBoxes.filter(
      (b) => b.stage === 'loop_pingpong',
    ).length;
    if (loopCount < 2) {
      spawnTaskBox(state, 'loop', 'loop_pingpong', loopCount === 0 ? 0.12 : 0.62);
    }
  }

  // Drain Intake queue / pile into the Core
  state.spawnTimer += dt;
  const drainInterval = unmitigatedSpike ? 2.4 : mitigatedSpike ? 0.62 : 1.4;
  if (state.spawnTimer >= drainInterval) {
    state.spawnTimer = 0;
    const queuedIdx = state.taskBoxes.findIndex(
      (b) => b.stage === 'intake_queue' || b.stage === 'intake_pile',
    );
    if (queuedIdx !== -1) {
      const b = state.taskBoxes[queuedIdx];
      b.stage = 'to_core';
      b.progress = 0;
      let slot = 0;
      for (const other of state.taskBoxes) {
        if (other.stage === 'intake_queue' || other.stage === 'intake_pile') {
          other.pileSlot = slot++;
        }
      }
    }
  }

  // Hallucination Cascade spawner
  if (chaos.hallucinationCascade) {
    state.hallucinationTimer += dt;
    if (state.hallucinationTimer >= 1.55) {
      state.hallucinationTimer = 0;
      const crimsonCount = state.taskBoxes.filter(
        (b) => b.kind === 'hallucination',
      ).length;
      if (crimsonCount < 7) {
        spawnTaskBox(state, 'hallucination', 'to_core', 0);
      }
    }
  }

  // 2. Advance all Task Boxes along Hub & Spoke smooth splines
  const toRemoveIds = new Set<number>();
  let stalledSlot = 0;
  for (const box of state.taskBoxes) {
    if (box.stage === 'stalled_at_tools') {
      box.pileSlot = stalledSlot++;
    }
  }

  for (const box of state.taskBoxes) {
    if (box.stage === 'intake_pile') {
      positionBoxAlongStage(box);
      continue;
    }

    if (box.stage === 'intake_queue') {
      box.progress = (box.progress + dt * 0.9) % 1;
      positionBoxAlongStage(box);
      continue;
    }

    if (box.stage === 'loop_pingpong') {
      if (!unmitigatedLoop) {
        toRemoveIds.add(box.id);
        continue;
      }
      const dir = box.loopDir ?? 1;
      box.progress += dt * 0.72 * dir;
      if (box.progress >= 1) {
        box.progress = 1;
        box.loopDir = -1;
      } else if (box.progress <= 0) {
        box.progress = 0;
        box.loopDir = 1;
      }
      positionBoxAlongStage(box);
      continue;
    }

    if (box.stage === 'stalled_at_tools') {
      if (!chaos.killExternalApi) {
        box.stage = 'to_delivery';
        box.progress = 0.05;
      } else if (defenses.selfHealing) {
        box.stage = 'bypass_to_delivery';
        box.kind = 'sanitized';
        box.progress = 0.05;
      }
      positionBoxAlongStage(box);
      continue;
    }

    const speed =
      box.stage === 'bypass_to_delivery'
        ? 0.58
        : unmitigatedSpike && box.stage === 'to_core'
          ? 0.24
          : 0.48;

    box.progress += dt * speed;

    if (box.progress >= 1) {
      if (box.stage === 'to_core') {
        state.corePulseIntensity = Math.min(1.2, state.corePulseIntensity + 0.35);

        if (box.kind === 'hallucination') {
          if (defenses.schemaGuardrails) {
            box.kind = 'sanitized';
            box.interceptedAtCore = true;
            state.guardrailFlashIntensity = 1.0;
            state.telemetry.guardrailBlockedCount += 1;
            state.coreAlertKind = 'blockedJson';
            state.coreAlertBubble = dict.coreAlerts.blockedJson;
            state.coreAlertTimer = 1.8;
            pushLog(
              state,
              dict.logs.tags.guardrail,
              dict.logs.blockedInvalidJson,
              'defense',
            );
          } else {
            state.redFlashIntensity = 1.0;
            state.badPayloadBannerTimer = 2.4;
            state.coreAlertKind = 'badPayload';
            state.coreAlertBubble = dict.coreAlerts.badPayload;
            state.coreAlertTimer = 2.2;
            pushLog(
              state,
              dict.logs.tags.alert,
              dict.logs.badPayloadExecuted,
              'alert',
            );
          }
        }

        // Route out from Core
        if (chaos.killExternalApi && defenses.selfHealing) {
          box.stage = 'bypass_to_delivery';
          if (box.kind !== 'hallucination') {
            box.kind = 'sanitized';
          }
          box.progress = 0;
        } else {
          box.stage = 'to_tools';
          box.progress = 0;
        }
      } else if (box.stage === 'to_tools') {
        if (unmitigatedApiOutage) {
          if (stalledSlot < 10) {
            box.stage = 'stalled_at_tools';
            box.pileSlot = stalledSlot++;
            box.progress = 0;
          } else {
            toRemoveIds.add(box.id);
          }
        } else if (mitigatedApiOutage) {
          box.stage = 'bypass_to_delivery';
          box.kind = 'sanitized';
          box.progress = 0;
        } else {
          box.stage = 'to_delivery';
          box.progress = 0;
        }
      } else if (
        box.stage === 'to_delivery' ||
        box.stage === 'bypass_to_delivery'
      ) {
        if (box.kind === 'hallucination' && unmitigatedHallucination) {
          state.redFlashIntensity = 1.0;
          state.badPayloadBannerTimer = 2.2;
        } else if (!unmitigatedApiOutage) {
          state.telemetry.tasksCompleted += 1;
        }
        toRemoveIds.add(box.id);
      } else {
        toRemoveIds.add(box.id);
      }
    }

    positionBoxAlongStage(box);
  }

  if (toRemoveIds.size > 0) {
    state.taskBoxes = state.taskBoxes.filter((b) => !toRemoveIds.has(b.id));
  }

  // 3. Infinite Agent Loop & Core Smoke Dynamics
  if (unmitigatedLoop) {
    state.loopTimer += dt;
    if (state.loopTimer >= 0.45) {
      state.loopTimer = 0;
      state.telemetry.loopRetries += 1;
      if (state.telemetry.loopRetries % 5 === 0) {
        pushLog(
          state,
          dict.logs.tags.chaos,
          dict.logs.recursiveLoopRetry(state.telemetry.loopRetries),
          'chaos',
        );
      }
    }

    state.smokeTimer += dt;
    if (state.smokeTimer >= 0.14) {
      state.smokeTimer = 0;
      spawnSmokeCube(state);
    }
  } else if (mitigatedLoop && !state.loopBreakerTripped) {
    state.telemetry.loopRetries = 3;
    state.loopBreakerTripped = true;
    pushLog(
      state,
      dict.logs.tags.breaker,
      dict.logs.circularHandoffHalted,
      'defense',
    );
  }

  // Update smoke particles
  for (const p of state.smokeParticles) {
    if (!p.active) continue;
    p.age += dt;
    if (p.age >= p.maxAge) {
      p.active = false;
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    p.scale += dt * 0.24;
  }

  // 4. Dead Tool Engine Spark Particles
  if (chaos.killExternalApi) {
    state.sparkTimer += dt;
    if (state.sparkTimer >= 0.12) {
      state.sparkTimer = 0;
      spawnSparkCube(state);
    }
  }

  for (const sp of state.sparkParticles) {
    if (!sp.active) continue;
    sp.age += dt;
    if (sp.age >= sp.maxAge) {
      sp.active = false;
      continue;
    }
    sp.vy -= 7.8 * dt;
    sp.x += sp.vx * dt;
    sp.y = Math.max(0.12, sp.y + sp.vy * dt);
    sp.z += sp.vz * dt;
  }

  // 5. Update 4 Articulated Voxel Agents
  updateAgents(state, dt, {
    unmitigatedSpike,
    mitigatedSpike,
    unmitigatedLoop,
    mitigatedLoop,
    unmitigatedHallucination,
    mitigatedHallucination,
    unmitigatedApiOutage,
    mitigatedApiOutage,
  });

  // 6. Real-Time Telemetry Metrics
  const backlog = state.taskBoxes.filter(
    (b) => b.stage === 'intake_pile' || b.stage === 'intake_queue',
  ).length;
  state.telemetry.intakeBacklog = backlog;

  recomputeHealthAndTargets(state);

  let targetUptime = 99.9;
  if (unmitigatedSpike) targetUptime -= 18.5;
  else if (mitigatedSpike) targetUptime -= 0.7;

  if (unmitigatedLoop) targetUptime -= 16.0;
  else if (mitigatedLoop) targetUptime -= 0.5;

  if (unmitigatedHallucination) targetUptime -= 26.5;
  else if (mitigatedHallucination) targetUptime -= 0.4;

  if (unmitigatedApiOutage) targetUptime -= 32.0;
  else if (mitigatedApiOutage) targetUptime -= 2.4;

  targetUptime = Math.max(12.4, Math.min(99.9, targetUptime));
  const uptimeRate = targetUptime < state.telemetry.uptimePct ? 1.45 : 1.85;
  state.telemetry.uptimePct +=
    (targetUptime - state.telemetry.uptimePct) * Math.min(1, dt * uptimeRate);

  let burnRatePerSec = 0.015;
  if (unmitigatedLoop) {
    burnRatePerSec += 4.85;
  } else if (mitigatedLoop) {
    burnRatePerSec = 0.005;
  }
  if (unmitigatedSpike) burnRatePerSec += 0.35;
  if (unmitigatedHallucination) burnRatePerSec += 0.45;
  state.telemetry.tokensBurnedUsd += burnRatePerSec * dt;

  let targetLatency = 115;
  if (unmitigatedSpike) targetLatency += 1450 + backlog * 45;
  else if (mitigatedSpike) targetLatency += 95;
  if (unmitigatedLoop) targetLatency += 920;
  if (unmitigatedApiOutage) targetLatency += 3200;
  else if (mitigatedApiOutage) targetLatency += 140;
  state.telemetry.latencyMs = Math.round(
    state.telemetry.latencyMs +
      (targetLatency - state.telemetry.latencyMs) * Math.min(1, dt * 2.4),
  );

  const minPulse =
    state.health === 'critical' ? 0.75 : state.health === 'stressed' ? 0.45 : 0.2;
  state.corePulseIntensity = Math.max(
    minPulse,
    state.corePulseIntensity - dt * 0.45,
  );
}

interface ActiveChaosModes {
  unmitigatedSpike: boolean;
  mitigatedSpike: boolean;
  unmitigatedLoop: boolean;
  mitigatedLoop: boolean;
  unmitigatedHallucination: boolean;
  mitigatedHallucination: boolean;
  unmitigatedApiOutage: boolean;
  mitigatedApiOutage: boolean;
}

const INTAKE_CORRIDOR: Vec2Tuple[] = [
  [-5.4, 5.2],
  [-3.4, 3.8],
  [-2.35, 2.35],
];

const REASONING_CORRIDOR: Vec2Tuple[] = [
  [-5.3, -5.0],
  [-3.4, -3.5],
  [-2.35, -2.35],
];

const TOOLS_CORRIDOR: Vec2Tuple[] = [
  [5.3, -5.0],
  [3.4, -3.5],
  [2.35, -2.35],
];

const DELIVERY_CORRIDOR: Vec2Tuple[] = [
  [5.1, 5.1],
  [3.4, 3.6],
  [2.35, 2.35],
];

const GOLDEN_BYPASS_WALK: Vec2Tuple[] = [
  [2.15, 2.15],
  [3.55, 3.55],
  [4.55, 4.55],
];

const SPIKE_TRUDGE_PATH: Vec2Tuple[] = [
  [-5.4, 5.2],
  [-5.0, 6.2],
  [-5.8, 6.6],
];

function walkHomeAndType(
  agent: AgentRuntimeState,
  homePos: Vec2Tuple,
  homeYaw: number,
  speed: number,
  dt: number,
  typingRate: number,
): boolean {
  agent.routeKey = 'home';
  agent.waypointIndex = 0;
  agent.waypointDir = 1;
  const arrived = moveAgentToward(agent, homePos[0], homePos[1], speed, dt, homeYaw);
  if (arrived) {
    agent.typingPhase += dt * typingRate;
  }
  return arrived;
}

function setAgentBubble(
  agent: AgentRuntimeState,
  dict: ReturnType<typeof getTranslations>,
  key: AgentRuntimeState['bubbleKey'],
  tone: AgentRuntimeState['bubbleTone'],
  count?: number,
): void {
  agent.bubbleKey = key;
  agent.bubbleCount = count;
  agent.bubbleText = formatAgentBubble(dict, key, count);
  agent.bubbleTone = tone;
}

function updateAgents(
  state: SimulationEngineState,
  dt: number,
  modes: ActiveChaosModes,
): void {
  const dict = getTranslations(state.locale);
  const intake = state.agents.intake;
  const reasoning = state.agents.reasoning;
  const tools = state.agents.tools;
  const delivery = state.agents.delivery;

  const intakeHome = STATION_BY_ID.intake;
  const reasoningHome = STATION_BY_ID.reasoning;
  const toolsHome = STATION_BY_ID.tools;
  const deliveryHome = STATION_BY_ID.delivery;

  // --- INTAKE & REASONING AGENTS ---
  if (modes.unmitigatedLoop) {
    advanceWaypointPatrol(intake, dt, {
      routeKey: 'loop-intake',
      waypoints: INTAKE_CORRIDOR,
      speed: 4.4,
      startPauseSec: 0.14,
      endPauseSec: 0.18,
      startRestYaw: Math.atan2(2.0, -1.4),
      endRestYaw: Math.atan2(2.35, -2.35),
    });
    intake.status = 'Retrying...';
    setAgentBubble(
      intake,
      dict,
      'retrying',
      'critical',
      Math.max(1, state.telemetry.loopRetries),
    );
    intake.carryingKind = 'loop';

    advanceWaypointPatrol(reasoning, dt, {
      routeKey: 'loop-reasoning',
      waypoints: REASONING_CORRIDOR,
      speed: 4.4,
      startPauseSec: 0.14,
      endPauseSec: 0.18,
      startRestYaw: Math.atan2(1.9, 1.5),
      endRestYaw: Math.atan2(2.35, 2.35),
    });
    reasoning.status = 'Retrying...';
    setAgentBubble(
      reasoning,
      dict,
      'retrying',
      'critical',
      Math.max(1, state.telemetry.loopRetries),
    );
    reasoning.carryingKind = 'loop';
  } else {
    if (modes.unmitigatedSpike) {
      advanceWaypointPatrol(intake, dt, {
        routeKey: 'spike-intake',
        waypoints: SPIKE_TRUDGE_PATH,
        speed: 1.05,
        startPauseSec: 0.45,
        endPauseSec: 0.45,
        startRestYaw: intakeHome.homeAgentYaw,
        endRestYaw: Math.PI * 0.75,
      });
      if (!intake.isWalking) intake.typingPhase += dt * 1.6;
      intake.status = 'Overloaded!';
      setAgentBubble(
        intake,
        dict,
        'overloaded',
        'critical',
        state.telemetry.intakeBacklog,
      );
      intake.carryingKind = 'normal';
    } else if (modes.mitigatedSpike) {
      walkHomeAndType(
        intake,
        intakeHome.homeAgentPos,
        intakeHome.homeAgentYaw,
        3.2,
        dt,
        4.6,
      );
      intake.status = 'Processing';
      setAgentBubble(intake, dict, 'redisBuffered', 'defense');
      intake.carryingKind = null;
    } else {
      const patrol = advanceWaypointPatrol(intake, dt, {
        routeKey: 'idle-intake',
        waypoints: INTAKE_CORRIDOR,
        speed: 2.35,
        startPauseSec: 2.6,
        endPauseSec: 0.45,
        startRestYaw: intakeHome.homeAgentYaw,
        endRestYaw: Math.atan2(2.35, -2.35),
      });
      if (patrol.atStart) {
        intake.typingPhase += dt * 3.4;
        intake.status = 'Idle';
        setAgentBubble(intake, dict, 'idle', 'normal');
        intake.carryingKind = null;
      } else {
        intake.status = 'Processing';
        setAgentBubble(intake, dict, 'processing', 'normal');
        intake.carryingKind = patrol.headingOutbound ? 'normal' : null;
      }
    }

    if (modes.mitigatedLoop) {
      walkHomeAndType(
        reasoning,
        reasoningHome.homeAgentPos,
        reasoningHome.homeAgentYaw,
        3.2,
        dt,
        4.0,
      );
      reasoning.carryingKind = null;
      reasoning.status = 'Processing';
      setAgentBubble(reasoning, dict, 'escalated', 'defense');
    } else if (modes.unmitigatedHallucination) {
      walkHomeAndType(
        reasoning,
        reasoningHome.homeAgentPos,
        reasoningHome.homeAgentYaw,
        3.2,
        dt,
        5.2,
      );
      reasoning.carryingKind = null;
      reasoning.status = 'Overloaded!';
      setAgentBubble(reasoning, dict, 'hallucinating', 'critical');
    } else if (modes.mitigatedHallucination) {
      walkHomeAndType(
        reasoning,
        reasoningHome.homeAgentPos,
        reasoningHome.homeAgentYaw,
        3.2,
        dt,
        4.0,
      );
      reasoning.carryingKind = null;
      reasoning.status = 'Processing';
      setAgentBubble(reasoning, dict, 'schemaVerified', 'defense');
    } else {
      const patrol = advanceWaypointPatrol(reasoning, dt, {
        routeKey: 'idle-reasoning',
        waypoints: REASONING_CORRIDOR,
        speed: 2.25,
        startPauseSec: 3.4,
        endPauseSec: 0.5,
        startRestYaw: reasoningHome.homeAgentYaw,
        endRestYaw: Math.atan2(2.35, 2.35),
      });
      if (patrol.atStart) {
        reasoning.typingPhase += dt * 3.6;
        reasoning.status = state.taskBoxes.length > 0 ? 'Processing' : 'Idle';
        reasoning.carryingKind = null;
      } else {
        reasoning.status = 'Processing';
        reasoning.carryingKind = patrol.headingOutbound ? 'normal' : null;
      }
      setAgentBubble(
        reasoning,
        dict,
        reasoning.status === 'Processing' ? 'processing' : 'idle',
        'normal',
      );
    }
  }

  // --- TOOL ENGINE AGENT ---
  if (modes.unmitigatedApiOutage) {
    tools.routeKey = 'blocked-tools';
    const arrived = moveAgentToward(tools, 4.4, -4.4, 2.6, dt, Math.PI * 0.25);
    if (arrived) {
      tools.isWalking = false;
    }
    tools.status = 'Blocked';
    setAgentBubble(tools, dict, 'blockedApi', 'critical');
    tools.carryingKind = 'normal';
  } else if (modes.mitigatedApiOutage) {
    const bypass = advanceWaypointPatrol(tools, dt, {
      routeKey: 'bypass-tools',
      waypoints: GOLDEN_BYPASS_WALK,
      speed: 2.95,
      startPauseSec: 0.22,
      endPauseSec: 0.28,
      startRestYaw: Math.atan2(1, 1),
      endRestYaw: Math.atan2(1, 1),
    });
    tools.status = 'Rerouting...';
    setAgentBubble(tools, dict, 'recovering', 'defense');
    tools.carryingKind = bypass.headingOutbound ? 'sanitized' : null;
  } else if (modes.unmitigatedHallucination && state.badPayloadBannerTimer > 0) {
    walkHomeAndType(
      tools,
      toolsHome.homeAgentPos,
      toolsHome.homeAgentYaw,
      3.0,
      dt,
      5.0,
    );
    tools.status = 'Overloaded!';
    setAgentBubble(tools, dict, 'badPayload', 'critical');
    tools.carryingKind = 'hallucination';
  } else {
    const patrol = advanceWaypointPatrol(tools, dt, {
      routeKey: 'idle-tools',
      waypoints: TOOLS_CORRIDOR,
      speed: 2.3,
      startPauseSec: 3.8,
      endPauseSec: 0.45,
      startRestYaw: toolsHome.homeAgentYaw,
      endRestYaw: Math.atan2(-2.35, 2.35),
    });
    if (patrol.atStart) {
      tools.typingPhase += dt * 3.4;
      tools.status = state.taskBoxes.some((b) => b.stage === 'to_tools')
        ? 'Processing'
        : 'Idle';
      tools.carryingKind = null;
    } else {
      tools.status = 'Processing';
      tools.carryingKind = !patrol.headingOutbound ? 'normal' : null;
    }
    setAgentBubble(
      tools,
      dict,
      tools.status === 'Processing' ? 'processing' : 'idle',
      'normal',
    );
  }

  // --- DELIVERY AGENT ---
  if (modes.unmitigatedHallucination && state.badPayloadBannerTimer > 0) {
    walkHomeAndType(
      delivery,
      deliveryHome.homeAgentPos,
      deliveryHome.homeAgentYaw,
      3.0,
      dt,
      4.5,
    );
    delivery.carryingKind = null;
    delivery.status = 'Overloaded!';
    setAgentBubble(delivery, dict, 'badPayload', 'critical');
  } else if (modes.unmitigatedApiOutage) {
    walkHomeAndType(
      delivery,
      deliveryHome.homeAgentPos,
      deliveryHome.homeAgentYaw,
      2.8,
      dt,
      1.8,
    );
    delivery.carryingKind = null;
    delivery.status = 'Idle';
    setAgentBubble(delivery, dict, 'starved', 'warning');
  } else if (modes.mitigatedApiOutage) {
    walkHomeAndType(
      delivery,
      deliveryHome.homeAgentPos,
      deliveryHome.homeAgentYaw,
      3.0,
      dt,
      4.2,
    );
    delivery.carryingKind = null;
    delivery.status = 'Processing';
    setAgentBubble(delivery, dict, 'fallbackActive', 'defense');
  } else {
    const patrol = advanceWaypointPatrol(delivery, dt, {
      routeKey: 'idle-delivery',
      waypoints: DELIVERY_CORRIDOR,
      speed: 2.25,
      startPauseSec: 4.2,
      endPauseSec: 0.45,
      startRestYaw: deliveryHome.homeAgentYaw,
      endRestYaw: Math.atan2(-2.35, -2.35),
    });
    if (patrol.atStart) {
      delivery.typingPhase += dt * 3.5;
      delivery.status = state.taskBoxes.some(
        (b) => b.stage === 'to_delivery' || b.stage === 'bypass_to_delivery',
      )
        ? 'Processing'
        : 'Idle';
      delivery.carryingKind = null;
    } else {
      delivery.status = 'Processing';
      delivery.carryingKind = !patrol.headingOutbound ? 'normal' : null;
    }
    setAgentBubble(
      delivery,
      dict,
      delivery.status === 'Processing' ? 'processing' : 'idle',
      'normal',
    );
  }
}

export function extractHudSnapshot(
  state: SimulationEngineState,
): SimulationHudSnapshot {
  const agents = {} as Record<StationId, AgentHudSummary>;
  for (const st of STATIONS) {
    const a = state.agents[st.id];
    agents[st.id] = {
      id: a.id,
      status: a.status,
      bubbleKey: a.bubbleKey,
      bubbleCount: a.bubbleCount,
      bubbleText: a.bubbleText,
      bubbleTone: a.bubbleTone,
    };
  }

  return {
    health: state.health,
    chaos: { ...state.chaos },
    defenses: { ...state.defenses },
    telemetry: { ...state.telemetry },
    agents,
    logs: state.logs.slice(-26),
    coreAlertKind: state.coreAlertKind,
    coreAlertBubble: state.coreAlertBubble,
    redFlashActive: state.redFlashIntensity > 0.15,
    bypassActive: state.chaos.killExternalApi && state.defenses.selfHealing,
    guardrailActive: state.defenses.schemaGuardrails,
    redisQueueActive: state.defenses.redisQueue,
    toolsDead: state.chaos.killExternalApi,
  };
}
