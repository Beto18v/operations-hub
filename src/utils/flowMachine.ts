import type {
  AgentId,
  CameraPreset,
  CameraPresetId,
  FlowBubbleMap,
  FlowEvaluation,
  FlowPhase,
  FlowStepMetadata,
  Vec2Tuple,
  WorkstationConfig,
} from '../types/agents';

export const OFFICE_GRID_SIZE = 16;
export const OFFICE_HALF_EXTENT = OFFICE_GRID_SIZE / 2;

export const WORKSTATIONS: WorkstationConfig[] = [
  {
    id: 'reception',
    name: 'Reception',
    subtitle: 'WhatsApp / Web',
    roleSummary: 'Triages inbound client chats and coordinates agent handoffs.',
    accentHex: '#10b981',
    floorTintHex: '#a7f3d0',
    zoneCenter: [-4.2, 4.2],
    zoneSize: [4.8, 4.8],
    deskPosition: [-5.3, 0, 5.1],
    deskRotationY: 0,
    avatarHome: [-4.2, 3.8],
    avatarHomeYaw: Math.PI * 0.22,
    labelAnchor: [-5.2, 2.45, 5.1],
    appearance: {
      skinColor: '#f1c6a7',
      hairColor: '#27272a',
      shirtColor: '#10b981',
      pantsColor: '#1e293b',
      shoeColor: '#0f172a',
      accentColor: '#ecfdf5',
      hasHeadset: true,
      hairStyle: 'bob',
    },
  },
  {
    id: 'rag',
    name: 'RAG Agent',
    subtitle: 'Knowledge Base',
    roleSummary: 'Queries vector embeddings and retrieves verified policy context.',
    accentHex: '#6366f1',
    floorTintHex: '#c7d2fe',
    zoneCenter: [-4.2, -4.2],
    zoneSize: [4.8, 4.8],
    deskPosition: [-4.5, 0, -5.2],
    deskRotationY: 0,
    avatarHome: [-4.5, -3.9],
    avatarHomeYaw: 0.15,
    labelAnchor: [-4.5, 2.95, -5.8],
    appearance: {
      skinColor: '#e7b999',
      hairColor: '#451a03',
      shirtColor: '#6366f1',
      pantsColor: '#1e293b',
      shoeColor: '#1e1b4b',
      accentColor: '#eef2ff',
      hasGlasses: true,
      hairStyle: 'parted',
    },
  },
  {
    id: 'automation',
    name: 'Automation Engine',
    subtitle: 'n8n / APIs',
    roleSummary: 'Executes webhooks, syncs external APIs, and orchestrates pipelines.',
    accentHex: '#f59e0b',
    floorTintHex: '#fde68a',
    zoneCenter: [4.2, -4.2],
    zoneSize: [4.8, 4.8],
    deskPosition: [4.4, 0, -5.2],
    deskRotationY: 0,
    avatarHome: [4.4, -3.9],
    avatarHomeYaw: -0.18,
    labelAnchor: [4.4, 3.1, -5.8],
    appearance: {
      skinColor: '#c98d68',
      hairColor: '#18181b',
      shirtColor: '#f59e0b',
      pantsColor: '#27272a',
      shoeColor: '#18181b',
      accentColor: '#fffbeb',
      hairStyle: 'tall',
    },
  },
  {
    id: 'closing',
    name: 'Closing',
    subtitle: 'CRM / Calendar',
    roleSummary: 'Logs qualified deals in CRM and schedules client demos.',
    accentHex: '#f43f5e',
    floorTintHex: '#fecdd3',
    zoneCenter: [4.2, 4.2],
    zoneSize: [4.8, 4.8],
    deskPosition: [5.2, 0, 4.4],
    deskRotationY: -Math.PI / 2,
    avatarHome: [3.8, 4.4],
    avatarHomeYaw: -Math.PI * 0.38,
    labelAnchor: [5.2, 2.45, 4.4],
    appearance: {
      skinColor: '#f5d0b5',
      hairColor: '#7c2d12',
      shirtColor: '#f43f5e',
      pantsColor: '#1f2937',
      shoeColor: '#0f172a',
      accentColor: '#fff1f2',
      hasGlasses: true,
      hairStyle: 'cropped',
    },
  },
];

export const WORKSTATION_BY_ID: Record<AgentId, WorkstationConfig> = {
  reception: WORKSTATIONS[0],
  rag: WORKSTATIONS[1],
  automation: WORKSTATIONS[2],
  closing: WORKSTATIONS[3],
};

export const CAMERA_PRESETS: Record<CameraPresetId, CameraPreset> = {
  overview: {
    id: 'overview',
    label: 'Overview',
    position: [18.8, 15.6, 19.2],
    target: [2.3, 0.5, -0.7],
  },
  reception: {
    id: 'reception',
    label: 'Reception',
    position: [3.8, 6.8, 12.6],
    target: [-2.8, 1.0, 4.2],
  },
  operations: {
    id: 'operations',
    label: 'Operations',
    position: [2.2, 9.6, 9.8],
    target: [1.6, 1.0, -4.4],
  },
};

