export type StationId = 'nunca-cierro' | 'matcher' | 'sia' | 'ai-lab';

export type SelectableNodeId = StationId | 'core';

export type CameraPresetId = 'overview' | 'core' | 'stations';

export type ScenarioPhase =
  | 'idle'
  | 'dispatch'
  | 'route_to_core'
  | 'core_orchestrate'
  | 'return_sync'
  | 'complete';

export type Vec2Tuple = [number, number];
export type Vec3Tuple = [number, number, number];

export interface AvatarStyle {
  skinColor: string;
  hairColor: string;
  jacketColor: string;
  pantsColor: string;
  shoeColor: string;
  accentColor: string;
  hasGlasses?: boolean;
  hasHeadset?: boolean;
  hairStyle: 'bob' | 'parted' | 'tall' | 'cropped';
}

export interface ExecutionTraceStep {
  id: string;
  index: string;
  label: string;
  detail: string;
  latencyMs: number;
  phase: Exclude<ScenarioPhase, 'idle'>;
}

export interface SystemScenario {
  id: string;
  name: string;
  triggerLabel: string;
  dispatchBubble: string;
  routeBubble: string;
  coreBubble: string;
  returnBubble: string;
  completeBubble: string;
  traceSteps: ExecutionTraceStep[];
}

export interface HubStationConfig {
  id: StationId;
  name: string;
  tagline: string;
  stackItems: string[];
  stackBadgeText: string;
  problemSolved: string;
  architectureNote: string;
  accentHex: string;
  glowHex: string;
  floorTintHex: string;
  zoneCenter: Vec2Tuple;
  zoneSize: Vec2Tuple;
  deskPosition: Vec3Tuple;
  deskRotationY: number;
  avatarHome: Vec2Tuple;
  avatarHomeYaw: number;
  coreMeetPoint: Vec2Tuple;
  conduitPoints: Vec2Tuple[];
  agentWalkPath: Vec2Tuple[];
  labelAnchor: Vec3Tuple;
  cameraFocus: {
    position: Vec3Tuple;
    target: Vec3Tuple;
  };
  avatar: AvatarStyle;
  scenario: SystemScenario;
  externalUrl?: string;
  externalCtaLabel?: string;
}

export interface CentralCoreConfig {
  id: 'core';
  name: string;
  tagline: string;
  stackItems: string[];
  stackBadgeText: string;
  problemSolved: string;
  architectureNote: string;
  accentHex: string;
  labelAnchor: Vec3Tuple;
  cameraFocus: {
    position: Vec3Tuple;
    target: Vec3Tuple;
  };
}

export interface CameraPreset {
  id: CameraPresetId;
  label: string;
  position: Vec3Tuple;
  target: Vec3Tuple;
}

export interface ActiveScenarioEvaluation {
  stationId: StationId | null;
  phase: ScenarioPhase;
  phaseProgress: number;
  totalProgress: number;
  isRunning: boolean;
  isComplete: boolean;
  agentPos: Vec2Tuple | null;
  agentYaw: number;
  agentIsWalking: boolean;
  carryingPacket: boolean;
  packetProgress: number | null;
  packetDirection: 'to_core' | 'to_station';
  corePulseIntensity: number;
  stationBubble?: string;
  coreBubble?: string;
  activeStepIndex: number;
}