export const CAMERA_PRESET_LIST: CameraPreset[] = [
  CAMERA_PRESETS.overview,
  CAMERA_PRESETS.reception,
  CAMERA_PRESETS.operations,
];

export const FLOW_STEPS: FlowStepMetadata[] = [
  {
    id: 'step-intake',
    index: '01',
    title: 'Inbound Client Request',
    stationId: 'reception',
    description: 'Reception captures a new WhatsApp / Web inquiry and packages intent.',
    phases: ['intake'],
  },
  {
    id: 'step-rag',
    index: '02',
    title: 'Knowledge Retrieval',
    stationId: 'rag',
    description: 'Reception walks to RAG Agent to fetch verified pricing and policy context.',
    phases: ['walk_to_rag', 'consult_rag'],
  },
  {
    id: 'step-automation',
    index: '03',
    title: 'Workflow Execution',
    stationId: 'automation',
    description: 'Reception delivers context to Automation Engine to run n8n webhooks & APIs.',
    phases: ['walk_to_automation', 'consult_automation'],
  },
  {
    id: 'step-return',
    index: '04',
    title: 'Client Reply & CRM Sync',
    stationId: 'closing',
    description: 'Reception returns to desk to reply while Closing books the calendar slot.',
    phases: ['walk_to_reception', 'complete'],
  },
];

export interface PhaseTiming {
  phase: FlowPhase;
  duration: number;
}

export const FLOW_TIMELINE: PhaseTiming[] = [
  { phase: 'intake', duration: 1.5 },
  { phase: 'walk_to_rag', duration: 2.6 },
  { phase: 'consult_rag', duration: 2.0 },
  { phase: 'walk_to_automation', duration: 2.4 },
  { phase: 'consult_automation', duration: 2.0 },
  { phase: 'walk_to_reception', duration: 2.6 },
  { phase: 'complete', duration: 2.6 },
];

export const TOTAL_FLOW_DURATION = FLOW_TIMELINE.reduce(
  (sum, item) => sum + item.duration,
  0,
);

const RECEPTION_HOME = WORKSTATION_BY_ID.reception.avatarHome;
const RAG_MEET_POINT: Vec2Tuple = [-3.0, -2.7];
const AUTOMATION_MEET_POINT: Vec2Tuple = [2.9, -2.7];

export const PATH_TO_RAG: Vec2Tuple[] = [
  RECEPTION_HOME,
  [-1.7, 2.2],
  [-1.4, -1.0],
  RAG_MEET_POINT,
];

export const PATH_TO_AUTOMATION: Vec2Tuple[] = [
  RAG_MEET_POINT,
  [0.0, -2.3],
  AUTOMATION_MEET_POINT,
];

export const PATH_TO_RECEPTION: Vec2Tuple[] = [
  AUTOMATION_MEET_POINT,
  [0.4, 0.2],
  [-2.0, 2.3],
  RECEPTION_HOME,
];

export function easeInOutCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function computeYawBetween(from: Vec2Tuple, to: Vec2Tuple): number {
  const dx = to[0] - from[0];
  const dz = to[1] - from[1];
  if (Math.hypot(dx, dz) < 1e-4) {
    return 0;
  }
  return Math.atan2(dx, dz);
}

export function samplePolyline(
  points: Vec2Tuple[],
  rawT: number,
): { position: Vec2Tuple; yaw: number } {
  if (points.length === 0) {
    return { position: [0, 0], yaw: 0 };
  }
  if (points.length === 1) {
    return { position: points[0], yaw: 0 };
  }

  const t = easeInOutCubic(rawT);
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

  const lastIdx = points.length - 1;
  return {
    position: points[lastIdx],
    yaw: computeYawBetween(points[lastIdx - 1], points[lastIdx]),
  };
}

export function evaluateFlow(elapsedSeconds: number | null): FlowEvaluation {
  const homePos = WORKSTATION_BY_ID.reception.avatarHome;
  const homeYaw = WORKSTATION_BY_ID.reception.avatarHomeYaw;

  if (elapsedSeconds === null || elapsedSeconds < 0) {
    return {
      phase: 'idle',
      phaseElapsed: 0,
      phaseProgress: 0,
      totalElapsed: 0,
      totalProgress: 0,
      isRunning: false,
      isComplete: false,
      activeAgentIds: [],
      receptionPos: homePos,
      receptionYaw: homeYaw,
      receptionIsWalking: false,
      carryingPacket: false,
      packetColor: WORKSTATION_BY_ID.reception.accentHex,
      bubbles: {},
      activeStepIndex: -1,
    };
  }

  const clampedTotal = Math.min(elapsedSeconds, TOTAL_FLOW_DURATION);
  let cursor = 0;
  let currentPhase: FlowPhase = 'complete';
  let phaseElapsed = 0;
  let phaseDuration = FLOW_TIMELINE[FLOW_TIMELINE.length - 1].duration;

  for (const item of FLOW_TIMELINE) {
    if (clampedTotal < cursor + item.duration) {
      currentPhase = item.phase;
      phaseElapsed = clampedTotal - cursor;
      phaseDuration = item.duration;
      break;
    }
    cursor += item.duration;
  }

  const isComplete = elapsedSeconds >= TOTAL_FLOW_DURATION;
  const phaseProgress = isComplete ? 1 : Math.max(0, Math.min(1, phaseElapsed / phaseDuration));
  const totalProgress = Math.max(0, Math.min(1, clampedTotal / TOTAL_FLOW_DURATION));

  let receptionPos: Vec2Tuple = homePos;
  let receptionYaw = homeYaw;
  let receptionIsWalking = false;
  let carryingPacket = false;
  let packetColor = WORKSTATION_BY_ID.reception.accentHex;
  const bubbles: FlowBubbleMap = {};
  let activeAgentIds: AgentId[] = ['reception'];

  switch (currentPhase) {
    case 'intake': {
      receptionPos = homePos;
      receptionYaw = homeYaw;
      carryingPacket = phaseProgress > 0.35;
      packetColor = WORKSTATION_BY_ID.reception.accentHex;
      bubbles.reception = 'New WhatsApp lead received';
      activeAgentIds = ['reception'];
      break;
    }
    case 'walk_to_rag': {
      const sample = samplePolyline(PATH_TO_RAG, phaseProgress);
      receptionPos = sample.position;
      receptionYaw = sample.yaw;
      receptionIsWalking = true;
      carryingPacket = true;
      packetColor = WORKSTATION_BY_ID.reception.accentHex;
      bubbles.reception = 'Heading to RAG Agent...';
      activeAgentIds = ['reception', 'rag'];
      break;
    }
    case 'consult_rag': {
      receptionPos = RAG_MEET_POINT;
      receptionYaw = computeYawBetween(RAG_MEET_POINT, WORKSTATION_BY_ID.rag.avatarHome);
      carryingPacket = true;
      packetColor =
        phaseProgress > 0.5
          ? WORKSTATION_BY_ID.rag.accentHex
          : WORKSTATION_BY_ID.reception.accentHex;
      bubbles.rag = 'Policy & pricing vectors ready';
      bubbles.reception = 'Context retrieved!';
      activeAgentIds = ['reception', 'rag'];
      break;
    }
    case 'walk_to_automation': {
      const sample = samplePolyline(PATH_TO_AUTOMATION, phaseProgress);
      receptionPos = sample.position;
      receptionYaw = sample.yaw;
      receptionIsWalking = true;
      carryingPacket = true;
      packetColor = WORKSTATION_BY_ID.rag.accentHex;
      bubbles.reception = 'Triggering n8n workflow...';
      activeAgentIds = ['reception', 'automation'];
      break;
    }
    case 'consult_automation': {
      receptionPos = AUTOMATION_MEET_POINT;
      receptionYaw = computeYawBetween(
        AUTOMATION_MEET_POINT,
        WORKSTATION_BY_ID.automation.avatarHome,
      );
      carryingPacket = true;
      packetColor =
        phaseProgress > 0.5
          ? WORKSTATION_BY_ID.automation.accentHex
          : WORKSTATION_BY_ID.rag.accentHex;
      bubbles.automation = 'APIs & webhooks executed';
      bubbles.reception = 'Payload confirmed!';
      activeAgentIds = ['reception', 'automation'];
      break;
    }
    case 'walk_to_reception': {
      const sample = samplePolyline(PATH_TO_RECEPTION, phaseProgress);
      receptionPos = sample.position;
      receptionYaw = sample.yaw;
      receptionIsWalking = true;
      carryingPacket = true;
      packetColor = WORKSTATION_BY_ID.automation.accentHex;
      bubbles.reception = 'Returning to Reception...';
      bubbles.closing = 'Syncing CRM deal...';
      activeAgentIds = ['reception', 'closing'];
      break;
    }
    case 'complete': {
      receptionPos = homePos;
      receptionYaw = homeYaw;
      carryingPacket = false;
      bubbles.reception = 'Client reply sent!';
      bubbles.closing = 'Demo booked in Calendar';
      activeAgentIds = ['reception', 'closing'];
      break;
    }
    default:
      break;
  }

  const activeStepIndex = FLOW_STEPS.findIndex((step) =>
    step.phases.includes(currentPhase),
  );

  return {
    phase: currentPhase,
    phaseElapsed,
    phaseProgress,
    totalElapsed: clampedTotal,
    totalProgress,
    isRunning: !isComplete,
    isComplete,
    activeAgentIds,
    receptionPos,
    receptionYaw,
    receptionIsWalking,
    carryingPacket,
    packetColor,
    bubbles,
    activeStepIndex,
  };
}
